import test from 'node:test';
import a from 'node:assert/strict';
import fs from 'node:fs';
import app from '../src/index.mjs';
const files=new URL('../assets/',import.meta.url);
const assets=new Map(['site/catalog.json','fallback.png'].map(key=>['/'+key,fs.readFileSync(new URL(key,files))]));
const env={ASSETS:{fetch:async u=>new Response(assets.get(u.pathname)||null,{status:assets.has(u.pathname)?200:404})},BROWSER:{quickAction:async()=>{throw Error('unavailable')}}};
const old='https://history-map-share-pilot-dec13.baruchiro.workers.dev';
const map='https://history.baruchiro.com';
const landing=fs.readFileSync(new URL('../../../docs/share/index.html',import.meta.url),'utf8');
const params='y=-588&l=tenth-tevet-five-events&b=1&a=400,79,90,104&e=custom-b27fd6bf152f5e7464da';
const get=(url)=>app.fetch(new Request(url),env);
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
