/* Select the deployed public preview only when it can accept the complete view. */
(function(root){
'use strict';
const origin='https://history-map-share-pilot-dec13.baruchiro.workers.dev';
const fields={y:'y',m:'m',l:'lists',b:'borders',a:'map',e:'event',t:'territory'};
const allowed=new Set([...Object.values(fields),'v','a','b','mode','q']);
const site='https://history.baruchiro.com';
function shareLinks(href,index,viewState){
 const direct=new URL(href);direct.search='';
 const params=new URLSearchParams(direct.hash.slice(1));
 const search=params.get('q');
 // Free text stays out of new shared links, not merely out of preview metadata.
 params.delete('q');
 if(search!==null)direct.hash=params.toString();
 const safe={direct:direct.href,preview:null,searchOmitted:Boolean(search)};
 // A searched viewport is not the same view without its filter. Keep it direct.
 if(search||direct.origin!==site||direct.pathname!=='/'||params.get('v')!=='1'||params.get('mode')!=='range'||!index||!viewState)return safe;
 for(const field of params.keys())if(!allowed.has(field)||params.getAll(field).length!==1)return safe;
 const keys=params.get('lists')?.split(',').filter(Boolean);
 if(!keys||new Set(keys).size!==keys.length||keys.some(k=>!Object.hasOwn(index,k)))return safe;
 if(params.get('a')!==(keys[0]||'')||params.get('b')!==(keys[1]||''))return safe;
 const state=viewState.decode(direct.hash,Object.keys(index));
 if(!state.year||!state.map||state.borders===undefined||params.has('m')&&!state.month||params.has('territory')&&(!state.borders||state.territory===undefined))return safe;
 if(params.has('event')&&(!state.event||!keys.some(key=>index[key].includes(state.event))))return safe;
 const query=new URLSearchParams();
 for(const [target,source] of Object.entries(fields))if(params.has(source))query.set(target,params.get(source));
 const preview=origin+'/s?'+query.toString();
 return {...safe,preview:preview.length<=2000?preview:null};
}
const api={shareLinks};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HistorySharePreview=api;
})(typeof globalThis!=='undefined'?globalThis:this);
