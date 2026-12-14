'use strict';
// First-party fixture excludes analytics, avoids external fonts and assets.
const historyAnalytics={record(){},listOpened(){},visit(){},excluded(){return true},excludeBrowser(){},includeBrowser(){},reason(){return 'preview';}};
const previewParams=new URLSearchParams(location.search);
const ownPreviewRequest=previewParams.get('state');
const expectedCatalog=previewParams.get('cv');
let loadedCatalog='';
const loadPreviewCatalog=async()=>{
 // Unversioned render.html is useful for local fixtures, but the Worker only
 // accepts screenshots that attest to a specific revision.
 if(!previewParams.has('cv'))return fetch('site/catalog.json').then(r=>{if(!r.ok)throw Error();return r.json();});
 if(!/^[a-f0-9]{32}-p2$/.test(expectedCatalog))throw Error('invalid catalog version');
 const response=await fetch('/preview-catalog.json?cv='+expectedCatalog,{credentials:'omit',redirect:'error'});
 if(!response.ok)throw Error('catalog version unavailable');
 const bytes=await response.arrayBuffer();
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 const version=Array.from(digest.subarray(0,16),x=>x.toString(16).padStart(2,'0')).join('')+'-p2';
 if(version!==expectedCatalog)throw Error('catalog version differs');
 const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 loadedCatalog=version;
 return result;
};
if(ownPreviewRequest)history.replaceState(null,'','#'+ownPreviewRequest);
