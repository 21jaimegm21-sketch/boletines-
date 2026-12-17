/* Historical dashboard metrics. No writes and no dependency on the current queue. */
(function(root){
 'use strict';
 const DOCS='0. Falta documentación', DAY=86400000;
 const at=value=>typeof value==='string'&&value?Date.parse(value):NaN;
 const isTest=reference=>/^PRUEBA(?:[-\s]|$)/i.test(String(reference??'').trim());
 function byRecord(events,key){
  const rows=new Map();
  for(const e of events){
   if(!e?.[key]||e.estado_nuevo===e.estado_anterior)continue;
   const seq=rows.get(e[key])||[];
   seq.push({from:e.estado_anterior||null,to:e.estado_nuevo||null,date:at(e.created_at)});
   rows.set(e[key],seq);
  }
  for(const seq of rows.values())seq.sort((a,b)=>a.date-b.date);
  return rows;
 }
 function intervalsFor(record,events,validStates,now){
  const created=at(record.created_at);
  const intervals=[];
  if(!events?.length||!Number.isFinite(created)||created>now)return {intervals,complete:false,closedAt:null};
  const eventsOk=events.map((e,i)=>Number.isFinite(e.date)&&e.date>=created&&e.date<=now&&validStates.has(e.to)&&
   (!e.from||validStates.has(e.from))&&events[i-1]?.date!==e.date&&events[i+1]?.date!==e.date);
  let complete=eventsOk[0]&&events[0].from===null&&events.at(-1).to===record.status;
  for(let i=1;i<events.length;i++){
   const a=events[i-1],b=events[i];
   if(!eventsOk[i-1]||!eventsOk[i]||!b.from||a.to!==b.from||b.date<=a.date){complete=false;continue;}
   // The initial state applies at creation. Some modules log it in a separate request.
   const start=i===1&&a.from===null?created:a.date;
   intervals.push({state:a.to,exit:b.date,elapsed:b.date-start});
  }
  return {intervals,complete,closedAt:complete?events.at(-1).date:null};
 }
 function summarize({records,history,states,finalState,cutoff=-Infinity,now=Date.now(),associateOf=()=>null}){
  const validStates=new Set(states),stateSummary=new Map(states.filter(s=>s!==finalState).map(s=>[s,{state:s,count:0,total:0}]));
  const groups=new Map();let tests=0,unlinked=0,omitted=0,jobs=0;
  for(const row of records){
   if(isTest(row.number)){tests++;continue;}
   const created=at(row.created_at),inCohort=Number.isFinite(created)&&created>=cutoff&&created<=now;
   const {intervals,complete,closedAt}=intervalsFor(row,history?.get(row.id),validStates,now);
   for(const span of intervals){
    const s=stateSummary.get(span.state);
    if(s&&span.exit>=cutoff){s.count++;s.total+=span.elapsed;}
   }
   if(!inCohort)continue;
   jobs++;
   const associate=associateOf(row);
   if(!associate?.id){unlinked++;continue;}
   const g=groups.get(associate.id)||{id:associate.id,name:associate.nombre||'Asociado sin nombre',jobs:0,finished:0,count:0,total:0,waiting:0};
   g.jobs++;
   if(row.status===finalState){
    g.finished++;
    if(complete&&closedAt>=created){
     const waiting=intervals.reduce((sum,span)=>sum+(span.state===DOCS?span.elapsed:0),0);
     const net=closedAt-created-waiting;
     if(net>=0){g.count++;g.total+=net;g.waiting+=waiting;}else{omitted++;}
    }else{omitted++;}
   }
   groups.set(associate.id,g);
  }
  const avg=s=>({...s,average:s.count?s.total/s.count:null});
  return {states:[...stateSummary.values()].map(avg),associates:[...groups.values()].map(g=>({...avg(g),waitAverage:g.count?g.waiting/g.count:null})),tests,unlinked,omitted,jobs};
 }
 function orderAssociates(rows,sort){
  const name=(a,b)=>a.name.localeCompare(b.name,'es')||String(a.id).localeCompare(String(b.id));
  const duration=(a,b)=>a.average===null?(b.average===null?0:1):b.average===null?-1:sort==='waiting'?b.waitAverage-a.waitAverage:sort==='slowest'?b.average-a.average:a.average-b.average;
  return [...rows].sort((a,b)=>sort==='volume'?(b.jobs-a.jobs||name(a,b)):duration(a,b)||name(a,b));
 }
 function formatDuration(ms){
  if(ms===null)return 'Sin datos';
  if(ms===0)return '0 min';
  if(ms<60000)return 'Menos de 1 min';
  const minutes=Math.round(ms/60000),hours=Math.floor(minutes/60),days=Math.floor(hours/24);
  if(days)return `${days} ${days===1?'día':'días'}${hours%24?` y ${hours%24} h`:''}`;
  return `${hours?`${hours} h`:''}${hours&&minutes%60?' ':''}${minutes%60?`${minutes%60} min`:''}`;
 }
 const api={DOCS,DAY,byRecord,intervalsFor,summarize,orderAssociates,formatDuration};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.BPWorkStats=api;
})(globalThis);

const STATUSES=['0. Falta documentación','1. Preparar','2. En preparación','3. Revisar','4. Para tramitar','5. En trámite','6. Facturación','7. Finalizados'];
const AUTO_STATUSES=['0. Falta documentación','1. Preparar','2. Enviado para firmar','3. Para tramitar','4. En trámite','5. Facturación','6. Finalizados'];
const AUTO_COLORS=['#e46b63','#2783df','#16a6a0','#f2b63d','#8a63dc','#11a987','#64748b'];
const EXP_STATUSES=['0. Falta documentación','1. Pdte. apertura','2. Pdte. condiciones técnico-económicas','3. Condiciones con pago','4. Condiciones sin pago','5. Fotos T.H. instalador','6. Enviado a CRD','7. Falta boletín obras','8. Boletín obras subidas','9. Finalizado','10. Facturar'];
const EXP_COLORS=['#e46b63','#2783df','#16a6a0','#f2b63d','#8a63dc','#11a987','#64748b','#d97706','#0d9488','#64748b','#b45309'];
let autoRecords=[],selectedAutoStatus='',expRecords=[],selectedExpStatus='';
const STATUS_COLORS=['#e46b63','#2783df','#16a6a0','#e46b63','#f2b63d','#8a63dc','#11a987','#64748b'];
let selectedStatus='';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let sb=null,user=null,records=[],profiles={},associates=[],view='panel',channel=null,activeDetail=null,activeChatKind=null,activeChatId=null,commentsByBulletin={},commentsByAuto={},commentsByExp={};
const toast=m=>{const t=$('toast');if(!t)return;t.textContent=m;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),3500)};
$('today').textContent=new Date().toLocaleDateString('es-ES',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
function configured(){const c=window.BOLETINES_CONFIG;return !!(c?.SUPABASE_URL?.startsWith('https://')&&c.SUPABASE_ANON_KEY&&!c.SUPABASE_ANON_KEY.includes('TU-CLAVE'))}
function bulletinLabel(r){return r?.client||r?.company||'Boletín'}
function pill(s){return `<span class="pill" data-status="${esc(s)}">${esc(s)}</span>`}
function statusColorValue(status,states,colors){const i=states.indexOf(status);return colors[i>=0?i%colors.length:0]||'#64748b'}
function moduleStatusLabel(status,color,control){return `<div class="module-row-status" style="--module-state:${color}"><span class="status-value" aria-hidden="true">${esc(status)}</span>${control}</div>`}
function statusControl(r,wrapped=false){const color=statusColorValue(r.status,STATUSES,STATUS_COLORS);const control=`<select class="status-control state-colored" style="--state-color:${color}" data-status-color="${color}" data-status-change="${r.id}" aria-label="Cambiar estado de ${esc(bulletinLabel(r))}">${STATUSES.map(s=>`<option value="${esc(s)}" ${r.status===s?'selected':''}>${esc(s)}</option>`).join('')}</select>`;return wrapped?moduleStatusLabel(r.status,color,control):control}
const SERVICE_COST_OPTIONS=["BTPROYECTO Tramitación inst. BT con proyecto (no incluido)", "C01 Baja instalación", "C01 Cambio de titular instalacion", "C01 Modificación de CUPS", "C01 Modificación de registro previo", "EDIF parte fija", "EDIF 3-5 Hasta 5 viviendas (precio por vivienda)", "EDIF6… A partir de la 6 vivienda (precio por vivienda)", "EDIFME 3-5 Hasta 5 viviendas (precio por vivienda)", "EDIFME6… A partir de la 6 vivienda (precio por vivienda)", "EDIFMEMO Parte fija", "I01 Sin preparación de memoria", "M02 Con preparación de memoria", "NO FACTURAR"];
function serviceCostControl(r){if(!['6. Facturación','7. Finalizados'].includes(r.status))return '<span class="muted-cell">—</span>';return `<select class="status-control cost-service-select" data-cost-service="${r.id}" aria-label="Coste servicio de ${esc(bulletinLabel(r))}"><option value="">Seleccionar coste…</option>${SERVICE_COST_OPTIONS.map(x=>`<option value="${esc(x)}" ${r.coste_servicio===x?'selected':''}>${esc(x)}</option>`).join('')}</select>`}
function fromDb(r){const raw=r.observaciones||'';const m=raw.match(/(?:^|\r?\n|\\n)\[Ruta documental: ([^\r\n]*)\]$/);return {...r,number:r.referencia,status:r.estado,get company(){return currentCompany(this)},client:r.cliente||'',type:r.tipo_instalacion||'',date:r.fecha||'',address:r.direccion_instalacion||'',folder:m?.[1]||'',docUrl:r.documento_url||'',notes:m?raw.slice(0,m.index).trim():raw,created_by:r.creado_por,prepared_by:r.preparado_por,reviewed_by:r.revisado_por,updated:r.updated_at?new Date(r.updated_at).toLocaleString('es-ES'):''}}
function person(id){return id?(profiles[id]||'Nombre pendiente'):'—'}
function commentMap(kind){return kind==='bulletin'?commentsByBulletin:kind==='auto'?commentsByAuto:commentsByExp}
function readMarker(kind,id){const prefix=kind==='bulletin'?'bp-comments-seen':kind==='auto'?'bp-auto-comments-seen':'bp-exp-comments-seen';try{return Number(localStorage.getItem(`${prefix}:${user.id}:${id}`)||0)}catch{return 0}}
function unreadFor(kind,id){const seen=readMarker(kind,id);return (commentMap(kind)[id]||[]).filter(x=>x.trabajador_id!==user.id&&new Date(x.created_at).getTime()>seen).length}
function commentUnreadBadge(kind,id){const n=unreadFor(kind,id);return ` <span ${n?'':'hidden'} class="comment-unread" data-comment-badge="${kind}" data-record-id="${esc(id)}" title="${n} comentario(s) nuevo(s)">${n>9?'9+':n||''}</span>`}
function renderCommentBadges(){
 const specs=[['bulletin',commentsByBulletin,'boletines'],['auto',commentsByAuto,'autoconsumos'],['exp',commentsByExp,'expedientes']];
 specs.forEach(([kind,map,viewName])=>{const total=Object.keys(map).reduce((n,id)=>n+unreadFor(kind,id),0);const nav=document.querySelector(`.nav[data-view="${viewName}"]`);if(!nav)return;let b=nav.querySelector('.unread-badge');if(total){if(!b){b=document.createElement('span');b.className='unread-badge';const chev=nav.querySelector('.nav-chevron');if(chev)nav.insertBefore(b,chev);else nav.appendChild(b)}b.textContent=total>99?'99+':String(total);b.hidden=false}else if(b)b.remove()})
 for(const button of document.querySelectorAll('[data-chat-open]')){
  const {chatOpen:kind,recordId:id}=button.dataset,count=(commentMap(kind)[id]||[]).length,n=unreadFor(kind,id);
  button.classList.toggle('has-comments',count>0);button.classList.toggle('has-unread',n>0);
  button.title=count?`${count} comentario(s)`:'Abrir chat';
  let amount=button.querySelector('i');
  if(n){if(!amount){amount=document.createElement('i');button.append(amount);}amount.textContent=n>9?'9+':String(n);}
  else amount?.remove();
 }
 for(const badge of document.querySelectorAll('[data-comment-badge]')){
  const n=unreadFor(badge.dataset.commentBadge,badge.dataset.recordId);
  badge.hidden=!n;badge.title=n?`${n} comentario(s) nuevo(s)`:'';badge.textContent=n>9?'9+':String(n||'');
 }
}
// An immutable unique key avoids reordering during edits. The exact counts detect
// truncation and most changes in membership; this is not a database snapshot.
async function readComplete(table,columns='*',filter=q=>q){
 const pageSize=250,rows=[];
 let lastId,expected,pages=0;
 for(;;){
  let query=filter(sb.from(table).select(columns,lastId===undefined?{count:'exact'}:undefined));
  if(lastId!==undefined)query=query.gt('id',lastId);
  const {data,error,count}=await query.order('id',{ascending:true}).limit(pageSize);
  if(error)throw error;
  pages++;
  if(lastId===undefined)expected=count;
  if(!Number.isSafeInteger(expected)||expected<0||!Array.isArray(data))throw new Error('No se pudo comprobar el número total de registros.');
  for(const row of data){
   if(row.id==null||(lastId!==undefined&&row.id<=lastId))throw new Error('No se pudo comprobar el orden de todos los registros.');
   rows.push(row);lastId=row.id;
  }
  if(rows.length>expected||(!data.length&&rows.length!==expected))throw new Error('Los registros cambiaron durante la consulta. Vuelve a intentarlo.');
  if(rows.length===expected)break;
 }
 // For multiple pages, reject a list whose membership count changed while paging.
 if(pages>1){
  const {error,count}=await filter(sb.from(table).select('id',{count:'exact',head:true}));
  if(error)throw error;
  if(count!==expected)throw new Error('Los registros cambiaron durante la consulta. Vuelve a intentarlo.');
 }
 return rows;
}
const byRecent=(a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||''));
// Never let a slower, older load overwrite an already applied snapshot.
let loadRequestId=0,lastAppliedLoadId=0;
let associatesError=null,associatesById=new Map(),associatesByName=new Map();
const associateNameKey=value=>String(value??'').trim().toLowerCase();
function setAssociates(rows){
 associates=rows.sort((a,b)=>(a.nombre||'').localeCompare(b.nombre||'','es'));
 associatesById=new Map();associatesByName=new Map();
 for(const associate of associates){
  associatesById.set(associate.id,associate);
  const name=associateNameKey(associate.nombre);
  if(name)associatesByName.set(name,associatesByName.has(name)?null:associate);
 }
}
function recordAssociate(row){
 if(!row)return null;
 if(Object.hasOwn(row,'asociado_id'))return associatesById.get(row.asociado_id)||null;
 return associatesByName.get(associateNameKey(row.empresa))||null;
}
function currentCompany(row){return recordAssociate(row)?.nombre||row.empresa||'';}
async function load(){
 const requestId=++loadRequestId;
 // El directorio de asociados se carga de forma independiente: un fallo suyo no
 // debe devolver al inicio de sesión ni bloquear los demás módulos.
 const readAssociates=readComplete('asociados').then(rows=>({rows}),error=>({error}));
 const [b,au,ex,p,a]=await Promise.all([
  readComplete('boletines'),readComplete('autoconsumos'),readComplete('expedientes'),
  readComplete('profiles','id,full_name'),readAssociates
 ]);
 if(requestId<lastAppliedLoadId)return;
 lastAppliedLoadId=requestId;
 autoRecords=au.sort(byRecent).map(r=>({...r,number:r.referencia,status:r.estado,get company(){return currentCompany(this)},client:r.cliente||'',type:r.tipo_instalacion||'',date:r.fecha||'',address:r.direccion_instalacion||'',folder:r.ruta_documental||'',docUrl:r.documento_url||'',notes:r.observaciones||'',created_by:r.creado_por,updated:r.updated_at?new Date(r.updated_at).toLocaleString('es-ES'):''}));expRecords=ex.sort(byRecent).map(r=>({...r,number:r.referencia,status:r.estado,get company(){return currentCompany(this)},client:r.cliente||'',type:r.tipo_instalacion||'',date:r.fecha||'',address:r.direccion_instalacion||'',folder:r.ruta_documental||'',docUrl:r.documento_url||'',notes:r.observaciones||'',created_by:r.creado_por,updated:r.updated_at?new Date(r.updated_at).toLocaleString('es-ES'):''}));
 records=b.sort(byRecent).map(fromDb);profiles=Object.fromEntries(p.filter(x=>x.full_name).map(x=>[x.id,x.full_name]));
 if(a.error)associatesError=a.error;
 else{setAssociates(a.rows);associatesError=null;}
 render();
 // Unread indicators do not block fetching or saving records.
 for(const kind of Object.keys(RELATED_TABLES))void refreshCommentMeta(kind);
}


function countsByStatus(){return STATUSES.map(s=>records.filter(r=>r.status===s).length)}
function renderStatusNav(){
  const host=$('bulletinStatusNav'); if(!host)return;
  host.innerHTML=STATUSES.map((s,i)=>`<button class="status-nav-item ${selectedStatus===s?'active':''}" data-status-view="${esc(s)}"><span class="status-nav-icon"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect opacity=".28" x="3.5" y="4" width="17" height="16" rx="2"/><rect x="7" y="8" width="10" height="1.9" rx=".95"/><rect x="7" y="11.8" width="10" height="1.9" rx=".95"/><rect x="7" y="15.6" width="6.5" height="1.9" rx=".95"/></svg></span><span>${esc(s)}</span><strong>${records.filter(r=>r.status===s).length}</strong></button>`).join('');
}
function monthBuckets(items,dateField){const [year,month]=billingDay(new Date()).split('-').map(Number),out=[];for(let i=11;i>=0;i--){const d=new Date(year,month-1-i,1);out.push({key:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`,label:d.toLocaleDateString('es-ES',{month:'short'}),value:0})}const map=new Map(out.map(x=>[x.key,x]));items.forEach(item=>{const raw=item[dateField];if(!raw)return;const key=billingDay(raw).slice(0,7);if(map.has(key))map.get(key).value++});return out}
function renderMonthlyChart(targetId,items,dateField,totalId){const buckets=monthBuckets(items,dateField),max=Math.max(1,...buckets.map(x=>x.value));$(totalId).textContent=buckets.reduce((n,x)=>n+x.value,0);$(targetId).innerHTML=`<div class="chart-y-axis"><span>${max}</span><span>${Math.round(max*.66)}</span><span>${Math.round(max*.33)}</span><span>0</span></div><div class="chart-bars">${buckets.map(x=>`<div class="chart-column" title="${x.label}: ${x.value}"><div class="chart-bar-track"><span class="chart-bar" style="height:${Math.max(x.value?3:0,x.value/max*100)}%"></span></div><small>${x.label}</small></div>`).join('')}</div>`}
function renderAnalytics(){const billableBulletins=records.filter(r=>Boolean(r.fecha_facturacion)&&['6. Facturación','7. Finalizados'].includes(r.status));renderMonthlyChart('bulletinsChart',billableBulletins,'fecha_facturacion','monthlyBulletinsTotal');renderMonthlyChart('associatesChart',associates,'created_at','monthlyAssociatesTotal')}
function renderStats(){const counts=countsByStatus(),active=records.filter(r=>r.status!=='7. Finalizados').length;const cards=[['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect opacity=".28" x="3.5" y="4" width="17" height="16" rx="2"/><rect x="7" y="8" width="10" height="1.9" rx=".95"/><rect x="7" y="11.8" width="10" height="1.9" rx=".95"/><rect x="7" y="15.6" width="6.5" height="1.9" rx=".95"/></svg>','Total boletines',records.length,'Expedientes compartidos','blue'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle opacity=".28" cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>','En gestión',active,'Pendientes de completar o tramitar','amber'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle opacity=".28" cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','En facturación',counts[6],'Pendientes de facturar','teal'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path opacity=".28" d="M5.5 9v9.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9z"/><rect x="3.5" y="4.5" width="17" height="4.5" rx="1.2"/><rect x="10" y="12" width="4" height="1.9" rx=".95"/></svg>','Finalizados',counts[7],'Boletines finalizados','violet']];$('stats').innerHTML=cards.map(([ic,l,n,sub,color])=>`<article class="stat"><span class="stat-icon ${color}">${ic}</span><div class="stat-copy"><div class="label">${l}</div><div class="num">${n}</div><div class="sub">${sub}</div></div></article>`).join('')}
function renderStatus(){const counts=countsByStatus(),total=records.length;let start=0;const parts=counts.map((n,i)=>{const from=total?start/total*100:0;start+=n;return `${STATUS_COLORS[i]} ${from}% ${total?start/total*100:0}%`});$('statusDonut').style.background=total?`conic-gradient(${parts.join(',')})`:'conic-gradient(#e9eef4 0 100%)';$('donutTotal').textContent=total;$('statusLegend').innerHTML=STATUSES.map((s,i)=>`<button class="legend-item" data-status-pick="${esc(s)}"><span class="legend-dot" style="background:${STATUS_COLORS[i]}"></span><span>${esc(s)}</span><strong class="legend-count">${counts[i]}</strong></button>`).join('')}

function chatButton(kind,r){const comments=commentMap(kind)[r.id]||[];const has=comments.length>0;const unread=unreadFor(kind,r.id);return `<button type="button" class="row-chat-button ${has?'has-comments':''} ${unread?'has-unread':''}" data-chat-open="${kind}" data-record-id="${r.id}" title="${comments.length?comments.length+' comentario(s)':'Abrir chat'}" aria-label="Abrir chat de ${esc(kind==='bulletin'?bulletinLabel(r):r.number||r.client||'registro')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path opacity=".28" d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v9a2.5 2.5 0 0 1-2.5 2.5H10l-5.5 4v-4.4A2.5 2.5 0 0 1 4 14.5z"/><circle cx="8.5" cy="10" r="1.2"/><circle cx="12" cy="10" r="1.2"/><circle cx="15.5" cy="10" r="1.2"/></svg>${unread?`<i>${unread>9?'9+':unread}</i>`:''}</button>`}
function primaryRecordHeader(kind){return kind==='bulletin'?'<th class="mtd-col" scope="col">MTD y esquema</th>':'<th class="ref-col" scope="col">Referencia</th>'}
function primaryRecordCell(kind,r){
 if(kind!=='bulletin')return recordRefCell(kind,r);
 return `<td class="mtd-col"><button type="button" class="row-mtd" data-mtd-record="${esc(r.id)}" data-mtd-label="${esc(bulletinLabel(r))}" aria-label="Crear MTD y esquema: ${esc(bulletinLabel(r))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" opacity=".22" d="M5 3h10l4 4v14H5z"/><path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"/></svg>Crear MTD y esquema</button></td>`;
}
let openingRowMtd=false;
async function openRowMtd(button){
 const id=button.dataset.mtdRecord,currentUser=user?.id;
 const current=()=>currentUser&&user?.id===currentUser&&view==='boletines'&&moduleRecord('bulletin',id)&&$('allRows').querySelector(`[data-mtd-record="${CSS.escape(id)}"]`);
 if(!sb||!current()||openingRowMtd)return;
 openingRowMtd=true;button.setAttribute('aria-busy','true');
 try{
  const {data,error}=await sb.rpc('mtd_pack_permiso',{p_accion:'editar'});
  if(!current())return;
  if(error)throw error;
  if(data!==true){toast('Tu cuenta no tiene permiso para crear una memoria MTD.');return;}
  const {openPack}=await import('./mtd-pack.mjs?v=1');
  if(current())await openPack({sb,recordId:id,styleEligible:false});
 }catch{if(current())toast('No se ha podido abrir la memoria MTD.');}
 finally{openingRowMtd=false;button.removeAttribute('aria-busy');}
}
function recordRefCell(kind,r){const attr=kind==='bulletin'?'data-detail':kind==='auto'?'data-auto-detail':'data-exp-detail';const label=esc(r.number||'la ficha');return `<td class="ref-col"><button type="button" class="record-ref-link" ${attr}="${esc(r.id)}" title="Ver ficha de ${label}" aria-label="Ver ficha de ${label}">${esc(r.number||'—')}</button></td>`}
function moduleActionCell(r,kind){
 const detailAttr=kind==='auto'?'data-auto-detail':'data-exp-detail';
 const editAttr=kind==='auto'?'data-auto-edit':'data-exp-edit';
 const deleteAttr=kind==='auto'?'data-delete-auto':'data-delete-exp';
 return `<div class="record-actions"><button type="button" class="icon-action icon-view" ${detailAttr}="${r.id}" title="Ver seguimiento" aria-label="Ver seguimiento"><svg viewBox="0 0 24 24" aria-hidden="true"><path opacity=".28" d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg></button><button type="button" class="icon-action icon-edit" ${editAttr}="${r.id}" title="Editar" aria-label="Editar"><svg viewBox="0 0 24 24" aria-hidden="true"><path opacity=".28" d="M4 20l1-4L16.5 4.5a2.12 2.12 0 0 1 3 3L8 19z"/><path d="M14.8 6.2l3 3-1.7 1.7-3-3z"/></svg></button><button type="button" class="icon-action icon-delete" ${deleteAttr}="${r.id}" data-delete-label="${esc(r.number)}" title="Eliminar" aria-label="Eliminar"><svg viewBox="0 0 24 24" aria-hidden="true"><path opacity=".28" d="M5 6l1 14a1.5 1.5 0 0 0 1.5 1.4h9A1.5 1.5 0 0 0 18 20l1-14z"/><rect x="3.2" y="5.1" width="17.6" height="1.9" rx=".95"/><path d="M8.5 6V4.6A1.6 1.6 0 0 1 10.1 3h3.8a1.6 1.6 0 0 1 1.6 1.6V6h-1.9V4.9h-3.2V6z"/></svg></button></div>`;
}

function actionCell(r){return `<div class="record-actions"><button type="button" class="icon-action icon-view" data-detail="${r.id}" title="Ver seguimiento" aria-label="Ver seguimiento"><svg viewBox="0 0 24 24" aria-hidden="true"><path opacity=".28" d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg></button><button type="button" class="icon-action icon-edit" data-edit="${r.id}" title="Editar" aria-label="Editar"><svg viewBox="0 0 24 24" aria-hidden="true"><path opacity=".28" d="M4 20l1-4L16.5 4.5a2.12 2.12 0 0 1 3 3L8 19z"/><path d="M14.8 6.2l3 3-1.7 1.7-3-3z"/></svg></button><button type="button" class="icon-action icon-delete" data-delete-bulletin="${r.id}" data-delete-label="${esc(bulletinLabel(r))}" title="Eliminar" aria-label="Eliminar"><svg viewBox="0 0 24 24" aria-hidden="true"><path opacity=".28" d="M5 6l1 14a1.5 1.5 0 0 0 1.5 1.4h9A1.5 1.5 0 0 0 18 20l1-14z"/><rect x="3.2" y="5.1" width="17.6" height="1.9" rx=".95"/><path d="M8.5 6V4.6A1.6 1.6 0 0 1 10.1 3h3.8a1.6 1.6 0 0 1 1.6 1.6V6h-1.9V4.9h-3.2V6z"/></svg></button></div>`}
function rowRecent(r){return `<tr><td><b>${esc(bulletinLabel(r))}</b>${commentUnreadBadge('bulletin',r.id)}</td><td>${esc(r.company)}<br><span class="muted-cell">${esc(r.client)}</span></td><td>${esc(r.type||'—')}</td><td>${statusControl(r)}</td><td>${billingDateControl(r.id,r.fecha_facturacion,'bulletin')}</td><td>${serviceCostControl(r)}</td><td>${esc(r.updated||'—')}</td><td>${esc(person(r.created_by))}</td><td>${actionCell(r)}</td></tr>`}
const normalizeSearch=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const searchTerms=query=>normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
function matchSearch(terms,fields){
 if(!terms.length)return true;
 const haystack=normalizeSearch(fields.join(' '));
 return terms.every(term=>haystack.includes(term));
}
const searchScopeLabels={
  boletines:'boletines',
  expedientes:'expedientes',
  autoconsumos:'autoconsumos',
  empresas:'asociados'
};
function updateHeaderSearchScope(){
  const scope=searchScopeLabels[view],input=$('globalSearch');
  input.value='';
  input.placeholder=scope?`Buscar en ${scope}…`:'Boletines, expedientes, autoconsumos y asociados…';
  input.setAttribute('aria-label',scope?`Buscar en ${scope}`:'Buscar en los cuatro módulos');
  $('globalSearchForm').setAttribute('aria-label',scope?`Búsqueda en ${scope}`:'Búsqueda global');
  closeGlobalSearch();
  $('globalSearchGroups').replaceChildren();
  $('globalSearchSummary').textContent='';
}
function globalSearchGroups(query){
  const terms=searchTerms(query);
  if(!terms.length||!user)return [];
  const fileFields=r=>[r.number,r.company,r.client,r.address,r.type,r.peticion];
  const fileMeta=r=>[r.client,r.company,r.status,r.peticion?`Petición: ${r.peticion}`:''];
  const modules=[
    {view:'boletines',title:'Boletines',rows:records,fields:r=>fileFields(r).slice(1),name:bulletinLabel,meta:r=>[r.company===bulletinLabel(r)?'':r.company,r.status,r.peticion?`Petición: ${r.peticion}`:''],open:openDetail},
    {view:'expedientes',title:'Expedientes',rows:expRecords,fields:fileFields,name:r=>r.number,meta:fileMeta,open:openExpDetail},
    {view:'autoconsumos',title:'Autoconsumos',rows:autoRecords,fields:fileFields,name:r=>r.number,meta:fileMeta,open:openAutoDetail},
    {view:'empresas',title:'Asociados',rows:associates,fields:r=>[r.nombre,r.codigo_empresa,r.cif_nif,r.direccion,r.cp,r.poblacion],name:r=>r.nombre,meta:r=>[r.codigo_empresa,r.poblacion],open:showAssociateResult}
  ];
  // Solo las vistas de los cuatro módulos acotan la búsqueda; el resto (Dashboard,
  // Novedades, Chat) busca en los cuatro módulos, como indica el propio buscador.
  return modules.filter(group=>!searchScopeLabels[view]||group.view===view).map(group=>({...group,rows:group.rows.filter(row=>{
    return matchSearch(terms,group.fields(row));
  })}));
}
function showAssociateResult(id){
  if(!associates.some(a=>a.id===id))return;
  show('empresas');
  const card=$(`associate-${id}`);
  if(card){
    card.open=true;
    card.querySelector('summary').focus({preventScroll:true});
    card.scrollIntoView({block:'nearest'});
  }
}
function closeGlobalSearch(){
  $('globalSearchPanel').hidden=true;
  $('globalSearchSubmit').setAttribute('aria-expanded','false');
}
function renderGlobalSearch({submitted=false}={}){
  const query=$('globalSearch').value.trim(),panel=$('globalSearchPanel');
  if(!query&&!submitted){closeGlobalSearch();return;}
  const groups=globalSearchGroups(query), host=$('globalSearchGroups');
  const count=groups.reduce((sum,group)=>sum+group.rows.length,0);
  const scope=searchScopeLabels[view];
  $('globalSearchSummary').textContent=!query?'Escribe lo que quieres buscar.':count===0?`No hay resultados en ${scope||'los cuatro módulos'}.`:`${count} ${count===1?'resultado':'resultados'}`;
  const fragment=document.createDocumentFragment();
  for(const group of groups){
    const section=document.createElement('section');
    const heading=document.createElement('h2');
    heading.textContent=`${group.title} (${group.rows.length})`;
    section.append(heading);
    if(group.rows.length){
      const list=document.createElement('ul');
      for(const row of group.rows){
        const item=document.createElement('li'), button=document.createElement('button');
        button.type='button';
        const name=document.createElement('strong'), meta=document.createElement('span');
        name.textContent=group.name(row)||'Sin nombre';
        meta.textContent=group.meta(row).filter(Boolean).join(' · ');
        button.append(name,meta);
        button.addEventListener('click',()=>{
          $('globalSearch').focus();
          closeGlobalSearch();
          group.open(row.id);
        });
        item.append(button);
        list.append(item);
      }
      section.append(list);
    }
    fragment.append(section);
  }
  host.replaceChildren(fragment);
  panel.hidden=false;
  panel.scrollTop=0;
  $('globalSearchSubmit').setAttribute('aria-expanded','true');
}
$('globalSearch').addEventListener('input',()=>renderGlobalSearch());
$('globalSearch').addEventListener('focus',()=>renderGlobalSearch());
$('globalSearchForm').addEventListener('submit',e=>{e.preventDefault();renderGlobalSearch({submitted:true});});
$('globalSearchForm').addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('globalSearchPanel').hidden){e.preventDefault();$('globalSearch').focus();closeGlobalSearch();}
});
$('globalSearchForm').addEventListener('focusout',e=>{
  if(e.relatedTarget&&!$('globalSearchForm').contains(e.relatedTarget))closeGlobalSearch();
});
document.addEventListener('pointerdown',e=>{
  if(!$('globalSearchForm').contains(e.target))closeGlobalSearch();
});

const MODULE_LISTS={
 bulletin:{search:'search',section:'listView',message:'No hay boletines que coincidan con la búsqueda o el filtro.'},
 auto:{search:'autoSearch',section:'autoconsumosView',message:'No hay autoconsumos que coincidan con la búsqueda o el filtro.'},
 exp:{search:'expSearch',section:'expedientesView',message:'No hay expedientes que coincidan con la búsqueda o el filtro.'},
};
function listRecords(kind){return kind==='bulletin'?records:kind==='auto'?autoRecords:expRecords}
function listStatus(kind){return kind==='bulletin'?selectedStatus:kind==='auto'?selectedAutoStatus:selectedExpStatus}
function matchingListRecords(kind){
 const terms=searchTerms($(MODULE_LISTS[kind].search).value),status=listStatus(kind);
 return listRecords(kind).filter(r=>(!status||r.status===status)&&matchSearch(terms,[kind==='bulletin'?'':r.number,r.company,r.client,r.address,r.type,r.peticion]));
}
function renderListEmpty(kind,count){
 const section=$(MODULE_LISTS[kind].section),empty=$(kind+'ListEmpty'),text=count?'':MODULE_LISTS[kind].message;
 if(empty.textContent!==text)empty.textContent=text;
 section.classList.toggle('module-list-empty',!count);
}
function revealNewRecord(kind,id){
 const record=moduleRecord(kind,id),spec=MODULE_LISTS[kind];
 if(!record||$(spec.section).hidden||matchingListRecords(kind).some(r=>r.id===id))return false;
 $(spec.search).value='';
 if(kind==='bulletin')selectedStatus='';else if(kind==='auto')selectedAutoStatus='';else selectedExpStatus='';
 if(kind==='bulletin'){renderStatusNav();renderTables();}
 else if(kind==='auto'){renderAutoStatusNav();renderAutoTables();}
 else{renderExpStatusNav();renderExpTables();}
 return true;
}
function billingDateControl(id,value,kind){return dateEditorButton(kind,id,billingDay(value),'billing')}
const RECORD_TABLES={bulletin:'boletines',auto:'autoconsumos',exp:'expedientes'};
function moduleRecord(kind,id){return listRecords(kind).find(r=>r.id===id)}
const formSnapshots=new Map();
function clearSaveError(formId){const msg=$(formId).querySelector('.record-save-message');if(msg)msg.hidden=true}
function showSaveError(formId,error){
 const form=$(formId);let msg=form.querySelector('.record-save-message');
 if(!msg){msg=document.createElement('p');msg.className='form-error record-save-message';msg.setAttribute('role','alert');form.querySelector('[type=submit]').parentElement.before(msg)}
 msg.textContent=`No se pudo guardar. ${error.message||error}`;msg.hidden=false;msg.scrollIntoView({block:'nearest'});
}
function validateRequiredText(form){
 for(const input of form.querySelectorAll('input[required]')){
  if(['text','email','tel'].includes(input.type))input.value=input.value.trim();
 }
 return form.reportValidity();
}
function warnDuplicateReference(kind,fieldId,recordId){
 const field=$(fieldId),value=field.value.trim().toLowerCase();
 const current=moduleRecord(kind,recordId);
 if(recordId&&String(current?.number??'').trim().toLowerCase()===value)return true;
 if(!value||!listRecords(kind).some(r=>r.id!==recordId&&String(r.number??'').trim().toLowerCase()===value))return true;
 if(confirm('Ya existe esta referencia en el mismo apartado. ¿Quieres guardar de todos modos?'))return true;
 field.focus();return false;
}
function showSaveNotice(text,{focus=true}={}){
 clearTimeout(toast.timer);
 $('toast').classList.remove('show');
 $('toast').textContent='';
 $('saveNotice').hidden=false;
 const notice=$('saveNoticeText');notice.textContent=text;
 if(focus){notice.setAttribute('tabindex','-1');notice.focus();}
}
$('dismissSaveNotice').addEventListener('click',()=>{
 const target=document.querySelector('main > section:not([hidden]) h1');
 if(target){target.setAttribute('tabindex','-1');target.focus();}
 $('saveNotice').hidden=true;$('saveNoticeText').textContent='';
});
async function saveHistory(table,values){
 try{const {error}=await sb.from(table).insert(values);return !error;}
 catch{return false;}
}
function resetRecordSaveControls(formId){
 for(const control of ($(formId).querySelectorAll('[data-record-saving]'))){
  control.disabled=false;delete control.dataset.recordSaving;
 }
}
function beginRecordSave(formId,dialogId){
 const session=formSnapshots.get(formId),dialog=$(dialogId),worker=user.id,originView=view;
 for(const control of $(formId).querySelectorAll('input,select,textarea,[type=submit]')){
  if(!control.disabled){control.dataset.recordSaving='';control.disabled=true;}
 }
 const same=()=>formSnapshots.get(formId)===session&&user?.id===worker;
 return {same,active:()=>same()&&dialog.open,end:()=>{if(same())resetRecordSaveControls(formId)},
  mayReveal:()=>same()&&!document.querySelector('dialog:modal')&&view===originView};
}
async function finishRecordSave(kind,dialogId,operation,{createdId,isNew=Boolean(createdId),historySaved=true,label,updated}){
 const active=operation.active();
 if(active)$(dialogId).close();
 let refreshed=true,filtersCleared=false;
 try{await load();if(createdId&&active&&operation.mayReveal())filtersCleared=revealNewRecord(kind,createdId);}
 catch{refreshed=false;}
 if(!historySaved){
  if(isNew)showSaveNotice(`Se guardó ${label}, pero no se pudo registrar el historial inicial. No vuelvas a crear la ficha.${refreshed?'':' Recarga la página para actualizar el listado.'}`,{focus:false});
  else showSaveNotice(`Se guardaron los cambios, pero no se pudo confirmar el movimiento en el historial. No repitas el cambio.${refreshed?'':' Recarga la página para actualizar el listado.'}`,{focus:false});
  return;
 }
 if(!refreshed){toast('Cambios guardados. Recarga la página para actualizar la lista.');return;}
 toast(isNew?`Se guardó ${label}.${filtersCleared?' Se han limpiado los filtros para mostrar la nueva ficha.':''}`:updated);
 return true;
}
function rememberForm(formId,record,payload){clearSaveError(formId);formSnapshots.set(formId,{record:record?{...record}:null,initial:payload})}
function changedFormFields(formId,id,payload){
 const {record,initial}=formSnapshots.get(formId)||{};
 if(!id)return {record:null,patch:payload};
 if(record?.id!==id)throw new Error('Cierra la ficha y vuelve a abrirla antes de guardar.');
 const patch=Object.fromEntries(Object.entries(payload).filter(([key,value])=>value!==initial[key]));
 // The form starts with the linked associate's current name, not the historical label.
 // When the user chooses a reused historical name, the existing database trigger
 // deliberately ignores unchanged empresa; send the intended stable ID ourselves.
 if(patch.empresa!==undefined&&patch.empresa===record.empresa&&Object.hasOwn(record,'asociado_id')){
  if(associatesError)throw new Error('No se puede comprobar el asociado. Actualiza el directorio y vuelve a intentarlo.');
  const name=associateNameKey(patch.empresa),associate=associatesByName.get(name);
  if(associate===null)throw new Error('Hay varios asociados con ese nombre. Revisa el directorio antes de guardar.');
  patch.asociado_id=associate?.id??null;
 }
 return {record,patch};
}
async function guardedUpdate(table,old,payload,extra={}){
 if(!old?.id)throw new Error('La ficha ya no está disponible. Actualiza la lista.');
 if(!Object.keys(payload).length)return;
 // The predicate and write are a single statement. Snapshot only columns we intend to change,
 // so work in separate fields merges without allowing a silent overwrite of the same field.
 let query=sb.from(table).update(table==='asociados'?payload:{...payload,updated_at:new Date().toISOString()}).eq('id',old.id);
 for(const [key,value] of Object.entries({...Object.fromEntries(Object.keys(payload).map(key=>[key,old[key]])),...extra})){
  query=value==null?query.is(key,null):query.eq(key,value);
 }
 const {data,error}=await query.select('id').maybeSingle();
 if(error)throw error;
 if(!data?.id)throw new Error(table==='asociados'?'La ficha ha cambiado, ya no existe o tu cuenta no tiene permiso para editarla. Conserva lo que has escrito y vuelve a abrir la ficha antes de intentarlo de nuevo.':'La ficha ha cambiado o ya no está disponible. Conserva lo que has escrito y vuelve a abrir la ficha antes de intentarlo de nuevo.');
}
function isClosedStatus(status,kind){return kind==='bulletin'?['6. Facturación','7. Finalizados'].includes(status):kind==='auto'?['5. Facturación','6. Finalizados'].includes(status):['10. Facturar','9. Finalizado'].includes(status)}
function formatCreatedDate(value){return value?new Date(value).toLocaleDateString('es-ES'):''}
function readonlyDateCell(value){const d=String(value||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)?`${d.slice(8,10)}/${d.slice(5,7)}/${d.slice(0,4)}`:'—'}
function dateEditorButton(kind,id,value,type){
 const label=type==='billing'?'Fecha de facturación':'Fecha de tramitación';
 const date=readonlyDateCell(value);
 return `<button type="button" class="btn secondary small date-editor-trigger" data-date-editor="${type}" data-record-kind="${kind}" data-record-id="${esc(id)}" aria-label="Editar ${label.toLowerCase()}: ${date==='—'?'sin fecha':date}" title="Editar ${label.toLowerCase()}">${date==='—'?'Añadir fecha':date}</button>`;
}
function directDateControl(kind,id,value){return dateEditorButton(kind,id,value,'workflow')}
let dateEdit=null;
function openDateEditor(button){
 const {recordKind:kind,recordId:id,dateEditor:type}=button.dataset;
 const record=moduleRecord(kind,id),dialog=$('inlineDateDialog');
 if(!record||dialog.open)return;
 const billing=type==='billing',field=billing?'fecha_facturacion':'fecha_tramitacion';
 const initial=billing?billingDay(record[field]):String(record[field]||'').slice(0,10);
 dateEdit={record:{...record},kind,field,billing,initial};
 $('inlineDateTitle').textContent=billing?'Fecha de facturación':'Fecha de tramitación';
 $('inlineDateReference').textContent=kind==='bulletin'?bulletinLabel(record):record.number||'';
 $('inlineDateValue').value=initial;
 $('inlineDateRemove').hidden=!record[field];
 $('inlineDateStatus').textContent='';
 dialog.showModal();
}
async function commitDateEdit(remove=false){
 const edit=dateEdit,dialog=$('inlineDateDialog'),input=$('inlineDateValue'),save=$('inlineDateSave'),clear=$('inlineDateRemove'),cancel=$('inlineDateCancel'),status=$('inlineDateStatus');
 if(!edit||!dialog.open||save.disabled)return;
 const value=input.value;
 if(!remove){
  if(!input.reportValidity())return;
  if(value===edit.initial){dialog.close();return;}
 }
 if(remove&&(!edit.record[edit.field]||!confirm('¿Quitar la fecha guardada de esta ficha?')))return;
 input.disabled=save.disabled=clear.disabled=cancel.disabled=true;
 status.textContent='Guardando…';
 try{
  const stored=remove?null:edit.billing?billingDateTimestamp(value):value;
  await guardedUpdate(RECORD_TABLES[edit.kind],edit.record,{[edit.field]:stored});
  const current=moduleRecord(edit.kind,edit.record.id);
  if(current&&current[edit.field]===edit.record[edit.field])current[edit.field]=stored;
  try{await load();toast(remove?'Fecha eliminada':'Fecha guardada');}
  catch{render();toast('Fecha guardada. Recarga la página para actualizar el listado.');}
  dialog.close();
 }catch(err){
  status.textContent=`No se pudo confirmar la fecha: ${err.message||err}`;
 }finally{input.disabled=save.disabled=clear.disabled=cancel.disabled=false;}
}
// Keep the exact value originally shown in each input, even when Realtime advances the list snapshot.
const INLINE_TEXT='[data-workflow-petition],[data-billing-field]';
const inlineEditAttempts=new Map(),deferredInlineTables=new Set();
const inlineBodyByKind={bulletin:'allRows',auto:'autoRows',exp:'expRows'};
const inlineViewByKind={bulletin:'boletines',auto:'autoconsumos',exp:'expedientes'};
const inlineKey=(kind,id,field)=>`${kind}:${id}:${field}`;
let inlinePointer=null;
function deferInlineTable(kind){
 const body=$(inlineBodyByKind[kind]),active=document.activeElement;
 if((active?.matches(INLINE_TEXT)&&body.contains(active))||inlinePointer?.body===body){
  deferredInlineTables.add(kind);return true;
 }
 deferredInlineTables.delete(kind);return false;
}
function replaceInlineRows(body,html){
 const active=document.activeElement;
 let target=null;
 if(body.contains(active)){
  const cell=active.closest('td'),ref=cell?.parentElement.querySelector('[data-mtd-record],.record-ref-link');
  const module=['data-mtd-record','data-detail','data-auto-detail','data-exp-detail'].find(key=>ref?.hasAttribute(key));
  if(module)target={module,id:ref.getAttribute(module),column:cell.cellIndex,tag:active.tagName,
   attrs:active.getAttributeNames().filter(key=>key.startsWith('data-')&&key!=='data-confirmed-base'),active};
 }
 body.innerHTML=html;
 if(!target)return;
 const {module,id,column,tag,attrs}=target;
 const anchor=body.querySelector(`[${module}="${CSS.escape(id)}"]`),row=anchor?.closest('tr');
 const cell=row?.cells[column];
 const same=cell&&[...cell.querySelectorAll(tag)].find(el=>attrs.length&&attrs.every(key=>el.getAttribute(key)===target.active.getAttribute(key)));
 (same||cell?.querySelector(INLINE_TEXT)||anchor)?.focus({preventScroll:true});
}
function renderInlineModule(kind){
 if(view!==inlineViewByKind[kind])return;
 ({bulletin:renderTables,auto:renderAutoTables,exp:renderExpTables})[kind]();
}
function flushInlineTables(){
 for(const kind of deferredInlineTables)renderInlineModule(kind);
}
function inlineTextParts(control){
 const {workflowPetition,billingField,recordId:id,field='peticion'}=control.dataset;
 const kind=workflowPetition||billingField;
 return {kind,id,field,key:inlineKey(kind,id,field)};
}
function inlineTextControl(kind,id,field,saved,placeholder,workflow=false){
 const current=saved??null,key=inlineKey(kind,id,field);
 let pending=inlineEditAttempts.get(key);
 if(pending?.phase==='failed'&&pending.text.trim()===String(current??'')){inlineEditAttempts.delete(key);pending=null;}
 const failed=pending?.phase==='failed';
 const conflict=failed&&pending.base!==current;
 const errorId=`inline-${kind}-${id}-${field}`;
 const attrs=workflow?`data-workflow-petition="${kind}"`:`data-billing-field="${kind}" data-field="${field}"`;
 const input=`<input class="${workflow?'workflow-petition-input':'billing-inline-input'}${failed?' unsaved-change':''}" type="text" value="${esc(pending?.text??current)}" placeholder="${esc(placeholder)}" ${attrs} data-record-id="${esc(id)}" data-inline-base="${esc(JSON.stringify(pending?pending.base:current))}"${field==='peticion'?' aria-label="Petición"':''}${failed?` aria-invalid="true" aria-describedby="${esc(errorId)}"`:''}${pending?.phase==='saving'?' disabled':''}>`;
 if(!failed)return input;
 const status=conflict?`Otra persona cambió el dato. Guardado: «${current||'vacío'}». Tu texto sigue en la casilla.`:'No se pudo confirmar el guardado. Tu texto sigue en la casilla.';
 return `${input}<div class="inline-edit-status"><span id="${esc(errorId)}" role="status">${esc(status)}</span><button type="button" data-inline-action="${conflict?'replace':'retry'}" data-confirmed-base="${esc(JSON.stringify(current))}">${conflict?'Guardar mi texto':'Reintentar'}</button><button type="button" data-inline-action="discard">Usar dato guardado</button></div>`;
}
function petitionControl(kind,id,value){return inlineTextControl(kind,id,'peticion',value,'Escribir petición…',true)}
async function saveInlineText(control,explicitBase){
 const {kind,id,field,key}=inlineTextParts(control),record=moduleRecord(kind,id),prior=inlineEditAttempts.get(key),text=control.value;
 if(control.disabled||prior?.phase==='saving')return;
 // An unsuccessful attempt never rebases itself. Replacing a newer value needs an explicit click on the displayed comparison.
 const base=explicitBase!==undefined?explicitBase:prior?prior.base:JSON.parse(control.dataset.inlineBase);
 const current=record?.[field]??null,value=text.trim()||null;
 const attempt={base,text,phase:'saving'};
 if(!record||current!==base){
  attempt.phase='failed';inlineEditAttempts.set(key,attempt);
  setTimeout(()=>renderInlineModule(kind),0);
  toast(record?'El dato cambió. Revisa el valor guardado antes de decidir.':'La ficha ya no está en la lista. No se guardó el texto.');
  return;
 }
 if(value===current){inlineEditAttempts.delete(key);renderInlineModule(kind);return;}
 inlineEditAttempts.set(key,attempt);control.disabled=true;
 try{
  await guardedUpdate(RECORD_TABLES[kind],{...record,[field]:base},{[field]:value});
  const latest=moduleRecord(kind,id);
  if(latest&&latest[field]===record[field])latest[field]=value;
  inlineEditAttempts.delete(key);
  try{await load();toast(field==='peticion'?'Petición guardada':'Dato de facturación guardado');}
  catch{toast('Se guardó el cambio. Recarga la página para actualizar el listado.');}
 }catch{
  attempt.phase='failed';
  try{await load();}catch{/* The original guard still applies on retry. */}
  toast('No se pudo confirmar el guardado. Tu texto sigue en la casilla si la ficha continúa en el listado.');
 }finally{
  control.disabled=false;renderInlineModule(kind);
 }
}
function inlineTextAction(button){
 const control=button.closest('.inline-edit-status')?.previousElementSibling;
 if(!control?.matches(INLINE_TEXT))return;
 const {kind,key}=inlineTextParts(control);
 if(button.dataset.inlineAction==='discard'){
  inlineEditAttempts.delete(key);renderInlineModule(kind);
  const next=[...$(inlineBodyByKind[kind]).querySelectorAll(INLINE_TEXT)].find(input=>inlineTextParts(input).key===key);
  next?.focus({preventScroll:true});return;
 }
 void saveInlineText(control,button.dataset.inlineAction==='replace'?JSON.parse(button.dataset.confirmedBase):undefined);
}

function associateEmailCell(kind,r,badge=''){
 const name=r.company||'—';
 return `<div class="row-associate-email"><span class="row-associate-name">${esc(name)}${badge}</span><button type="button" class="row-email-button" data-record-email="${kind}" data-record-id="${esc(r.id)}" aria-label="Escribir correo: ${esc(r.company||(kind==='bulletin'?bulletinLabel(r):r.number)||'asociado')}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect opacity=".28" x="3" y="5" width="18" height="14" rx="2"/><path d="M12 13 3.4 6.9A2 2 0 0 1 5 6h14a2 2 0 0 1 1.6.9z"/></svg><span>Escribir correo</span></button></div>`;
}
function finalizedStatusFor(kind){return kind==='bulletin'?'7. Finalizados':kind==='auto'?'6. Finalizados':'9. Finalizado'}
function isFinalizedMode(kind){const value=kind==='bulletin'?(selectedStatus):kind==='auto'?(selectedAutoStatus):(selectedExpStatus);return value===finalizedStatusFor(kind)}
function facturadoControl(kind,id,value){const v=value||'pending';return `<select class="facturado-select facturado-${v}" data-facturado="${kind}" data-record-id="${id}" aria-label="¿Facturado?"><option value="yes" ${v==='yes'?'selected':''}>✓ Sí</option><option value="no" ${v==='no'?'selected':''}>✕ No</option><option value="na" ${v==='na'?'selected':''}>— No aplica</option><option value="pending" ${v==='pending'?'selected':''}>? Pendiente</option></select>`}
function finalizedHeader(kind){const root=kind==='bulletin'?'#listView':kind==='auto'?'#autoconsumosView':'#expedientesView';const tr=document.querySelector(`${root} thead tr`);if(tr)tr.innerHTML=primaryRecordHeader(kind)+'<th class="chat-col">Chat</th><th>Nombre cliente</th><th>Fecha tramitación</th><th>¿Enviado?</th><th>Registro</th><th>Expediente</th><th>Empresa instaladora</th><th>Petición</th><th>Estado</th><th>Coste servicio</th><th>¿Facturado?</th><th>Acciones</th>';setupResizableColumns(document.querySelector(root))}
function finalizedRow(r,kind){const action=kind==='bulletin'?actionCell(r):moduleActionCell(r,kind);return `<tr>${primaryRecordCell(kind,r)}<td class="chat-col">${chatButton(kind,r)}</td><td>${esc(r.client||'—')}</td><td>${directDateControl(kind,r.id,r.fecha_tramitacion)}</td><td>${billingSentControl(kind,r.id,r.enviado)}</td><td>${billingTextField(kind,r.id,'registro',r.registro,'Escribir registro…')}</td><td>${billingTextField(kind,r.id,'expediente',r.expediente,'Escribir expediente…')}</td><td>${associateEmailCell(kind,r,commentUnreadBadge(kind,r.id))}</td><td>${billingTextField(kind,r.id,'peticion',r.peticion,'Escribir petición…')}</td><td>${billingStatusControl(r,kind)}</td><td>${billingCostControl(kind,r.id,r.coste_servicio)}</td><td>${facturadoControl(kind,r.id,r.facturado)}</td><td>${action}</td></tr>`}

const madridDayFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'});
function billingDay(value){
 if(!value)return '';
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const date=new Date(value);if(Number.isNaN(date.getTime()))return '';
 const parts=Object.fromEntries(madridDayFormat.formatToParts(date).map(p=>[p.type,p.value]));
 return `${parts.year}-${parts.month}-${parts.day}`;
}
const BILLING_DATE_ERROR='Revisa la fecha de facturación: el año debe tener cuatro cifras y ser 1900 o posterior.';
function billingDateTimestamp(value){
 if(!value)return null;
 const date=new Date(`${value}T12:00:00.000Z`);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01'||value>'9999-12-31'||
    !Number.isFinite(date.valueOf())||date.toISOString().slice(0,10)!==value)throw new Error(BILLING_DATE_ERROR);
 return date.toISOString();
}
function applyBillingTransition(kind,old,patch){
 if(patch.estado!==billingStatusFor(kind)||old?.status===patch.estado)return {};
 // Only a transition into billing can assign a missing date. Keep both an explicit new
 // date and any existing date. An explicit clear can be made once in the billing state.
 if(!patch.fecha_facturacion){
  if(old?.fecha_facturacion){if(patch.fecha_facturacion===null)delete patch.fecha_facturacion}
  else patch.fecha_facturacion=new Date().toISOString();
 }
 return {fecha_facturacion:old?.fecha_facturacion};
}
function billingStatusFor(kind){return kind==='bulletin'?'6. Facturación':kind==='auto'?'5. Facturación':'10. Facturar'}
function isBillingMode(kind){const value=kind==='bulletin'?(selectedStatus):kind==='auto'?(selectedAutoStatus):(selectedExpStatus);return value===billingStatusFor(kind)}
function billingStatusControl(r,kind){
 if(kind==='bulletin')return statusControl(r,true);
 const states=kind==='auto'?AUTO_STATUSES:EXP_STATUSES,colors=kind==='auto'?AUTO_COLORS:EXP_COLORS,attr=kind==='auto'?'data-auto-status-change':'data-exp-status-change';
 const color=statusColorValue(r.status,states,colors);
 return moduleStatusLabel(r.status,color,`<select class="status-control state-colored" style="--state-color:${color}" ${attr}="${r.id}" aria-label="Cambiar estado de ${esc(r.number)}">${states.map(x=>`<option ${x===r.status?'selected':''}>${esc(x)}</option>`).join('')}</select>`);
}
function billingTextField(kind,id,field,value,placeholder){return inlineTextControl(kind,id,field,value,placeholder)}
function billingSentControl(kind,id,value){const yes=value===true||value==='true';return `<select class="billing-sent-select ${yes?'is-sent':'is-not-sent'}" data-billing-sent="${kind}" data-record-id="${id}" aria-label="¿Enviado?"><option value="false" ${!yes?'selected':''}>✕ No</option><option value="true" ${yes?'selected':''}>✓ Sí</option></select>`}
const AUTO_SERVICE_COST_OPTIONS=["AUTO 01 sin preparación de memoria","AUTO 02 con preparación de memoria","AUTO 03 con preparación de memoria + memoria modificación BT","AUTOCOLCON con preparación de memoria instalación colectiva","AUTOCOLSIN sin preparación memoria instalación colectiva","NO FACTURAR"];
function billingCostControl(kind,id,value){const options=kind==='auto'?AUTO_SERVICE_COST_OPTIONS:SERVICE_COST_OPTIONS;return `<select class="billing-cost-select" data-billing-cost="${kind}" data-record-id="${id}" aria-label="Coste servicio"><option value="">Seleccionar coste…</option>${options.map(x=>`<option value="${esc(x)}" ${value===x?'selected':''}>${esc(x)}</option>`).join('')}</select>`}
function billingHeader(kind){const root=kind==='bulletin'?'#listView':kind==='auto'?'#autoconsumosView':'#expedientesView';const tr=document.querySelector(`${root} thead tr`);if(tr)tr.innerHTML=primaryRecordHeader(kind)+'<th class="chat-col">Chat</th><th>Fecha tramitación</th><th>¿Enviado?</th><th>Registro</th><th>Expediente</th><th>Empresa instaladora</th><th>Petición</th><th>Coste servicio</th><th>Notas</th><th>Estado</th><th>Usuario creador</th><th>Acciones</th>';setupResizableColumns(document.querySelector(root))}
function billingRow(r,kind){const createdBy=person(r.created_by)||'No registrado';const action=kind==='bulletin'?actionCell(r):moduleActionCell(r,kind);return `<tr>${primaryRecordCell(kind,r)}<td class="chat-col">${chatButton(kind,r)}</td><td>${directDateControl(kind,r.id,r.fecha_tramitacion)}</td><td>${billingSentControl(kind,r.id,r.enviado)}</td><td>${billingTextField(kind,r.id,'registro',r.registro,'Escribir registro…')}</td><td>${billingTextField(kind,r.id,'expediente',r.expediente,'Escribir expediente…')}</td><td>${associateEmailCell(kind,r,commentUnreadBadge(kind,r.id))}</td><td>${billingTextField(kind,r.id,'peticion',r.peticion,'Escribir petición…')}</td><td>${billingCostControl(kind,r.id,r.coste_servicio)}</td><td>${billingTextField(kind,r.id,'notas_facturacion',r.notas_facturacion,'Escribir notas…')}</td><td>${billingStatusControl(r,kind)}</td><td>${esc(createdBy)}</td><td>${action}</td></tr>`}
function resetBillingSelect(control,field,value){
 if(!control.isConnected)return;
 if(field==='enviado'){
  const sent=value===true||value==='true';control.value=String(sent);
  control.classList.toggle('is-sent',sent);control.classList.toggle('is-not-sent',!sent);
 }else control.value=value??(field==='facturado'?'pending':'');
}
async function saveBillingData(kind,id,field,value,control){
 const old=moduleRecord(kind,id);
 control.disabled=true;
 try{
  await guardedUpdate(RECORD_TABLES[kind],old,{[field]:value});
  resetBillingSelect(control,field,value);
  try{await load();toast('Dato de facturación guardado');}
  catch{showSaveNotice('El dato de facturación se guardó, pero no se pudo actualizar el listado. Recarga la página para ver el dato guardado.',{focus:false});}
 }catch{
  resetBillingSelect(control,field,moduleRecord(kind,id)?.[field]);
  let read=true;
  try{await load();}catch{read=false;}
  resetBillingSelect(control,field,moduleRecord(kind,id)?.[field]);
  showSaveNotice(read?'No se pudo confirmar el guardado. El selector muestra el dato guardado. Si no es el que querías, vuelve a elegirlo.':'No se pudo confirmar el guardado ni actualizar el listado. El selector vuelve al último valor consultado. Recarga la página antes de reintentar.',{focus:false});
 }finally{control.disabled=false;}
}


function resizeStorageKey(){return `bp-column-widths:${user?.id||'local'}`}
function resizeTableKey(root,th,index){const section=root?.id||'listView';const label=(th.textContent||'').trim().toLowerCase().replace(/\s+/g,' ');return `${section}:${index}:${label}`}
function setupResizableColumns(root){
 if(!root)return;
 const table=root.querySelector('.table-wrap table');
 if(!table)return;
 const headers=[...table.querySelectorAll('thead th')];
 let saved={};try{saved=JSON.parse(localStorage.getItem(resizeStorageKey())||'{}')}catch{}
 headers.forEach((th,index)=>{
   const key='ref-v1:'+resizeTableKey(root,th,index);
   const width=saved[key] ?? (index>0&&headers[0]?.matches('.ref-col,.mtd-col')?saved[resizeTableKey(root,th,index-1)]:undefined);
   if(width){th.style.width=`${width}px`;applyColumnWidth(table,index,width)}
   if(th.querySelector('.column-resize-handle'))return;
   th.classList.add('resizable-column');
   const handle=document.createElement('span');
   handle.className='column-resize-handle';
   handle.setAttribute('role','separator');
   handle.setAttribute('aria-orientation','vertical');
   handle.setAttribute('aria-label',`Cambiar ancho de ${th.textContent.trim()}`);
   handle.title='Arrastra para cambiar el ancho';
   handle.addEventListener('pointerdown',e=>{
     e.preventDefault();e.stopPropagation();
     const startX=e.clientX,startWidth=th.getBoundingClientRect().width;
     handle.classList.add('is-resizing');document.body.classList.add('column-resizing');
     handle.setPointerCapture?.(e.pointerId);
     const move=ev=>{
       const next=Math.max(70,Math.min(700,Math.round(startWidth+ev.clientX-startX)));
       th.style.width=`${next}px`;applyColumnWidth(table,index,next);
       handle.dataset.currentWidth=String(next);
     };
     const up=()=>{
       handle.classList.remove('is-resizing');document.body.classList.remove('column-resizing');
       const finalWidth=Number(handle.dataset.currentWidth)||Math.round(th.getBoundingClientRect().width);
       try{const current=JSON.parse(localStorage.getItem(resizeStorageKey())||'{}');current[key]=finalWidth;localStorage.setItem(resizeStorageKey(),JSON.stringify(current))}catch{}
       window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);
     };
     window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});
   });
   th.appendChild(handle);
 });
}
function applyColumnWidth(table,index,width){
 table.querySelectorAll('tr').forEach(row=>{const cell=row.children[index];if(cell){cell.style.width=`${width}px`;cell.style.minWidth=`${width}px`;cell.style.maxWidth=`${width}px`}});
}

function workflowHeader(kind){syncBillingExportButton(kind);
 const section=$(kind==='bulletin'?'listView':kind==='auto'?'autoconsumosView':'expedientesView');
 section.classList.toggle('module-special',isFinalizedMode(kind)||isBillingMode(kind));
 requestAnimationFrame(()=>updateModuleOverflow(section));if(isFinalizedMode(kind)){finalizedHeader(kind);return}if(isBillingMode(kind)){billingHeader(kind);return}const root=kind==='bulletin'?'#listView':kind==='auto'?'#autoconsumosView':'#expedientesView';const tr=document.querySelector(`${root} thead tr`);if(tr)tr.innerHTML=primaryRecordHeader(kind)+'<th class="chat-col">Chat</th><th>Fecha tramitación</th><th>Empresa instaladora</th><th>Cliente</th><th>Estado</th><th>Fecha creación</th><th>Petición</th><th>Usuario creador</th><th>Acciones</th>';setupResizableColumns(document.querySelector(root))}
function renderTables(){if(deferInlineTable('bulletin'))return;syncModuleFilter('listView','statusFilter',selectedStatus);workflowHeader('bulletin');const rows=matchingListRecords('bulletin');replaceInlineRows($('allRows'),rows.map(r=>isFinalizedMode('bulletin')?finalizedRow(r,'bulletin'):isBillingMode('bulletin')?billingRow(r,'bulletin'):(()=>{const terminal=isClosedStatus(r.status,'bulletin');return `<tr>${primaryRecordCell('bulletin',r)}<td class="chat-col">${chatButton('bulletin',r)}</td><td>${terminal?readonlyDateCell(r.fecha_tramitacion):directDateControl('bulletin',r.id,r.fecha_tramitacion)}</td><td>${associateEmailCell('bulletin',r)}</td><td>${esc(r.client)}${commentUnreadBadge('bulletin',r.id)}</td><td>${statusControl(r,true)}</td><td>${formatCreatedDate(r.created_at)}</td><td>${terminal?'—':petitionControl('bulletin',r.id,r.peticion)}</td><td>${esc(person(r.created_by)||'No registrado')}</td><td>${actionCell(r)}</td></tr>`})()).join(''));renderListEmpty('bulletin',rows.length);setupResizableColumns($('allRows').closest('section'));window.BPPreparar?.render({client:sb,userId:user?.id,active:view==='boletines'&&selectedStatus==='1. Preparar',stage:view==='boletines'&&followupStage(selectedStatus)?selectedStatus:null});}
async function renderActivity(){if(!$('activityList'))return;const {data,error}=await sb.from('historial_boletines').select('*').order('created_at',{ascending:false}).limit(5);if(error){$('activityList').innerHTML='<div class="empty">No se pudo cargar la actividad.</div>';return}$('activityList').innerHTML=(data||[]).map(x=>{const r=records.find(y=>y.id===x.boletin_id);return `<div class="activity-item"><span class="activity-mark">↻</span><div class="activity-copy"><strong>${esc(bulletinLabel(r))}${r?.company&&r.company!==bulletinLabel(r)?' · '+esc(r.company):''}</strong><small>${esc(x.accion||'Movimiento')} · ${esc(person(x.trabajador_id))}</small></div><span class="activity-date">${new Date(x.created_at).toLocaleDateString('es-ES')}</span></div>`}).join('')||'<div class="empty">La actividad aparecerá aquí.</div>'}
function renderCompanies(){
 const list=$('companyList');
 const openCards=new Set(Array.from(list.querySelectorAll('.company-card[open]'),card=>card.id));
 const focused=document.activeElement;
 const focusCardId=focused?.closest('#companyList .company-card')?.id;
 const focusSelector=focused?.matches('[data-edit-associate]')?'[data-edit-associate]':focused?.matches('[data-delete-associate]')?'[data-delete-associate]':'summary';
 const bulletinCounts=new Map();
 for(const row of records){const a=recordAssociate(row);if(a)bulletinCounts.set(a.id,(bulletinCounts.get(a.id)||0)+1);}
 const cards=associates.map(a=>{
  const name=a.nombre||'Asociado sin razón social';
  const cardId=`associate-${a.id}`;
  const count=bulletinCounts.get(a.id)||0;
  const details=[['Código empresa',a.codigo_empresa],['CIF/NIF',a.cif_nif],['Dirección',a.direccion],['CP / Población',[a.cp,a.poblacion].filter(Boolean).join(' ')],['Comarca',a.comarca],['Provincia',a.provincia],['Teléfono',a.telefono_contacto],['Correo',a.correo_electronico],['Trabajadores',a.numero_trabajadores],['Fecha creación',a.fecha_creacion]];
  return `<details class="company-card" id="${esc(cardId)}"${openCards.has(cardId)?' open':''}>
   <summary class="company-summary"><span>${esc(name)}</span><svg class="company-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
   <div class="company-body">
    <div class="company-code">${esc(a.codigo_empresa||'Código pendiente')} · ${count} ${count===1?'boletín':'boletines'}</div>
    <dl class="associate-details">${details.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value??'—')}</dd></div>`).join('')}</dl>
    <div class="company-actions"><button type="button" class="btn secondary" data-edit-associate="${esc(a.id)}">Editar</button><button type="button" class="btn danger" data-delete-associate="${esc(a.id)}" data-associate-name="${esc(a.nombre||'este asociado')}">Eliminar</button></div>
   </div>
  </details>`;
 }).join('');
 const warning=associatesError?`<div class="panel associates-warning" role="alert"><p><strong>No se pudo cargar el directorio de asociados.</strong> El resto de la aplicación funciona con normalidad.${associates.length?' Se muestran los datos de la última carga correcta.':''}</p><button type="button" class="btn secondary" data-retry-associates>Reintentar</button></div>`:'';
 list.innerHTML=warning+(cards||(associatesError?'':'<div class="panel empty">Todavía no hay asociados registrados. Pulsa «Añadir asociado» para crear el primero.</div>'));
 if(focusCardId)($(focusCardId)?.querySelector(focusSelector)||$('addCompany')).focus({preventScroll:true});
}
async function retryAssociates(trigger){
 if(trigger)trigger.disabled=true;
 try{
  const rows=await readComplete('asociados');
  setAssociates(rows);
  associatesError=null;
  render();
  toast('Directorio de asociados actualizado.');
 }catch(err){
  associatesError=err;
  renderCompanies();
  toast(`No se pudo cargar el directorio de asociados: ${err.message||err}`);
 }
}



let activeAutoDetail=null;
async function openAutoDetail(id,refresh=false){if(refresh&&!detailParts('auto').dialog.open)return;const r=autoRecords.find(x=>x.id===id);if(!r){if(refresh)detailParts('auto').dialog.close();return;}if(!refresh)activeAutoDetail=id;$('autoDetailTitle').textContent=`${r.number} · ${r.company}`;$('autoDetailMeta').innerHTML=`<div class="meta-grid"><div class="meta-box"><span>Estado</span>${pill(r.status)}</div><div class="meta-box"><span>Creado por</span>${esc(person(r.created_by))}</div><div class="meta-box"><span>Cliente</span>${esc(r.client)}</div><div class="meta-box"><span>Instalación</span>${esc(r.type||'—')}</div><div class="meta-box"><span>Fecha</span>${esc(r.date||'—')}</div></div>${r.notes?`<p>${esc(r.notes)}</p>`:''}${r.folder?`<p><strong>Ruta documental:</strong> ${esc(r.folder)}</p>`:''}${r.docUrl&&/^https?:\/\//i.test(r.docUrl)?`<p><a href="${esc(r.docUrl)}" target="_blank" rel="noopener">Abrir documento</a></p>`:''}`;await openDetailSections('auto',id,refresh)}
function addAutoComment(){return addDetailComment('auto',activeAutoDetail);}

function renderAutoStatusNav(){const host=$('autoconsumoStatusNav');if(!host)return;host.innerHTML=AUTO_STATUSES.map(s=>`<button class="status-nav-item ${selectedAutoStatus===s?'active':''}" data-auto-status-view="${esc(s)}"><span class="status-nav-icon"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect opacity=".28" x="3.5" y="4" width="17" height="16" rx="2"/><rect x="7" y="8" width="10" height="1.9" rx=".95"/><rect x="7" y="11.8" width="10" height="1.9" rx=".95"/><rect x="7" y="15.6" width="6.5" height="1.9" rx=".95"/></svg></span><span>${esc(s)}</span><strong>${autoRecords.filter(r=>r.status===s).length}</strong></button>`).join('')}
function renderAutoAnalytics(){const billableAutos=autoRecords.filter(r=>Boolean(r.fecha_facturacion)&&['5. Facturación','6. Finalizados'].includes(r.status));renderMonthlyChart('autoconsumosChart',billableAutos,'fecha_facturacion','monthlyAutoTotal');const counts=AUTO_STATUSES.map(s=>autoRecords.filter(r=>r.status===s).length),total=autoRecords.length;let start=0;const parts=counts.map((n,i)=>{const from=total?start/total*100:0;start+=n;return `${AUTO_COLORS[i]} ${from}% ${total?start/total*100:0}%`});$('autoDonut').style.background=total?`conic-gradient(${parts.join(',')})`:'conic-gradient(#e9eef4 0 100%)';$('autoDonutTotal').textContent=total;$('autoStatusLegend').innerHTML=AUTO_STATUSES.map((s,i)=>`<button class="legend-item" data-auto-status-pick="${esc(s)}"><span class="legend-dot" style="background:${AUTO_COLORS[i]}"></span><span>${esc(s)}</span><strong class="legend-count">${counts[i]}</strong></button>`).join('');const active=autoRecords.filter(r=>r.status!=='6. Finalizados').length;const cards=[['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect opacity=".28" x="3.5" y="4" width="17" height="16" rx="2"/><rect x="7" y="8" width="10" height="1.9" rx=".95"/><rect x="7" y="11.8" width="10" height="1.9" rx=".95"/><rect x="7" y="15.6" width="6.5" height="1.9" rx=".95"/></svg>','Total autoconsumos',total,'Expedientes registrados','blue'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle opacity=".28" cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>','En gestión',active,'Pendientes de completar o tramitar','amber'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle opacity=".28" cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','En facturación',counts[5],'Pendientes de facturar','teal'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path opacity=".28" d="M5.5 9v9.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9z"/><rect x="3.5" y="4.5" width="17" height="4.5" rx="1.2"/><rect x="10" y="12" width="4" height="1.9" rx=".95"/></svg>','Finalizados',counts[6],'Autoconsumos completados','violet']];$('autoStats').innerHTML=cards.map(([ic,l,n,sub,color])=>`<article class="stat"><span class="stat-icon ${color}">${ic}</span><div class="stat-copy"><div class="label">${l}</div><div class="num">${n}</div><div class="sub">${sub}</div></div></article>`).join('')}
function renderAutoTables(){if(deferInlineTable('auto'))return;syncModuleFilter('autoconsumosView','autoStatusFilter',selectedAutoStatus);workflowHeader('auto');const rows=matchingListRecords('auto');replaceInlineRows($('autoRows'),rows.map(r=>isFinalizedMode('auto')?finalizedRow(r,'auto'):isBillingMode('auto')?billingRow(r,'auto'):(()=>{const terminal=isClosedStatus(r.status,'auto');return `<tr>${recordRefCell('auto',r)}<td class="chat-col">${chatButton('auto',r)}</td><td>${terminal?'—':directDateControl('auto',r.id,r.fecha_tramitacion)}</td><td>${associateEmailCell('auto',r)}</td><td>${esc(r.client)}${commentUnreadBadge('auto',r.id)}</td><td>${billingStatusControl(r,'auto')}</td><td>${formatCreatedDate(r.created_at)}</td><td>${terminal?'—':petitionControl('auto',r.id,r.peticion)}</td><td>${esc(person(r.created_by)||'No registrado')}</td><td>${moduleActionCell(r,'auto')}</td></tr>`})()).join(''));renderListEmpty('auto',rows.length);setupResizableColumns($('autoRows').closest('section'))}
function openAutoRecord(id){const r=autoRecords.find(x=>x.id===id);resetRecordSaveControls('autoconsumoForm');$('autoconsumoForm').reset();$('autoRecordId').value=r?.id||'';$('autoModalTitle').textContent=r?'Editar autoconsumo':'Nuevo autoconsumo';$('autoNumber').value=r?.number||'';$('autoStatus').value=r?.status||AUTO_STATUSES[1];$('autoCompany').value=r?.company||'';$('autoClient').value=r?.client||'';$('autoType').value=r?.type||'';$('autoDate').value=r?.date||'';$('autoBillingDate').value=billingDay(r?.fecha_facturacion);$('autoBillingDate').dataset.originalValue=$('autoBillingDate').value;hideBillingDateError($('autoBillingDate'));$('autoAddress').value=r?.address||'';$('autoFolder').value=r?.folder||'';$('autoDocUrl').value=r?.docUrl||'';$('autoNotes').value=r?.notes||'';rememberForm('autoconsumoForm',r,autoFormPayload());$('autoconsumoDialog').showModal()}
function autoFormPayload(){return {referencia:$('autoNumber').value.trim(),estado:$('autoStatus').value,empresa:$('autoCompany').value.trim(),cliente:$('autoClient').value.trim(),tipo_instalacion:$('autoType').value.trim()||null,fecha:$('autoDate').value||null,direccion_instalacion:$('autoAddress').value.trim()||null,documento_url:$('autoDocUrl').value.trim()||null,observaciones:$('autoNotes').value.trim()||null,ruta_documental:$('autoFolder').value.trim()||null}}
async function saveAuto(e){
 e.preventDefault();const submit=$('autoconsumoForm').querySelector('[type=submit]');if(submit.disabled)return;
 const id=$('autoRecordId').value,status=$('autoStatus').value;
 clearSaveError('autoconsumoForm');
 if(!validateRequiredText($('autoconsumoForm'))||!warnDuplicateReference('auto','autoNumber',id))return;
 const operation=beginRecordSave('autoconsumoForm','autoconsumoDialog');
 try{
  let createdId=null,historySaved=true;
  const {record:old,patch}=changedFormFields('autoconsumoForm',id,autoFormPayload());
  const billingDate=$('autoBillingDate');
  if(billingDate.value!==billingDate.dataset.originalValue)patch.fecha_facturacion=billingDateTimestamp(billingDate.value);
  const conditions=applyBillingTransition('auto',old,patch);
  if(!id)patch.creado_por=user.id;
  applyAutoAttribution(patch,user.id);
  if(id)await guardedUpdate(RECORD_TABLES.auto,old,patch,conditions);
  else{
   const result=await sb.from(RECORD_TABLES.auto).insert({...patch,updated_at:new Date().toISOString()}).select('id').single();
   if(result.error)throw result.error;
   createdId=result.data.id;
   historySaved=await saveHistory('historial_autoconsumos',{autoconsumo_id:createdId,trabajador_id:user.id,accion:'Autoconsumo creado',estado_nuevo:status});
  }
  if(id&&patch.estado!==undefined)historySaved=await logStateChange('auto',id,old.status,status);
  await finishRecordSave('auto','autoconsumoDialog',operation,{createdId,historySaved,label:'el autoconsumo',updated:'Autoconsumo actualizado'});
 }catch(err){if(operation.active())showSaveError('autoconsumoForm',err);else showSaveNotice('No se pudo confirmar el guardado de la ficha anterior. Comprueba su ficha antes de reintentarlo.',{focus:false});void load().catch(()=>{});}finally{operation.end()}
}
async function changeAutoStatus(id,status,control){await changeModuleStatus('auto',id,status,control)}
let activeExpDetail=null;
async function openExpDetail(id,refresh=false){if(refresh&&!detailParts('exp').dialog.open)return;const r=expRecords.find(x=>x.id===id);if(!r){if(refresh)detailParts('exp').dialog.close();return;}if(!refresh)activeExpDetail=id;$('expDetailTitle').textContent=`${r.number} · ${r.company}`;$('expDetailMeta').innerHTML=`<div class="meta-grid"><div class="meta-box"><span>Estado</span>${pill(r.status)}</div><div class="meta-box"><span>Creado por</span>${esc(person(r.created_by))}</div><div class="meta-box"><span>Cliente</span>${esc(r.client)}</div><div class="meta-box"><span>Instalación</span>${esc(r.type||'—')}</div><div class="meta-box"><span>Fecha</span>${esc(r.date||'—')}</div></div>${r.notes?`<p>${esc(r.notes)}</p>`:''}${r.folder?`<p><strong>Ruta documental:</strong> ${esc(r.folder)}</p>`:''}${r.docUrl&&/^https?:\/\//i.test(r.docUrl)?`<p><a href="${esc(r.docUrl)}" target="_blank" rel="noopener">Abrir documento</a></p>`:''}`;await openDetailSections('exp',id,refresh)}
function addExpComment(){return addDetailComment('exp',activeExpDetail);}

function renderExpStatusNav(){const host=$('expStatusNav');if(!host)return;host.innerHTML=EXP_STATUSES.map(s=>`<button class="status-nav-item ${selectedExpStatus===s?'active':''}" data-exp-status-view="${esc(s)}"><span class="status-nav-icon"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect opacity=".28" x="3.5" y="4" width="17" height="16" rx="2"/><rect x="7" y="8" width="10" height="1.9" rx=".95"/><rect x="7" y="11.8" width="10" height="1.9" rx=".95"/><rect x="7" y="15.6" width="6.5" height="1.9" rx=".95"/></svg></span><span>${esc(s)}</span><strong>${expRecords.filter(r=>r.status===s).length}</strong></button>`).join('')}
function renderExpAnalytics(){const billableExpedientes=expRecords.filter(r=>Boolean(r.fecha_facturacion)&&['10. Facturar','9. Finalizado'].includes(r.status));renderMonthlyChart('expedientesChart',billableExpedientes,'fecha_facturacion','monthlyExpTotal');const counts=EXP_STATUSES.map(s=>expRecords.filter(r=>r.status===s).length),total=expRecords.length;let start=0;const parts=counts.map((n,i)=>{const from=total?start/total*100:0;start+=n;return `${EXP_COLORS[i]} ${from}% ${total?start/total*100:0}%`});$('expDonut').style.background=total?`conic-gradient(${parts.join(',')})`:'conic-gradient(#e9eef4 0 100%)';$('expDonutTotal').textContent=total;$('expStatusLegend').innerHTML=EXP_STATUSES.map((s,i)=>`<button class="legend-item" data-exp-status-pick="${esc(s)}"><span class="legend-dot" style="background:${EXP_COLORS[i]}"></span><span>${esc(s)}</span><strong class="legend-count">${counts[i]}</strong></button>`).join('');const active=expRecords.filter(r=>r.status!=='9. Finalizado').length;const cards=[['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect opacity=".28" x="3.5" y="4" width="17" height="16" rx="2"/><rect x="7" y="8" width="10" height="1.9" rx=".95"/><rect x="7" y="11.8" width="10" height="1.9" rx=".95"/><rect x="7" y="15.6" width="6.5" height="1.9" rx=".95"/></svg>','Total expedientes',total,'Expedientes registrados','blue'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle opacity=".28" cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>','En gestión',active,'Pendientes de completar o tramitar','amber'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle opacity=".28" cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','Por facturar',counts[10],'Pendientes de facturar','teal'],['<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path opacity=".28" d="M5.5 9v9.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9z"/><rect x="3.5" y="4.5" width="17" height="4.5" rx="1.2"/><rect x="10" y="12" width="4" height="1.9" rx=".95"/></svg>','Finalizados',counts[9],'Expedientes completados','violet']];$('expStats').innerHTML=cards.map(([ic,l,n,sub,color])=>`<article class="stat"><span class="stat-icon ${color}">${ic}</span><div class="stat-copy"><div class="label">${l}</div><div class="num">${n}</div><div class="sub">${sub}</div></div></article>`).join('')}
function renderExpTables(){if(deferInlineTable('exp'))return;syncModuleFilter('expedientesView','expStatusFilter',selectedExpStatus);workflowHeader('exp');const rows=matchingListRecords('exp');replaceInlineRows($('expRows'),rows.map(r=>isFinalizedMode('exp')?finalizedRow(r,'exp'):isBillingMode('exp')?billingRow(r,'exp'):(()=>{const terminal=isClosedStatus(r.status,'exp');return `<tr>${recordRefCell('exp',r)}<td class="chat-col">${chatButton('exp',r)}</td><td>${terminal?'—':directDateControl('exp',r.id,r.fecha_tramitacion)}</td><td>${associateEmailCell('exp',r)}</td><td>${esc(r.client)}${commentUnreadBadge('exp',r.id)}</td><td>${billingStatusControl(r,'exp')}</td><td>${formatCreatedDate(r.created_at)}</td><td>${terminal?'—':petitionControl('exp',r.id,r.peticion)}</td><td>${esc(person(r.created_by)||'No registrado')}</td><td>${moduleActionCell(r,'exp')}</td></tr>`})()).join(''));renderListEmpty('exp',rows.length);setupResizableColumns($('expRows').closest('section'))}
function openExpRecord(id){const r=expRecords.find(x=>x.id===id);resetRecordSaveControls('expedienteForm');$('expedienteForm').reset();$('expRecordId').value=r?.id||'';$('expModalTitle').textContent=r?'Editar expediente':'Nuevo expediente';$('expNumber').value=r?.number||'';$('expStatus').value=r?.status||EXP_STATUSES[1];$('expCompany').value=r?.company||'';$('expClient').value=r?.client||'';$('expType').value=r?.type||'';$('expDate').value=r?.date||'';$('expBillingDate').value=billingDay(r?.fecha_facturacion);$('expBillingDate').dataset.originalValue=$('expBillingDate').value;hideBillingDateError($('expBillingDate'));$('expAddress').value=r?.address||'';$('expFolder').value=r?.folder||'';$('expDocUrl').value=r?.docUrl||'';$('expNotes').value=r?.notes||'';rememberForm('expedienteForm',r,expFormPayload());$('expedienteDialog').showModal()}
function expFormPayload(){return {referencia:$('expNumber').value.trim(),estado:$('expStatus').value,empresa:$('expCompany').value.trim(),cliente:$('expClient').value.trim(),tipo_instalacion:$('expType').value.trim()||null,fecha:$('expDate').value||null,direccion_instalacion:$('expAddress').value.trim()||null,documento_url:$('expDocUrl').value.trim()||null,observaciones:$('expNotes').value.trim()||null,ruta_documental:$('expFolder').value.trim()||null}}
async function saveExp(e){
 e.preventDefault();const submit=$('expedienteForm').querySelector('[type=submit]');if(submit.disabled)return;
 const id=$('expRecordId').value,status=$('expStatus').value;
 clearSaveError('expedienteForm');
 if(!validateRequiredText($('expedienteForm'))||!warnDuplicateReference('exp','expNumber',id))return;
 const operation=beginRecordSave('expedienteForm','expedienteDialog');
 try{
  let createdId=null,historySaved=true;
  const {record:old,patch}=changedFormFields('expedienteForm',id,expFormPayload());
  const billingDate=$('expBillingDate');
  if(billingDate.value!==billingDate.dataset.originalValue)patch.fecha_facturacion=billingDateTimestamp(billingDate.value);
  const conditions=applyBillingTransition('exp',old,patch);
  if(!id)patch.creado_por=user.id;
  if(id)await guardedUpdate(RECORD_TABLES.exp,old,patch,conditions);
  else{
   const result=await sb.from(RECORD_TABLES.exp).insert({...patch,updated_at:new Date().toISOString()}).select('id').single();
   if(result.error)throw result.error;
   createdId=result.data.id;
   historySaved=await saveHistory('historial_expedientes',{expediente_id:createdId,trabajador_id:user.id,accion:'Expediente creado',estado_nuevo:status});
  }
  if(id&&patch.estado!==undefined)historySaved=await logStateChange('exp',id,old.status,status);
  await finishRecordSave('exp','expedienteDialog',operation,{createdId,historySaved,label:'el expediente',updated:'Expediente actualizado'});
 }catch(err){if(operation.active())showSaveError('expedienteForm',err);else showSaveNotice('No se pudo confirmar el guardado de la ficha anterior. Comprueba su ficha antes de reintentarlo.',{focus:false});void load().catch(()=>{});}finally{operation.end()}
}
async function changeExpStatus(id,status,control){await changeModuleStatus('exp',id,status,control)}


function syncModuleFilter(moduleId,filterId,sidebarState){
 const filter=$(filterId), badge=$(moduleId).querySelector('.module-active-filter');
 if(filter.value!==sidebarState)filter.value=sidebarState;
 badge.textContent=filter.value;badge.hidden=!filter.value;
}
function updateModuleOverflow(section){
 const wrap=section.querySelector('.table-wrap'), note=section.querySelector('.module-scroll-hint');
 if(wrap && note && wrap.clientWidth)note.hidden=wrap.scrollWidth<=wrap.clientWidth+1;
}
for(const section of document.querySelectorAll('.module-refresh')){
 const wrap=section.querySelector('.table-wrap');
 if(typeof ResizeObserver==='function'){
  const observer=new ResizeObserver(()=>updateModuleOverflow(section));
  observer.observe(wrap);observer.observe(wrap.querySelector('table'));
 }
}

function render(){renderStatus();renderAutoAnalytics();renderAutoStatusNav();renderExpAnalytics();renderExpStatusNav();renderAnalytics();renderStats();renderStatusNav();if(view==='boletines')renderTables();if(view==='autoconsumos')renderAutoTables();if(view==='expedientes')renderExpTables();renderCommentBadges();renderCompanies();$('companyOptions').innerHTML=associates.map(a=>`<option value="${esc(a.nombre)}">`).join('');renderActivity();if(view==='panel'){void refreshTracking();void refreshTodayFollowups()}}
function refreshDashboard(){
 if(!user||$('appShell').hidden||view!=='panel'||document.visibilityState!=='visible')return;
 load().catch(()=>{if(view==='panel'&&!$('appShell').hidden&&document.visibilityState==='visible')toast('No se pudieron actualizar las estadísticas. Se muestran los últimos datos cargados.');});
}
document.addEventListener('visibilitychange',refreshDashboard);
function syncModuleSidebar(viewName){
 for(const nav of document.querySelectorAll('.archive-nav .nav[aria-controls]')){
  const host=$(nav.getAttribute('aria-controls')),isActive=nav.dataset.view===viewName;
  if(host){host.classList.toggle('is-collapsed',!isActive);nav.setAttribute('aria-expanded',String(isActive));}
 }
}
function show(v){const changed=view!==v;view=v;if(changed){updateHeaderSearchScope();syncModuleSidebar(v);}$('dashboardView').hidden=v!=='panel';$('topbarTitle').textContent=v==='panel'?'Dashboard General':v==='boletines'?'Boletines':v==='autoconsumos'?'Autoconsumos':v==='expedientes'?'Expedientes':v==='chat'?'Chat':v==='news'?'Novedades eléctricas':'Asociados';$('listView').hidden=v!=='boletines';$('companiesView').hidden=v!=='empresas';$('autoconsumosView').hidden=v!=='autoconsumos';$('expedientesView').hidden=v!=='expedientes';$('chatView').hidden=v!=='chat';$('newsView').hidden=v!=='news';if(v==='news')window.BPNews?.onShow();document.querySelectorAll('.nav[data-view]').forEach(n=>n.classList.toggle('active',n.dataset.view===v));if(v==='boletines'){renderStatusNav();renderTables();}else window.BPPreparar?.render(null);if(v==='autoconsumos'){renderAutoStatusNav();renderAutoTables();}if(v==='expedientes'){renderExpStatusNav();renderExpTables();}if(changed&&v==='panel')refreshDashboard();if(v==='chat'&&window.BPChat)window.BPChat.onShow();window.scrollTo({top:0,behavior:'smooth'})}
function openRecord(id){const r=records.find(x=>x.id===id);resetRecordSaveControls('boletinForm');$('boletinForm').reset();$('recordId').value=r?.id||'';$('modalTitle').textContent=r?'Editar boletín':'Nuevo boletín';$('saveBulletinAndReview').hidden=Boolean(r);$('saveBulletin').classList.toggle('primary',Boolean(r));$('saveBulletin').classList.toggle('secondary',!r);for(const [k,id2] of Object.entries({status:'status',company:'company',client:'client',type:'type',date:'date',address:'address',folder:'folder',docUrl:'docUrl',notes:'notes'}))$(id2).value=r?.[k]||(k==='status'?STATUSES[1]:'');const billingDate=$('billingDate');billingDate.value=billingDay(r?.fecha_facturacion);billingDate.dataset.originalValue=billingDate.value;hideBillingDateError(billingDate);rememberForm('boletinForm',r,bulletinFormPayload());$('boletinDialog').showModal()}
function bulletinNotes(){const notes=$('notes').value.trim(),folder=$('folder').value.trim();return (notes+(folder?(notes?'\n':'')+`[Ruta documental: ${folder}]`:''))||null}
function bulletinFormPayload(){return {estado:$('status').value,empresa:$('company').value.trim(),cliente:$('client').value.trim(),tipo_instalacion:$('type').value.trim()||null,fecha:$('date').value||null,direccion_instalacion:$('address').value.trim()||null,documento_url:$('docUrl').value.trim()||null,observaciones:bulletinNotes()}}
async function saveBulletin(e){
 e.preventDefault();
 const submit=$('saveBulletin'),reviewSubmit=$('saveBulletinAndReview');
 if(submit.disabled)return;
 const id=$('recordId').value,status=$('status').value;
 const reviewAfterSave=!id&&e.submitter===reviewSubmit;
 clearSaveError('boletinForm');
 if(!validateRequiredText($('boletinForm')))return;
 const operation=beginRecordSave('boletinForm','boletinDialog');
 try{
  const {record:old,patch}=changedFormFields('boletinForm',id,bulletinFormPayload());
  const billingDate=$('billingDate');
  if(billingDate.value!==billingDate.dataset.originalValue)patch.fecha_facturacion=billingDateTimestamp(billingDate.value);
  const conditions=applyBillingTransition('bulletin',old,patch);
  if(id&&patch.estado===PREPARE_BULLETIN_STATUS&&old.status!==patch.estado){
   const formSession=formSnapshots.get('boletinForm'),payload=JSON.stringify(bulletinFormPayload()),day=billingDate.value;
   const stillEditing=()=>$('boletinDialog').open&&formSnapshots.get('boletinForm')===formSession&&
    JSON.stringify(bulletinFormPayload())===payload&&billingDate.value===day;
   if(!await confirmBulletinPreparation(old,stillEditing,$('status')))return;
  }
  if(!id)patch.creado_por=user.id;
  if(patch.estado==='2. En preparación')patch.preparado_por=user.id;
  if(patch.estado==='3. Revisar')patch.revisado_por=user.id;
  let createdId=null;
  if(id)await guardedUpdate(RECORD_TABLES.bulletin,old,patch,conditions);
  else{
   const result=await sb.from(RECORD_TABLES.bulletin).insert({...patch,updated_at:new Date().toISOString()}).select('id').single();
   if(result.error)throw result.error;
   if(!result.data?.id)throw new Error('No se pudo confirmar que se creó la ficha.');
   createdId=result.data.id;
  }
  const reviewRequested=reviewAfterSave&&createdId&&operation.active();
  const refreshed=await finishRecordSave('bulletin','boletinDialog',operation,{createdId,isNew:!id,label:'el boletín',updated:'Boletín actualizado'});
  if(reviewRequested&&operation.mayReveal()){
   if(refreshed&&moduleRecord('bulletin',createdId))focusBulletinDocumentation(createdId);
   else showSaveNotice('Se guardó el boletín, pero no se pudo abrir su documentación. Recarga la página para abrir la ficha. No lo vuelvas a crear.');
  }
 }catch(err){if(operation.active())showSaveError('boletinForm',err);else showSaveNotice('No se pudo confirmar el guardado del boletín anterior. Comprueba su ficha antes de reintentarlo.',{focus:false});void load().catch(()=>{});}finally{operation.end()}
}
const ASSOCIATE_FORMAT_ERRORS={
  companyTaxId:{
    valid:value=>/^(?:\d{8}[A-Z]|[XYZ]\d{7}[A-Z]|[KLM][A-Z0-9]{7}[A-Z]|[ABCDEFGHJNPQRSUVW]\d{7}[A-Z0-9])$/.test(value.toUpperCase()),
    message:'Introduce un CIF, NIF o NIE con un formato válido (9 caracteres).'
  },
  companyPostal:{valid:value=>/^\d{5}$/.test(value),message:'El código postal debe tener 5 cifras.'},
  companyEmail:{valid:value=>{
    const {valid,invalid}=splitEmailList(value);
    return valid.length>0&&invalid.length===0;
  },message:'Alguna dirección no parece válida. Escribe correos completos y sepáralos con coma o punto y coma.'},
  companyPhone:{valid:value=>{
    const compact=value.replace(/[\s().-]/g,'');
    return /^\d{9}$/.test(compact)||/^(?:\+|00)[1-9]\d{7,14}$/.test(compact);
  },message:'Escribe 9 cifras o añade el prefijo internacional, por ejemplo +34.'}
};
function setAssociateFormatError(id,message){
  const input=$(id),error=$(`${id}Error`);
  input.setCustomValidity(message);
  if(message)input.setAttribute('aria-invalid','true');
  else input.removeAttribute('aria-invalid');
  error.textContent=message;
  error.hidden=!message;
}
function validateAssociateField(id,required=false){
  const {valid,message}=ASSOCIATE_FORMAT_ERRORS[id],value=$(id).value.trim();
  const error=value?(valid(value)?'':message):(required?'Completa este campo.':'');
  setAssociateFormatError(id,error);
  return !error;
}
function resetAssociateForm(){
  $('companyForm').reset();
  Object.keys(ASSOCIATE_FORMAT_ERRORS).forEach(id=>setAssociateFormatError(id,''));
  $('companySaveMessage').textContent='';
}
function associateFormPayload(){return {
    nombre:$('companyName').value.trim(),codigo_empresa:$('companyCode').value.trim(),
    cif_nif:$('companyTaxId').value.trim().toUpperCase(),direccion:$('companyAddress').value.trim(),
    cp:$('companyPostal').value.trim(),poblacion:$('companyTown').value.trim(),
    comarca:$('companyRegion').value.trim(),provincia:$('companyProvince').value.trim(),
    telefono_contacto:$('companyPhone').value.trim(),correo_electronico:$('companyEmail').value.trim(),
    numero_trabajadores:Number($('companyWorkers').value),fecha_creacion:$('companyCreatedDate').value
  };
}
async function saveAssociate(e){
  e.preventDefault();
  const form=$('companyForm'),btn=form.querySelector('[type=submit]'),id=$('companyId').value;
  const message=$('companySaveMessage');
  if(btn.disabled)return;
  message.textContent='';
  // Solo al EDITAR una ficha importada cuya Provincia ya estaba vacía, esa casilla no bloquea el guardado.
  // Fichas nuevas y Provincia ya rellenada: validación igual que antes. Los demás campos no cambian.
  const provinceWasBlank=Boolean(id)&&formSnapshots.get('companyForm')?.record?.id===id&&!String(formSnapshots.get('companyForm')?.initial?.provincia??'').trim();
  Object.keys(ASSOCIATE_FORMAT_ERRORS).forEach(key=>validateAssociateField(key,true));
  const provinceInput=$('companyProvince'),relaxProvince=provinceWasBlank&&!provinceInput.value.trim();
  if(relaxProvince)provinceInput.required=false;
  const formValid=validateRequiredText(form);
  provinceInput.required=true;
  if(!formValid)return;
  const payload=associateFormPayload();
  btn.disabled=true;
  try{
    const same=(a,b)=>String(a??'').trim().toLocaleLowerCase()===b.toLocaleLowerCase();
    const existing=associates.find(a=>a.id!==id&&(same(a.nombre,payload.nombre)||same(a.codigo_empresa,payload.codigo_empresa)||same(a.cif_nif,payload.cif_nif)));
    if(existing)throw new Error('Ya existe un asociado con la misma razón social, código de empresa o CIF/NIF.');
    const {record,patch}=changedFormFields('companyForm',id,payload);
    try{
      if(id)await guardedUpdate('asociados',record,patch);
      else{
        const {data:saved,error}=await sb.from('asociados').insert({...payload,created_by:user.id}).select('id').maybeSingle();
        if(error)throw error;
        if(!saved?.id)throw new Error('No se pudo confirmar que se creó la ficha.');
      }
    }catch(error){
      if(error.code==='23505')throw new Error('Ya existe un asociado con ese código, razón social o CIF/NIF.');
      if(error.code==='42501')throw new Error('Tu cuenta no tiene permiso para guardar esta ficha.');
      throw error;
    }
    $('companyDialog').close();
    resetAssociateForm();
    try{
      await load();
    }catch{
      toast('Se guardó la ficha, pero no se pudo actualizar el directorio. Recarga la página.');
      return;
    }
    toast(id?'Ficha del asociado actualizada':'Asociado añadido correctamente');
  }catch(err){
    message.textContent=`No se pudo guardar el asociado. ${err.message||err}`;
    message.scrollIntoView({block:'nearest'});
    load().catch(()=>{});
  }finally{btn.disabled=false}
}
function editAssociate(id){const a=associates.find(x=>x.id===id);if(!a)return;const fields={companyId:a.id,companyCode:a.codigo_empresa,companyName:a.nombre,companyTaxId:a.cif_nif,companyAddress:a.direccion,companyPostal:a.cp,companyTown:a.poblacion,companyRegion:a.comarca,companyProvince:a.provincia,companyPhone:a.telefono_contacto,companyEmail:a.correo_electronico,companyWorkers:a.numero_trabajadores,companyCreatedDate:a.fecha_creacion};resetAssociateForm();Object.entries(fields).forEach(([key,value])=>$(key).value=value??'');rememberForm('companyForm',a,associateFormPayload());$('companyModalTitle').textContent='Editar asociado';$('companyDialog').showModal()}
async function deleteModuleRecord(kind,id,label,button,noun){
 if(button?.disabled||!confirm(`¿Seguro que quieres eliminar el ${noun} «${label}»? También se borrarán ${kind==='bulletin'?'sus comentarios, su historial y las marcas de sus cuatro documentos':'sus comentarios e historial'}. Esta acción no se puede deshacer.`))return false;
 if(button)button.disabled=true;
 try{
  // Foreign keys cascade within this one transaction. Never delete children separately.
  const {data,error}=await sb.from(RECORD_TABLES[kind]).delete().eq('id',id).select('id').maybeSingle();
  if(error)throw error;
  if(!data?.id)throw new Error('La ficha ya no está disponible o tu cuenta no tiene permiso para borrarla.');
  if(activeChatKind===kind&&activeChatId===id)closeChat();
 }catch(err){toast(`No se pudo eliminar el ${noun}: ${err.message||err}`);return false}
 finally{if(button)button.disabled=false}
 try{await load();toast('Ficha eliminada correctamente')}catch{toast('Ficha eliminada. Recarga la página para actualizar la lista.')}
 return true;
}
async function deleteBulletin(id,label,button){if(await deleteModuleRecord('bulletin',id,label,button,'boletín')){if(activeDetail===id){$('detailDialog')?.close();activeDetail=null}}}
async function deleteAuto(id,label,button){if(await deleteModuleRecord('auto',id,label,button,'autoconsumo')){if(activeAutoDetail===id){$('autoDetailDialog')?.close();activeAutoDetail=null}}}
async function deleteExp(id,label,button){if(await deleteModuleRecord('exp',id,label,button,'expediente')){if(activeExpDetail===id){$('expDetailDialog')?.close();activeExpDetail=null}}}
async function deleteAssociate(id,name,button){
 if(button?.disabled||!confirm(`¿Seguro que quieres eliminar el asociado «${name}»? Los boletines existentes no se borrarán.`))return;
 if(button)button.disabled=true;
 try{
  const {data,error}=await sb.from('asociados').delete().eq('id',id).select('id').maybeSingle();
  if(error)throw error;
  if(data?.id!==id)throw new Error('La ficha ya no está disponible o tu cuenta no tiene permiso para borrarla.');
  try{await load();toast('Asociado eliminado correctamente');}
  catch{toast('Asociado eliminado. Recarga la página para actualizar el directorio.');}
 }catch(err){toast(`No se pudo confirmar el borrado del asociado: ${err.message||err}`);}
 finally{if(button)button.disabled=false;}
}
// Supabase registra cada cambio de estado de un boletín en la misma transacción
// que lo guarda. En autoconsumos y expedientes lo registra el cliente.
function logStateChange(kind,id,from,to){
 const action=`Estado cambiado: ${from} → ${to}`;
 const {history,key}=RELATED_TABLES[kind];
 return saveHistory(history,{[key]:id,trabajador_id:user.id,accion:action,estado_anterior:from,estado_nuevo:to});
}
async function finishStatusWrite(historySaved,success){
 let refreshed=true;
 try{await load();}catch{refreshed=false;}
 if(!historySaved)showSaveNotice(`El estado se guardó, pero no se pudo confirmar el movimiento en el historial. No repitas el cambio.${refreshed?'':' Recarga la página para actualizar el listado.'}`);
 else toast(refreshed?success:'El estado se guardó. Recarga la página para actualizar el listado.');
}
async function saveServiceCost(id,value,control){if(value&&!SERVICE_COST_OPTIONS.includes(value)){toast('Selecciona un coste de servicio válido.');return}control.disabled=true;try{await guardedUpdate('boletines',moduleRecord('bulletin',id),{coste_servicio:value||null});await load();toast('Coste de servicio guardado')}catch(err){toast(`No se pudo guardar el coste: ${err.message||err}`);await load().catch(()=>{})}finally{control.disabled=false}}

function applyAutoAttribution(patch,worker){
 if(['1. Preparar','2. Enviado para firmar'].includes(patch.estado))patch.preparado_por=worker;
 if(patch.estado==='3. Para tramitar')patch.revisado_por=worker;
}
async function changeModuleStatus(kind,id,status,control){
 const old=moduleRecord(kind,id),allowed=kind==='bulletin'?STATUSES:kind==='auto'?AUTO_STATUSES:EXP_STATUSES;
 if(!old||!allowed.includes(status)||old.status===status||control?.disabled)return;
 if(control)control.disabled=true;
 try{
  if(kind==='bulletin'&&status===PREPARE_BULLETIN_STATUS){
   if(control)control.value=old.status;
   if(!await confirmBulletinPreparation(old,()=>!control||view==='boletines'&&matchingListRecords('bulletin').some(r=>r.id===id),control))return;
  }
  const payload={estado:status},conditions=applyBillingTransition(kind,old,payload);
  if(kind==='bulletin'&&status==='2. En preparación')payload.preparado_por=user.id;
  if(kind==='bulletin'&&status==='3. Revisar')payload.revisado_por=user.id;
  if(kind==='auto')applyAutoAttribution(payload,user.id);
  await guardedUpdate(RECORD_TABLES[kind],old,payload,conditions);
  const historySaved=kind==='bulletin'||await logStateChange(kind,id,old.status,status);
  await finishStatusWrite(historySaved,`Estado actualizado a «${status}»`);
 }catch(err){toast(`No se pudo cambiar el estado: ${err.message||err}`);await load().catch(()=>{})}
 finally{if(control)control.disabled=false}
}
async function changeStatus(id,status,control){await changeModuleStatus('bulletin',id,status,control)}
async function nextStatus(id){
 try{
  const old=moduleRecord('bulletin',id),status=billingStatusFor('bulletin');
  if(old?.status!=='5. En trámite'||old.trabajador_asignado!==user.id)throw new Error('Solo el trabajador asignado puede enviarlo a Facturación.');
  const patch={estado:status},conditions=applyBillingTransition('bulletin',old,patch);
  await guardedUpdate('boletines',old,patch,{...conditions,trabajador_asignado:user.id});
  await finishStatusWrite(true,'Boletín enviado a Facturación');
 }catch(err){toast(err.message||String(err));await load().catch(()=>{})}
}

function markRecordCommentsRead(kind,id,rows){const newest=(rows||[]).filter(x=>x.trabajador_id!==user.id).reduce((m,x)=>Math.max(m,new Date(x.created_at).getTime()),readMarker(kind,id));const prefix=kind==='bulletin'?'bp-comments-seen':kind==='auto'?'bp-auto-comments-seen':'bp-exp-comments-seen';try{localStorage.setItem(`${prefix}:${user.id}:${id}`,String(newest))}catch{}}
function renderCommentItems(rows){
 return (rows||[]).map(x=>`<div class="comment-item"><strong>${esc(person(x.trabajador_id))}</strong><div>${esc(x.comentario)}</div><small>${new Date(x.created_at).toLocaleString('es-ES')}</small></div>`).join('')||'<div class="empty">Todavía no hay comentarios.</div>';
}
function renderHistoryItems(rows){
 return (rows||[]).map(x=>`<div class="history-item"><strong>${esc(x.accion)}</strong><div>${esc(x.estado_anterior||'')} ${x.estado_nuevo?'→ '+esc(x.estado_nuevo):''}</div><small>${esc(person(x.trabajador_id))} · ${new Date(x.created_at).toLocaleString('es-ES')}</small></div>`).join('')||'<div class="empty">Sin movimientos registrados.</div>';
}
const RELATED_TABLES={
 bulletin:{comments:'comentarios',history:'historial_boletines',key:'boletin_id',prefix:''},
 auto:{comments:'comentarios_autoconsumos',history:'historial_autoconsumos',key:'autoconsumo_id',prefix:'auto'},
 exp:{comments:'comentarios_expedientes',history:'historial_expedientes',key:'expediente_id',prefix:'exp'}
};
const commentMetaRevision={};
async function refreshCommentMeta(kind){
 const {comments,key}=RELATED_TABLES[kind],revision=commentMetaRevision[kind]=(commentMetaRevision[kind]||0)+1;
 try{
  const rows=await readComplete(comments,`id,${key},trabajador_id,created_at`);
  if(revision!==commentMetaRevision[kind])return;
  const map=Object.create(null);
  for(const row of rows)(map[row[key]]??=[]).push(row);
  if(kind==='bulletin')commentsByBulletin=map;else if(kind==='auto')commentsByAuto=map;else commentsByExp=map;
  renderCommentBadges();
 }catch{/* Keep the last available indicators. See the individual chat for a read error. */}
}
function readRelated(kind,id,section){
 const spec=RELATED_TABLES[kind];
 return readComplete(spec[section],'*',q=>q.eq(spec.key,id)).then(rows=>rows.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)));
}
function detailParts(kind){
 const {prefix}=RELATED_TABLES[kind];
 const named=base=>$(prefix?prefix+base[0].toUpperCase()+base.slice(1):base);
 return {dialog:named('detailDialog'),comments:named('commentsList'),history:named('historyList'),input:named('commentText'),send:$(kind==='bulletin'?'addComment':kind==='auto'?'addAutoComment':'addExpComment'),status:named('commentStatus')};
}
const confirmedComments=new Map();
async function insertComment(kind,id,text){
 const {comments,key}=RELATED_TABLES[kind];
 const {data,error}=await sb.from(comments).insert({[key]:id,trabajador_id:user.id,comentario:text}).select('id,trabajador_id,comentario,created_at').single();
 if(error)throw error;
 if(data?.id==null)throw new Error('Comentario sin confirmación');
 const recordKey=chatKey(kind,id);
 if(!confirmedComments.has(recordKey))confirmedComments.set(recordKey,new Map());
 confirmedComments.get(recordKey).set(data.id,data);
}
function mergeConfirmedComments(kind,id,rows,acknowledge=true){
 const key=chatKey(kind,id),pending=confirmedComments.get(key);
 if(!pending)return rows;
 const seen=new Set(rows.map(row=>row.id));
 if(acknowledge){
  for(const id of seen)pending.delete(id);
  if(!pending.size)confirmedComments.delete(key);
 }
 return [...pending.values()].filter(row=>!seen.has(row.id)).concat(rows).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
}
const detailRevision={},detailSession={};
async function openDetailSections(kind,id,refresh){
 const {dialog,comments,history,input,status}=detailParts(kind),revision=detailRevision[kind]=(detailRevision[kind]||0)+1;
 if(!refresh){
  detailSession[kind]=Symbol();status.textContent='';
  comments.textContent='Consultando comentarios…';history.textContent='Consultando historial…';input.value='';
  if(!dialog.open)dialog.showModal();
  if(kind==='bulletin')void readBulletinChecklist(id);
 }
 const current=()=>dialog.open&&detailRevision[kind]===revision;
 await Promise.all([
  readRelated(kind,id,'comments').then(result=>{
   if(!current())return;
   const rows=mergeConfirmedComments(kind,id,result);
   commentMap(kind)[id]=rows;markRecordCommentsRead(kind,id,rows);renderCommentBadges();comments.innerHTML=renderCommentItems(rows);
  },()=>{if(current()){
   const confirmed=mergeConfirmedComments(kind,id,[],false);
   comments.innerHTML=(confirmed.length?renderCommentItems(confirmed):'')+'<div class="empty" role="status">No se pudo actualizar la lista de comentarios.</div>';
  }}),
  readRelated(kind,id,'history').then(rows=>{
   if(current())history.innerHTML=renderHistoryItems(rows);
  },()=>{if(current())history.innerHTML='<div class="empty" role="status">No se pudo cargar el historial.</div>'; })
 ]);
}
for(const kind of ['bulletin','auto','exp'])detailParts(kind).dialog.addEventListener('close',()=>{
 // A native close event is queued, so don't invalidate a session already reopened.
 if(!detailParts(kind).dialog.open)detailRevision[kind]=(detailRevision[kind]||0)+1;
});

function currentChatRecord(){return activeChatKind==='bulletin'?records.find(x=>x.id===activeChatId):activeChatKind==='auto'?autoRecords.find(x=>x.id===activeChatId):expRecords.find(x=>x.id===activeChatId)}
function renderChatMessages(rows){const ordered=[...(rows||[])].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));if(!ordered.length)return '<div class="chat-empty">Todavía no hay mensajes. Escribe el primero.</div>';let lastDay='';return ordered.map(x=>{const d=new Date(x.created_at),day=d.toLocaleDateString('es-ES',{day:'2-digit',month:'2-digit',year:'numeric'}),own=x.trabajador_id===user.id,who=own?'Tú':person(x.trabajador_id);let sep='';if(day!==lastDay){sep=`<div class="chat-day"><span>${day}</span></div>`;lastDay=day}return `${sep}<div data-chat-message="${esc(x.id)}" class="chat-message ${own?'mine':'theirs'}"><div class="chat-author">${esc(who)}</div><div class="chat-bubble">${esc(x.comentario).replace(/\n/g,'<br>')}</div><div class="chat-time">${d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})}</div></div>`}).join('')}
function renderChatTab(tab,{preserve=false,forceBottom=false}={}){
 const record=currentChatRecord();if(!record)return;
 document.querySelectorAll('.chat-tab').forEach(b=>b.classList.toggle('active',b.dataset.chatTab===tab));
 const host=$('chatMessages'),wasHidden=host.hidden;
 host.hidden=tab!=='chat';$('chatComposer').hidden=tab!=='chat';$('chatFiles').hidden=tab!=='files';
 if(tab==='chat'){
  const atEnd=wasHidden||host.scrollHeight-host.clientHeight-host.scrollTop<=40;
  const top=host.scrollTop,hostTop=host.getBoundingClientRect().top;
  const anchor=preserve&&!atEnd&&[...host.querySelectorAll('[data-chat-message]')].find(el=>el.getBoundingClientRect().bottom>hostTop);
  const offset=anchor?anchor.getBoundingClientRect().top-hostTop:0;
  const alert=chatLoadError?'<div class="chat-empty" role="status">No se pudieron actualizar los mensajes. Cierra y vuelve a abrir el chat para reintentar.</div>':'';
  host.innerHTML=(chatRows===null?(chatLoadError?'':'<div class="chat-empty" role="status">Consultando mensajes…</div>'):renderChatMessages(chatRows))+alert;
  if(!preserve||forceBottom||atEnd)host.scrollTop=host.scrollHeight;
  else{
   const next=anchor&&[...host.querySelectorAll('[data-chat-message]')].find(el=>el.dataset.chatMessage===anchor.dataset.chatMessage);
   host.scrollTop=next?host.scrollTop+next.getBoundingClientRect().top-hostTop-offset:top;
  }
 }else if(tab==='files'){
  $('chatFiles').innerHTML=`${record.docUrl&&/^https?:\/\//i.test(record.docUrl)?`<a class="chat-file-link" href="${esc(record.docUrl)}" target="_blank" rel="noopener">📎 Abrir documento adjunto</a>`:''}${record.folder?`<div class="chat-file-path"><strong>Carpeta documental</strong><span>${esc(record.folder)}</span></div>`:''}${!record.docUrl&&!record.folder?'<div class="chat-empty">Este registro no tiene archivos ni ruta documental asociada.</div>':''}`;
 }
}
const chatDrafts=new Map(),chatSending=new Set();
let chatGeneration=0,chatFetch=0,chatRows=null,chatLoadError=false,chatTrigger=null;
function chatKey(kind=activeChatKind,id=activeChatId){return `${kind}:${id}`}
function updateChatSend(){const input=$('chatMessageText');$('chatSend').disabled=!activeChatId||!input.value.trim()||chatSending.has(chatKey())}
function activeChatTab(){return document.querySelector('.chat-tab.active')?.dataset.chatTab||'chat'}
function markOpenChatRead(){
 if(chatRows&&activeChatKind&&activeChatId){markRecordCommentsRead(activeChatKind,activeChatId,chatRows);renderCommentBadges();}
}
async function refreshChatContents(kind,id,{forceBottom=false}={}){
 const generation=chatGeneration,request=++chatFetch;
 const current=()=>generation===chatGeneration&&request===chatFetch;
 try{
  const result=await readRelated(kind,id,'comments');
  if(!current())return;
  const rows=mergeConfirmedComments(kind,id,result);
  chatRows=rows;chatLoadError=false;commentMap(kind)[id]=rows;
  if(activeChatTab()==='chat')markOpenChatRead();else renderCommentBadges();
 }catch{if(!current())return;chatLoadError=true;}
 if(activeChatTab()==='chat')renderChatTab('chat',{preserve:true,forceBottom});
}
async function openChat(kind,id,trigger){
 ++chatGeneration;activeChatKind=kind;activeChatId=id;
 const record=currentChatRecord();if(!record){closeChat();return;}
 chatTrigger=trigger;chatRows=null;chatLoadError=false;
 $('chatPanelTitle').textContent=kind==='bulletin'?'Boletines':kind==='auto'?'Autoconsumos':'Expedientes';
 $('chatRecordSubtitle').textContent=kind==='bulletin'?[bulletinLabel(record),record.company].filter((value,index,all)=>value&&all.indexOf(value)===index).join(' · '):`${record.number||record.client||'Registro'} · ${record.client||record.company||''}`;
 const panel=$('chatPanel');
 document.body.classList.add('chat-open');$('chatBackdrop').hidden=false;panel.classList.add('open');
 panel.inert=false;panel.removeAttribute('aria-hidden');
 $('chatCommentStatus').textContent='';$('chatMessageText').value=chatDrafts.get(chatKey())||'';updateChatSend();renderChatTab('chat');
 $('chatClose').focus();$('appShell').inert=true;
 await refreshChatContents(kind,id);
}
function closeChat(){
 ++chatGeneration;
 const panel=$('chatPanel'),kind=activeChatKind,id=activeChatId;
 const target=chatTrigger?.isConnected&&chatTrigger.getClientRects().length?chatTrigger:[...document.querySelectorAll('[data-chat-open]')].find(b=>b.dataset.chatOpen===kind&&b.dataset.recordId===id&&b.getClientRects().length);
 $('appShell').inert=false;
 const fallback=document.querySelector('main > section:not([hidden]) h1');
 if(!target&&fallback)fallback.tabIndex=-1;
 (target||fallback)?.focus({preventScroll:true});
 panel.inert=true;panel.classList.remove('open');panel.setAttribute('aria-hidden','true');
 document.body.classList.remove('chat-open');$('chatBackdrop').hidden=true;
 activeChatKind=null;activeChatId=null;chatRows=null;chatLoadError=false;chatTrigger=null;updateChatSend();
}
$('chatPanel').addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.preventDefault();closeChat();return;}
 if(e.key!=='Tab')return;
 const stops=[...$('chatPanel').querySelectorAll('button:not(:disabled), textarea:not(:disabled), a[href]')].filter(el=>el.getClientRects().length);
 const first=stops[0],last=stops.at(-1);
 if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
 if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
});
async function sendChatMessage(){
 const kind=activeChatKind,id=activeChatId,key=chatKey(kind,id),raw=$('chatMessageText').value,body=raw.trim();
 if(!body||!kind||!id||chatSending.has(key))return;
 chatDrafts.set(key,raw);chatSending.add(key);updateChatSend();
 $('chatCommentStatus').textContent='Enviando mensaje…';
 try{
  await insertComment(kind,id,body);
  if(chatDrafts.get(key)===raw){chatDrafts.delete(key);if(chatKey()===key)$('chatMessageText').value='';}
  if(chatKey()===key){
   chatRows=mergeConfirmedComments(kind,id,chatRows||[],false);
   $('chatCommentStatus').textContent='Mensaje guardado.';
   if(activeChatTab()==='chat')renderChatTab('chat',{forceBottom:true});
   void refreshChatContents(kind,id,{forceBottom:true});
  }
  void refreshCommentMeta(kind);
 }catch{
  if(chatKey()===key){$('chatCommentStatus').textContent='No se pudo confirmar el envío. Revisa el chat antes de volver a enviar.';void refreshChatContents(kind,id);}
 }finally{chatSending.delete(key);updateChatSend();}
}
async function refreshOpenChat(kind){if(activeChatKind===kind&&activeChatId&&$('chatPanel').classList.contains('open'))await refreshChatContents(kind,activeChatId)}

async function openDetail(id,refresh=false){if(refresh&&!detailParts('bulletin').dialog.open)return;const r=records.find(x=>x.id===id);if(!r){if(refresh)detailParts('bulletin').dialog.close();return;}if(!refresh)activeDetail=id;$('detailTitle').textContent=[bulletinLabel(r),r.company].filter((value,index,all)=>value&&all.indexOf(value)===index).join(' · ');$('detailMeta').innerHTML=`<div class="meta-grid"><div class="meta-box"><span>Estado</span>${pill(r.status)}</div><div class="meta-box"><span>Creado por</span>${esc(person(r.created_by))}</div><div class="meta-box"><span>Preparado por</span>${esc(person(r.prepared_by))}</div><div class="meta-box"><span>Revisado por</span>${esc(person(r.reviewed_by))}</div><div class="meta-box"><span>Cliente</span>${esc(r.client)}</div><div class="meta-box"><span>Instalación</span>${esc(r.type||'—')}</div></div>${r.notes?`<p>${esc(r.notes)}</p>`:''}${r.docUrl&&/^https?:\/\//i.test(r.docUrl)?`<p><a href="${esc(r.docUrl)}" target="_blank" rel="noopener">Abrir documento</a></p>`:''}${r.folder?`<p><strong>Ruta documental:</strong> ${esc(r.folder)}</p>`:''}`;window.BPFactura?.show(r,saveInvoiceFields);await openDetailSections('bulletin',id,refresh)}
async function saveInvoiceFields(snapshot,patch){
 if(!user||activeDetail!==snapshot.id||!$('detailDialog').open)throw new Error('Vuelve a abrir este boletín antes de guardar.');
 await guardedUpdate(RECORD_TABLES.bulletin,snapshot,patch);
 const record=moduleRecord('bulletin',snapshot.id);
 if(record)Object.assign(record,patch,patch.direccion_instalacion!==undefined?{address:patch.direccion_instalacion||''}:{});
 try{await load();}catch{if(activeDetail===snapshot.id&&$('detailDialog').open&&record)window.BPFactura?.show(record,saveInvoiceFields);return {notice:'Datos guardados. Recarga la página para actualizar la lista.'};}
 if(activeDetail===snapshot.id&&$('detailDialog').open){const latest=moduleRecord('bulletin',snapshot.id);if(latest)window.BPFactura?.show(latest,saveInvoiceFields);}
 return {notice:'Datos del suministro guardados.'};
}
function addComment(){return addDetailComment('bulletin',activeDetail);}
async function addDetailComment(kind,id){
 const {dialog,input,send,status,comments}=detailParts(kind),raw=input.value,text=raw.trim();
 if(!id||!dialog.open||!text||send.disabled)return;
 const session=detailSession[kind];
 const current=()=>dialog.open&&detailSession[kind]===session;
 send.disabled=true;status.textContent='Enviando comentario…';
 try{
  await insertComment(kind,id,text);
  if(current()){
   if(input.value===raw)input.value='';
   const rows=mergeConfirmedComments(kind,id,(commentMap(kind)[id]||[]).filter(row=>Object.hasOwn(row,'comentario')),false);
   comments.innerHTML=renderCommentItems(rows);
   status.textContent='Comentario guardado.';
  }
  void refreshCommentMeta(kind);
  if(current())void openDetailSections(kind,id,true);
  void refreshOpenChat(kind);
 }catch{
  if(current())status.textContent='No se pudo confirmar el envío. Revisa la lista antes de volver a enviarlo.';
  if(current())void openDetailSections(kind,id,true);
 }finally{send.disabled=false;}
}
async function login(e){e.preventDefault();const submit=$('loginSubmit');submit.disabled=true;submit.textContent='Accediendo…';try{const {data,error}=await sb.auth.signInWithPassword({email:$('authEmail').value,password:$('authPassword').value});if(error)throw error;user=data.user;setAssociates([]);associatesError=null;await startApp()}catch(err){toast(err.message||'No se pudo iniciar sesión')}finally{submit.disabled=false;submit.innerHTML='<span aria-hidden="true">↪</span> Iniciar sesión'}}
async function ensureWorkerProfile(){const {data:existing,error:readError}=await sb.from('profiles').select('id,full_name').eq('id',user.id).maybeSingle();if(readError)throw new Error(`No se pudo consultar tu perfil de trabajador: ${readError.message}. Ejecuta supabase/nombres_trabajadores.sql en Supabase.`);let fullName=(existing?.full_name||user.user_metadata?.full_name||user.user_metadata?.name||'').trim();if(!fullName){fullName=prompt('Escribe tu nombre y apellidos para que aparezcan en los boletines:','')?.trim()||'';}if(!fullName)throw new Error('No se ha guardado ningún nombre. Vuelve a iniciar sesión e introduce tu nombre y apellidos.');const {error:metaError}=await sb.auth.updateUser({data:{full_name:fullName}});if(metaError)throw new Error(`No se pudo guardar tu nombre en la cuenta: ${metaError.message}`);const {error:saveError}=await sb.from('profiles').upsert({id:user.id,full_name:fullName},{onConflict:'id'});if(saveError)throw new Error(`No se pudo guardar tu nombre en el directorio de trabajadores: ${saveError.message}. Abre Supabase y ejecuta supabase/nombres_trabajadores.sql.`);profiles[user.id]=fullName;return fullName}

function renderDailyMotivation(){
  const quotes=window.BOLETINES_DAILY_QUOTES||[];
  if(!quotes.length)return;
  const now=new Date();
  const start=new Date(now.getFullYear(),0,0);
  const dayOfYear=Math.floor((now-start)/86400000);
  const index=(dayOfYear-1)%quotes.length;
  const quote=$('dailyQuoteText'),date=$('dailyQuoteDate');
  if(quote)quote.textContent=quotes[index];
}
async function startApp(){const {data,error}=await sb.auth.getUser();if(error&&error.name!=='AuthSessionMissingError'&&error.code!=='session_not_found')throw error;user=error?null:data?.user;if(!user){$('appShell').hidden=true;$('loginScreen').hidden=false;return}await ensureWorkerProfile();renderDailyMotivation();$('loginScreen').hidden=true;$('appShell').hidden=false;$('userEmail').textContent=user.email;$('authBtn').textContent='Cerrar sesión';$('authBtn').onclick=async()=>{await sb.auth.signOut();$('appShell').hidden=true;$('loginScreen').hidden=false;location.reload()};await load();if(window.BPChat)window.BPChat.init();if(channel)sb.removeChannel(channel);channel=sb.channel('boletines-pro-live');
 const refreshDetail=kind=>{
  if(kind==='bulletin'&&activeDetail&&$('detailDialog').open)return openDetail(activeDetail,true);
  if(kind==='auto'&&activeAutoDetail&&$('autoDetailDialog').open)return openAutoDetail(activeAutoDetail,true);
  if(kind==='exp'&&activeExpDetail&&$('expDetailDialog').open)return openExpDetail(activeExpDetail,true);
 };
 const warnList=()=>toast('No se pudo actualizar el listado. Se muestran los últimos datos cargados.');
 for(const [kind,{comments,history}] of Object.entries(RELATED_TABLES)){
  channel.on('postgres_changes',{event:'*',schema:'public',table:RECORD_TABLES[kind]},()=>{
   void load().then(()=>{
    void refreshDetail(kind);
    if(activeChatKind===kind&&activeChatId&&!currentChatRecord())closeChat();
   },warnList);
  }).on('postgres_changes',{event:'*',schema:'public',table:history},()=>{
   void refreshDetail(kind);
   if(view==='panel'){void renderActivity();void refreshTracking();}
  }).on('postgres_changes',{event:'*',schema:'public',table:comments},()=>{
   void refreshCommentMeta(kind);void refreshDetail(kind);void refreshOpenChat(kind);
  });
 }
 channel.on('postgres_changes',{event:'*',schema:'public',table:'asociados'},()=>void load().catch(warnList)).subscribe();
}
for(const [id,states] of [['statusFilter',STATUSES],['autoStatusFilter',AUTO_STATUSES],['expStatusFilter',EXP_STATUSES]]){const filter=$(id);filter.replaceChildren(new Option('Todos los estados',''),...states.map(s=>new Option(s,s)));}
function hideBillingDateError(input){$(`${input.id}Error`).hidden=true;}
for(const id of ['billingDate','autoBillingDate','expBillingDate']){
 const input=$(id),error=$(`${id}Error`);
 input.addEventListener('invalid',()=>{
  error.textContent=BILLING_DATE_ERROR;
  error.hidden=!(input.validity.rangeUnderflow||input.validity.rangeOverflow);
 });
 input.addEventListener('input',()=>hideBillingDateError(input));
}
$('boletinForm').addEventListener('submit',saveBulletin);$('autoconsumoForm').addEventListener('submit',saveAuto);$('addAutoComment').addEventListener('click',addAutoComment);$('expedienteForm').addEventListener('submit',saveExp);$('addExpComment').addEventListener('click',addExpComment);$('expStatus').innerHTML=EXP_STATUSES.map(s=>`<option>${esc(s)}</option>`).join('');$('autoStatus').innerHTML=AUTO_STATUSES.map(s=>`<option>${esc(s)}</option>`).join('');$('authForm').addEventListener('submit',login);$('status').innerHTML=STATUSES.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('');$('addComment').addEventListener('click',addComment);$('chatSend').addEventListener('click',sendChatMessage);$('chatMessageText').addEventListener('input',()=>{if(activeChatId){const draft=$('chatMessageText').value;if(draft)chatDrafts.set(chatKey(),draft);else chatDrafts.delete(chatKey())}updateChatSend()});$('chatMessageText').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendChatMessage()}});document.querySelectorAll('.chat-tab').forEach(b=>b.addEventListener('click',()=>{renderChatTab(b.dataset.chatTab);if(b.dataset.chatTab==='chat')markOpenChatRead();}));$('chatClose').addEventListener('click',closeChat);$('chatBackdrop').addEventListener('click',closeChat);
['newBtn','newBtn2','quickNew'].forEach(id=>$(id)?.addEventListener('click',e=>{e.preventDefault();openRecord()}));$('newAutoBtn').addEventListener('click',()=>openAutoRecord());$('dashboardNewAuto')?.addEventListener('click',()=>openAutoRecord());$('newExpBtn').addEventListener('click',()=>openExpRecord());$('dashboardNewExp')?.addEventListener('click',()=>openExpRecord());$('expSearch').addEventListener('input',renderExpTables);$('expStatusFilter').addEventListener('change',()=>{selectedExpStatus=$('expStatusFilter').value;renderExpStatusNav();renderExpTables()});$('autoSearch').addEventListener('input',renderAutoTables);$('autoStatusFilter').addEventListener('change',()=>{selectedAutoStatus=$('autoStatusFilter').value;renderAutoStatusNav();renderAutoTables()});$('search').addEventListener('input',renderTables);$('statusFilter').addEventListener('change',()=>{selectedStatus=$('statusFilter').value;renderStatusNav();renderTables()});$('addCompany').addEventListener('click',()=>{resetAssociateForm();$('companyId').value='';$('companyModalTitle').textContent='Nuevo asociado';$('companyCreatedDate').value=billingDay(new Date());$('companyDialog').showModal()});$('companyForm')?.addEventListener('submit',saveAssociate);
for(const id of Object.keys(ASSOCIATE_FORMAT_ERRORS)){
  $(id).addEventListener('blur',()=>validateAssociateField(id));
  $(id).addEventListener('input',()=>{if($(id).getAttribute('aria-invalid')==='true')validateAssociateField(id)});
}


// Exportación independiente de registros en Facturación por módulo y rango de fecha de facturación.
let exportBillingKind='bulletin';
const EXPORT_COLUMNS=[['referencia','Referencia'],['client','Nombre del cliente'],['fecha_tramitacion','Fecha tramitación'],['registro','Registro'],['expediente','Expediente'],['company','Empresa instaladora'],['peticion','Petición']];
function exportModuleLabel(kind){return kind==='bulletin'?'Boletines':kind==='auto'?'Autoconsumos':'Expedientes'}
function exportDateValue(value){if(!value)return '';const d=String(value).slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)?d:''}
async function readBillingExportCandidates(kind){
 // Query current billing records independently of the filters in the main list.
 const rows=await readComplete(RECORD_TABLES[kind],'id,referencia,cliente,fecha_tramitacion,registro,expediente,empresa,peticion,fecha_facturacion',q=>q.eq('estado',billingStatusFor(kind)));
 return rows.map(r=>({...r,client:r.cliente,company:r.empresa,exportDay:billingDay(r.fecha_facturacion)}));
}
function billingRowsInRange(rows,from,to){
 return rows.filter(r=>r.exportDay&&r.exportDay>=from&&r.exportDay<=to).sort((a,b)=>a.exportDay.localeCompare(b.exportDay));
}
async function getBillingExportRows(kind,from,to){
 return billingRowsInRange(await readBillingExportCandidates(kind),from,to);
}
function exportCell(value){return String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;')}
function exportDateLabel(value){if(!value)return '';const [y,m,d]=value.split('-');return `${d}/${m}/${y}`}
function exportDocument(kind,rows,from,to){const title=`${exportModuleLabel(kind)} en facturación`;const body=rows.map(r=>`<tr>${EXPORT_COLUMNS.map(([key])=>`<td>${exportCell(key==='fecha_tramitacion'?exportDateLabel(exportDateValue(r[key])):r[key])}</td>`).join('')}</tr>`).join('');return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:Arial,sans-serif;color:#172b45;padding:24px}h1{font-size:20px;margin:0 0 6px}p{font-size:11px;color:#52657b;margin:0 0 18px}table{width:100%;border-collapse:collapse;font-size:10px}th{background:#102b4b;color:#fff;text-align:left}th,td{border:1px solid #cbd5e1;padding:7px;vertical-align:top}tbody tr:nth-child(even){background:#eaf3fa}@media print{body{padding:0}thead{display:table-header-group}tr{break-inside:avoid}}</style></head><body><h1>${title}</h1><p>Fecha de facturación: ${exportDateLabel(from)} — ${exportDateLabel(to)} · Total: ${rows.length}</p><table><thead><tr>${EXPORT_COLUMNS.map(([,label])=>`<th>${label}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${EXPORT_COLUMNS.length}">No hay registros en facturación dentro de este rango.</td></tr>`}</tbody></table></body></html>`}
// Minimal uncompressed Open XML workbook. Inline strings preserve leading zeros and
// long identifiers and prevent text beginning with an Excel operator becoming a formula.
function xlsxText(value){return exportCell(String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/_x([0-9a-f]{4})_/gi,'_x005F_x$1_'))}
function zipStored(entries){
 const encoder=new TextEncoder(),files=[],central=[];let offset=0,directorySize=0;
 const header=(length,fields)=>{
  const bytes=new Uint8Array(length),view=new DataView(bytes.buffer);
  for(const [at,value,width] of fields)width===2?view.setUint16(at,value,true):view.setUint32(at,value,true);
  return bytes;
 };
 const crc32=bytes=>{let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}return (n^0xffffffff)>>>0};
 for(const [path,text] of entries){
  const name=encoder.encode(path),body=encoder.encode(text),size=body.length,crc=crc32(body);
  const local=header(30,[[0,0x04034b50],[4,20,2],[12,33,2],[14,crc],[18,size],[22,size],[26,name.length,2]]);
  const dir=header(46,[[0,0x02014b50],[4,20,2],[6,20,2],[14,33,2],[16,crc],[20,size],[24,size],[28,name.length,2],[42,offset]]);
  files.push(local,name,body);central.push(dir,name);offset+=local.length+name.length+size;directorySize+=dir.length+name.length;
 }
 const end=header(22,[[0,0x06054b50],[8,entries.length,2],[10,entries.length,2],[12,directorySize],[16,offset]]);
 return new Blob([...files,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function billingWorkbook(kind,rows){
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rels='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
 const data=[EXPORT_COLUMNS.map(([,label])=>label),...rows.map(r=>EXPORT_COLUMNS.map(([key])=>key==='fecha_tramitacion'?exportDateLabel(exportDateValue(r[key])):r[key]))];
 if(!rows.length)data.push(['No hay registros en facturación dentro de este rango.']);
 const cells=data.map((row,i)=>`<row r="${i+1}">${row.map((value,j)=>`<c r="${String.fromCharCode(65+j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${xlsxText(value)}</t></is></c>`).join('')}</row>`).join('');
 const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 return zipStored(Object.entries({
  '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rels}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${rels}"><sheets><sheet name="${xlsxText(exportModuleLabel(kind))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rels}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  'xl/worksheets/sheet1.xml':`<worksheet xmlns="${main}"><cols>${[24,29,19,23,25,32,27].map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData>${cells}</sheetData></worksheet>`
 }).map(([path,xml])=>[path,declaration+xml]));
}
let exportRevision=0;
function exportBusy(busy){$('exportFinalizedExcel').disabled=busy;$('exportFinalizedPdf').disabled=busy;$('exportFrom').disabled=busy;$('exportTo').disabled=busy;}
async function exportBillingRows(format){
 const dialog=$('exportFinalizedDialog'),status=$('exportFinalizedCount'),from=$('exportFrom').value,to=$('exportTo').value,kind=exportBillingKind;
 if(!dialog.open||$('exportFinalizedExcel').disabled)return;
 if(!from||!to){status.textContent='Indica las dos fechas para continuar.';return;}
 if(from>to){status.textContent='La fecha «Desde» no puede ser posterior a «Hasta».';return;}
 const w=format==='pdf'?window.open('','_blank'):null;
 if(format==='pdf'&&!w){status.textContent='Permite las ventanas emergentes para imprimir el informe.';return;}
 const revision=++exportRevision;
 if(kind==='bulletin'){clearTimeout(billingPreviewTimer);++billingPreviewRevision;}
 if(w)w.document.body.textContent='Consultando todos los registros de facturación…';
 status.textContent='Consultando todos los registros de facturación…';exportBusy(true);
 try{
  const rows=await getBillingExportRows(kind,from,to),name=`${exportModuleLabel(kind).toLowerCase()}-facturacion-${from}-${to}`;
  if(!dialog.open||revision!==exportRevision){w?.close();return;}
  if(w){
   if(w.closed){status.textContent='Se cerró la ventana del informe. Vuelve a pulsar Imprimir / PDF.';return;}
   w.document.open();w.document.write(exportDocument(kind,rows,from,to));w.document.close();w.focus();setTimeout(()=>{if(!w.closed)w.print();},250);
  }else{
   const url=URL.createObjectURL(billingWorkbook(kind,rows)),a=document.createElement('a');a.href=url;a.download=`${name}.xlsx`;
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  dialog.close();toast(`${rows.length} registros preparados para exportar.`);
 }catch{
  w?.close();
  if(dialog.open&&revision===exportRevision)status.textContent='No se pudo verificar que el informe esté completo. No se ha exportado ningún archivo. Vuelve a intentarlo.';
 }finally{if(revision===exportRevision)exportBusy(false);}
}
let billingPreviewRevision=0,billingPreviewTimer;
function resetBillingPreview(){
 clearTimeout(billingPreviewTimer);
 ++billingPreviewRevision;
 $('billingPreview').hidden=true;
 $('billingPreviewRows').replaceChildren();
 $('billingPreviewMissingRows').replaceChildren();
}
function billingPreviewItems(rows,showDate){
 const items=document.createDocumentFragment();
 for(const row of rows){
  const item=document.createElement('li'),ref=document.createElement('strong'),company=document.createElement('span');
  ref.textContent=bulletinLabel(row);
  company.textContent=row.company!==ref.textContent?row.company||'':'';
  item.append(ref,company);
  if(showDate){const day=document.createElement('time');day.dateTime=row.exportDay;day.textContent=exportDateLabel(row.exportDay);item.append(day);}
  items.append(item);
 }
 return items;
}
function scheduleBillingPreview(){
 resetBillingPreview();
 const dialog=$('exportFinalizedDialog'),status=$('exportFinalizedCount');
 if(!dialog.open||exportBillingKind!=='bulletin'||$('exportFinalizedExcel').disabled)return;
 const from=$('exportFrom').value,to=$('exportTo').value,revision=billingPreviewRevision;
 if(!from||!to){status.textContent='Elige las dos fechas para ver el resumen de la remesa.';return;}
 if(from>to){status.textContent='La fecha «Desde» no puede ser posterior a «Hasta».';return;}
 status.textContent='Consultando la vista previa…';
 const current=()=>revision===billingPreviewRevision&&dialog.open&&exportBillingKind==='bulletin'&&!$('exportFinalizedExcel').disabled&&$('exportFrom').value===from&&$('exportTo').value===to;
 billingPreviewTimer=setTimeout(async()=>{
  if(!current())return;
  try{
   const candidates=await readBillingExportCandidates('bulletin');
   if(!current())return;
   const inRange=billingRowsInRange(candidates,from,to);
   const missing=candidates.filter(r=>!r.exportDay);
   $('billingPreviewIncludedTitle').textContent=`${inRange.length} ${inRange.length===1?'boletín se exportaría':'boletines se exportarían'}`;
   $('billingPreviewRows').replaceChildren(billingPreviewItems(inRange,true));
   $('billingPreviewRows').hidden=!inRange.length;
   $('billingPreviewMissingTitle').textContent=`${missing.length} sin fecha de facturación válida`;
   $('billingPreviewMissingRows').replaceChildren(billingPreviewItems(missing,false));
   $('billingPreviewMissing').hidden=!missing.length;
   status.textContent=`Vista previa del ${exportDateLabel(from)} al ${exportDateLabel(to)}: ${inRange.length} para exportar, ${missing.length} sin fecha válida.`;
   $('billingPreview').hidden=false;
  }catch{
   if(current())status.textContent='No se pudo cargar la vista previa. Puedes volver a elegir las fechas o intentar exportar.';
  }
 },250);
}
function openBillingExport(kind){
 ++exportRevision;exportBillingKind=kind;exportBusy(false);resetBillingPreview();
 $('exportFinalizedTitle').textContent=`Exportar ${exportModuleLabel(kind).toLowerCase()} en facturación`;
 $('exportFrom').value='';$('exportTo').value='';
 $('exportFinalizedCount').textContent=kind==='bulletin'?'Elige las dos fechas para ver el resumen de la remesa.':'Se incluirán solo los registros que estén en Facturación y cuya fecha de facturación esté dentro del rango.';
 const dialog=$('exportFinalizedDialog');
 dialog.classList.toggle('billing-preview-enabled',kind==='bulletin');
 dialog.showModal();
}
function removeLegacyFinalizedExportButtons(){document.querySelectorAll('button,a,[role=button]').forEach(el=>{const label=(el.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();const legacy=label.includes('exportar finalizados')||el.matches('[data-export-finalized],[data-export-finalised],[data-export-finalized-button]');if(legacy)el.remove()})}
function syncBillingExportButton(kind){
 const filters=$(MODULE_LISTS[kind].section).querySelector('.filters');
 if(!filters||filters.querySelector('[data-export-billing]'))return;
 const button=document.createElement('button');button.type='button';button.className='btn secondary';button.dataset.exportBilling=kind;button.textContent='⇩ Exportar facturación';filters.appendChild(button);
}

document.addEventListener('click',async e=>{
 const rowMtd=e.target.closest('#allRows [data-mtd-record]');if(rowMtd){await openRowMtd(rowMtd);return;}
 const dateButton=e.target.closest('[data-date-editor]');if(dateButton){openDateEditor(dateButton);return;}
 const exportBtn=e.target.closest('[data-export-billing]');if(exportBtn){openBillingExport(exportBtn.dataset.exportBilling);return}
 const retryAssoc=e.target.closest('[data-retry-associates]');if(retryAssoc){await retryAssociates(retryAssoc);return}
 const chatOpen=e.target.closest('[data-chat-open]');if(chatOpen){await openChat(chatOpen.dataset.chatOpen,chatOpen.dataset.recordId,chatOpen);return}

 const clb=e.target.closest('[data-clear-bulletins]');if(clb){selectedStatus='';$('search').value='';$('statusFilter').value='';renderTables();renderStatusNav();return}
 const cla=e.target.closest('[data-clear-autos]');if(cla){selectedAutoStatus='';$('autoSearch').value='';$('autoStatusFilter').value='';renderAutoTables();renderAutoStatusNav();return}
 const cle=e.target.closest('[data-clear-exps]');if(cle){selectedExpStatus='';$('expSearch').value='';$('expStatusFilter').value='';renderExpTables();renderExpStatusNav();return}
const delBulletin=e.target.closest('[data-delete-bulletin]');if(delBulletin){await deleteBulletin(delBulletin.dataset.deleteBulletin,delBulletin.dataset.deleteLabel,delBulletin);return}const delAuto=e.target.closest('[data-delete-auto]');if(delAuto){await deleteAuto(delAuto.dataset.deleteAuto,delAuto.dataset.deleteLabel,delAuto);return}const delExp=e.target.closest('[data-delete-exp]');if(delExp){await deleteExp(delExp.dataset.deleteExp,delExp.dataset.deleteLabel,delExp);return}const expDetail=e.target.closest('[data-exp-detail]');if(expDetail){await openExpDetail(expDetail.dataset.expDetail);return}const expEdit=e.target.closest('[data-exp-edit]');if(expEdit){openExpRecord(expEdit.dataset.expEdit);return}const expPick=e.target.closest('[data-exp-status-view],[data-exp-status-pick]');if(expPick){selectedExpStatus=expPick.dataset.expStatusView||expPick.dataset.expStatusPick;show('expedientes');renderExpStatusNav();renderExpTables();return}const autoDetail=e.target.closest('[data-auto-detail]');if(autoDetail){await openAutoDetail(autoDetail.dataset.autoDetail);return}const autoEdit=e.target.closest('[data-auto-edit]');if(autoEdit){openAutoRecord(autoEdit.dataset.autoEdit);return}const autoPick=e.target.closest('[data-auto-status-view],[data-auto-status-pick]');if(autoPick){selectedAutoStatus=autoPick.dataset.autoStatusView||autoPick.dataset.autoStatusPick;show('autoconsumos');renderAutoStatusNav();renderAutoTables();return}const editA=e.target.closest('[data-edit-associate]');if(editA){editAssociate(editA.dataset.editAssociate);return}const del=e.target.closest('[data-delete-associate]');if(del){await deleteAssociate(del.dataset.deleteAssociate,del.dataset.associateName,del);return}const cl=e.target.closest('[data-claim]');if(cl){cl.disabled=true;await claim(cl.dataset.claim);return}const nx=e.target.closest('[data-next]');if(nx){nx.disabled=true;await nextStatus(nx.dataset.next);return}const de=e.target.closest('[data-detail]');if(de){await openDetail(de.dataset.detail);return}const ed=e.target.closest('[data-edit]');if(ed){openRecord(ed.dataset.edit);return}const nav=e.target.closest('[data-view]');if(nav){
 e.preventDefault();
 const target=nav.dataset.view,host=$(nav.getAttribute('aria-controls'));
 if(target===view&&host){
  const collapsed=host.classList.toggle('is-collapsed');
  nav.setAttribute('aria-expanded',String(!collapsed));
 }else show(target);
 return;
}const close=e.target.closest('[data-close]');if(close){const dlg=close.closest('dialog');if(dlg&&dlg.id==='detailDialog'&&!confirmDiscardChecklist())return;dlg.close();}const st=e.target.closest('[data-status-pick]');if(st){selectedStatus=st.dataset.statusPick;show('boletines');renderStatusNav();renderTables();return}const sv=e.target.closest('[data-status-view]');if(sv){selectedStatus=sv.dataset.statusView;show('boletines');renderStatusNav();renderTables();return}});
// Let a click made while leaving an input reach its original target before replacing rows.
let inlinePointerTimer;
document.addEventListener('pointerdown',e=>{
 const active=document.activeElement,body=active?.matches(INLINE_TEXT)?active.closest('tbody'):null;
 if(body?.contains(e.target))inlinePointer={body,id:e.pointerId};
},true);
for(const event of ['pointerup','pointercancel'])document.addEventListener(event,e=>{
 if(inlinePointer?.id===e.pointerId){clearTimeout(inlinePointerTimer);inlinePointerTimer=setTimeout(()=>{inlinePointer=null;flushInlineTables()},0);}
},true);
window.addEventListener('blur',()=>{inlinePointer=null;setTimeout(flushInlineTables,0)});
document.addEventListener('focusout',e=>{if(e.target.matches?.(INLINE_TEXT))setTimeout(flushInlineTables,0)});
document.addEventListener('click',e=>{const action=e.target.closest('[data-inline-action]');if(action)inlineTextAction(action)});
document.addEventListener('change',async e=>{const text=e.target.closest(INLINE_TEXT);if(text){await saveInlineText(text);return}const billingSent=e.target.closest('[data-billing-sent]');if(billingSent){await saveBillingData(billingSent.dataset.billingSent,billingSent.dataset.recordId,'enviado',billingSent.value==='true',billingSent);return}const billingCost=e.target.closest('[data-billing-cost]');if(billingCost){await saveBillingData(billingCost.dataset.billingCost,billingCost.dataset.recordId,'coste_servicio',billingCost.value||null,billingCost);return}const facturadoSel=e.target.closest('[data-facturado]');if(facturadoSel){await saveBillingData(facturadoSel.dataset.facturado,facturadoSel.dataset.recordId,'facturado',facturadoSel.value,facturadoSel);return}const costSel=e.target.closest('[data-cost-service]');if(costSel){await saveServiceCost(costSel.dataset.costService,costSel.value,costSel);return}const expSel=e.target.closest('[data-exp-status-change]');if(expSel){await changeExpStatus(expSel.dataset.expStatusChange,expSel.value,expSel);return}const autoSel=e.target.closest('[data-auto-status-change]');if(autoSel){await changeAutoStatus(autoSel.dataset.autoStatusChange,autoSel.value,autoSel);return}const sel=e.target.closest('[data-status-change]');if(sel){await changeStatus(sel.dataset.statusChange,sel.value,sel)}});
removeLegacyFinalizedExportButtons();
$('inlineDateForm').addEventListener('submit',e=>{e.preventDefault();void commitDateEdit();});
$('inlineDateRemove').addEventListener('click',()=>void commitDateEdit(true));
$('inlineDateDialog').addEventListener('cancel',e=>{if($('inlineDateSave').disabled)e.preventDefault();});
$('inlineDateValue').addEventListener('input',()=>{$('inlineDateStatus').textContent='';});
for(const id of ['exportFrom','exportTo'])$(id).addEventListener('input',scheduleBillingPreview);
$('exportFinalizedExcel')?.addEventListener('click',()=>exportBillingRows('excel'));$('exportFinalizedPdf')?.addEventListener('click',()=>exportBillingRows('pdf'));
$('authBtn').onclick=()=>{ $('appShell').hidden=true;$('loginScreen').hidden=false;};
$('togglePassword').addEventListener('click',()=>{const p=$('authPassword'),show=p.type==='password';p.type=show?'text':'password';$('togglePassword').setAttribute('aria-label',show?'Ocultar contraseña':'Mostrar contraseña')});

// Compose a new message in the device's email app. Never contacts or sends through a provider.
function documentationEmail(value){
 const address=typeof value==='string'?value.trim():'';
 if(address.length>254||!(/^[a-z0-9][a-z0-9._+-]{0,63}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i).test(address))return '';
 if(address.split('@')[0].includes('..')||address.split('@')[0].endsWith('.')||address.split('@')[1].split('.').some(x=>x.length>63))return '';
 return address;
}
function splitEmailList(value){
 const valid=[],invalid=[];
 for(const part of String(value||'').split(/[;,]/).map(x=>x.trim()).filter(Boolean)){
  (documentationEmail(part)?valid:invalid).push(part);
 }
 const seen=new Set(),unique=[];
 for(const address of valid){const at=address.lastIndexOf('@'),key=address.slice(0,at)+address.slice(at).toLowerCase();if(!seen.has(key)){seen.add(key);unique.push(address);}}
 return {valid:unique,invalid};
}
function documentationMailto(addresses,subject='',body=''){
 const list=(Array.isArray(addresses)?addresses:[addresses]).map(a=>documentationEmail(a)).filter(Boolean);
 if(!list.length||/[\r\n\x00-\x1f\x7f]/.test(subject)||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body))return '';
 const fields=[];
 try {
  if(subject)fields.push('subject='+encodeURIComponent(subject));
  if(body)fields.push('body='+encodeURIComponent(body.replace(/\r\n|\r|\n/g,'\r\n')));
  const to=list.map(a=>{const [local,domain]=a.split('@');return `${encodeURIComponent(local)}@${domain}`}).join(',');
  const uri=`mailto:${to}${fields.length?'?'+fields.join('&'):''}`;
  return uri.length<=1800?uri:''; // Conservative handoff budget; full draft can always be copied.
 }catch{return ''}
}
const documentationKinds={bulletin:['detailMeta','detailDialog',()=>activeDetail],auto:['autoDetailMeta','autoDetailDialog',()=>activeAutoDetail],exp:['expDetailMeta','expDetailDialog',()=>activeExpDetail]};
function installDocumentationHandoff(){
 const dialog=document.createElement('dialog');
 dialog.id='documentationDialog';
 dialog.setAttribute('aria-labelledby','documentationTitle');
 dialog.innerHTML=`<form method="dialog">
 <div class="modal-head"><div><p class="eyebrow">BOLETINES PRO</p><h2 id="documentationTitle">Pedir documentación</h2></div><button type="button" class="icon-btn" id="documentationClose" aria-label="Cerrar">✕</button></div>
 <p class="documentation-intro" id="documentationRecord"></p>
 <section id="documentationRecipientStep" hidden>
  <p id="documentationMatchHint" class="documentation-hint"></p>
  <label for="documentationFilter">Buscar asociado</label><input type="search" id="documentationFilter" maxlength="100" autocomplete="off" placeholder="Nombre o código">
  <label for="documentationAssociate">Selecciona el destinatario</label><select id="documentationAssociate"></select>
  <p class="documentation-hint" id="documentationMatches" role="status"></p>
 </section>
 <div class="documentation-recipient" id="documentationTo" hidden><span id="documentationToText"></span><button type="button" id="documentationChange" class="btn secondary small" hidden>Cambiar asociado</button><div class="documentation-addresses" id="documentationAddresses" role="group" aria-label="Direcciones de correo"></div><p class="documentation-hint" id="documentationInvalidAddresses" hidden>Hay direcciones con formato no válido. Revísalas en la ficha del asociado.</p></div>
 <section id="documentationWriteStep" hidden>
  <label for="documentationMissing">¿Qué documentación falta? <span>(opcional)</span></label><input id="documentationMissing" maxlength="140" placeholder="Ej. Certificado de instalación" autocomplete="off">
  <p class="documentation-hint">Indica el nombre de cada documento, sin datos del cliente.</p>
 </section>
 <section id="documentationDraft" hidden>
  <div class="documentation-field-head"><label for="documentationSubject">Asunto</label><button type="button" class="btn secondary small" data-documentation-copy="documentationSubject">Copiar asunto</button></div><input id="documentationSubject" maxlength="160">
  <div class="documentation-field-head"><label for="documentationBody">Mensaje</label><button type="button" class="btn secondary small" data-documentation-copy="documentationBody">Copiar mensaje</button></div><textarea id="documentationBody" rows="8" maxlength="1400" aria-describedby="documentationDraftNotice"></textarea>
  <p class="documentation-hint" id="documentationDraftNotice" role="status" hidden></p>
 </section>
 <div class="documentation-actions">
  <button type="button" class="btn secondary" id="documentationBack" hidden>Cambiar documentación</button>
  <button type="button" class="btn secondary" id="documentationCopyTo" hidden>Copiar dirección</button>
  <button type="button" class="btn primary" id="documentationPrepare" hidden>Preparar borrador</button>
  <a id="documentationOpen" class="btn primary" hidden>Abrir en correo</a>
 </div>
 <p class="documentation-hint">Se abrirá un mensaje nuevo en la app de correo predeterminada. Comprueba la cuenta remitente y pulsa Enviar allí. Boletines Pro no envía el correo.</p>
 <p class="documentation-status" id="documentationStatus" role="status" aria-live="polite" hidden></p>
 </form>`;
 document.body.append(dialog);
 const el=id=>document.getElementById(`documentation${id}`);
 const form=dialog.querySelector('form');
 let current=null;
 const tell=(value='')=>{el('Status').textContent=value;el('Status').hidden=!value;};
 async function pendingDocumentation(recordId){
  const {data,error}=await sb.from('documentacion_boletines').select(CHECK_FIELDS).eq('boletin_id',recordId).maybeSingle();
  if(error)throw error;
  return CHECK_DOCUMENTS.filter(([key])=>data?.[key]==='pendiente').map(([,label])=>label);
 }
 const lookup=id=>associates.find(a=>a.id===id);
 const bind=()=>{
  if(!user||!current||current.userId!==user.id)return null;
  const row=moduleRecord(current.kind,current.recordId);
  if(!row||row.number!==current.ref||row.company!==current.company||row.asociado_id!==current.linkId)return null;
  const a=lookup(current.associateId),addresses=a?splitEmailList(a.correo_electronico).valid:[];
  if(!a||!addresses.length||a.correo_electronico!==current.rawEmail||a.nombre!==current.name||a.codigo_empresa!==current.code)return null;
  return {a,addresses};
 };
 function selectRecipient(id){
  const a=lookup(id),rawEmail=a?.correo_electronico??'',{valid:addresses,invalid}=splitEmailList(rawEmail);
  const explicit=addresses.length>1||invalid.length>0;
  const selected=new Set(explicit?[]:addresses);
  Object.assign(current,{associateId:a&&addresses.length?a.id:null,addresses,selected,explicit,rawEmail,name:a?.nombre,code:a?.codigo_empresa});
  el('To').hidden=!addresses.length;
  el('ToText').textContent=!explicit&&addresses.length===1?`Para: ${a.nombre||'Asociado'}\n${addresses[0]}`:addresses.length?`Para: ${a.nombre||'Asociado'}`:'';
  el('InvalidAddresses').hidden=!invalid.length;
  renderAddresses();
  refreshOpen();
 }
 function renderAddresses(){
  const box=el('Addresses');box.replaceChildren();
  const addresses=current?.addresses||[];
  if(!current?.explicit)return;
  for(const address of addresses){
   const label=document.createElement('label');label.className='documentation-address';
   const input=document.createElement('input');input.type='checkbox';
   const text=document.createElement('span');text.textContent=address;
   input.addEventListener('change',()=>{tell();if(input.checked)current.selected.add(address);else current.selected.delete(address);refreshOpen()});
   label.append(input,text);box.append(label);
  }
 }
 function renderOptions(){
  const terms=searchTerms(el('Filter').value),selected=el('Associate').value;
  el('Associate').replaceChildren(new Option('Elige un asociado',''));
  const linked=recordAssociate(moduleRecord(current.kind,current.recordId));
  const matches=terms.length?associates.filter(a=>matchSearch(terms,[a.nombre,a.codigo_empresa])):linked?[linked]:[];
  for(const a of matches.slice(0,35)){
   const addresses=splitEmailList(a.correo_electronico).valid;
   const note=addresses.length>1?`${addresses.length} correos`:addresses[0]||'Sin correo válido';
   const o=new Option([a.nombre,a.codigo_empresa,note].filter(Boolean).join(' · '),a.id);
   o.disabled=!addresses.length;el('Associate').append(o);
  }
  if(Array.from(el('Associate').options).some(o=>o.value===selected&&!o.disabled))el('Associate').value=selected;
  if(current.associateId!==el('Associate').value)selectRecipient(el('Associate').value);
  el('Matches').textContent=matches.length===0?'Sin coincidencias. Busca por nombre o código.':matches.length>35?'Se muestran 35 resultados. Acota la búsqueda.':'';
 }
 function refreshOpen(){
  const verified=bind(),doc=el('Missing').value.trim();
  el('Prepare').hidden=!current||current.drafted||(!doc&&current.generatedBody===undefined);
  const ready=verified&&!current.loading&&(current.drafted||(!doc&&current.generatedBody===undefined));
  const subject=current?.drafted?el('Subject').value:'',body=current?.drafted?el('Body').value:'';
  const selected=verified?[...current.selected].filter(a=>verified.addresses.includes(a)):[];
  const href=ready&&selected.length?documentationMailto(selected,subject,body):'';
  el('Open').hidden=!href;
  if(href)el('Open').setAttribute('href',href);else el('Open').removeAttribute('href');
  el('CopyTo').hidden=!selected.length;
  el('CopyTo').textContent=selected.length>1?'Copiar direcciones':'Copiar dirección';
  if(verified&&current.explicit&&!selected.length&&!el('Status').textContent)tell('Marca una o varias direcciones para abrir el correo o copiarlas.');
  else if(ready&&selected.length&&!href)tell('El borrador no cabe en el enlace o contiene caracteres no válidos. Puedes copiar el asunto y el mensaje.');
 }
 function renderDraft(){
  const doc=el('Missing').value.trim();if(!current||(!doc&&current.generatedBody===undefined))return;
  const subject=(current.kind==='bulletin'?'Documentación pendiente':`Documentación pendiente | ${current.ref}`).slice(0,160);
  const recordText=current.kind==='bulletin'?'este boletín':`el expediente ${current.ref}`;
  const body=`Hola:\n\nPara continuar con ${recordText}, ${doc?`nos falta la siguiente documentación: ${doc}.`:`necesitamos revisar la documentación.`}\n\n¿Podéis responder indicando cómo podemos recibirla? Por favor, no incluyáis datos sensibles en la respuesta.\n\nGracias.\nUn saludo.`;
  const redraft=current.generatedBody!==undefined,kept=[];
  if(!redraft||el('Subject').value===current.generatedSubject)el('Subject').value=subject;else kept.push('el asunto');
  if(!redraft||el('Body').value===current.generatedBody)el('Body').value=body;else kept.push('el mensaje');
  current.generatedSubject=subject;current.generatedBody=body;
  current.drafted=true;
  if(bind()){el('RecipientStep').hidden=true;el('Change').hidden=false;}
  el('Draft').hidden=false;el('Back').hidden=false;el('WriteStep').hidden=true;
  const notice=el('DraftNotice');
  notice.textContent=kept.length?`Se ${kept.length===2?'conservan':'conserva'} ${kept.join(' y ')}. ${kept.includes('el mensaje')?'Comprueba que el mensaje coincide con la lista de documentación.':''}`:'';
  notice.hidden=!kept.length;
  tell();
  refreshOpen();el('Subject').focus();
 }
 async function open({kind,recordId,trigger,confirmedPending}){
  if(!user||dialog.open||!Object.hasOwn(documentationKinds,kind))return;
  const row=moduleRecord(kind,recordId);
  if(!row)return;
  const session=current={kind,recordId,userId:user.id,ref:row.number,company:row.company,linkId:row.asociado_id,drafted:false,trigger,associateId:null,loading:kind==='bulletin',edited:false};
  form.reset();tell();
  el('Draft').hidden=true;el('Back').hidden=true;el('Change').hidden=true;el('RecipientStep').hidden=false;el('WriteStep').hidden=false;
  el('Record').textContent=[kind==='bulletin'?bulletinLabel(row):row.number,row.company].filter((value,index,all)=>value&&all.indexOf(value)===index).join(' · ');
  el('MatchHint').textContent='Selecciona y comprueba el correo del asociado antes de abrir tu app. Si no aparece, búscalo por nombre o código.';
  el('Associate').replaceChildren();selectRecipient(null);
  renderOptions();
  dialog.showModal();el('Associate').focus();
  if(session.loading){
   const visible=visibleChecklistPending(recordId);
   if(confirmedPending){
    el('Missing').value=confirmedPending.pending.join(', ');
    const sourceNote=confirmedPending.unsaved?' Se ha usado la lista de la ficha, con cambios aún sin guardar.':'';
    tell('Documentación pendiente precargada. Revísala antes de preparar el borrador.'+sourceNote);
    session.loading=false;refreshOpen();
   }else if(visible?.unsaved){
    if(!session.edited&&!session.drafted)el('Missing').value=visible.pending.join(', ');
    const notes=[];
    if(visible.pending.length&&!session.edited)notes.push('Documentación pendiente precargada. Revísala antes de preparar el borrador.');
    notes.push('Se ha usado la lista de la ficha, con cambios aún sin guardar.');
    tell(notes.join(' '));
    session.loading=false;refreshOpen();
   }else{
    tell('Consultando la lista de documentación…');
    const valid=()=>dialog.open&&current===session&&user?.id===session.userId;
    try{
     const pending=await pendingDocumentation(recordId);
     if(!valid())return;
     if(!session.edited&&!session.drafted)el('Missing').value=pending.join(', ');
     tell(pending.length&&!session.edited?'Documentación pendiente precargada. Revísala antes de preparar el borrador.':'');
    }catch{
     if(valid())tell('No se pudo consultar la lista guardada. Puedes escribir los documentos a mano.');
    }finally{
     if(valid()){session.loading=false;refreshOpen();}
    }
   }
  }
 }
 form.addEventListener('submit',event=>event.preventDefault());
 el('Close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  const target=current?.trigger;current=null;form.reset();el('Open').removeAttribute('href');tell();
  if(target?.isConnected)target.focus();
 });
 el('Filter').addEventListener('input',()=>{tell();renderOptions()});
 el('Associate').addEventListener('change',()=>{
  tell();selectRecipient(el('Associate').value);
  if(current.drafted&&bind()){el('RecipientStep').hidden=true;el('Change').hidden=false;el('Change').focus();}
 });
 el('Change').onclick=()=>{el('RecipientStep').hidden=false;el('Change').hidden=true;el('Associate').focus();};
 for(const id of ['Missing','Subject','Body'])el(id).addEventListener('input',()=>{if(current&&id==='Missing')current.edited=true;tell();refreshOpen()});
 el('Prepare').addEventListener('click',renderDraft);
 el('Back').addEventListener('click',()=>{current.drafted=false;el('Draft').hidden=true;el('Back').hidden=true;el('WriteStep').hidden=false;tell();refreshOpen();el('Missing').focus()});
 el('Open').addEventListener('click',event=>{
  if(!bind()||!el('Open').getAttribute('href')){event.preventDefault();el('Open').hidden=true;el('CopyTo').hidden=true;tell('La ficha o el destinatario ha cambiado. Cierra y vuelve a pulsar el botón de correo.');}
 });
 async function copy(value,field){
  try{await navigator.clipboard.writeText(value);tell('Copiado.');}
  catch{
   if(field){field.focus();field.select();}
   tell('No se pudo copiar automáticamente. Selecciona el texto y copia manualmente si tu dispositivo lo permite.');
  }
 }
 el('CopyTo').onclick=()=>{const verified=bind();if(verified)copy([...current.selected].filter(a=>verified.addresses.includes(a)).join(', '));else tell('El destinatario ha cambiado. Vuelve a pulsar el botón de correo.');};
 dialog.querySelectorAll('[data-documentation-copy]').forEach(b=>b.onclick=()=>{
  const field=document.getElementById(b.dataset.documentationCopy);copy(field.value,field);
 });
 for(const [kind,[meta,detail,getId]] of Object.entries(documentationKinds)){
  const button=document.createElement('button');button.type='button';button.className='btn secondary documentation-launch';button.textContent='Pedir documentación';
  $(meta).after(button);
  button.addEventListener('click',()=>{if($(detail).open)open({kind,recordId:getId(),trigger:button});});
 }
 for(const id of ['allRows','autoRows','expRows'])$(id).addEventListener('click',event=>{
  const trigger=event.target.closest('button[data-record-email]');
  if(trigger)open({kind:trigger.dataset.recordEmail,recordId:trigger.dataset.recordId,trigger});
 });
 return open;
}
const openDocumentationHandoff=installDocumentationHandoff();
// Seguimiento: describe recorded work; no forecast, inferred receipt or default deadline.
const TRACKING_MODULES=[
 {kind:'bulletin',view:'boletines',name:'Boletines',single:'Boletín',table:'historial_boletines',key:'boletin_id',states:STATUSES},
 {kind:'auto',view:'autoconsumos',name:'Autoconsumos',single:'Autoconsumo',table:'historial_autoconsumos',key:'autoconsumo_id',states:AUTO_STATUSES},
 {kind:'exp',view:'expedientes',name:'Expedientes',single:'Expediente',table:'historial_expedientes',key:'expediente_id',states:EXP_STATUSES}
];
const trackingRows=k=>k==='bulletin'?records:k==='auto'?autoRecords:expRecords;
let trackingGeneration=0,trackingEntries=new Map(),trackingHistory=new Map(),trackingUnavailable=false,trackingLoading=false;
function stageEntries(events,key){
 const output=new Map();
 for(const event of events){
  if(!event.estado_nuevo||event.estado_anterior===event.estado_nuevo)continue;
  const date=Date.parse(event.created_at||'');
  if(!Number.isFinite(date))continue;
  const id=event[key],present=output.get(id);
  if(!present||date>present.date)output.set(id,{date,state:event.estado_nuevo,ambiguous:false});
  else if(date===present.date&&event.estado_nuevo!==present.state)present.ambiguous=true;
 }
 return output;
}
function trackingStageDate(record,entry,now){
 const created=Date.parse(record.created_at||'');
 return entry&&!entry.ambiguous&&entry.state===record.status&&entry.date<=now&&(!Number.isFinite(created)||entry.date>=created)?entry.date:null;
}
async function fetchTrackingHistory(spec){
 const columns=`id,${spec.key},estado_anterior,estado_nuevo,created_at`;
 const read=()=>readComplete(spec.table,columns,q=>q.not('estado_nuevo','is',null));
 let events;
 try{events=await read();}
 catch(error){
  // A concurrent move can change the count mid-read. Start over rather than
  // mixing pages or reporting valid records as having insufficient history.
  if(error.message!=='Los registros cambiaron durante la consulta. Vuelve a intentarlo.')throw error;
  events=await read();
 }
 // Preserve chronological ordering, including the existing ID tie-breaker.
 events.reverse().sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 return {entries:stageEntries(events,spec.key),history:globalThis.BPWorkStats?.byRecord(events,spec.key)};
}
async function refreshTracking(){
 const generation=++trackingGeneration;
 trackingLoading=true;trackingUnavailable=false;renderTracking();renderWorkStats();
 const results=await Promise.allSettled(TRACKING_MODULES.map(fetchTrackingHistory));
 if(generation!==trackingGeneration)return;
 trackingLoading=false;trackingUnavailable=results.some(r=>r.status==='rejected');
 trackingEntries=new Map(TRACKING_MODULES.flatMap((m,i)=>results[i].status==='fulfilled'?[[m.kind,results[i].value.entries]]:[]));
 trackingHistory=new Map(TRACKING_MODULES.flatMap((m,i)=>results[i].status==='fulfilled'&&results[i].value.history?[[m.kind,results[i].value.history]]:[]));
 renderTracking();renderWorkStats();
}
// The existing follow-up RPC returns the current checklist state and the last
// confirmed send date for each document. Review dates and drafts do not count.
function dueFollowupRows(records,items,today,documentNames){
 const day=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
  const time=Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value?time:NaN;
 };
 const now=day(today),byId=new Map(records.map(r=>[r.id,r])),rows=[];
 for(const item of items){
  const record=byId.get(item.boletin_id),label=documentNames.get(item.documento);
  const days=(now-day(item.enviado_el))/86400000;
  if(!record||!label||item.estado!=='pendiente'||!(days>=3))continue;
  rows.push({id:record.id,recordLabel:bulletinLabel(record),document:item.documento,label,days});
 }
 return rows.sort((a,b)=>b.days-a.days||a.recordLabel.localeCompare(b.recordLabel,'es',{numeric:true})||a.document.localeCompare(b.document)||a.id.localeCompare(b.id));
}
let todayFollowupGeneration=0,todayFollowupTimer;
function watchTodayFollowupDay(){
 clearTimeout(todayFollowupTimer);
 if(document.visibilityState!=='visible')return;
 const now=Date.now(), day=billingDay(new Date(now));
 // A Madrid day can have 23, 24 or 25 hours. Find the next local date
 // boundary, rather than adding one day or using the computer's timezone.
 let low=now,high=now+26*3600000;
 while(high-low>1000){
  const midpoint=Math.floor((low+high)/2);
  if(billingDay(new Date(midpoint))===day)low=midpoint;else high=midpoint;
 }
 todayFollowupTimer=setTimeout(()=>{
  if(user?.id&&view==='panel'&&document.visibilityState==='visible')void refreshTodayFollowups();
 },high-now);
}
function renderTodayFollowups(rows,message){
 const list=$('todayFollowupRows'),status=$('todayFollowupStatus'),more=list.querySelector('details');
 const active=document.activeElement,focusKey=list.contains(active)?active.dataset.followupKey:null,focusMore=Boolean(more&&active===more.querySelector('summary'));
 const count=new Set(rows.map(r=>r.id)).size;
 status.textContent=message||`${count} ${count===1?'boletín pendiente':'boletines pendientes'}`;
 const row=r=>`<button type="button" class="tracking-work today-followup-row" data-tracking-kind="bulletin" data-tracking-record="${esc(r.id)}" data-followup-key="${esc(`${r.id}:${r.document}`)}" aria-label="Ver ficha de ${esc(r.recordLabel)}: ${esc(r.label)}, pedido hace ${r.days} días"><span><span class="today-followup-age${r.days>3?' older':''}">Pedido hace ${r.days} días</span><strong>${esc(r.recordLabel)}</strong><small>${esc(r.label)}</small></span><span class="today-followup-open">Ver ficha <b aria-hidden="true">›</b></span></button>`;
 list.innerHTML=rows.slice(0,5).map(row).join('')+(rows.length>5?`<details${more?.open?' open':''}><summary>Ver ${rows.length-5} ${rows.length===6?'documento más':'documentos más'}</summary>${rows.slice(5).map(row).join('')}</details>`:'');
 if(focusKey||focusMore){
  const next=focusMore?list.querySelector('summary'):[...list.querySelectorAll('[data-followup-key]')].find(x=>x.dataset.followupKey===focusKey);
  (next||$('todayFollowupTitle')).focus({preventScroll:true});
 }
}
async function refreshTodayFollowups(){
 const number=++todayFollowupGeneration,userId=user?.id;
 if(!userId||view!=='panel')return;
 watchTodayFollowupDay();
 const current=()=>number===todayFollowupGeneration&&user?.id===userId&&view==='panel';
 const awaiting=records.filter(r=>followupStage(r.status));
 if(!awaiting.length){renderTodayFollowups([],'No hay documentos para revisar.');return;}
 try{
  const available=await sb.rpc('bp_seguimiento_disponible');
  if(!current())return;
  if(available.error||available.data!==true)throw new Error('Seguimiento no disponible');
  const items=[];
  for(let i=0;i<awaiting.length;i+=100){
   const {data,error}=await sb.rpc('bp_preparar_seguimiento',{p_boletines:awaiting.slice(i,i+100).map(r=>r.id)});
   if(!current())return;
   if(error||!Array.isArray(data))throw new Error('Seguimiento no disponible');
   for(const item of data)items.push(item);
  }
  const rows=dueFollowupRows(awaiting,items,billingDay(new Date()),new Map(CHECK_DOCUMENTS));
  renderTodayFollowups(rows,rows.length?'':'No hay documentos para revisar.');
 }catch{
  if(current())renderTodayFollowups([],'No se pudo consultar el seguimiento. Vuelve a abrir el dashboard para reintentar.');
 }
}
function trackingAge(date,now){
 const hours=Math.floor((now-date)/3600000);
 if(hours<1)return 'Menos de 1 h';
 if(hours<24)return `${hours} h`;
 const days=Math.floor(hours/24);
 return `${days} ${days===1?'día':'días'}`;
}
function renderTracking(){
 const host=$('workTracking');if(!host)return;
 const now=Date.now();let unknown=0;const timed=[],allQueues=[],summary=[];
 for(const spec of TRACKING_MODULES){
  const rows=trackingRows(spec.kind),entries=trackingEntries.get(spec.kind),counts=new Map();let billing=0,completed=0;
  for(const r of rows){
   if(r.status===billingStatusFor(spec.kind)){billing++;continue;}
   if(r.status===finalizedStatusFor(spec.kind)){completed++;continue;}
   counts.set(r.status,(counts.get(r.status)||0)+1);
   const date=trackingStageDate(r,entries?.get(r.id),now);
   if(date===null)unknown++;else timed.push({spec,record:r,date});
  }
  for(const [state,count] of counts)allQueues.push({spec,state,count});
  summary.push(`${spec.name}: ${billing} en facturación · ${completed} ${completed===1?'finalizado':'finalizados'}`);
 }
 timed.sort((a,b)=>a.date-b.date||String(a.record.number).localeCompare(String(b.record.number),'es')||String(a.record.id).localeCompare(String(b.record.id)));
 allQueues.sort((a,b)=>b.count-a.count||a.spec.name.localeCompare(b.spec.name,'es')||a.state.localeCompare(b.state,'es'));
 const max=allQueues[0]?.count||1;
 const waiting=$('trackingWaiting'),queue=$('trackingQueue');
 const oldWait=waiting.querySelector('details')?.open,oldQueue=queue.querySelector('details')?.open;
 const waitRow=({spec,record,date})=>`<button class="tracking-work" type="button" data-tracking-record="${esc(record.id)}" data-tracking-kind="${spec.kind}"><span><strong>${spec.single} · ${esc(spec.kind==='bulletin'?bulletinLabel(record):record.number||'Sin referencia')}</strong><small>${esc(record.status)}</small></span><span class="tracking-age">${trackingAge(date,now)}</span></button>`;
 const queueRow=({spec,state,count})=>`<button class="tracking-queue" type="button" data-tracking-state="${esc(state)}" data-tracking-kind="${spec.kind}"><span>${spec.name} · ${esc(state)}</span><strong>${count}</strong><span class="tracking-bar" aria-hidden="true"><i style="width:${100*count/max}%"></i></span></button>`;
 const section=(rows,row,open)=>rows.slice(0,5).map(row).join('')+(rows.length>5?`<details${open?' open':''}><summary>Ver ${rows.length-5} más</summary>${rows.slice(5).map(row).join('')}</details>`:'');
 const active=document.activeElement,dataset=active?.dataset||{};
 const focus=(waiting.contains(active)||queue.contains(active))?{record:dataset.trackingRecord,state:dataset.trackingState,kind:dataset.trackingKind,summary:active.matches('summary')?active.closest('#trackingWaiting,#trackingQueue')?.id:null}:null;
 waiting.innerHTML=timed.length?section(timed,waitRow,oldWait):`<p class="tracking-empty">${trackingLoading?'Consultando el historial…':'No hay trabajos con una fecha de entrada conocida.'}</p>`;
 queue.innerHTML=allQueues.length?section(allQueues,queueRow,oldQueue):'<p class="tracking-empty">No hay trabajos abiertos en el listado.</p>';
 $('trackingCoverage').textContent=trackingLoading?'Consultando las fechas de entrada.':trackingUnavailable?`No se pudo consultar todo el historial. ${unknown} sin fecha de entrada confirmada.`:unknown?`${unknown} ${unknown===1?'trabajo sin fecha de entrada confirmada':'trabajos sin fecha de entrada confirmada'}. No se calcula la espera.`:'La espera se cuenta desde la última entrada registrada en el estado.';
 $('trackingSummary').textContent=summary.join('  /  ');
 if(focus){const next=focus.summary?$(focus.summary)?.querySelector('summary'):[...host.querySelectorAll('.tracking-grid [data-tracking-kind]')].find(b=>b.dataset.trackingKind===focus.kind&&b.dataset.trackingRecord===focus.record&&b.dataset.trackingState===focus.state);next?.focus({preventScroll:true});}
}
function renderWorkStats(){
 const api=globalThis.BPWorkStats,host=$('workStats');if(!api||!host)return;
 const spec=TRACKING_MODULES.find(m=>m.kind===$('workStatsModule').value)||TRACKING_MODULES[0];
 const now=Date.now(),days=$('workStatsPeriod').value;
 const cutoff=days==='all'?-Infinity:now-Number(days)*api.DAY;
 const history=trackingLoading?null:trackingHistory.get(spec.kind);
 const {states,associates,tests,unlinked,omitted,jobs}=api.summarize({records:trackingRows(spec.kind),history,states:spec.states,finalState:finalizedStatusFor(spec.kind),cutoff,now,associateOf:recordAssociate});
 const stateHost=$('workStatsStates'),groupsHost=$('workStatsAssociates');
 const statesOpen=stateHost.querySelector('details')?.open,groupsOpen=groupsHost.querySelector('details')?.open;
 const focusState=stateHost.querySelector('summary')===document.activeElement;
 const focusGroups=groupsHost.querySelector('summary')===document.activeElement;
 $('workStatsHistory').textContent=trackingLoading?'Consultando el historial…':history?'':'No se pudo cargar el historial de este módulo.';
 const stateRow=({state,count,average},max)=>`<div class="metric-row"><strong>${esc(state===api.DOCS?'Falta documentación · espera':state)}</strong><b>${api.formatDuration(average)}</b><small>${count} ${count===1?'paso medido':'pasos medidos'}</small><small></small>${average>0?`<span class="metric-track" aria-hidden="true"><i style="width:${100*average/max}%"></i></span>`:''}</div>`;
 if(history){
  const waiting=states.find(s=>s.state===api.DOCS);
  const main=states.filter(s=>s.state!==api.DOCS&&s.average!==null).sort((a,b)=>b.average-a.average).slice(0,3);
  const rest=states.filter(s=>s.state!==api.DOCS&&!main.includes(s));
  const max=Math.max(1,...states.map(s=>s.average||0));
  stateHost.innerHTML=(!states.some(s=>s.count)?'<p class="metric-summary-empty">Todavía no hay pasos medidos en este periodo.</p>':'')+[...main,...(waiting?[waiting]:[])].map(s=>stateRow(s,max)).join('')+
   (rest.length?`<details${statesOpen?' open':''}><summary>Ver los demás estados</summary>${rest.map(s=>stateRow(s,max)).join('')}</details>`:'');
 }else stateHost.textContent='';
 const ordered=api.orderAssociates(associates,$('workStatsSort').value);
 const groupRow=g=>`<li class="work-stats-associate"><strong>${esc(g.name)}</strong><span class="work-stats-jobcount"><b>${g.jobs} ${g.jobs===1?'trabajo':'trabajos'}</b><small>${g.finished} ${g.finished===1?'finalizado':'finalizados'}</small></span><dl><div><dt>Media sin espera</dt><dd>${api.formatDuration(g.average)}</dd></div><div><dt>Espera de documentación</dt><dd>${api.formatDuration(g.waitAverage)}</dd></div></dl>${g.count&&g.count!==g.finished?`<small class="work-stats-sample">${g.count} de ${g.finished} finalizados con historial suficiente para las dos medias.</small>`:''}</li>`;
 const groupTable=rows=>`<ul class="work-stats-list" aria-label="Tiempos por asociado">${rows.map(groupRow).join('')}</ul>`;
 groupsHost.innerHTML=ordered.length?groupTable(ordered.slice(0,6))+(ordered.length>6?`<details${groupsOpen?' open':''}><summary>Ver ${ordered.length-6} más</summary>${groupTable(ordered.slice(6))}</details>`:''):
  `<p class="metric-summary-empty">${associatesError?'No se pudo consultar el directorio de asociados.':jobs?'No hay trabajos vinculados a un asociado en este periodo.':'Todavía no hay trabajos para comparar en este periodo.'}</p>`;
 $('workStatsSortControl').hidden=ordered.length<2;
 $('workStatsCoverage').textContent=[tests?'Los registros PRUEBA quedan fuera de estas estadísticas.':'',unlinked?`${unlinked} ${unlinked===1?'trabajo sin asociado vinculado':'trabajos sin asociado vinculado'}.`:'',history&&omitted?`${omitted} ${omitted===1?'finalizado sin historial suficiente no entra':'finalizados sin historial suficiente no entran'} en la media.`:'',ordered.some(g=>g.average!==null)?'Las dos medias usan los mismos trabajos finalizados con historial suficiente.':''].filter(Boolean).join(' ');
 if(focusState)stateHost.querySelector('summary')?.focus({preventScroll:true});
 if(focusGroups)groupsHost.querySelector('summary')?.focus({preventScroll:true});
}
$('workStats')?.addEventListener('change',e=>{
 if(['workStatsModule','workStatsPeriod','workStatsSort'].includes(e.target.id))renderWorkStats();
});
$('workTracking').addEventListener('click',e=>{
 const target=e.target.closest('[data-tracking-kind]');if(!target)return;
 const mod=TRACKING_MODULES.find(m=>m.kind===target.dataset.trackingKind);if(!mod)return;
 if(target.dataset.trackingRecord){({bulletin:openDetail,auto:openAutoDetail,exp:openExpDetail})[mod.kind](target.dataset.trackingRecord);return;}
 const state=target.dataset.trackingState;if(!state)return;
 if(mod.kind==='bulletin'){selectedStatus=state;$('search').value='';$('statusFilter').value='';}
 else if(mod.kind==='auto'){selectedAutoStatus=state;$('autoSearch').value='';$('autoStatusFilter').value='';}
 else{selectedExpStatus=state;$('expSearch').value='';$('expStatusFilter').value='';}
 show(mod.view);
 const title=$(mod.kind==='bulletin'?'listHeading':mod.kind==='auto'?'autoListHeading':'expListHeading');title?.setAttribute('tabindex','-1');title?.focus();
});

const CHECK_DOCUMENTS=[['croquis','Croquis'],['referencia_catastral','Referencia catastral'],['esquema_o_foto_cuadro','Esquema o foto del cuadro eléctrico'],['factura_luz','Factura de la luz']];
const CHECK_STATES=[['sin_comprobar','Sin comprobar'],['recibido','Recibido'],['pendiente','Pendiente']];
const CHECK_FIELDS=['version',...CHECK_DOCUMENTS.map(([key])=>key)].join(',');
let checklistSession=null,checklistNonce=0;
function checklistMessage(message){$('bulletinChecklistStatus').textContent=message;}
function clearBulletinChecklist(){checklistNonce++;checklistSession=null;}
async function readBulletinChecklist(id){
 const nonce=++checklistNonce;checklistSession=null;
 const host=$('bulletinChecklistInputs');host.replaceChildren();$('bulletinChecklistSave').disabled=true;$('bulletinChecklistRetry').hidden=true;
 checklistMessage('Consultando la documentación…');
 try{
  const {data,error}=await sb.from('documentacion_boletines').select(CHECK_FIELDS).eq('boletin_id',id).maybeSingle();
  if(nonce!==checklistNonce||activeDetail!==id)return;
  if(error)throw error;
  const values=Object.fromEntries(CHECK_DOCUMENTS.map(([key])=>[key,data?.[key]||'sin_comprobar']));
  checklistSession={id,nonce,values,version:data?.version??null};
  host.innerHTML=CHECK_DOCUMENTS.map(([key,label])=>`<label class="tracking-document"><span>${esc(label)}</span><select data-checklist-key="${key}">${CHECK_STATES.map(([value,name])=>`<option value="${value}"${value===values[key]?' selected':''}>${name}</option>`).join('')}</select></label>`).join('');
  checklistMessage(data?'':'Todavía no se ha comprobado la documentación.');
 }catch{
  if(nonce===checklistNonce&&activeDetail===id){checklistMessage('No se pudo consultar la documentación. No se ha marcado ningún documento.');$('bulletinChecklistRetry').hidden=false;}
 }
}
$('detailDialog').addEventListener('close',()=>{if(!$('detailDialog').open)clearBulletinChecklist();});
function visibleChecklistPending(id){
 if(activeDetail!==id||!$('detailDialog').open||checklistSession?.id!==id)return null;
 const inputs=$('bulletinChecklistInputs');
 const selects=[...inputs.querySelectorAll('select[data-checklist-key]')];
 if(selects.length!==CHECK_DOCUMENTS.length)return null;
 return {...classifyBulletinDocuments(Object.fromEntries(selects.map(s=>[s.dataset.checklistKey,s.value]))),
  unsaved:Object.keys(checklistPatch(checklistSession)).length>0};
}
const PREPARE_BULLETIN_STATUS='1. Preparar';
function followupStage(status){return status===PREPARE_BULLETIN_STATUS||status===STATUSES[0];}
function classifyBulletinDocuments(values){
 const pending=[],unchecked=[];
 for(const [key,label] of CHECK_DOCUMENTS){
  if(values?.[key]==='pendiente')pending.push(label);
  else if(values?.[key]!=='recibido')unchecked.push(label);
 }
 return {pending,unchecked};
}
async function preparationChecklist(id){
 const visible=visibleChecklistPending(id);
 if(visible?.unsaved)return visible;
 const controller=new AbortController();
 let timer;
 try{
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('Consulta sin respuesta'));},4000);});
  const {data,error}=await Promise.race([
   sb.from('documentacion_boletines').select(CHECK_FIELDS).eq('boletin_id',id).abortSignal(controller.signal).maybeSingle(),timeout
  ]);
  if(error)throw error;
  const latest=visibleChecklistPending(id);
  return latest?.unsaved?latest:classifyBulletinDocuments(data);
 }catch{
  const latest=visibleChecklistPending(id);
  return latest?.unsaved?latest:{unavailable:true,pending:[],unchecked:[]};
 }finally{clearTimeout(timer);}
}
function choosePreparationAction(record,docs){
 const dialog=$('prepareDocumentationDialog');
 $('prepareDocumentationRecord').textContent=bulletinLabel(record);
 for(const [key,items] of [['Missing',docs.pending],['Unchecked',docs.unchecked]]){
  $(`prepareDocumentation${key}`).hidden=!items.length;
  $(`prepareDocumentation${key}List`).replaceChildren(...items.map(label=>{
   const li=document.createElement('li');li.textContent=label;return li;
  }));
 }
 $('prepareDocumentationUnavailable').hidden=!docs.unavailable;
 $('prepareDocumentationUnsaved').hidden=!docs.unsaved;
 $('prepareDocumentationDraft').hidden=!docs.pending.length;
 dialog.returnValue='cancel';
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true});
  dialog.showModal();
 });
}
let checkingPreparation=false;
function focusBulletinDocumentation(id){
 if(activeDetail!==id||!$('detailDialog').open)void openDetail(id);
 const title=$('bulletinChecklistTitle');
 title.focus({preventScroll:true});title.scrollIntoView({block:'start'});
}
async function confirmBulletinPreparation(record,sourceIsCurrent,trigger){
 if(checkingPreparation||!user)return false;
 checkingPreparation=true;
 const userId=user.id;
 const canProceed=()=>user?.id===userId&&sourceIsCurrent()&&moduleRecord('bulletin',record.id)?.estado===record.estado;
 const previousBusy=trigger?.getAttribute('aria-busy');
 trigger?.setAttribute('aria-busy','true');
 try{
  const docs=await preparationChecklist(record.id);
  if(!canProceed())return false;
  if(!docs.unavailable&&!docs.unsaved&&!docs.pending.length&&!docs.unchecked.length)return true;
  const action=await choosePreparationAction(record,docs);
  if(!canProceed()){
   if(action==='continue')toast('La ficha o el formulario ha cambiado. Compruébalo y vuelve a intentarlo.');
   return false;
  }
  if(action==='continue')return true;
  if(action==='review'){
   focusBulletinDocumentation(record.id);
  }else if(action==='draft'&&docs.pending.length){
   void openDocumentationHandoff({kind:'bulletin',recordId:record.id,trigger,confirmedPending:docs});
  }else requestAnimationFrame(()=>trigger?.isConnected&&trigger.focus());
  return false;
 }finally{
  if(trigger){if(previousBusy===null)trigger.removeAttribute('aria-busy');else trigger.setAttribute('aria-busy',previousBusy);}
  checkingPreparation=false;
 }
}
function confirmDiscardChecklist(){
 if(!(checklistSession&&$('detailDialog').open&&Object.keys(checklistPatch(checklistSession)).length))return true;
 return confirm('Hay marcas de documentación sin guardar. ¿Cerrar y descartar los cambios?');
}
$('detailDialog').addEventListener('cancel',event=>{if(!confirmDiscardChecklist())event.preventDefault();});
function checklistPatch(session){return Object.fromEntries([...$('bulletinChecklistInputs').querySelectorAll('select')].filter(sel=>session.values[sel.dataset.checklistKey]!==sel.value&&CHECK_STATES.some(([key])=>key===sel.value)).map(sel=>[sel.dataset.checklistKey,sel.value]));}
$('bulletinChecklistInputs').addEventListener('change',()=>{if(checklistSession)$('bulletinChecklistSave').disabled=!Object.keys(checklistPatch(checklistSession)).length;});
$('bulletinChecklistRetry').addEventListener('click',()=>{if(activeDetail)readBulletinChecklist(activeDetail);});
$('bulletinChecklistSave').addEventListener('click',async()=>{
 const session=checklistSession,save=$('bulletinChecklistSave');if(!session||session.id!==activeDetail||save.disabled)return;
 const patch=checklistPatch(session);if(!Object.keys(patch).length)return;
 const inputs=[...$('bulletinChecklistInputs').querySelectorAll('select')];
 save.disabled=true;inputs.forEach(x=>x.disabled=true);checklistMessage('Guardando documentación…');
 try{
  const table=sb.from('documentacion_boletines');
  const query=session.version===null?table.insert({boletin_id:session.id,...patch}):table.update(patch).eq('boletin_id',session.id).eq('version',session.version);
  const {data,error}=await query.select(CHECK_FIELDS).maybeSingle();
  if(session!==checklistSession)return;
  if(error?.code==='23505'||(!error&&!data)){
   // Otra persona guardó mientras se marcaba. Se conservan las marcas sobre
   // documentos que nadie más tocó y se señalan las que sí coinciden.
   const {data:latest,error:latestError}=await sb.from('documentacion_boletines').select(CHECK_FIELDS).eq('boletin_id',session.id).maybeSingle();
   if(session!==checklistSession)return;
   if(latestError)throw latestError;
   if(!latest)throw new Error('No se encontró la lista de documentación.');
   const touched=key=>latest[key]!==session.values[key];
   const independent=Object.keys(patch).filter(key=>!touched(key));
   const conflicted=Object.keys(patch).filter(touched).map(key=>CHECK_DOCUMENTS.find(([k])=>k===key)?.[1]||key);
   let row=latest;
   if(independent.length){
    const retryPatch=Object.fromEntries(independent.map(key=>[key,patch[key]]));
    const {data:merged,error:mergeError}=await sb.from('documentacion_boletines').update(retryPatch).eq('boletin_id',session.id).eq('version',latest.version).select(CHECK_FIELDS).maybeSingle();
    if(session!==checklistSession)return;
    if(mergeError)throw mergeError;
    if(!merged){
     // Volvió a cambiar durante el reintento: conserva las marcas sin guardar
     // para revisarlas en lugar de recargar y perderlas.
     const {data:again,error:againError}=await sb.from('documentacion_boletines').select(CHECK_FIELDS).eq('boletin_id',session.id).maybeSingle();
     if(session!==checklistSession)return;
     if(againError)throw againError;
     if(again)for(const [key] of CHECK_DOCUMENTS){
      if(key in patch)continue;
      session.values[key]=again[key];
      const sel=inputs.find(s=>s.dataset.checklistKey===key);if(sel)sel.value=again[key];
     }
     checklistMessage('Otra persona volvió a cambiar la lista mientras guardabas. Tus marcas siguen sin guardarse; revísalas y pulsa «Guardar documentación» para reintentarlo.');
     return;
    }
    row=merged;
   }
   session.version=row.version;
   session.values=Object.fromEntries(CHECK_DOCUMENTS.map(([key])=>[key,row[key]]));
   inputs.forEach(sel=>{sel.value=session.values[sel.dataset.checklistKey];});
   if(conflicted.length){
    const names=new Intl.ListFormat('es',{type:'conjunction'}).format(conflicted);
    checklistMessage(`${independent.length?'Se guardaron tus demás marcas, pero o':'O'}tra persona cambió ${names} a la vez: se conserva su valor. Revísalo y vuelve a marcarlo si hace falta.`);
   }else checklistMessage('Documentación guardada. El estado del boletín no se ha cambiado.');
   if(view==='boletines'&&followupStage(selectedStatus))renderTables();
   if(view==='panel')void refreshTodayFollowups();
   return;
  }
  if(error)throw error;
  session.version=data.version;session.values=Object.fromEntries(CHECK_DOCUMENTS.map(([key])=>[key,data[key]]));
  checklistMessage('Documentación guardada. El estado del boletín no se ha cambiado.');
  if(view==='boletines'&&followupStage(selectedStatus))renderTables();
  if(view==='panel')void refreshTodayFollowups();
 }catch{
  if(session===checklistSession)checklistMessage('No se pudo confirmar el guardado. Vuelve a intentar o cierra y abre la ficha para comprobarlo.');
 }finally{
  if(session===checklistSession){inputs.forEach(x=>x.disabled=false);save.disabled=!Object.keys(checklistPatch(session)).length;}
 }
});

(async()=>{if(!configured()){$('appShell').hidden=true;$('loginScreen').hidden=false;toast('Configura Supabase en config.js.');return}if(!window.supabase?.createClient){toast('No se pudo cargar Supabase. Comprueba tu conexión.');return}sb=window.supabase.createClient(window.BOLETINES_CONFIG.SUPABASE_URL,window.BOLETINES_CONFIG.SUPABASE_ANON_KEY);await startApp().catch(err=>{$('appShell').hidden=true;$('loginScreen').hidden=false;toast(`No se pudo completar el acceso: ${err.message||err}`)})})();
