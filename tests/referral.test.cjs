const {test}=require('node:test'),a=require('node:assert/strict');
const {make,referralId}=require('../docs/analytics');
function ctx(url){
 const values=new Map(),requests=[];
 const env={location:new URL(url),navigator:{},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},history:{replaceState:(_,__,u)=>env.location=new URL(u)},crypto:{randomUUID:()=>'00000000-0000-4000-8000-000000000001'},fetch:(u,o)=>{requests.push({url:u,options:o,body:JSON.parse(o.body)});return Promise.resolve({ok:true})}};
 const client=make(env,{enabled:true,token:'phc_TESTONLY',endpoint:'https://us.i.posthog.com/i/v0/e/'});
 return {env,values,requests,client};
}
const base='https://history.baruchiro.com/?ref=';
test('valid partner slug is one anonymous referral event',()=>{
 const c=ctx(base+'museum-demo#v=1&y=1942&q=PRIVATE');
 a.equal(c.client.bootstrap(),true);
 a.equal(c.requests.length,2);
 a.equal(c.requests[0].body.event,'history_map_app_open');
 a.equal(c.requests[0].body.properties.referral_id,undefined);
 a.equal(c.requests[1].body.event,'history_map_referral');
 a.equal(c.requests[1].body.properties.referral_id,'museum-demo');
 a.equal(c.requests[1].body.distinct_id,'00000000-0000-4000-8000-000000000001');
 a.equal(c.requests[1].body.properties.$process_person_profile,false);
 a.equal(c.requests[1].options.credentials,'omit');
 a.equal(c.requests[1].options.referrerPolicy,'no-referrer');
 a.equal(c.values.size,0);
 a.ok(!JSON.stringify(c.requests).includes('PRIVATE'));
 a.ok(!JSON.stringify(c.requests).includes('1942'));
 a.equal(c.client.record('referral'),false);
 a.equal(c.requests.length,2);
});
test('rejected referral values are never transmitted',()=>{
 const bad=['person@example.com','PRIVATE','Museum','ab cd','http://example.com','__proto__','a'.repeat(42),'-museum','museum_demo','שם',''];
 for(const id of bad){
  a.equal(referralId(base+encodeURIComponent(id)),'');
  const c=ctx(base+encodeURIComponent(id)+'#q=PRIVATE');
  c.client.bootstrap();
  a.equal(c.requests.length,1);
  a.equal(c.requests[0].body.event,'history_map_app_open');
  if(id)a.ok(!JSON.stringify(c.requests).includes(id));
  a.ok(!JSON.stringify(c.requests).includes('PRIVATE'));
 }
 const dup=ctx('https://history.baruchiro.com/?ref=museum-demo&ref=other');
 a.equal(referralId(dup.env.location.href),'');
 dup.client.bootstrap();
 a.equal(dup.requests.length,1);
 a.ok(!JSON.stringify(dup.requests).includes('museum-demo'));
});
test('referral follows the same exclusion rules and is not a stored id',()=>{
 for(const [url,nav] of [
  ['http://localhost:9000/?ref=museum-demo',{}],
  ['https://history.baruchiro.com/?ref=museum-demo&analytics=off',{}],
  ['https://history.baruchiro.com/?ref=museum-demo',{doNotTrack:'1'}],
  ['https://history.baruchiro.com/?ref=museum-demo',{globalPrivacyControl:true}],
  ['https://history.baruchiro.com/?ref=museum-demo',{webdriver:true}],
 ]){
  const c=ctx(url);Object.assign(c.env.navigator,nav);
  a.equal(c.client.bootstrap(),false);
  a.equal(c.requests.length,0);
 }
});
