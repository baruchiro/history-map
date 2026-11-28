/* Framed map loads only for an allowlisted parent origin. A top-level visit is unchanged. */
(function(root){
'use strict';
function isFramed(env){
 try{return env.top!==env.self;}catch{return true;}
}
function parentOrigin(env){
 try{
  const list=env.location&&env.location.ancestorOrigins;
  if(list&&typeof list.length==='number'&&list.length>0){
   const first=String(list[0]||'');
   if(first)return first;
  }
 }catch{}
 try{
  const ref=env.document&&env.document.referrer;
  if(ref)return new URL(ref).origin;
 }catch{}
 return '';
}
function decide(env,allowlist){
 if(!isFramed(env))return {framed:false,allowed:true,origin:''};
 const origin=parentOrigin(env);
 const origins=allowlist&&Array.isArray(allowlist.origins)?allowlist.origins:[];
 return {framed:true,allowed:origin!==''&&origins.indexOf(origin)!==-1,origin};
}
const api={isFramed,parentOrigin,decide};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HistoryEmbedGate=api;
})(typeof globalThis!=='undefined'?globalThis:this);
