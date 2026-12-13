const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {canonicalShare,mapFromShare}=require('../docs/share-link.js'),codec=require('../docs/view-state.js');
const site='https://history.baruchiro.com';
const lists=['hellenistic-powers','judea-and-the-hasmoneans','maccabean-revolt-hanukkah'];
const emmaus={year:-165,map:[383,82,94,68],lists,event:'custom-fcc3124a731bbc7ea35f',borders:false};
const tevet={year:-588,map:[400,79,90,104],lists:['tenth-tevet-five-events'],event:'custom-b27fd6bf152f5e7464da',borders:true};
const state=v=>codec.encode({...v,range:true,a:v.lists[0]||'',b:v.lists[1]||''});
const encode=v=>canonicalShare(state(v),codec).url;
const parse=url=>mapFromShare(url,codec);
const hash=url=>new URL(url,site).hash;
test('the button and independent callers use one deterministic, readable path that opens the exact map',()=>{
 for(const view of [emmaus,tevet]){
  const h=state(view),link=canonicalShare(h,codec);
  a.equal(new URL(link.url).pathname,'/share/');
  a(!link.url.includes('workers.dev')&&!link.url.includes('%2C')&&!link.url.includes('#'));
  a.equal(hash(parse(link.url)),h);
  a.equal(canonicalShare(hash(parse(link.url)),codec).url,link.url);
 }
 a.notEqual(encode(emmaus),encode(tevet));
});
test('works without a preview catalog: future or empty lists, month, fractional map and territory',()=>{
 for(const view of [{...emmaus,month:2,event:'new-public-item',lists:['future-catalog-list'],map:[10.123456,20,300,130],borders:true,territory:0},{year:1750,map:[0,0,720,360],lists:[],borders:false}])a.equal(hash(parse(encode(view))),state(view));
});
test('legacy hash inputs generate the normalized canonical URL without changing old-link decoding',()=>{
 const h=state(emmaus),p=new URLSearchParams(h.slice(1));p.delete('lists');p.set('mode','all');
 a.equal(codec.decode('#'+p,lists).a,lists[0]);
 a.equal(encode({...emmaus,lists:lists.slice(0,2)}),canonicalShare('#'+p,codec).url);
});
test('new shares omit typed search; neither tracking nor malformed input can choose a destination',()=>{
 const link=canonicalShare(state({...emmaus,search:'non-public text'}),codec);a.equal(link.url,encode(emmaus));a(link.searchOmitted);
 for(const suffix of ['&q=text','&y=100','&next=https://example.com','&v=2','&e=%3Cimg%3E'])a.equal(parse(link.url+suffix),null);
 a.equal(parse(link.url.replace('y=-165','y=0')),null);
 a.equal(parse(link.url+'&analytics=off&ref=map-reader'), '/?ref=map-reader&analytics=off'+state(emmaus));
 a.equal(parse(link.url+'&analytics=off&analytics=off&ref=a&ref=b'), '/'+state(emmaus));
 a.equal(parse(link.url.replace('/share/','/history-map/share/')), '/history-map/'+state(emmaus));
});
test('the static entry point has a generic card and does not require the preview Worker',()=>{
 const load=p=>fs.readFileSync(p,'utf8');
 const open=load('docs/share/open.js'),landing=load('docs/share/index.html');
 a.match(open,/location\.replace\(destination\)/);
 a.match(landing,/name="referrer" content="no-referrer"/);
 a.match(landing,/og:image" content="https:\/\/history\.baruchiro\.com\/share\/map\.png/);
 a(!landing.includes('workers.dev'));
});
test('the share dialog has one URL, common to native share and copy',()=>{
 const html=fs.readFileSync('docs/index.html','utf8'), app=fs.readFileSync('docs/app.js','utf8');
 for(const id of ['nativeShare','copyShare','shareSearchNote'])a(html.includes('id="'+id+'"'));
 a(!html.includes('plainShare')&&!html.includes('share-preview-catalog.js'));
 a.match(app,/HistoryShareLink\.canonicalShare/);
 a.match(app,/navigator\.share\(\{title:'העולם על המפה',url:\$\('shareUrl'\)\.value\}/);
 a.match(app,/navigator\.clipboard\.writeText\(\$\('shareUrl'\)\.value\)/);
});
