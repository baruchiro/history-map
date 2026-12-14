import {fetchShare} from './share-overlay.mjs';
import contract from './preview-contract.cjs';
import codec from './view-state.js';
import policy from './analytics.js';
import eventTime from './event-time.js';
import {makeCatalogLoader,RENDER_CATALOG,RUNTIME_VERSION} from './runtime-catalog.mjs';
const LEGACY_IMAGE_VERSIONS=['4816c376-p1','d9805944-p1'];
const acceptsImageVersion=value=>LEGACY_IMAGE_VERSIONS.includes(value)||RUNTIME_VERSION.test(value);
const getCatalog=makeCatalogLoader();
let genericPng;
let renderActive=false,lastStart=0;
const previewFetch=async(req,env)=>{
 const url=new URL(req.url);
 if(url.pathname===RENDER_CATALOG){
  const version=url.searchParams.get('cv');
  if(req.method!=='GET'||!RUNTIME_VERSION.test(version)||url.search!==`?cv=${version}`)return new Response(null,{status:404});
  const snapshot=await getCatalog();
  if(snapshot?.version!==version)return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  return new Response(snapshot.bytes,{headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(url.pathname!== '/s' && url.pathname!=='/card.png')return new Response('Not found',{status:404});
 const plain=(status)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
 if(!['GET','HEAD'].includes(req.method))return plain(405);
 if(req.url.length>2000)return plain(414);
 const cv=url.searchParams.getAll('cv');
 const badImage=url.pathname==='/card.png'&&(cv.length!==1||!acceptsImageVersion(cv[0]));
 const snapshot=badImage?null:await getCatalog();
 if(!snapshot&&url.pathname==='/s')return plain(503);
 // Only used for invalid state or unavailable images. Small, fixed asset.
 if(!genericPng){const fallback=await env.ASSETS.fetch(new URL('/fallback.png',url));if(!fallback.ok)return plain(503);genericPng=await fallback.arrayBuffer();}
 if(!snapshot)return new Response(req.method==='HEAD'?null:genericPng,{headers:{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 const {version,catalog}=snapshot;
 const raster=async state=>{
  const imgKey=new Request(new URL('/card.png?cv='+version+'&'+contract.compact(state.hash),url));
  const cache=globalThis.caches?.default;
  if(cache){const got=await cache.match(imgKey);if(got)return got.arrayBuffer();}
  // Isolate throttle is advisory. Hard no-spend guarantee is the verified
  // Workers Free plan, backed by Cloudflare's quota. No persistent storage provisioned.
  const now=Date.now();
  if(renderActive||now-lastStart<10500)return null;
  renderActive=true;lastStart=now;
  try{
   const target=new URL('/render.html',url);target.searchParams.set('state',state.hash.slice(1));target.searchParams.set('cv',version);
   const result=await env.BROWSER.quickAction('screenshot',{
    url:target.href,viewport:{width:1200,height:630},
    screenshotOptions:{type:'png',fullPage:false},
    waitForSelector:{selector:`body[data-preview="ready"][data-catalog="${version}"]`,timeout:6000},
   });
   if(!result.ok||!/image\/png/i.test(result.headers.get('content-type')||''))return null;
   const bytes=await result.arrayBuffer();
   const header=new DataView(bytes);if(bytes.byteLength<32||bytes.byteLength>2_000_000||header.getUint32(0)!==0x89504e47||header.getUint32(16)!==1200||header.getUint32(20)!==630)return null;
   if(cache)try{await cache.put(imgKey,new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'public,max-age=86400'}}));}catch{}
   return bytes;
  }finally{renderActive=false;}
 };
 return contract.makePreview({origin:url.origin,catalogVersion:version,legacyImageVersions:LEGACY_IMAGE_VERSIONS,acceptImageVersion:acceptsImageVersion,imageMaxAge:90,codec,catalog,policy,eventTime,raster,genericPng})(req);
};
export default {fetch(req,env){
 const url=new URL(req.url);
 if(url.origin==='https://history.baruchiro.com'){
  // The only attached route will be /share/*. Relative browser scripts and
  // the fallback image still come from GitHub Pages on this same hostname.
  return fetchShare(req,fetch,target=>previewFetch(new Request(target),env));
 }
 return previewFetch(req,env);
}};
