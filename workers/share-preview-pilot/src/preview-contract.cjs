'use strict';
const {publicShareState}=require('./public-share-state.cjs');
const {trackedMapUrl}=require('./attribution.cjs');
const site='https://history.baruchiro.com';
const BRAND='העולם על המפה';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const IMG='image/png';
const keys={y:'y',m:'m',l:'lists',b:'borders',a:'map',e:'event',t:'territory'};
function compact(hash){
 const src=new URLSearchParams(hash.slice(1)), out=new URLSearchParams();
 for(const [to,from] of Object.entries(keys))if(src.has(from))out.set(to,src.get(from));
 return out.toString();
}
function expand(raw){
 const src=new URLSearchParams(raw), out=new URLSearchParams({v:'1',mode:'range'});
 for(const [field,value] of src){
  if(!Object.hasOwn(keys,field)||src.getAll(field).length!==1)return '';
  out.set(keys[field],value);
 }
 return '#'+out.toString();
}
function metadata(state,eventTime){
 const fmt=year=>year<0?Math.abs(year)+' לפנה״ס':String(year);
 const date=state.month?eventTime.monthName(state.month)+' '+fmt(state.year):fmt(state.year);
 const clipped=state.titles.slice(0,5), more=state.titles.length-clipped.length;
 return {title:[state.eventTitle,date].filter(Boolean).join(' · ')||BRAND,desc:clipped.length?clipped.join(' · ')+(more?' · ועוד '+more+' רשימות':''):'לא נבחרו רשימות'};
}
function makePreview({origin,catalogVersion,legacyImageVersions=[],acceptImageVersion=()=>false,imageMaxAge=86400,codec,catalog,policy,eventTime,raster,genericPng}){
 if(typeof catalogVersion!=='string'||!/^[-a-z0-9]{1,48}$/.test(catalogVersion))throw Error('expected catalog build key');
 const read=url=>{
  const copy=new URLSearchParams(url.search), queryBuild=copy.getAll('cv');copy.delete('cv');
  // Are provenance parameters valid? The existing attribution code decides;
  // they never become the image key or Open Graph strings.
  for(const key of ['ref','utm_source','utm_medium','utm_campaign','utm_content'])copy.delete(key);
  if(url.pathname==='/card.png'&&(queryBuild.length!==1||(![catalogVersion,...legacyImageVersions].includes(queryBuild[0])&&!acceptImageVersion(queryBuild[0]))))return null;
  if(url.pathname==='/s'&&queryBuild.length)return null;
  return publicShareState(expand(copy.toString()),catalog,codec);
 };
 const keyFor=state=>'cv='+catalogVersion+'&'+compact(state.hash);
 const plain=(msg,status)=>new Response(msg,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 const img=(bytes,generated)=>new Response(bytes,{headers:{'Content-Type':IMG,'Cache-Control':generated?`public, max-age=${imageMaxAge}`:'no-store','X-Content-Type-Options':'nosniff'}});
 return async req=>{
  const url=new URL(req.url);
  if(url.origin!==origin||!['/s','/card.png'].includes(url.pathname))return plain('Not found',404);
  if(!['GET','HEAD'].includes(req.method))return plain('Method not allowed',405);
  if(req.url.length>2000)return plain('Share link is too long',414);
  const state=read(url);
  if(!state)return url.pathname==='/card.png'?img(genericPng,false):plain('This preview is unavailable. Open the original map link.',400);
  const qs=keyFor(state), self=origin+'/s?'+compact(state.hash), picture=origin+'/card.png?'+qs;
  if(url.pathname==='/card.png'){
   const exact=url.searchParams.get('cv')===catalogVersion;
   if(req.method==='HEAD')return img(null,false);
   try{const out=await raster(state);if(out)return img(out,exact);}catch{}return img(genericPng,false);
  }
  const m=metadata(state,eventTime),click=trackedMapUrl(site,state.hash,req.url,policy);
  const lines=[['og:type','website'],['og:title',m.title],['og:description',m.desc],['og:image',picture],['og:image:type',IMG],['og:image:width','1200'],['og:image:height','630'],['og:site_name',BRAND],['og:url',self],['og:locale','he_IL']];
  const meta=lines.map(([a,b])=>`<meta property="${a}" content="${esc(b)}">`).join('');
  // Normal browser follows the same explicit link after DOM parsing. No eval,
  // no dynamic inline script and no server redirect to discard OG tags.
  const body=`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">${meta}<title>${esc(m.title)}</title></head><body><h1>${esc(m.title)}</h1><p>${esc(m.desc)}</p><p><a id="open-map" href="${esc(click)}">פתיחת המפה</a></p><p><a href="https://www.baruchiro.com/">המפה של ברוך</a></p><p>קווי חוף: Natural Earth. <a href="https://github.com/baruchiro/history-map/blob/master/docs/borders.md">גבולות מקורבים מאת Cliopatria / Seshat, CC BY 4.0</a>.</p></body></html>`;
  return new Response(req.method==='HEAD'?null:body,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
 };
}
module.exports={makePreview,compact,expand,metadata};
