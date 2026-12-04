import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import {GoogleGenerativeAI} from '@google/generative-ai';

const cfg = [
 {id:'openai',key:'OPENAI_API_KEY',model:'OPENAI_MODEL',inRate:'OPENAI_INPUT_USD_PER_1K',outRate:'OPENAI_OUTPUT_USD_PER_1K'},
 {id:'anthropic',key:'ANTHROPIC_API_KEY',model:'ANTHROPIC_MODEL',inRate:'ANTHROPIC_INPUT_USD_PER_1K',outRate:'ANTHROPIC_OUTPUT_USD_PER_1K'},
 {id:'gemini',key:'GEMINI_API_KEY',model:'GEMINI_MODEL',inRate:'GEMINI_INPUT_USD_PER_1K',outRate:'GEMINI_OUTPUT_USD_PER_1K'}
];
const demo = (system,input,mode='extract') => {
 const low=input.toLowerCase();
 if(mode==='verify') return {supported:!/(invent|pretend|make up)/i.test(input),unsupported_claims:[],disagreements:[],confidence:0.91};
 const missing=['student name','course','deadline'].filter(k=>!low.includes(k.split(' ')[0]) && !low.includes(k));
 const contradictions=(/urgent/i.test(input)&&/not urgent/i.test(input))?['Priority is described as both urgent and not urgent']:[];
 return {title:input.slice(0,70)||'Untitled request',category:'academic_support',priority:/urgent/i.test(input)?'high':'normal',requested_action:'Review and route the academic request',facts:{source:'user-provided text'},missing_fields:missing,conflicts:contradictions,needs_clarification:missing.length>0||contradictions.length>0};
};
function parseJSON(s){const t=String(s||'').replace(/^```(?:json)?/i,'').replace(/```$/,'').trim();return JSON.parse(t);}
export function configuredProviders(){
 if(process.env.DEMO_MODE==='true') return [{id:'demo',model:'deterministic-demo'}];
 return cfg.filter(x=>process.env[x.key]).map(x=>({id:x.id,model:process.env[x.model]||'default'}));
}
export async function callProvider(providerId,system,input,{mode='extract',timeoutMs=18000}={}){
 const start=Date.now();
 if(providerId==='demo'||process.env.DEMO_MODE==='true'){
  const result=demo(system,input,mode);
  return {provider:'demo',model:'deterministic-demo',data:result,inputTokens:Math.ceil(input.length/4),outputTokens:Math.ceil(JSON.stringify(result).length/4),latencyMs:Date.now()-start};
 }
 const conf=cfg.find(x=>x.id===providerId); if(!conf||!process.env[conf.key]) throw new Error('Provider not configured: '+providerId);
 const model=process.env[conf.model]; let raw='',usage={};
 const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  if(providerId==='openai'){
   const c=new OpenAI({apiKey:process.env[conf.key],timeout:timeoutMs,maxRetries:0});
   const r=await c.chat.completions.create({model,messages:[{role:'system',content:system},{role:'user',content:input}],response_format:{type:'json_object'}},{signal:controller.signal});
   raw=r.choices[0]?.message?.content; usage={input:r.usage?.prompt_tokens||0,output:r.usage?.completion_tokens||0};
  }else if(providerId==='anthropic'){
   const c=new Anthropic({apiKey:process.env[conf.key],timeout:timeoutMs,maxRetries:0});
   const r=await c.messages.create({model,max_tokens:1200,system,messages:[{role:'user',content:input}]});
   raw=r.content?.map(x=>x.text||'').join(''); usage={input:r.usage?.input_tokens||0,output:r.usage?.output_tokens||0};
  }else{
   const c=new GoogleGenerativeAI(process.env[conf.key]);
   const m=c.getGenerativeModel({model,systemInstruction:system,generationConfig:{responseMimeType:'application/json'}});
   const r=await m.generateContent(input); raw=r.response.text();
   usage={input:Math.ceil(input.length/4),output:Math.ceil(raw.length/4)};
  }
  return {provider:providerId,model,data:parseJSON(raw),inputTokens:usage.input,outputTokens:usage.output,latencyMs:Date.now()-start};
 }finally{clearTimeout(timer);}
}
export function estimateCost(provider, inputTokens, outputTokens){
 const c=cfg.find(x=>x.id===provider);
 if(!c) return 0;
 return inputTokens/1000*Number(process.env[c.inRate]||0)+outputTokens/1000*Number(process.env[c.outRate]||0);
}
