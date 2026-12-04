import 'dotenv/config';
import bcrypt from 'bcryptjs';
import {db} from './db.js';
if(!process.env.JWT_SECRET) console.warn('Set JWT_SECRET in .env before running.');
const email='admin@edupilot.local',password='ChangeMe123!';
const exists=db.prepare('SELECT id FROM users WHERE email=?').get(email);
if(!exists) db.prepare('INSERT INTO users(email,password_hash,role) VALUES(?,?,?)').run(email,await bcrypt.hash(password,12),'admin');
console.log('Seed complete. Demo login:',email,'/',password,'Change this before deployment.');
