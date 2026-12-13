import json,sys,time,tempfile,subprocess,base64,threading
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlencode
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
import websocket
root=Path(__file__).resolve().parents[1]
s=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root/'assets'))
threading.Thread(target=s.serve_forever,daemon=True).start()
base='http://127.0.0.1:'+str(s.server_port)
keys=['hellenistic-powers','judea-and-the-hasmoneans','maccabean-revolt-hanukkah']; space=['space-age-1957-1977','african-independence-1956-1977']; month=['nazi-seizure-of-power-1933-by-month'];
cases=[('first-print',1599,'336,60,114,64',['mussar-thought-books-first-print'],1,None,None,5,107),('emmaus',-165,'383,82,94,68',keys,0,'custom-fcc3124a731bbc7ea35f',None,15,0),('tyre',-332,'373,70,120,70',keys,1,'custom-95f587954339a5ae0581',None,5,33),('sputnik',1957,'330,25,300,155',space,1,'custom-a6bef4cea60d273fc871',None,3,104),('march',1933,'330,42,110,66',month,0,'custom-2fa9065c9ab84ce9cd0b',3,3,0),('no-lists',1750,'0,0,720,360',[],0,None,None,0,0)]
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
  for name,y,box,lists,b,e,m,pins,borders in cases:
   q=dict(v=1,y=y,lists=','.join(lists),borders=b,map=box,mode='range');q.update({'event':e} if e else {});q.update({'m':m} if m else {})
   c('Page.navigate',url=base+'/render.html?'+urlencode({'state':urlencode(q)}))
   for _ in range(120):
    r=ev('document.body?.dataset.preview');
    if r in ['ready','failed']:break
    time.sleep(.05)
   assert r=='ready', (name,r,ev('document.body?.innerText.slice(-600)'))
   actual=ev('[document.querySelectorAll("#pins .pin").length,document.querySelectorAll("#borders path").length,document.querySelector(".preview-date").textContent]');assert actual[:2]==[pins,borders],(name,actual)
   print(name,actual)
   if len(sys.argv)>1:
    o=Path(sys.argv[1]);o.mkdir(parents=True,exist_ok=True); (o/(name+'.png')).write_bytes(base64.b64decode(c('Page.captureScreenshot',format='png')['data']))
 finally:p.terminate();p.wait()
