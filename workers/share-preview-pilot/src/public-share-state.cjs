'use strict';
// Server- and browser-usable trust gate for public social preview metadata.
// Accepts state only, not a URL or search/campaign data. No network/storage.
const stateFields=new Set(['v','y','m','a','b','lists','mode','borders','map','event','territory']);
const slug=/^[a-z0-9][a-z0-9-]{0,79}$/;
function publicShareState(raw,catalog,codec){
 if(typeof raw!=='string'||raw.length>20_000||catalog?.schemaVersion!==1||!Array.isArray(catalog.lists))return null;
 const p=new URLSearchParams(raw.replace(/^[#?]/,''));
 for(const [field] of p)if(!stateFields.has(field)||p.getAll(field).length!==1)return null;
 if(p.get('v')!=='1'||!['0','1'].includes(p.get('borders'))||!['range','all'].includes(p.get('mode'))||!p.has('lists'))return null;
 const byKey=new Map(catalog.lists.map(l=>[l.key,l]));
 const keys=p.get('lists')?p.get('lists').split(','):[];
 if(new Set(keys).size!==keys.length||keys.some(k=>!slug.test(k)||!byKey.has(k)))return null;
 // Redundant legacy keys are derived from ordered selection, never trusted.
 for(const [i,field] of ['a','b'].entries())if(p.has(field)&&p.get(field)!==(keys[i]||''))return null;
 const s=codec.decode(raw,[...byKey.keys()]);
 if(!s.year||!s.map||!Array.isArray(s.lists)||s.lists.length!==keys.length||p.has('m')&&!s.month||p.has('event')&&!s.event||p.has('territory')&&s.territory===undefined)return null;
 const lists=keys.map(k=>byKey.get(k));
 const event=s.event?lists.flatMap(l=>l.library.items).find(i=>i.id===s.event):null;
 if(s.event&&!event)return null;
 // A numeric territory id is not sufficient to prove membership in the
 // selected year's public geography. The screenshot target validates membership.
 if(s.territory!==undefined && !s.borders)return null;
 const hash=codec.encode({...s,a:keys[0]||'',b:keys[1]||'',search:''});
 return {hash, titles:lists.map(l=>l.title),year:s.year,month:s.month??null,eventTitle:event?.title??null};
}
module.exports={publicShareState};
