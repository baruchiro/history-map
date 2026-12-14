// A Worker isolate keeps plain data only. Requests never await another
// request's I/O, and a disconnected refresh cannot lock the isolate forever.
export const CATALOG_URL='https://history.baruchiro.com/site/catalog.json';
export const RENDER_CATALOG='/preview-catalog.json';
export const RUNTIME_VERSION=/^[a-f0-9]{32}-p2$/;
const LIMIT=1024*1024, FRESH=90_000, RETRY=15_000, LAST_GOOD=30*60_000, DEADLINE=900;
const slug=/^[a-z0-9][a-z0-9-]{0,79}$/, eventId=/^custom-[a-f0-9]{20}$/;
const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max;
const year=y=>Number.isInteger(y)&&y!==0&&y>=-5000&&y<=2100;
const coord=(value,max)=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=max;

// Check the version and fields used to select and render a public view. Full
// provenance and source-file checks still belong to the publishing pipeline.
const valid=catalog=>{
 if(catalog?.schemaVersion!==1||!Array.isArray(catalog.lists)||!catalog.lists.length||catalog.lists.length>200)return false;
 const keys=new Set();
 for(const list of catalog.lists){
  if(typeof list?.key!=='string'||!slug.test(list.key)||keys.has(list.key)||!text(list.title,160)||!['historical','tradition','fiction'].includes(list.kind))return false;
  keys.add(list.key);
  const events=list.library?.items;
  if(!Array.isArray(events)||!events.length||events.length>80)return false;
  const ids=new Set();
  for(const item of events){
   if(typeof item?.id!=='string'||!eventId.test(item.id)||ids.has(item.id)||!text(item.title,240)||!text(item.place,240)||!text(item.date,160)||!text(item.publisher,240)||typeof item.text!=='string'||item.text.length>2400||!text(item.source,4000)||!year(item.year)||!coord(item.lat,90)||!coord(item.lon,180))return false;
   if(item.month!==undefined&&(!Number.isInteger(item.month)||item.month<1||item.month>12||item.year<1))return false;
   if(item.endYear!==undefined&&(!year(item.endYear)||item.endYear<=item.year))return false;
   ids.add(item.id);
  }
 }
 return true;
};

const read=async response=>{
 if(!response.body||Number(response.headers.get('Content-Length'))>LIMIT){
  response.body?.cancel().catch(()=>{});throw Error('catalog exceeds size limit');
 }
 const reader=response.body.getReader(), chunks=[];
 let size=0;
 try{
  while(true){
   const {value,done}=await reader.read();if(done)break;
   size+=value.byteLength;if(size>LIMIT){reader.cancel().catch(()=>{});throw Error('catalog exceeds size limit');}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);
 let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return bytes;
};

export const catalogVersion=async bytes=>{
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return Array.from(digest.subarray(0,16),x=>x.toString(16).padStart(2,'0')).join('')+'-p2';
};

export const makeCatalogLoader=({fetcher=(...args)=>fetch(...args),clock=()=>Date.now()}={})=>{
 let current=null, next=0, refreshUntil=0, serial=0;
 return async()=>{
  const now=clock(), available=()=>current&&clock()-current.checked<LAST_GOOD?current:null;
  if(now<next||now<refreshUntil)return available();
  const turn=++serial;
  refreshUntil=now+DEADLINE;
  const headers={Accept:'application/json'}, prior=current;
  if(prior?.etag)headers['If-None-Match']=prior.etag;
  let candidate;
  try{
   const r=await fetcher(CATALOG_URL,{headers,redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(DEADLINE)});
   if(r.status===304&&prior?.etag){candidate={...prior};}
   else if(r.status===200&&/^application\/json(?:\s*;|$)/i.test(r.headers.get('Content-Type')||'')){
    const bytes=await read(r);
    const version=await catalogVersion(bytes);
    const etag=r.headers.get('ETag');
    const safeEtag=etag?.length<=200&&/^(W\/)?"[\x21\x23-\x7e]+"$/.test(etag)?etag:null;
    if(prior?.version===version){candidate={...prior,etag:safeEtag};}
    else{
     const catalog=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
     if(valid(catalog))candidate={bytes,catalog,version,etag:safeEtag};
    }
   }else{r.body?.cancel().catch(()=>{});}
  }catch{/* Keep the last validated copy within its outage window. */}
  if(turn===serial){
   refreshUntil=0;
   const checked=clock();
   if(candidate){current={...candidate,checked};next=checked+FRESH;}
   else{next=checked+RETRY;}
  }
  return available();
 };
};
