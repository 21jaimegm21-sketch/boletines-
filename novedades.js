(()=>{
const dt = new Intl.DateTimeFormat('es-ES',{timeZone:'Europe/Madrid',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
const day = new Intl.DateTimeFormat('es-ES',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
const $=id=>document.getElementById(id);
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e;}
function showStatus(data){
 const ok=data.lastSuccessAt;
 const stale=ok && (Date.now()-new Date(ok)>36*3600000);
 const fail=data.outcome==='failure';
 const unavailable=data.outcome==='unreachable';
 $('feed-status').classList.toggle('warn',fail||stale||unavailable);
 $('status-title').textContent=unavailable?'No se pudo cargar la edición de novedades':fail?'No se pudo consultar el BOE':stale?'La revisión del BOE va con retraso':data.outcome==='same'?'BOE consultado, sin novedades para esta sección':'BOE consultado correctamente';
 const last=ok?`Última revisión correcta: ${dt.format(new Date(ok))}.`:'Aún no hay una revisión correcta.';
 const attempt=fail&&ok?` Intento fallido: ${dt.format(new Date(data.lastAttemptAt))}.`:'';
 $('status-detail').textContent=last+attempt+((fail||unavailable)&&ok||stale?' Se muestran las últimas publicaciones guardadas.':'');
}
let data, selected='Todas';
 const buttons=[];
 for (const cat of ['Todas','Normativa','Autoconsumo','Sector']){
  const b=el('button','',cat);b.type='button';b.addEventListener('click',()=>{selected=cat;render()});$('news-filters').append(b);buttons.push(b);
 }
 function render(){
  if(!data)return;
  showStatus(data);
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===selected)));
  const items=data.items.filter(i=>selected==='Todas'||i.category===selected);
  const root=$('news-cards');root.replaceChildren();
  if(!items.length){const empty=el('p','news-empty',data.lastSuccessAt?'No hay publicaciones guardadas para este filtro.':'No hay publicaciones guardadas todavía. ');if(!data.lastSuccessAt){const l=el('a','','Ir al BOE ↗');l.href='https://www.boe.es/';empty.append(l)}root.append(empty);return}
  items.forEach((i,k)=>{
   const item=el('article','news-card'+(k===0&&items.length>=3?' lead':''));
   const meta=el('div','news-meta');const chip=el('span','news-cat',i.category);chip.dataset.cat=i.category;const published=el('time','',day.format(new Date(i.date+'T00:00:00Z')));published.dateTime=i.date;meta.append(chip,published);
   const src=el('div','news-source');const link=el('a','','Ver en el BOE ↗');const u=new URL(i.url);if(u.origin==='https://www.boe.es'&&u.pathname==='/diario_boe/txt.php'){link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label','Ver en el BOE: '+i.topic+' ('+i.id+')');}
   src.append(el('span','','BOE · '+i.id),link);
   const full=el('details','news-full');full.open=k===0&&innerWidth>900;full.append(el('summary','','Título oficial del BOE'),el('p','',i.title));
   item.append(meta,el('h3','',i.topic),full,src);root.append(item);
  });
 }
const DATA=new URL('novedades-boe.json',document.baseURI);
let pending=null;
async function onShow(){
 if(pending) return pending;
 if(!data) $('status-title').textContent='Cargando novedades del BOE…';
 pending=(async()=>{
  const previous=data;
  try{
   const r=await fetch(DATA,{cache:'no-cache'});
   if(!r.ok)throw new Error('No hay edición disponible');
   const next=await r.json();
   if(!Array.isArray(next.items)||!['new','same','failure'].includes(next.outcome))throw new Error('Edición no válida');
   data=next;
  }catch{
   data={...data,outcome:'unreachable',items:data?.items??[]};
  }
  // Keep open article details and focus if only the consultation status changed.
  if(previous&&Boolean(previous.lastSuccessAt)===Boolean(data.lastSuccessAt)&&JSON.stringify(previous.items)===JSON.stringify(data.items))showStatus(data);
  else render();
 })();
 try{await pending}finally{pending=null}
}
function refreshIfVisible(){
 if(!document.hidden&&!$('appShell').hidden&&!$('newsView').hidden)void onShow();
}
document.addEventListener('visibilitychange',refreshIfVisible);
window.addEventListener('focus',refreshIfVisible);
window.BPNews={onShow};
})();
