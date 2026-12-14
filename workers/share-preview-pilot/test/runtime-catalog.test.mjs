import test from 'node:test';
import a from 'node:assert/strict';
import fs from 'node:fs';
import {CATALOG_URL,makeCatalogLoader} from '../src/runtime-catalog.mjs';
const bytes=fs.readFileSync(new URL('../../../docs/site/catalog.json',import.meta.url));
const json=(value=bytes,etag='"published"')=>new Response(value,{headers:{'Content-Type':'application/json','ETag':etag}});

test('conditional Pages refresh keeps last good on bad data, then fails closed after the outage window',async()=>{
 let now=0,calls=0;
 const newer=JSON.parse(bytes);newer.lists[0].title+=' (updated)';
 const duplicate=JSON.parse(bytes);duplicate.lists.push(duplicate.lists[0]);
 const malformed=JSON.parse(bytes);malformed.lists[0].library.items[0].lat=91;
 const replies=[()=>json(),()=>new Response(null,{status:304}),()=>Response.redirect('https://elsewhere.invalid/'),()=>json(JSON.stringify(duplicate)),()=>json(JSON.stringify(malformed)),()=>json(new Uint8Array(1_048_577)),()=>json(JSON.stringify(newer),'"new"')];
 const load=makeCatalogLoader({clock:()=>now,fetcher:async(url,options)=>{
  a.equal(url,CATALOG_URL);a.equal(options.redirect,'manual');a.equal(options.credentials,'omit');
  a.deepEqual(options.headers,calls===0?{Accept:'application/json'}:{Accept:'application/json','If-None-Match':calls<7?'"published"':'"new"'});
  return (replies[calls++]||(()=>new Response(null,{status:503})))();
 }});
 const first=await load();a.ok(first);a.equal(first.catalog.schemaVersion,1);
 now=20_000; a.equal(await load(),first);a.equal(calls,1);
 now=90_000;const revalidated=await load();a.equal(revalidated.checked,now);a.equal(revalidated.version,first.version);
 now+=90_000;
 for(let i=0;i<4;i++,now+=15_000)a.equal(await load(),revalidated);
 const updated=await load();a.equal(updated.catalog.lists[0].title,newer.lists[0].title);a.notEqual(updated.version,first.version);
 now+=30*60_000; a.equal(await load(),null);
});

test('a concurrent cold request can fail open without waiting on another request’s fetch',async()=>{
 let release;
 const deferred=new Promise(resolve=>{release=resolve;});
 const load=makeCatalogLoader({fetcher:()=>deferred});
 const first=load();a.equal(await load(),null);release(json());a.ok(await first);a.ok(await load());
});
