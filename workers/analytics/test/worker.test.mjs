import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker, {REQUESTS_PER_HOUR, hashIp, rawEmail} from '../src/index.js';
const MAX_REQUEST_BODY=8000;
const ORIGIN='https://history.baruchiro.com';
function env(){
 const rows=[];
 const rates=new Map();
 const DB={
  prepare(sql){
   return {bind(...a){
    return {
     async run(){
      rows.push({sql,a});
      if(sql.includes('INSERT INTO request_rates')){
       const key=a[0]+'|'+a[1];
       rates.set(key,(rates.get(key)||0)+1);
      }
      const n=rows.filter((row)=>row.sql.includes('INSERT INTO requests')).length;
      return {success:true,meta:{last_row_id:n||1,changes:1}};
     },
     async first(){
      rows.push({sql,a});
      if(sql.includes('SELECT count FROM request_rates'))return {count:rates.get(a[0]+'|'+a[1])||0};
      return null;
     },
    };
   }};
  },
 };
 return {rows,rates,DB};
}
const call=(e,{method='POST',path='/list-view',origin=ORIGIN,body='{"list":"empress-elisabeth-sisi"}'}={})=>worker.fetch(new Request('https://w.test'+path,{method,headers:origin?{Origin:origin}:{},body:method==='POST'?body:undefined}),e);
let seq=20;
function callRequest(e,{method='POST',path='/request',origin=ORIGIN,body,ip}={}){
 const addr=ip===undefined?`203.0.113.${(seq++%200)+1}`:ip;
 const headers={};
 if(origin)headers.Origin=origin;
 if(addr)headers['CF-Connecting-IP']=addr;
 const init={method,headers};
 if(method!=='GET'&&method!=='OPTIONS')init.body=body===undefined?JSON.stringify({kind:'teacher',topic:'בית שני'}):body;
 return worker.fetch(new Request('https://w.test'+path,init),e);
}
const requestInserts=(e)=>e.rows.filter(r=>r.sql.includes('INSERT INTO requests'));

test('counts a catalog key from the site',async()=>{const e=env();const r=await call(e);assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),ORIGIN);assert.equal(e.rows.length,1);assert.deepEqual(e.rows[0].a,[new Date().toISOString().slice(0,10),'empress-elisabeth-sisi']);});
test('stores only day and key: query binds nothing else',async()=>{const e=env();await call(e);assert.equal(e.rows[0].a.length,2);assert.ok(/INSERT INTO list_views \(day,list,count\)/.test(e.rows[0].sql));});
test('rejects unknown keys, bad bodies, other origins, wrong methods, other paths',async()=>{
 for(const [opts,code] of [[{body:'{"list":"nope"}'},400],[{body:'not json'},400],[{body:'{"list":1}'},400],[{body:'x'.repeat(300)},413],[{origin:'https://evil.example'},403],[{origin:null},403],[{method:'GET'},405],[{path:'/other'},404]]){
  const e=env();const r=await call(e,opts);assert.equal(r.status,code,JSON.stringify(opts));assert.equal(e.rows.length,0);}
});
test('preflight only for the site',async()=>{const e=env();assert.equal((await call(e,{method:'OPTIONS'})).status,204);assert.equal((await call(e,{method:'OPTIONS',origin:'https://evil.example'})).status,403);});
test('list-view still accepts the GitHub Pages origin',async()=>{const e=env();const r=await call(e,{origin:'https://baruchiro.github.io'});assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),'https://baruchiro.github.io');});

test('stores a teacher request and a trimmed institution request',async()=>{
 const e=env();
 const r=await callRequest(e,{body:JSON.stringify({kind:'teacher',topic:'  בית שני  ',grade:'',range:' ימי הבית ',source:'',contact:'a@b.co',website:''}),ip:'203.0.113.8'});
 assert.equal(r.status,204);
 assert.equal(r.headers.get('Access-Control-Allow-Origin'),ORIGIN);
 assert.equal(r.headers.get('Cache-Control'),'no-store');
 const inserts=requestInserts(e);
 assert.equal(inserts.length,1);
 assert.match(inserts[0].sql,/INSERT INTO requests \(created_at, kind, fields, status\)/);
 assert.match(inserts[0].a[0],/^\d{4}-\d{2}-\d{2}T/);
 assert.equal(inserts[0].a[1],'teacher');
 assert.deepEqual(JSON.parse(inserts[0].a[2]),{topic:'בית שני',range:'ימי הבית',contact:'a@b.co'});
 assert.equal(inserts[0].a[3],'new');
 const inst=env();
 const r2=await callRequest(inst,{body:JSON.stringify({kind:'institution',org:'מוזיאון',message:'הטמעה באתר',contact:''}),ip:'203.0.113.9'});
 assert.equal(r2.status,204);
 assert.deepEqual(JSON.parse(requestInserts(inst)[0].a[2]),{org:'מוזיאון',message:'הטמעה באתר'});
});

test('does not store the raw IP, only its hash',async()=>{
 const ip='203.0.113.50';
 const e=env();
 await callRequest(e,{ip});
 const hash=await hashIp(ip);
 assert.equal(hash.length,64);
 assert.notEqual(hash,ip);
 const rate=e.rows.filter(row=>row.sql.includes('ip_hash'));
 assert.ok(rate.length>=2);
 assert.ok(rate.every(row=>row.a.includes(hash)));
 assert.ok(e.rows.every(row=>row.a.every(value=>typeof value!=='string'||!value.includes(ip))));
});

test('rejects bad requests without inserting a row',async()=>{
 const cases=[
  [{body:JSON.stringify({kind:'teacher'})},400],
  [{body:JSON.stringify({kind:'teacher',topic:'   '})},400],
  [{body:JSON.stringify({kind:'teacher',topic:'א'.repeat(201)})},400],
  [{body:JSON.stringify({kind:'teacher',topic:'א'.repeat(200)})},204],
  [{body:JSON.stringify({kind:'institution',org:'מוזיאון'})},400],
  [{body:JSON.stringify({kind:'institution',message:'הטמעה'})},400],
  [{body:JSON.stringify({kind:'institution',org:'מוזיאון',message:'א'.repeat(801)})},400],
  [{body:JSON.stringify({kind:'other',topic:'x'})},400],
  [{body:JSON.stringify({kind:'teacher',topic:'נושא',extra:'no'})},400],
  [{body:JSON.stringify({kind:'teacher',topic:12})},400],
  [{body:'[]'},400],
  [{body:'null'},400],
  [{body:'not json'},400],
  [{body:'x'.repeat(MAX_REQUEST_BODY+1)},413],
  [{origin:'https://baruchiro.github.io'},403],
  [{origin:'https://evil.example'},403],
  [{origin:'http://localhost.evil.com'},403],
  [{origin:null},403],
  [{method:'GET'},405],
  [{method:'PUT'},405],
 ];
 for(const [opts,code] of cases){
  const e=env();
  const r=await callRequest(e,opts);
  assert.equal(r.status,code,JSON.stringify(opts));
  assert.equal(requestInserts(e).length,code===204?1:0,JSON.stringify(opts));
 }
});

test('allows the public site and local development origins',async()=>{
 for(const origin of [ORIGIN,'http://localhost:8765','http://127.0.0.1:5500','https://localhost','http://[::1]:8080']){
  const e=env();
  const r=await callRequest(e,{origin});
  assert.equal(r.status,204,origin);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
 }
});

test('preflight for /request is limited to the site and localhost',async()=>{
 const e=env();
 assert.equal((await callRequest(e,{method:'OPTIONS'})).status,204);
 assert.equal((await callRequest(e,{method:'OPTIONS',origin:'http://localhost:8000'})).headers.get('Access-Control-Allow-Methods'),'POST, OPTIONS');
 assert.equal((await callRequest(e,{method:'OPTIONS',origin:'https://baruchiro.github.io'})).status,403);
 assert.equal((await callRequest(e,{method:'OPTIONS',origin:'https://evil.example'})).status,403);
 assert.equal(e.rows.length,0);
});

test('honeypot answers success and stores nothing',async()=>{
 const e=env();
 const r=await callRequest(e,{body:JSON.stringify({kind:'teacher',topic:'נושא',website:'https://spam.example'})});
 assert.equal(r.status,204);
 assert.equal(requestInserts(e).length,0);
 const bad=env();
 assert.equal((await callRequest(bad,{body:JSON.stringify({kind:'teacher',topic:'נושא',website:1})})).status,400);
 assert.equal(requestInserts(bad).length,0);
});

test('rate limit is per IP hash per hour',async()=>{
 const e=env();
 for(let i=0;i<REQUESTS_PER_HOUR;i++){
  const r=await callRequest(e,{ip:'198.51.100.7',body:JSON.stringify({kind:'teacher',topic:'נושא '+i})});
  assert.equal(r.status,204,String(i));
 }
 const blocked=await callRequest(e,{ip:'198.51.100.7',body:JSON.stringify({kind:'teacher',topic:'עוד'})});
 assert.equal(blocked.status,429);
 assert.equal(requestInserts(e).length,REQUESTS_PER_HOUR);
 const other=await callRequest(e,{ip:'198.51.100.8',body:JSON.stringify({kind:'teacher',topic:'אחר'})});
 assert.equal(other.status,204);
});

test('webhook and email run only when configured, and a failed webhook still stores the row',async()=>{
 const calls=[];
 const original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{calls.push({url,init});throw new Error('down');};
 try{
  const missing=env();
  assert.equal((await callRequest(missing,{ip:'203.0.113.60'})).status,204);
  assert.equal(calls.length,0);
  const insecure=env();
  insecure.NOTIFY_WEBHOOK='http://hooks.example.test/request';
  assert.equal((await callRequest(insecure,{ip:'203.0.113.61'})).status,204);
  assert.equal(calls.length,0);
  const hooked=env();
  hooked.NOTIFY_WEBHOOK='https://hooks.example.test/request';
  const sent=[];
  hooked.SEND_EMAIL={send:async(msg)=>sent.push(msg)};
  hooked.NOTIFY_EMAIL_FROM='map@history.baruchiro.com';
  hooked.NOTIFY_EMAIL_TO='owner@example.com';
  const r=await callRequest(hooked,{ip:'203.0.113.62',body:JSON.stringify({kind:'institution',org:'מוזיאון',message:'סדנה'})});
  assert.equal(r.status,204);
  assert.equal(requestInserts(hooked).length,1);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,hooked.NOTIFY_WEBHOOK);
  const payload=JSON.parse(calls[0].init.body);
  assert.equal(payload.kind,'institution');
  assert.deepEqual(payload.fields,{org:'מוזיאון',message:'סדנה'});
  assert.equal(JSON.stringify(payload).includes('203.0.113.62'),false);
  assert.equal(sent.length,1);
  assert.equal(sent[0].to,'owner@example.com');
  assert.match(sent[0].subject,/institution/);
  assert.match(sent[0].text,/סדנה/);
  const noAddress=env();
  const ignored=[];
  noAddress.SEND_EMAIL={send:async(msg)=>ignored.push(msg)};
  await callRequest(noAddress,{ip:'203.0.113.63'});
  assert.equal(ignored.length,0);
 }finally{globalThis.fetch=original;}
});

test('raw email is a UTF-8 message without header injection',()=>{
 const raw=rawEmail({from:'a@b.co\nBcc: x',to:'c@d.co',subject:'Hello',text:'בית שני'});
 assert.match(raw,/^From: a@b.coBcc: x\r\nTo: c@d.co\r\nSubject: Hello\r\n/);
 assert.match(raw,/Content-Type: text\/plain; charset=UTF-8/);
 const encoded=raw.split('\r\n\r\n')[1].replace(/\r\n/g,'');
 assert.equal(Buffer.from(encoded,'base64').toString('utf8'),'בית שני');
});

test('migration creates requests with default status and a hashed rate counter',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../migrations/0002_requests.sql',import.meta.url),'utf8'));
 db.prepare('INSERT INTO requests (created_at, kind, fields) VALUES (?, ?, ?)').run('2026-11-28T18:00:00.000Z','teacher','{"topic":"x"}');
 const row=db.prepare('SELECT id, kind, fields, status FROM requests').get();
 assert.equal(row.id,1);
 assert.equal(row.kind,'teacher');
 assert.equal(row.status,'new');
 const up=db.prepare('INSERT INTO request_rates (ip_hash, hour, count) VALUES (?1, ?2, 1) ON CONFLICT(ip_hash, hour) DO UPDATE SET count = count + 1');
 up.run('abc','2026-11-28T18');
 up.run('abc','2026-11-28T18');
 assert.equal(db.prepare('SELECT count FROM request_rates WHERE ip_hash = ?1 AND hour = ?2').get('abc','2026-11-28T18').count,2);
 const names=db.prepare('PRAGMA table_info(requests)').all().map(column=>column.name);
 assert.deepEqual(names,['id','created_at','kind','fields','status']);
 db.close();
});
