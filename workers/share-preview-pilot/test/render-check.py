import hashlib,json,sys,time,tempfile,subprocess,base64,threading
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import parse_qs,urlencode,urlsplit
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import websocket
root=Path(__file__).resolve().parents[1]
bundled=(root/'assets/site/catalog.json').read_bytes()
updated=json.loads(bundled)
first=next(item for item in updated['lists'] if item['key']=='mussar-thought-books-first-print')
first['key']='published-during-worker-runtime'
first['title']+=' (קטלוג בדיקה חדש)'
new_bytes=json.dumps(updated,ensure_ascii=False).encode()
version=lambda raw:hashlib.sha256(raw).hexdigest()[:32]+'-p2'
wrong_version='0'*32+'-p2'

class PreviewServer(SimpleHTTPRequestHandler):
 def __init__(self,*args):super().__init__(*args,directory=root/'assets')
 def do_GET(self):
  url=urlsplit(self.path)
  if url.path!='/preview-catalog.json':return super().do_GET()
  revision=parse_qs(url.query).get('cv',[None])[0]
  raw=bundled if revision==version(bundled) else new_bytes
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(raw)

s=ThreadingHTTPServer(('127.0.0.1',0),PreviewServer)
threading.Thread(target=s.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(s.server_port)
keys=['hellenistic-powers','judea-and-the-hasmoneans','maccabean-revolt-hanukkah']; space=['space-age-1957-1977','african-independence-1956-1977']; month=['nazi-seizure-of-power-1933-by-month'];
cases=[('emmaus',-165,'383,82,94,68',keys,0,'custom-fcc3124a731bbc7ea35f',None,15,0),('tyre',-332,'373,70,120,70',keys,1,'custom-95f587954339a5ae0581',None,5,33),('sputnik',1957,'330,25,300,155',space,1,'custom-a6bef4cea60d273fc871',None,3,104),('march',1933,'330,42,110,66',month,0,'custom-2fa9065c9ab84ce9cd0b',3,3,0),('no-lists',1750,'0,0,720,360',[],0,None,None,0,0)]
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
 p=subprocess.Popen(['google-chrome-stable','--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--remote-debugging-port=0','--user-data-dir='+tmp,'about:blank'],stderr=open('/tmp/hm-pilot-chrome.log','w'))
 try:
  for _ in range(100):
   port=Path(tmp)/'DevToolsActivePort'
   if port.exists():break
   time.sleep(.05)
  ws=websocket.create_connection(json.load(urlopen('http://127.0.0.1:'+port.read_text().splitlines()[0]+'/json/list'))[0]['webSocketDebuggerUrl'],suppress_origin=True)
  seq=0
  def c(method,**params):
   global seq
   seq+=1; ws.send(json.dumps(dict(id=seq,method=method,params=params)))
   while True:
    r=json.loads(ws.recv())
    if r.get('id')==seq:
     if 'error' in r:raise RuntimeError(r)
     return r.get('result',{})
  def ev(expression):return c('Runtime.evaluate',expression=expression,returnByValue=True)['result'].get('value')
  c('Page.enable');c('Emulation.setDeviceMetricsOverride',width=1200,height=630,deviceScaleFactor=1,mobile=False)
  def render(q,revision):
   c('Page.navigate',url=base+'/render.html?'+urlencode({'state':urlencode(q),'cv':revision}))
   for _ in range(140):
    state=ev('[document.body?.dataset.preview,document.body?.dataset.catalog,typeof ownPreviewRequest === "string" ? ownPreviewRequest : null,typeof expectedCatalog === "string" ? expectedCatalog : null]');
    if state[2:]==[urlencode(q),revision] and state[0] in ['ready','failed']:return state[:2]
    time.sleep(.05)
   return None
  def screenshot(name):
   if len(sys.argv)>1:
    o=Path(sys.argv[1]);o.mkdir(parents=True,exist_ok=True); (o/(name+'.png')).write_bytes(base64.b64decode(c('Page.captureScreenshot',format='png')['data']))
  for name,y,box,lists,b,e,m,pins,borders in cases:
   q=dict(v=1,y=y,lists=','.join(lists),borders=b,map=box,mode='range');q.update({'event':e} if e else {});q.update({'m':m} if m else {})
   revision=version(bundled)
   status=render(q,revision)
   assert status==['ready',revision],(name,status,ev('document.body?.innerText.slice(-600)'))
   actual=ev('[document.querySelectorAll("#pins .pin").length,document.querySelectorAll("#borders path").length,document.querySelector(".preview-date").textContent]');assert actual[:2]==[pins,borders],(name,actual)
   print(name,actual);screenshot(name)
  year=1599
  q=dict(v=1,y=year,lists=first['key'],borders=1,map='336,60,114,64',mode='range')
  assert render(q,version(new_bytes))==['ready',version(new_bytes)],ev('document.body?.innerText.slice(-600)')
  assert ev('document.querySelector(".preview-legend")?.innerText.includes("קטלוג בדיקה חדש")')
  print('new list appears in the actual card');screenshot('new-public-list')
  q['y']=year+1
  assert render(q,wrong_version)==['failed',None], 'a different digest must not satisfy the renderer selector'
  q['y']=year+2;q['event']='custom-'+'0'*20
  assert render(q,version(new_bytes))==['failed',None], 'a missing event must not produce ready art'
  print('mismatched catalog and missing event fail closed')
 finally:p.terminate();p.wait()
