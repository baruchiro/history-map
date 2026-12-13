const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {shareLinks}=require('../docs/share-preview.js'),codec=require('../docs/view-state.js');
const ctx={};vm.runInNewContext(fs.readFileSync('docs/share-preview-catalog.js','utf8'),ctx);const index=ctx.HistorySharePreviewCatalog;
const root='https://history.baruchiro.com/';
const state='v=1&y=-165&a=hellenistic-powers&b=judea-and-the-hasmoneans&mode=range&borders=0&map=383%2C82%2C94%2C68&lists=hellenistic-powers%2Cjudea-and-the-hasmoneans%2Cmaccabean-revolt-hanukkah&event=custom-fcc3124a731bbc7ea35f';
const contract=require('../workers/share-preview-pilot/src/preview-contract.cjs');
const {publicShareState}=require('../workers/share-preview-pilot/src/public-share-state.cjs');
const catalog=require('../workers/share-preview-pilot/assets/site/catalog.json');
const to=(s=state)=>shareLinks(root+'#'+s,index,codec);
test('shares the exact supported state on the deployed compatibility contract, preserving an independent direct map link',()=>{
 const x=to(),worker=new URL(x.preview);
 a.equal(worker.origin,'https://history-map-share-pilot-dec13.baruchiro.workers.dev');
 a.equal(publicShareState(contract.expand(worker.search.slice(1)),catalog,codec).hash,'#'+state);
 a.equal(x.direct,root+'#'+state);
 const t=shareLinks(root+'?ref=not-forwarded#'+state,index,codec);
 a.equal(t.preview,x.preview);a.equal(t.direct,x.direct);
});
test('does not send private/free text, mismatched events, new unsupported lists or ambiguous states to the Worker',()=>{
 for(const h of [state+'&q=private+message',state+'&y=1500',state.replaceAll('hellenistic-powers','not-pinned'),state.replace('custom-fcc3124a731bbc7ea35f','custom-nope'),state+'&territory=1',state.replace('mode=range','mode=all')]){
  const x=to(h);a.equal(x.preview,null);a(!x.direct.includes('private'));
 }
 a.equal(to(state+'&q=private').searchOmitted,true);
});
test('old hash decoding still opens, and old/github mirror shares stay direct',()=>{
 const legacy='#v=1&y=-165&a=hellenistic-powers&map=383,82,94,68&borders=0';
 a.equal(codec.decode(legacy,Object.keys(index)).a,'hellenistic-powers');
 a.equal(shareLinks(root+legacy,index,codec).direct,root+legacy);
 a.equal(shareLinks('https://baruchiro.github.io/history-map/#'+state,index,codec).preview,null);
});
test('the site dialog offers distinct native share, copy and direct-link actions',()=>{
 const html=fs.readFileSync('docs/index.html','utf8');const app=fs.readFileSync('docs/app.js','utf8');
 for(const id of ['nativeShare','copyShare','plainShare','shareSearchNote'])a(html.includes('id="'+id+'"'));
 a(app.includes("navigator.share({title:'העולם על המפה',url:$('shareUrl').value}"));
});
