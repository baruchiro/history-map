'use strict';
(async()=>{
 const until=(cb,ms=4500)=>new Promise((ok,no)=>{const t=performance.now();const step=()=>{const x=cb();if(x)ok(x);else if(performance.now()-t>ms)no(new Error('preview not ready'));else setTimeout(step,35);};step();});
 try{
  await until(()=>document.getElementById('status')?.textContent.startsWith('קטלוג:'));
  const b=document.querySelector('#showBorders').checked;
  if(b)await until(()=>document.querySelector('#borderStatus').textContent.endsWith('Cliopatria'));
  await document.fonts.ready;
  const svg=document.querySelector('#world').cloneNode(true);
  svg.removeAttribute('role');svg.setAttribute('preserveAspectRatio','xMidYMid meet');
  const chosen=Array.from(document.querySelectorAll('#legend .legend-item'),e=>e.cloneNode(true));
  const date=document.querySelector('#year').textContent;
  const raw=new URLSearchParams(ownPreviewRequest||'');
  const event=raw.get('event'), pinned=document.querySelector('#detail h2')?.textContent;
  const active=event&&all.find(e=>e.id===event)?.title;
  if(event&&(!active||pinned!==active))throw Error('requested event is not active');
  if(raw.get('map')!==svg.getAttribute('viewBox').replace(/\s+/g,','))throw Error('viewport differs');
  if(raw.get('y')!==String(year)|| (raw.get('m')||'')!==(monthMode?String(month):''))throw Error('date differs');
  if(raw.has('lists')&&[...chosenLists].join(',')!==raw.get('lists'))throw Error('lists differ');
  if(raw.has('territory')&&!borderRows.some(row=>String(row.id)===raw.get('territory')&&row.from<=year&&year<=row.to))throw Error('territory differs');
  if(raw.get('borders')!==(b?'1':'0'))throw Error('borders differ');
  const frame=document.createElement('article');frame.className='preview-card';
  frame.append(Object.assign(document.createElement('section'),{className:'preview-copy'}),Object.assign(document.createElement('aside'),{className:'preview-map'}));
  const [text,map]=frame.children;
  const add=(tag,content,cls)=>{const e=document.createElement(tag);e.className=cls||'';e.textContent=content;return e;};
  text.append(add('p','תצוגה משותפת','preview-kicker'),add('h1',active||'העולם על המפה'),add('p',date,'preview-date'));
  const legend=document.createElement('div');legend.className='preview-legend';legend.append(...chosen.slice(0,5));text.append(legend);
  if(chosen.length>5)text.append(add('p','ועוד '+(chosen.length-5)+' רשימות','preview-more'));
  map.append(svg);
  const foot=add('footer','');foot.append(add('bdi','המפה של ברוך · history.baruchiro.com'),add('span','קווי חוף: Natural Earth'+(b?' · גבולות מקורבים: Cliopatria / Seshat (CC BY 4.0)':'')));frame.append(foot);
  document.body.replaceChildren(frame);await document.fonts.ready;
  if(expectedCatalog&&loadedCatalog!==expectedCatalog)throw Error('catalog revision differs');
  document.body.dataset.catalog=loadedCatalog;
  document.body.dataset.preview='ready';
 }catch(e){document.body.dataset.preview='failed';console.error('preview state unavailable',e);}
})();
