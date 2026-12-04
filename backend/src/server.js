import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import {z} from 'zod';
import {db,audit} from './db.js';
import {auth,allow,safeText} from './security.js';
import {processRequest} from './orchestrator.js';
import {runEvaluations,latestEvaluation} from './evaluation.js';
const app=express();
app.use(helmet());
app.use(cors({origin:process.env.FRONTEND_ORIGIN||'http://localhost:5173'}));
app.use(express.json({limit:'1mb'}));
app.use('/api',rateLimit({windowMs:60000,limit:100,standardHeaders:true,legacyHeaders:false}));
app.get('/api/health',(req,res)=>res.json({ok:true,service:'EduPilot API',mode:process.env.DEMO_MODE==='true'?'demo':'live',time:new Date().toISOString()}));
app.post('/api/auth/login',async(req,res)=>{
 const parsed=z.object({email:z.string().email(),password:z.string().min(8)}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:'Invalid login payload'});
 const u=db.prepare('SELECT * FROM users WHERE email=?').get(parsed.data.email.toLowerCase());
 if(!u||!await bcrypt.compare(parsed.data.password,u.password_hash))return res.status(401).json({error:'Invalid credentials'});
 const token=jwt.sign({sub:u.id,role:u.role},process.env.JWT_SECRET,{expiresIn:'8h'});
 res.json({token,user:{id:u.id,email:u.email,role:u.role}});
});
app.use('/api',auth);
app.post('/api/requests',async(req,res)=>{
 const p=z.object({title:z.string().max(160).optional(),input:z.string().min(1),idempotencyKey:z.string().max(100).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:'Invalid request',details:p.error.issues});
 const input=safeText(p.data.input);
 const key=p.data.idempotencyKey||crypto.randomUUID();
 const existing=db.prepare('SELECT id,status,result_json FROM requests WHERE idempotency_key=?').get(key);
 if(existing)return res.status(200).json({id:existing.id,status:existing.status,result:existing.result_json?JSON.parse(existing.result_json):null,idempotentReplay:true});
 const id=crypto.randomUUID(),now=new Date().toISOString(),title=safeText(p.data.title||input.slice(0,80)||'New request');
 db.prepare('INSERT INTO requests(id,owner_id,title,input_text,status,created_at,updated_at,idempotency_key) VALUES(?,?,?,?,?,?,?,?)').run(id,req.user.id,title,input,'processing',now,now,key);
 try{const result=await processRequest({requestId:id,userId:req.user.id,input,title});const row=db.prepare('SELECT status FROM requests WHERE id=?').get(id);res.status(201).json({id,status:row.status,result});}
 catch(e){audit(id,req.user.id,'unhandled_error',{error:String(e.message)});db.prepare('UPDATE requests SET status=?,updated_at=? WHERE id=?').run('failed',new Date().toISOString(),id);res.status(500).json({error:'Workflow failed safely'});}
});
app.get('/api/requests',(req,res)=>{
 const rows=req.user.role==='admin'||req.user.role==='reviewer'?db.prepare('SELECT id,owner_id,title,status,created_at,updated_at FROM requests ORDER BY created_at DESC LIMIT 100').all():db.prepare('SELECT id,owner_id,title,status,created_at,updated_at FROM requests WHERE owner_id=? ORDER BY created_at DESC LIMIT 100').all(req.user.id);
 res.json(rows);
});
app.get('/api/requests/:id',(req,res)=>{
 const row=db.prepare('SELECT * FROM requests WHERE id=?').get(req.params.id);
 if(!row)return res.status(404).json({error:'Not found'});
 if(req.user.role==='requester'&&row.owner_id!==req.user.id)return res.status(403).json({error:'Forbidden'});
 const events=db.prepare('SELECT event,detail_json,created_at FROM audit_events WHERE request_id=? ORDER BY id').all(row.id).map(x=>({...x,detail:JSON.parse(x.detail_json)}));
 res.json({...row,result:row.result_json?JSON.parse(row.result_json):null,audit:events});
});
app.patch('/api/requests/:id/status',allow('admin','reviewer'),(req,res)=>{
 const p=z.object({status:z.enum(['approved','rejected','needs_clarification'])}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:'Invalid status'});
 const row=db.prepare('SELECT * FROM requests WHERE id=?').get(req.params.id);
 if(!row)return res.status(404).json({error:'Not found'});
 const transitions={needs_clarification:['approved','rejected'],human_review:['approved','rejected'],completed:[],processing:[],failed:[],policy_rejected:[],invalid_output:[],verification_failed:[],budget_blocked:[],rejected:[],approved:[]};
 if(!(transitions[row.status]||[]).includes(p.data.status))return res.status(409).json({error:'Invalid state transition'});
 db.prepare('UPDATE requests SET status=?,updated_at=? WHERE id=?').run(p.data.status,new Date().toISOString(),row.id);
 audit(row.id,req.user.id,'review_status_changed',{from:row.status,to:p.data.status});
 res.json({ok:true,id:row.id,status:p.data.status});
});
app.get('/api/usage',allow('admin','reviewer'),(req,res)=>{
 const totals=db.prepare('SELECT COALESCE(SUM(input_tokens),0) inputTokens,COALESCE(SUM(output_tokens),0) outputTokens,COALESCE(SUM(estimated_cost_usd),0) estimatedCostUsd,COUNT(*) calls FROM model_runs').get();
 const month=new Date().toISOString().slice(0,7);
 const monthly=db.prepare("SELECT COALESCE(SUM(estimated_cost_usd),0) spent FROM model_runs WHERE substr(created_at,1,7)=?").get(month).spent;
 res.json({...totals,monthlySpentUsd:monthly,monthlyBudgetUsd:Number(process.env.MONTHLY_BUDGET_USD||10),remainingUsd:Math.max(0,Number(process.env.MONTHLY_BUDGET_USD||10)-monthly)});
});
app.get('/api/audit',allow('admin'),(req,res)=>res.json(db.prepare('SELECT * FROM audit_events ORDER BY id DESC LIMIT 300').all().map(x=>({...x,detail:JSON.parse(x.detail_json)}))));
app.post('/api/evaluations/run',allow('admin','reviewer'),async(req,res)=>res.json(await runEvaluations()));
app.get('/api/evaluations',allow('admin','reviewer'),(req,res)=>res.json(latestEvaluation()));
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:'Internal server error'});});
const port=Number(process.env.PORT||4000);
app.listen(port,()=>console.log(`EduPilot API listening on ${port}`));
