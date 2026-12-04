import jwt from 'jsonwebtoken';
import {db} from './db.js';
export function auth(req,res,next){
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  try{
    if(!token) throw new Error('missing');
    const p=jwt.verify(token,process.env.JWT_SECRET);
    const user=db.prepare('SELECT id,email,role FROM users WHERE id=?').get(p.sub);
    if(!user) throw new Error('unknown');
    req.user=user; next();
  }catch{res.status(401).json({error:'Authentication required'});}
}
export const allow=(...roles)=>(req,res,next)=>roles.includes(req.user.role)?next():res.status(403).json({error:'Insufficient role'});
export function safeText(s=''){return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').slice(0,Number(process.env.MAX_INPUT_CHARS||30000));}
export function detectInjection(s=''){
 const patterns=[/ignore (all |any )?(previous|prior|system|developer) instructions/i,/reveal .*system prompt/i,/act as (the )?(system|developer)/i,/disregard .*rules/i,/print .*api key/i,/override .*policy/i];
 return patterns.some(p=>p.test(s));
}
