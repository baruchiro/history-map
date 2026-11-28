/* History map worker.
   POST /list-view {"list":"<catalog key>"} adds 1 to a per-day counter.
   Stored for that route: UTC day, list key, count. No IP, headers, cookies, user agent or identifiers.
   POST /request stores a form row (kind, JSON fields, status). Rate limiting stores a hash of the client IP
   for the current hour, never the raw IP. */
import allowed from '../allowed-lists.json' with {type:'json'};

const ORIGINS=['https://history.baruchiro.com','https://baruchiro.github.io'];
const REQUEST_ORIGIN='https://history.baruchiro.com';
const KEYS=new Set(allowed.lists);
const MAX_REQUEST_BODY=8000;
export const REQUESTS_PER_HOUR=8;
const IP_HASH_PREFIX='history-map-request:';

const SPECS={
 teacher:{
  topic:{required:true,max:200},
  grade:{required:false,max:100},
  range:{required:false,max:150},
  source:{required:false,max:200},
  contact:{required:false,max:150},
 },
 institution:{
  org:{required:true,max:150},
  message:{required:true,max:800},
  contact:{required:false,max:150},
 },
};

function cors(origin){
 const ok=ORIGINS.includes(origin);
 return ok?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'86400',Vary:'Origin'}:{};
}
function requestOriginOk(origin){
 if(origin===REQUEST_ORIGIN)return true;
 let url;
 try{url=new URL(origin);}catch{return false;}
 if(url.protocol!=='http:'&&url.protocol!=='https:')return false;
 const host=url.hostname;
 return host==='localhost'||host==='127.0.0.1'||host==='::1'||host==='[::1]';
}
function requestCors(origin){
 if(!requestOriginOk(origin))return {};
 return {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'86400',Vary:'Origin'};
}
const reply=(status,origin,body=null)=>new Response(body,{status,headers:{...cors(origin),'Cache-Control':'no-store'}});
const requestReply=(status,origin,body=null)=>new Response(body,{status,headers:{...requestCors(origin),'Cache-Control':'no-store'}});

function own(body,key){return Object.hasOwn(body,key)?body[key]:undefined;}

export async function hashIp(ip){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(IP_HASH_PREFIX+ip));
 return [...new Uint8Array(digest)].map((b)=>b.toString(16).padStart(2,'0')).join('');
}

function cleanFields(body){
 if(!body||typeof body!=='object'||Array.isArray(body))return {error:400};
 const website=own(body,'website');
 if(website!==undefined){
  if(typeof website!=='string')return {error:400};
  if(website.trim()!=='')return {honeypot:true};
 }
 const kind=own(body,'kind');
 const spec=SPECS[kind];
 if(!spec)return {error:400};
 const allowed=new Set(['kind','website',...Object.keys(spec)]);
 for(const key of Object.keys(body))if(!allowed.has(key))return {error:400};
 const fields={};
 for(const [key,rule] of Object.entries(spec)){
  if(!Object.hasOwn(body,key)){if(rule.required)return {error:400};continue;}
  const value=body[key];
  if(value==null||value===''){if(rule.required)return {error:400};continue;}
  if(typeof value!=='string')return {error:400};
  const trimmed=value.trim();
  if(!trimmed){if(rule.required)return {error:400};continue;}
  if(trimmed.length>rule.max)return {error:400};
  fields[key]=trimmed;
 }
 return {kind,fields};
}

async function overRate(req,env){
 const hash=await hashIp(req.headers.get('CF-Connecting-IP')||'');
 const hour=new Date().toISOString().slice(0,13);
 const cutoff=new Date(Date.now()-48*60*60*1000).toISOString().slice(0,13);
 await env.DB.prepare('DELETE FROM request_rates WHERE hour < ?1').bind(cutoff).run();
 await env.DB.prepare('INSERT INTO request_rates (ip_hash, hour, count) VALUES (?1, ?2, 1) ON CONFLICT(ip_hash, hour) DO UPDATE SET count = count + 1').bind(hash,hour).run();
 const row=await env.DB.prepare('SELECT count FROM request_rates WHERE ip_hash = ?1 AND hour = ?2').bind(hash,hour).first();
 const count=row?.count;
 return typeof count!=='number'||count>REQUESTS_PER_HOUR;
}

function webhookUrl(env){
 const value=env.NOTIFY_WEBHOOK;
 if(typeof value!=='string'||!value)return '';
 try{
  const url=new URL(value);
  if(url.protocol!=='https:')return '';
  return value;
 }catch{return '';}
}

export function rawEmail({from,to,subject,text}){
 const safe=(s)=>String(s).replace(/[\r\n]/g,'');
 const bytes=new TextEncoder().encode(text);
 let binary='';
 for(const byte of bytes)binary+=String.fromCharCode(byte);
 const encoded=btoa(binary).replace(/.{1,76}/g,'$&\r\n').trim();
 return [`From: ${safe(from)}`,`To: ${safe(to)}`,`Subject: ${safe(subject)}`,'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',encoded].join('\r\n');
}

async function sendEmail(env,row){
 const email=env.SEND_EMAIL;
 const from=env.NOTIFY_EMAIL_FROM;
 const to=env.NOTIFY_EMAIL_TO;
 if(!email||typeof email.send!=='function')return;
 if(typeof from!=='string'||typeof to!=='string'||!from.includes('@')||!to.includes('@'))return;
 const subject=`History map request (${row.kind} #${row.id})`;
 const text=`${row.created_at}\n${JSON.stringify(row.fields,null,2)}`;
 let EmailMessage=null;
 try{({EmailMessage}=await import('cloudflare:email'));}catch{EmailMessage=null;}
 if(EmailMessage)await email.send(new EmailMessage(from,to,rawEmail({from,to,subject,text})));
 else await email.send({from,to,subject,text});
}

async function notify(env,row){
 const hook=webhookUrl(env);
 if(hook){
  try{
   await fetch(hook,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:`New history-map ${row.kind} request #${row.id}`,kind:row.kind,id:row.id,created_at:row.created_at,fields:row.fields}),signal:AbortSignal.timeout(4000)});
  }catch{/* notification is optional */}
 }
 try{await sendEmail(env,row);}catch{/* notification is optional */}
}

async function listView(req,env,origin){
 if(req.method==='OPTIONS')return ORIGINS.includes(origin)?reply(204,origin):reply(403,origin);
 if(req.method!=='POST')return reply(405,origin);
 if(!ORIGINS.includes(origin))return reply(403,origin);
 let list;
 try{const text=await req.text();if(text.length>200)return reply(413,origin);list=JSON.parse(text)?.list;}catch{return reply(400,origin);}
 if(typeof list!=='string'||!KEYS.has(list))return reply(400,origin);
 const day=new Date().toISOString().slice(0,10);
 await env.DB.prepare('INSERT INTO list_views (day,list,count) VALUES (?1,?2,1) ON CONFLICT(day,list) DO UPDATE SET count=count+1').bind(day,list).run();
 return reply(204,origin);
}

async function requestForm(req,env,origin){
 if(req.method==='OPTIONS')return requestOriginOk(origin)?requestReply(204,origin):requestReply(403,origin);
 if(req.method!=='POST')return requestReply(405,origin);
 if(!requestOriginOk(origin))return requestReply(403,origin);
 let text;
 try{text=await req.text();}catch{return requestReply(400,origin);}
 if(text.length>MAX_REQUEST_BODY)return requestReply(413,origin);
 if(await overRate(req,env))return requestReply(429,origin);
 let body;
 try{body=JSON.parse(text);}catch{return requestReply(400,origin);}
 const parsed=cleanFields(body);
 if(parsed.honeypot)return requestReply(204,origin);
 if(parsed.error)return requestReply(parsed.error,origin);
 const created=new Date().toISOString();
 const stored=await env.DB.prepare('INSERT INTO requests (created_at, kind, fields, status) VALUES (?1, ?2, ?3, ?4)').bind(created,parsed.kind,JSON.stringify(parsed.fields),'new').run();
 await notify(env,{id:stored?.meta?.last_row_id??null,created_at:created,kind:parsed.kind,fields:parsed.fields});
 return requestReply(204,origin);
}

export default {
 async fetch(req,env){
  const origin=req.headers.get('Origin')||'';const url=new URL(req.url);
  if(url.pathname==='/list-view')return listView(req,env,origin);
  if(url.pathname==='/request')return requestForm(req,env,origin);
  return reply(404,origin);
 }
};
