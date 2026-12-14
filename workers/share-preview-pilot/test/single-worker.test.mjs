import test from 'node:test';
import a from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import app from '../src/index.mjs';
const files=new URL('../assets/',import.meta.url);
const currentCatalog=fs.readFileSync(new URL('../../../docs/site/catalog.json',import.meta.url));
const assets=new Map(['site/catalog.json','fallback.png'].map(key=>['/'+key,fs.readFileSync(new URL(key,files))]));
const env={ASSETS:{fetch:async u=>new Response(assets.get(u.pathname)||null,{status:assets.has(u.pathname)?200:404})},BROWSER:{quickAction:async()=>{throw Error('unavailable')}}};
const old='https://history-map-share-pilot-dec13.baruchiro.workers.dev';
const map='https://history.baruchiro.com';
const landing=fs.readFileSync(new URL('../../../docs/share/index.html',import.meta.url),'utf8');
const params='y=-588&l=tenth-tevet-five-events&b=1&a=400,79,90,104&e=custom-b27fd6bf152f5e7464da';
const get=(url)=>app.fetch(new Request(url),env);
const json=bytes=>new Response(bytes,{headers:{'Content-Type':'application/json'}});
const version=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,32)+'-p2';
test('the same deployed script can serve canonical metadata and existing renderer URLs with no cross-Worker request',async()=>{
 const prior=globalThis.fetch; const calls=[];
 globalThis.fetch=async req=>{
  const url=new URL(req.url??req);calls.push(url.pathname);a.equal(url.origin,map);
  if(url.pathname==='/site/catalog.json')return json(currentCatalog);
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
  a(richHtml.includes('src="open.js?v=1"'));a.deepEqual(calls,['/site/catalog.json','/share/']);
  const fresh=await get(map+'/share/?v=1&'+params.replace('tenth-tevet-five-events','list-not-in-pilot'));
  a.equal(await fresh.text(),landing);
  a.equal(await (await get(map+'/share/open.js')).text(),'asset');
  const image=await get(picture);a.equal(image.headers.get('cache-control'),'no-store');
  a.deepEqual(Buffer.from(await image.arrayBuffer()),assets.get('/fallback.png'));
  a.deepEqual(calls,['/site/catalog.json','/share/','/share/','/share/open.js']);
 }finally{globalThis.fetch=prior;}
});
test('publication updates metadata, pins the renderer to the same bytes, and invalidates removed state even on old URLs',async()=>{
 const {default:isolated}=await import('../src/index.mjs?runtime-image-regression');
 const prior=globalThis.fetch, priorNow=Date.now, priorCaches=globalThis.caches;
 let now=1_000_000; Date.now=()=>now;
 const get=url=>isolated.fetch(new Request(url),mock);
 const list='mussar-thought-books-first-print', newList='test-published-list';
 const baseline=JSON.parse(currentCatalog), data=JSON.parse(currentCatalog);
 const latest=data.lists.find(l=>l.key===list);
 latest.key=newList; latest.title='Newly published list';
 const prefix='y=1599&b=1&a=336,60,114,64&l=';
 const published=Buffer.from(JSON.stringify(data)), revision=version(published);
 let served=Buffer.from(JSON.stringify(baseline)), imageRevision=version(served), screenshots=0;
 const cached=new Map(), cacheReads=[];
 globalThis.caches={default:{match:async request=>{
  cacheReads.push(new URL(request.url).searchParams.get('cv'));return cached.get(request.url)?.clone();
 },put:async(request,response)=>cached.set(request.url,response.clone())}};
 globalThis.fetch=async input=>new URL(input.url??input).pathname==='/site/catalog.json'?json(served):new Response(landing,{headers:{'content-type':'text/html'}});
 const png=new Uint8Array(33), header=new DataView(png.buffer);
 header.setUint32(0,0x89504e47); header.setUint32(16,1200); header.setUint32(20,630);
 const mock={...env,BROWSER:{quickAction:async(_,options)=>{
  screenshots++;
  a.equal(new URL(options.url).searchParams.get('cv'),imageRevision);
  a.equal(options.waitForSelector.selector,`body[data-preview="ready"][data-catalog="${imageRevision}"]`);
  const snapshot=await get(old+'/preview-catalog.json?cv='+imageRevision);
  a.equal(snapshot.status,200);a.deepEqual(Buffer.from(await snapshot.arrayBuffer()),served);
  return new Response(png,{headers:{'content-type':'image/png'}});
 }}};
 try{
  const route=map+'/share/?v=1&'+prefix;
  const initial=await (await get(route+list)).text();a.match(initial,/ספרי מוסר ומחשבה/);
  const oldImage=initial.match(/property="og:image" content="([^"<>]+)"/)[1].replaceAll('&amp;','&');
  a.equal(await (await get(route+newList)).text(),landing);
  const priorVersion=imageRevision;
  const stable=await get(old+'/card.png?cv='+priorVersion+'&'+params);a.equal(stable.headers.get('Cache-Control'),'public, max-age=90');
  served=published; imageRevision=revision; now+=91_000;
  const rich=await (await get(route+newList)).text();a.match(rich,/Newly published list/);a.ok(rich.includes('/card.png?cv='+revision));
  const image=await get(old+'/card.png?cv='+revision+'&'+prefix+newList);
  a.equal(image.headers.get('Cache-Control'),'public, max-age=90');
  a.deepEqual(new Uint8Array(await image.arrayBuffer()),png);
  const missing=await get(old+'/preview-catalog.json?cv='+version(Buffer.from(JSON.stringify(baseline))));a.equal(missing.status,404);
  a.equal(await (await get(route+list)).text(),landing);
  for(const url of [oldImage,old+'/card.png?cv=4816c376-p1&'+prefix+list]){
   const removed=await get(url);
   a.equal(removed.headers.get('Cache-Control'),'no-store');
   a.deepEqual(Buffer.from(await removed.arrayBuffer()),assets.get('/fallback.png'));
  }
  now+=11_000;
  const oldRuntimeValid=await get(old+'/card.png?cv='+priorVersion+'&'+params);
  a.equal(oldRuntimeValid.headers.get('Cache-Control'),'no-store');
  a.deepEqual(new Uint8Array(await oldRuntimeValid.arrayBuffer()),png);
  const oldValid=await get(old+'/card.png?cv=d9805944-p1&'+params);
  a.equal(oldValid.headers.get('Cache-Control'),'no-store');
  a.deepEqual(new Uint8Array(await oldValid.arrayBuffer()),png);a.equal(screenshots,3);
  a.deepEqual(cacheReads,[priorVersion,revision,revision,revision]);
 }finally{globalThis.fetch=prior;Date.now=priorNow;globalThis.caches=priorCaches;}
});
