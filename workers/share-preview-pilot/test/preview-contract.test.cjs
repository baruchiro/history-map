const test=require('node:test'),a=require('node:assert/strict');
const {compact,makePreview}=require('../src/preview-contract.cjs');
const root='../src/';
const catalog=require('../assets/site/catalog.json'), codec=require(root+'view-state.js'), policy=require(root+'analytics.js'),eventTime=require(root+'event-time.js');
const origin='https://preview.example.test',catalogVersion='current',genericPng=new Uint8Array([0,1,0]);
const views=[
 {year:-165,map:[383,82,94,68],lists:['hellenistic-powers','judea-and-the-hasmoneans','maccabean-revolt-hanukkah'],event:'custom-fcc3124a731bbc7ea35f',borders:false,expected:'קרב אמאוס · 165 לפנה״ס'},
 {year:1957,map:[330,25,300,155],lists:['space-age-1957-1977','african-independence-1956-1977'],event:'custom-a6bef4cea60d273fc871',borders:true,expected:'ספוטניק 1 משוגר למסלול · 1957'},
 {year:1933,month:3,map:[330,42,110,66],lists:['nazi-seizure-of-power-1933-by-month'],event:'custom-2fa9065c9ab84ce9cd0b',borders:false,expected:'חוק ההסמכה · מרץ 1933'},
 {year:1750,map:[0,0,720,360],lists:[],borders:false,expected:'1750'},
];
const state=v=>codec.encode({...v,range:true,a:v.lists[0]||'',b:v.lists[1]||''});
const req=(url,method='GET')=>new Request(url.startsWith('/')?origin+url:url,{method});
const route=raster=>makePreview({origin,catalogVersion,codec,catalog,policy,eventTime,raster,genericPng});
const decodeMarkup=x=>x.replaceAll('&amp;','&');
const parse=(re,html)=>decodeMarkup(html.match(re)[1]);
const getMeta=(prop,html)=>parse(new RegExp(`property="${prop}" content="([^"]*)"`),html);
test('separate valid views have distinct crawler metadata, image keys and exact browser destinations',async()=>{
 const seen=new Set();let rendered;
 const app=route(async st=>{rendered=st;return Buffer.from(st.hash)});
 for(const v of views){const h=state(v),q=compact(h);const r=await app(req('/s?'+q));a.equal(r.status,200);
  const html=await r.text();a.equal(getMeta('og:title',html),v.expected);const image=getMeta('og:image',html);a(!seen.has(image));seen.add(image);
  a.equal(new URL(parse(/id="open-map" href="([^"]+)"/,html)).hash,h);
  const png=await app(req(image));a.equal(png.headers.get('Content-Type'),'image/png');a.equal(rendered.hash,h);a.equal(await png.text(),h);
 }
});
test('image keys ignore tracking and carry current catalog revision, while the open link keeps allowlisted attribution only',async()=>{
 const q=compact(state(views[0])); const call=route(async st=>Buffer.from(st.hash));
 const r=await call(req('/s?'+q+'&utm_source=whatsapp&utm_medium=status&utm_campaign=history-map-first-look-202611&utm_content=wa-status-01&ref=map-partner'));
 const html=await r.text(), image=getMeta('og:image',html), click=new URL(parse(/id="open-map" href="([^"]+)"/,html));
 a.equal(new URL(image).searchParams.get('cv'),'current');a(!image.includes('utm_')&&!image.includes('ref='));
 a.equal(click.searchParams.get('utm_source'),'whatsapp');a.equal(click.searchParams.get('ref'),'map-partner');
 const stale=await call(req(image.replace('cv=current','cv=old')));a.deepEqual(new Uint8Array(await stale.arrayBuffer()),genericPng);a.equal(stale.headers.get('Cache-Control'),'no-store');
});
test('rejects unknown/private lists and raw text before image rendering, never caches unavailable art',async()=>{
 const q=compact(state(views[0])); const call=route(async()=>{throw Error('quota')});
 for(const s of [q+'&q=not-public',q+'&y=1800',q+'&xff=free-text',q.replace('hellenistic-powers','private-library'),q.replace('custom-fcc3124a731bbc7ea35f','custom-private')]){
  const r=await call(req('/s?'+s));a.equal(r.status,400);a(!((await r.text()).includes('private')));
 }
 const r=await call(req('/card.png?cv=current&'+q));a.equal(r.status,200);a.equal(r.headers.get('Cache-Control'),'no-store');a.deepEqual(new Uint8Array(await r.arrayBuffer()),genericPng);
});
