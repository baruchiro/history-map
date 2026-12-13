// Optional same-host metadata overlay. GitHub Pages remains the navigation source.
// The old Worker continues to own the rendered image and its Free quota.
import share from '../../../docs/share-link.js';
import codec from '../../../docs/view-state.js';
import legacy from './preview-contract.cjs';
const site='https://history.baruchiro.com';
const renderer='https://history-map-share-pilot-dec13.baruchiro.workers.dev';
const fields=['og:title','og:description','og:image'];
const escape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function val(raw){return raw.replace(/&(amp|quot|lt|gt|#39);/g,(_,k)=>({amp:'&',quot:'"',lt:'<',gt:'>','#39':"'"}[k]));}
function replacements(html){
 // Read only the three fixed properties of our own renderer. Never pass its HTML through.
 const result=new Map();
 for(const f of fields){
  const raw=html.match(new RegExp(`<meta property="${f}" content="([^"<>]*)">`))?.[1];
  if(!raw||raw.length>1800)return null;
  result.set(f,val(raw));
 }
 const image=new URL(result.get('og:image'));
 if(image.origin!==renderer||image.pathname!=='/card.png'||image.username||image.password)return null;
 return result;
}
export async function fetchShare(request,fetcher=fetch){
 const url=new URL(request.url);
 if(url.origin!==site||url.pathname!=='/share/'||request.method!=='GET')return fetcher(request);
 // A same-URL subrequest goes to the existing origin behind the Cloudflare Route.
 const forward=new Headers(request.headers);
 // Rich HTML must not inherit a 304 or range response for the generic HTML.
 for(const key of ['If-None-Match','If-Modified-Since','If-Range','Range'])forward.delete(key);
 const page=await fetcher(new Request(request,{headers:forward}));
 if(!page.ok||!page.headers.get('content-type')?.includes('text/html')||url.href.length>2000)return page;
 const local=share.mapFromShare(url,codec);if(!local)return page;
 const hash=new URL(local,site).hash;
 // No request header, visitor identifier, tracking or free text is sent to the renderer.
 try{
  const response=await fetcher(new URL('/s?'+legacy.compact(hash),renderer),{signal:AbortSignal.timeout(1500),redirect:'error'});
  if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))return page;
  const meta=replacements(await response.text());if(!meta)return page;
  const html=await page.clone().text();
  const canonical=share.canonicalShare(hash,codec)?.url;if(!canonical)return page;
  let amended=html;
  for(const [key,value] of meta){
   const pattern=new RegExp(`<meta property="${key}" content="[^"<>]*">`);
   if(!pattern.test(amended))return page;
   amended=amended.replace(pattern,()=>`<meta property="${key}" content="${escape(value)}">`);
  }
  if(!amended.includes('</head>'))return page;
  amended=amended.replace('</head>',()=>`  <meta property="og:url" content="${escape(canonical)}">\n</head>`);
  const headers=new Headers(page.headers);
  for(const k of ['Content-Length','Content-Encoding','ETag','Last-Modified','Content-MD5','Accept-Ranges','Expires','Age'])headers.delete(k);
  headers.set('Cache-Control','no-store');
  return new Response(amended,{status:page.status,headers});
 }catch{return page;}
}
export default {fetch:request=>fetchShare(request)};
