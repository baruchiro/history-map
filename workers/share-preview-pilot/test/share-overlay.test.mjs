import test from 'node:test';
import a from 'node:assert/strict';
import fs from 'node:fs';
import {fetchShare} from '../src/share-overlay.mjs';
const map='https://history.baruchiro.com';
const renderer='https://history-map-share-pilot-dec13.baruchiro.workers.dev';
const link=map+'/share/?v=1&y=-588&l=tenth-tevet-five-events&b=1&a=400,79,90,104&e=custom-b27fd6bf152f5e7464da';
const source=fs.readFileSync(new URL('../../../docs/share/index.html',import.meta.url),'utf8');
const doc=()=>new Response(source,{headers:{'Content-Type':'text/html','ETag':'"old"',Age:'8'}});
const html='<meta property="og:title" content="תחילת המצור · 588 לפנה״ס &amp; x"><meta property="og:description" content="עשרה בטבת"><meta property="og:image" content="'+renderer+'/card.png?first=1&amp;second=2"><script>not passed through</script>';
const reply=h=>new Response(h,{headers:{'Content-Type':'text/html; charset=utf-8'}});
test('state adds escaped server-rendered tags and exact canonical URL to the real static page',async()=>{
 let calls=0;
 const app=await fetchShare(new Request(link+'&ref=campaign&analytics=off'),async url=>{
  if(!calls++)return doc();
  a.equal(url.origin,renderer);a.equal(url.pathname,'/s');a.equal(url.searchParams.get('y'),'-588');
  a(!url.searchParams.has('ref')&&!url.searchParams.has('analytics'));
  return reply(html);
 });
 a.equal(app.headers.get('cache-control'),'no-store');a.equal(app.headers.get('etag'),null);
 const out=await app.text();a.equal(calls,2);
 a(out.includes('תחילת המצור · 588 לפנה״ס &amp; x'));a(out.includes('content="'+link.replaceAll('&','&amp;')+'"'));
 a(out.includes('src="open.js?v=1"'));a(!out.includes('not passed through'));a(out.includes('first=1&amp;second=2'));
});
test('unavailable renderer, wrong shape, or non-pinned view returns the exact fallback page',async()=>{
 for(const render of [()=>Promise.reject(Error('unavailable')),()=>new Response('new list',{status:400}),()=>reply(html.replace(renderer,'https://wrong.example')),()=>reply('incomplete')]){
  let i=0;const r=await fetchShare(new Request(link),async()=>i++?render():doc());a.equal(await r.text(),source);a.equal(r.headers.get('etag'),'"old"');
 }
});
test('unknown and static asset requests never contact the renderer',async()=>{
 for(const address of [link+'&v=2',link+'&q=TEXT',map+'/share/map.png',map+'/share/open.js',map+'/']){
  let calls=0;const r=await fetchShare(new Request(address),async()=>{calls++;return doc();});a.equal(await r.text(),source);a.equal(calls,1);
 }
});
test('conditional re-requests cannot receive an old static 304 in place of rich metadata',async()=>{
 let calls=0;
 const req=new Request(link,{headers:{'If-None-Match':'"old"','If-Modified-Since':'Sun, 13 Dec 2026 12:00:00 GMT','Range':'bytes=0-1000'}});
 const result=await fetchShare(req,async incoming=>{
  if(calls++)return reply(html);
  for(const key of ['if-none-match','if-modified-since','range'])a.equal(incoming.headers.has(key),false);
  return doc();
 });
 a.match(await result.text(),/תחילת המצור/);
});
