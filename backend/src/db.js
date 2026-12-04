import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
dotenv.config();
const dir = process.env.DB_DIR || './data';
fs.mkdirSync(dir,{recursive:true});
export const db = new Database(path.join(dir,'edupilot.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','reviewer','requester')));
CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, title TEXT NOT NULL, input_text TEXT NOT NULL, status TEXT NOT NULL, result_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, idempotency_key TEXT UNIQUE, FOREIGN KEY(owner_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS audit_events(id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT, actor_id INTEGER, event TEXT NOT NULL, detail_json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS model_runs(id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT, provider TEXT, model TEXT, input_tokens INTEGER, output_tokens INTEGER, estimated_cost_usd REAL, outcome TEXT, latency_ms INTEGER, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cache_entries(cache_key TEXT PRIMARY KEY, response_json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS evaluations(id INTEGER PRIMARY KEY AUTOINCREMENT, report_json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_requests_owner ON requests(owner_id);
CREATE INDEX IF NOT EXISTS idx_audit_request ON audit_events(request_id);
`);
export function audit(requestId,actorId,event,detail={}) {
  db.prepare('INSERT INTO audit_events(request_id,actor_id,event,detail_json,created_at) VALUES(?,?,?,?,?)')
    .run(requestId||null,actorId||null,event,JSON.stringify(detail),new Date().toISOString());
}
