'use strict';
const {compact}=require('./src/preview-contract.cjs');
const {publicShareState}=require('./src/public-share-state.cjs');
const {trackedMapUrl}=require('./src/attribution.cjs');
const codec=require('./src/view-state.js'),policy=require('./src/analytics.js'),catalog=require('./assets/site/catalog.json');
try{
 const origin=new URL(process.argv[2]), source=new URL(process.argv[3]);
 if(origin.protocol!=='https:'||!origin.hostname.endsWith('.workers.dev')||origin.pathname!=='/'||origin.username||origin.password||origin.search||origin.hash)throw Error('Enter the actual HTTPS workers.dev origin');
 if(source.origin!=='https://history.baruchiro.com'||source.pathname!=='/'||source.username||source.password)throw Error('Enter the existing public map-view link');
 const st=publicShareState(source.hash,catalog,codec);if(!st)throw Error('Not a supported public pilot view');
 const click=new URL(trackedMapUrl(source.origin,st.hash,source.href,policy));
 const out=new URL('/s?'+compact(st.hash),origin);for(const [k,v] of click.searchParams)out.searchParams.set(k,v);
 if(out.href.length>2000)throw Error('The view link is too long for the pilot');
 console.log(out.href);
}catch(e){console.error(e.message);process.exitCode=1;}
