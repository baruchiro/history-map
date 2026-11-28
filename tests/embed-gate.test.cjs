const {test}=require('node:test'),a=require('node:assert/strict');
const {isFramed,parentOrigin,decide}=require('../docs/embed-gate');
const allowed={origins:['https://history.baruchiro.com']};
function env({framed=true,ancestors,referrer='',throwTop=false}={}){
 const self={};
 const top=framed?{}:self;
 const box={self,location:{ancestorOrigins:ancestors},document:{referrer}};
 if(throwTop)Object.defineProperty(box,'top',{get(){throw new Error('denied');}});
 else box.top=top;
 return box;
}
test('a top-level page is allowed without an origin',()=>{
 const e=env({framed:false,referrer:'https://evil.example/'});
 a.equal(isFramed(e),false);
 a.deepEqual(decide(e,allowed),{framed:false,allowed:true,origin:''});
});
test('ancestor origin is preferred and must match exactly',()=>{
 const e=env({ancestors:['https://history.baruchiro.com'],referrer:'https://evil.example/page'});
 a.equal(parentOrigin(e),'https://history.baruchiro.com');
 a.equal(decide(e,allowed).allowed,true);
 a.equal(decide(env({ancestors:['https://museum.example']}),allowed).allowed,false);
 a.equal(decide(env({ancestors:['https://history.baruchiro.com/']}),allowed).allowed,false);
 a.equal(decide(env({ancestors:['http://history.baruchiro.com']}),allowed).allowed,false);
});
test('referrer origin is the fallback and an unknown frame is denied',()=>{
 a.equal(parentOrigin(env({referrer:'https://history.baruchiro.com/embed-demo.html'})),'https://history.baruchiro.com');
 a.equal(decide(env({referrer:'https://history.baruchiro.com/embed-demo.html'}),allowed).allowed,true);
 a.equal(decide(env({referrer:'https://evil.example/x'}),allowed).allowed,false);
 a.equal(decide(env({referrer:'not a url'}),allowed).allowed,false);
 a.equal(decide(env(),allowed).allowed,false);
 a.equal(decide(env({ancestors:['https://history.baruchiro.com']}),null).allowed,false);
 a.equal(decide(env({ancestors:['https://history.baruchiro.com']}),{origins:'https://history.baruchiro.com'}).allowed,false);
 const denied=env({throwTop:true,ancestors:['https://history.baruchiro.com']});
 a.equal(isFramed(denied),true);
 a.equal(decide(denied,{origins:[]}).allowed,false);
});
