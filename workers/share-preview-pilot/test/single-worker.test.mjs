import test from 'node:test';
import a from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import app from '../src/index.mjs';
const files=new URL('../assets/',import.meta.url);
const currentCatalog=fs.readFileSync(process.env.SHARE_PREVIEW_PUBLIC_CATALOG||new URL('../../../docs/site/catalog.json',import.meta.url));
const assets=new Map(['site/catalog.json','fallback.png'].map(key=>['/'+key,fs.readFileSync(new URL(key,files))]));
const env={ASSETS:{fetch:async u=>new Response(assets.get(u.pathname)||null,{status:assets.has(u.pathname)?200:404})},BROWSER:{quickAction:async()=>{throw Error('unavailable')}}};
const old='https://history-map-share-pilot-dec13.baruchiro.workers.dev';
const map='https://history.baruchiro.com';
const landing=fs.readFileSync(new URL('../../../docs/share/index.html',import.meta.url),'utf8');
const params='y=-588&l=tenth-tevet-five-events&b=1&a=400,79,90,104&e=custom-b27fd6bf152f5e7464da';
const get=(url)=>app.fetch(new Request(url),env);
test('the bundled catalog matches Pages and the image cache key derives from its bytes',()=>{
 a.deepEqual(assets.get('/site/catalog.json'),currentCatalog,'run python3 scripts/sync_share_preview_catalog.py');
 const version=createHash('sha256').update(currentCatalog).digest('hex').slice(0,8)+'-p1';
 a.match(fs.readFileSync(new URL('../src/index.mjs',import.meta.url),'utf8'),new RegExp(`const VERSION='${version}';`));
});
test('the same deployed script can serve canonical metadata and existing renderer URLs with no cross-Worker request',async()=>{
 const prior=globalThis.fetch; const calls=[];
 globalThis.fetch=async req=>{
  const url=new URL(req.url);calls.push(url.pathname);a.equal(url.origin,map);
  if(url.pathname==='/share/')return new Response(landing,{headers:{'content-type':'text/html'}});
  if(url.pathname==='/share/open.js')return new Response('asset');
  throw Error('unexpected external fetch');
 };
 try{
  const legacy=await get(old+'/s?'+params), oldHtml=await legacy.text();
  a.equal(legacy.status,200);a(oldHtml.includes('תחילת המצור על ירושלים'));a(oldHtml.includes('id="open-map"'));
  const picture=oldHtml.match(/property="og:image" content="([^"<>]+)"/)[1].replaceAll('&amp;','&');
  const rich=await get(map+'/share/?v=1&'+params), richHtml=await rich.text();
  a.equal(rich.status,200);a(richHtml.includes('תחילת המצור על ירושלים'));a(richHtml.includes(picture.replaceAll('&','&amp;')));
  a(richHtml.includes('src="open.js?v=1"'));a.deepEqual(calls,['/share/']);
  const fresh=await get(map+'/share/?v=1&'+params.replace('tenth-tevet-five-events','list-not-in-pilot'));
  a.equal(await fresh.text(),landing);
  a.equal(await (await get(map+'/share/open.js')).text(),'asset');
  const image=await get(picture);a.equal(image.headers.get('cache-control'),'no-store');
  a.deepEqual(Buffer.from(await image.arrayBuffer()),assets.get('/fallback.png'));
  a.deepEqual(calls,['/share/','/share/','/share/open.js']);
 }finally{globalThis.fetch=prior;}
});
test('the first-print list has its own canonical preview, and old image URLs still render',async()=>{
 const {default:isolated}=await import('../src/index.mjs?legacy-image-regression');
 const prior=globalThis.fetch;
 globalThis.fetch=async()=>new Response(landing,{headers:{'content-type':'text/html'}});
 const png=new Uint8Array(33), header=new DataView(png.buffer);
 header.setUint32(0,0x89504e47); header.setUint32(16,1200); header.setUint32(20,630);
 const mock={...env,BROWSER:{quickAction:async()=>new Response(png,{headers:{'content-type':'image/png'}})}};
 try{
  const state='y=1599&l=mussar-thought-books-first-print&b=1&a=336,60,114,64';
  const r=await isolated.fetch(new Request(map+'/share/?v=1&'+state),mock), html=await r.text();
  a.match(html,/og:title" content="1599"/); a.match(html,/ספרי מוסר ומחשבה/); a.ok(html.includes('/card.png?cv='+createHash('sha256').update(currentCatalog).digest('hex').slice(0,8)+'-p1'));
  const cacheKeys=[];
  const priorCaches=globalThis.caches;
  globalThis.caches={default:{match:async key=>{cacheKeys.push(key.url);return new Response(png);}}};
  try{
   for(const revision of ['d9805944-p1','4816c376-p1','32d1559a-p1']){
    const oldImg=await isolated.fetch(new Request(old+'/card.png?cv='+revision+'&'+params),mock);
    a.equal(oldImg.headers.get('Cache-Control'),'public, max-age=86400');
    a.deepEqual(new Uint8Array(await oldImg.arrayBuffer()),png);
   }
   a.equal(new Set(cacheKeys).size,1);
   a.equal(new URL(cacheKeys[0]).searchParams.get('cv'),createHash('sha256').update(currentCatalog).digest('hex').slice(0,8)+'-p1');
   for(const rejected of ['other','4816c376-p2','4816c376-p1&cv=4816c376-p1']){
    const img=await isolated.fetch(new Request(old+'/card.png?cv='+rejected+'&'+params),mock);
    a.equal(img.headers.get('cache-control'),'no-store');
   }
   a.equal(cacheKeys.length,3,'bad revisions must not get to the renderer/cache');
  }finally{globalThis.caches=priorCaches;}
 }finally{globalThis.fetch=prior;}
});
