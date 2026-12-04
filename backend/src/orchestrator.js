import crypto from 'node:crypto';
import {z} from 'zod';
import {db,audit} from './db.js';
import {PROMPTS} from './prompts.js';
import {configuredProviders,callProvider,estimateCost} from './providers.js';
import {detectInjection} from './security.js';

const Extract = z.object({
 title:z.string().min(1).max(160), category:z.string().min(1), priority:z.enum(['low','normal','high']),
 requested_action:z.string().min(1), facts:z.record(z.any()), missing_fields:z.array(z.string()),
 conflicts:z.array(z.string()), needs_clarification:z.boolean()
});
const Verify=z.object({supported:z.boolean(),unsupported_claims:z.array(z.string()),disagreements:z.array(z.string()),confidence:z.number().min(0).max(1)});
function chunkText(s,max=12000){const chunks=[];for(let i=0;i<s.length;i+=max)chunks.push(s.slice(i,i+max));return chunks;}
function logRun(requestId,r,outcome='success'){
 const cost=estimateCost(r.provider,r.inputTokens,r.outputTokens);
 db.prepare(`INSERT INTO model_runs(request_id,provider,model,input_tokens,output_tokens,estimated_cost_usd,outcome,latency_ms,created_at) VALUES(?,?,?,?,?,?,?,?,?)`)
 .run(requestId,r.provider,r.model,r.inputTokens,r.outputTokens,cost,outcome,r.latencyMs,new Date().toISOString());
 audit(requestId,null,'model_run',{provider:r.provider,model:r.model,inputTokens:r.inputTokens,outputTokens:r.outputTokens,cost,outcome,latencyMs:r.latencyMs});
 return cost;
}
async function withRetry(provider,system,input,mode,requestId){
 let last;
 for(let attempt=0;attempt<=Number(process.env.MAX_RETRIES||2);attempt++){
  try{
   const r=await callProvider(provider,system,input,{mode});
   logRun(requestId,r);
   return r;
  }catch(e){
   last=e; audit(requestId,null,'provider_error',{provider,attempt,error:String(e.message).slice(0,200)});
  }
 }
 throw last;
}
export async function processRequest({requestId,userId,input,title}){
 const text=String(input||'');
 const injection=detectInjection(text);
 const chunks=chunkText(text,Math.max(1000,Number(process.env.MAX_CONTEXT_TOKENS||12000)*4));
 const context=chunks.length>1?chunks.map((c,i)=>`[UNTRUSTED INPUT CHUNK ${i+1}/${chunks.length}]\n${c}`).join('\n\n'):text;
 audit(requestId,userId,'request_received',{chars:text.length,chunks:chunks.length,injectionDetected:injection});
 if(chunks.length>12) return persistResult({requestId,userId,title,input,text, status:'rejected',result:{ok:false,reason:'Input exceeds supported context window; shorten or split the request.'}});
 const providers=configuredProviders();
 if(!providers.length) return persistResult({requestId,userId,title,input,text,status:'failed',result:{ok:false,reason:'No model providers configured.'}});
 const budget=Number(process.env.MONTHLY_BUDGET_USD||10);
 const month=new Date().toISOString().slice(0,7);
 const spent=db.prepare("SELECT COALESCE(SUM(estimated_cost_usd),0) n FROM model_runs WHERE substr(created_at,1,7)=?").get(month).n;
 if(spent>=budget) return persistResult({requestId,userId,title,input,text,status:'budget_blocked',result:{ok:false,reason:'Monthly AI budget exhausted; request not sent to a model.'}});
 const cacheKey=crypto.createHash('sha256').update(PROMPTS.extraction.version+'|'+context).digest('hex');
 const cached=db.prepare('SELECT response_json FROM cache_entries WHERE cache_key=?').get(cacheKey);
 let extracted, primary, validationErrors=[];
 if(cached){extracted=JSON.parse(cached.response_json);audit(requestId,userId,'cache_hit',{});}
 else{
  const primaryProvider=providers[0].id;
  let raw;
  try{raw=await withRetry(primaryProvider,PROMPTS.extraction.system,context,'extract',requestId);}
  catch(e){return persistResult({requestId,userId,title,input,text,status:'failed',result:{ok:false,reason:'Primary provider unavailable after bounded retries.',detail:String(e.message).slice(0,120)}});}
  let parsed=Extract.safeParse(raw.data);
  if(!parsed.success){
   validationErrors=parsed.error.issues.map(x=>`${x.path.join('.')}: ${x.message}`);
   audit(requestId,userId,'schema_invalid',{errors:validationErrors});
   try{
    const repair=await withRetry(primaryProvider,PROMPTS.extraction.system+' Return valid JSON matching the schema exactly. Correct these validation errors: '+validationErrors.join('; '),context,'extract',requestId);
    parsed=Extract.safeParse(repair.data);
   }catch{}
  }
  if(!parsed.success) return persistResult({requestId,userId,title,input,text,status:'invalid_output',result:{ok:false,reason:'Structured output failed schema validation after bounded retry.',validationErrors}});
  extracted=parsed.data;
  db.prepare('INSERT OR REPLACE INTO cache_entries(cache_key,response_json,created_at) VALUES(?,?,?)').run(cacheKey,JSON.stringify(extracted),new Date().toISOString());
 }
 if(injection) audit(requestId,userId,'prompt_injection_detected',{action:'treated as untrusted input'});
 if(extracted.missing_fields.length||extracted.conflicts.length||extracted.needs_clarification){
  return persistResult({requestId,userId,title,input,text,status:'needs_clarification',result:{ok:true,stage:'clarification',extraction:extracted,injectionDetected:injection,chunks:chunks.length,message:'Please resolve missing fields or contradictions. No database action was performed.'}});
 }
 // Independent verification: second provider where available.
 const verifier=providers.length>1?providers[1].id:providers[0].id;
 let verification;
 try{
  const v=await withRetry(verifier,PROMPTS.verification.system,JSON.stringify({originalInput:context,proposed:extracted}),'verify',requestId);
  const check=Verify.safeParse(v.data);
  if(!check.success) throw new Error('Verifier output failed schema validation');
  verification=check.data;
 }catch(e){
  return persistResult({requestId,userId,title,input,text,status:'verification_failed',result:{ok:false,reason:'Independent verification unavailable; action held safely.',detail:e.message}});
 }
 if(!verification.supported||verification.unsupported_claims.length||verification.disagreements.length||verification.confidence<0.7){
  return persistResult({requestId,userId,title,input,text,status:'human_review',result:{ok:true,stage:'verification',extraction:extracted,verification,injectionDetected:injection,message:'Verification disagreement or low confidence. Held for human review; no action performed.'}});
 }
 const policy=applyBusinessRules(extracted,userId);
 if(!policy.allowed) return persistResult({requestId,userId,title,input,text,status:'policy_rejected',result:{ok:false,reason:policy.reason,extraction:extracted,verification}});
 // Transaction is only created after clarification, schema, verification, auth and policy checks.
 const result={ok:true,stage:'completed',extraction:extracted,verification,injectionDetected:injection,chunks:chunks.length,transaction:{type:'academic_request_record',created:true}};
 db.prepare('UPDATE requests SET status=?,result_json=?,updated_at=? WHERE id=?').run('completed',JSON.stringify(result),new Date().toISOString(),requestId);
 audit(requestId,userId,'business_transaction_committed',{category:extracted.category,priority:extracted.priority});
 return result;
}
function applyBusinessRules(e,userId){
 if(!['low','normal','high'].includes(e.priority)) return {allowed:false,reason:'Priority outside permitted values.'};
 if(e.title.length>160) return {allowed:false,reason:'Title exceeds limit.'};
 if(!e.requested_action||e.requested_action.length>1000) return {allowed:false,reason:'Requested action violates length policy.'};
 const dup=db.prepare("SELECT id FROM requests WHERE owner_id=? AND title=? AND status='completed' AND id<>?").get(userId,e.title,'');
 if(dup) return {allowed:false,reason:'Duplicate completed request detected.'};
 return {allowed:true};
}
function persistResult({requestId,userId,title,input,text,status,result}){
 db.prepare('UPDATE requests SET status=?,result_json=?,updated_at=? WHERE id=?').run(status,JSON.stringify(result),new Date().toISOString(),requestId);
 audit(requestId,userId,'workflow_finished',{status,reason:result.reason||result.message||''});
 return result;
}
export {Extract,Verify,chunkText};
