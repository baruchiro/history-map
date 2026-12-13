/* A shared view is self-contained. Rendering a preview never creates or changes its URL. */
(function(root){
'use strict';
const site='https://history.baruchiro.com';
const fields=[['y','y'],['m','m'],['l','lists'],['b','borders'],['a','map'],['e','event'],['t','territory']];
const required=['v','y','l','b','a'];
const slug=/^[a-z0-9][a-z0-9-]{0,79}$/;
const viewFields=new Set(['v',...fields.map(([,key])=>key),'a','b','mode','q']);
const shareFields=new Set(['v',...fields.map(([key])=>key)]);
const trackingFields=['ref','utm_source','utm_medium','utm_campaign','utm_content','analytics'];
function unique(p,allowed){const seen=new Set();for(const key of p.keys()){if(seen.has(key)||!allowed.has(key))return false;seen.add(key);}return true;}
function keys(value){const list=value?value.split(','):[];return list.every(key=>slug.test(key))&&new Set(list).size===list.length?list:null;}
function sharedMap(hash,codec){
 const p=new URLSearchParams(hash.replace(/^#/,''));
 if(!unique(p,viewFields)||p.get('v')!=='1'||!['range','all'].includes(p.get('mode')))return null;
 // Legacy list pairs predate the explicit list selection.
 const raw=p.has('lists')?p.get('lists'):[...new Set([p.get('a'),p.get('b')].filter(Boolean))].join(',');
 const list=keys(raw);if(!list)return null;
 if(!p.has('lists'))p.set('lists',raw);
 const state=codec.decode('#'+p,list), has=(param,prop)=>!p.has(param)||state[prop]!==undefined;
 if(state.year===undefined||state.map===undefined||state.borders===undefined||!has('m','month')||!has('event','event')||!has('territory','territory'))return null;
 return {state,list,searchOmitted:Boolean(p.get('q'))};
}
function canonicalShare(hash,codec){
 const view=sharedMap(hash,codec);if(!view)return null;
 const {state,list,searchOmitted}=view;
 // The live map uses the nearby-year mode even for old mode=all URLs.
 const normalized=new URLSearchParams(codec.encode({...state,a:list[0]||'',b:list[1]||'',range:true,search:''}).slice(1));
 const out=new URLSearchParams({v:'1'});
 for(const [to,from] of fields)if(normalized.has(from))out.set(to,normalized.get(from));
 return {url:site+'/share/?'+out.toString().replace(/%2C/g,','),searchOmitted};
}
function mapFromShare(url,codec){
 const incoming=new URL(url), path=incoming.pathname;
 // Keep both the production and local/project Pages forms testable; never use a caller-controlled destination.
 if(!['/share/','/share','/history-map/share/','/history-map/share'].includes(path))return null;
 const src=new URLSearchParams(incoming.search);
 const tracking=new URLSearchParams();
 for(const key of trackingFields){
  const values=src.getAll(key);src.delete(key);
  // The existing analytics allowlist is still the authority for publication IDs.
  if(values.length===1&&(key==='analytics'?values[0]==='off':/^[a-z0-9][a-z0-9-]{0,80}$/.test(values[0])))tracking.set(key,values[0]);
 }
 if(!unique(src,shareFields)||src.get('v')!=='1'||!required.every(key=>src.has(key)))return null;
 const list=keys(src.get('l'));if(!list)return null;
 const p=new URLSearchParams({v:'1',a:list[0]||'',b:list[1]||'',mode:'range'});
 for(const [from,to] of fields)if(src.has(from))p.set(to,src.get(from));
 const view=sharedMap('#'+p,codec);if(!view)return null;
 const hash=codec.encode({...view.state,a:list[0]||'',b:list[1]||'',range:true});
 return (path.startsWith('/history-map/')?'/history-map/':'/')+(tracking.size?'?'+tracking:'')+hash;
}
const api={canonicalShare,mapFromShare};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HistoryShareLink=api;
})(typeof globalThis!=='undefined'?globalThis:this);
