import {fetchShare} from './share-overlay.mjs';
import contract from './preview-contract.cjs';
import codec from './view-state.js';
import policy from './analytics.js';
import eventTime from './event-time.js';
const VERSION='4816c376-p1';
// All p1 catalog builds share the same image contract. Old URLs validate against
// today's public catalog and render/cache under today's key, not the caller's.
const isCompatibleImageVersion=version=>/^[0-9a-f]{8}-p1$/.test(version);
let catalog,genericPng;
let renderActive=false,lastStart=0;
async function legacyFetch(req,env){
 const url=new URL(req.url);
 if(url.pathname!== '/s' && url.pathname!=='/card.png')return new Response('Not found',{status:404});
 if(!catalog){const r=await env.ASSETS.fetch(new URL('/site/catalog.json',req.url));if(!r.ok)return new Response('Preview unavailable',{status:503});catalog=await r.json();}
 const raster=async state=>{
  const imgKey=new Request(new URL('/card.png?cv='+VERSION+'&'+contract.compact(state.hash),url));
  const cache=globalThis.caches?.default;
  if(cache){const got=await cache.match(imgKey);if(got)return got.arrayBuffer();}
  // Isolate throttle is advisory. Hard no-spend guarantee is the verified
  // Workers Free plan, backed by Cloudflare's quota. No persistent storage provisioned.
  const now=Date.now();
  if(renderActive||now-lastStart<10500)return null;
  renderActive=true;lastStart=now;
  try{
   const target=new URL('/render.html',url);target.searchParams.set('state',state.hash.slice(1));
   const result=await env.BROWSER.quickAction('screenshot',{
    url:target.href,viewport:{width:1200,height:630},
    screenshotOptions:{type:'png',fullPage:false},
    waitForSelector:{selector:'body[data-preview="ready"]',timeout:6000},
   });
   if(!result.ok||!/image\/png/i.test(result.headers.get('content-type')||''))return null;
   const bytes=await result.arrayBuffer();
   const header=new DataView(bytes);if(bytes.byteLength<32||bytes.byteLength>2_000_000||header.getUint32(0)!==0x89504e47||header.getUint32(16)!==1200||header.getUint32(20)!==630)return null;
   if(cache)try{await cache.put(imgKey,new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'public,max-age=86400'}}));}catch{}
   return bytes;
  }finally{renderActive=false;}
 };
 // Only used for validation errors and unavailable images. Small, fixed asset.
 if(!genericPng){const fallback=await env.ASSETS.fetch(new URL('/fallback.png',url));if(!fallback.ok)return new Response('Preview unavailable',{status:503});genericPng=await fallback.arrayBuffer();}
 return contract.makePreview({origin:url.origin,catalogVersion:VERSION,isCompatibleImageVersion,codec,catalog,policy,eventTime,raster,genericPng})(req);
}
export default {fetch(req,env){
 const url=new URL(req.url);
 if(url.origin==='https://history.baruchiro.com'){
  // The only attached route will be /share/*. Relative browser scripts and
  // the fallback image still come from GitHub Pages on this same hostname.
  return fetchShare(req,fetch,target=>legacyFetch(new Request(target),env));
 }
 return legacyFetch(req,env);
}};
