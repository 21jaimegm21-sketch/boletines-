/* Follow-up in the existing Preparar and Falta documentación lists. */
(() => {
 'use strict';
 const docs=new Map([['croquis','Croquis'],['referencia_catastral','Referencia catastral'],['esquema_o_foto_cuadro','Esquema o foto del cuadro eléctrico'],['factura_luz','Factura de la luz']]);
 const madrid=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Madrid'});
 const es=new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short',timeZone:'UTC'});
 const today=()=>madrid.format(new Date());
 const dateText=value=>es.format(new Date(`${value}T12:00:00Z`)).replace(/\.$/,'');
 const el=(tag,css,text)=>{const n=document.createElement(tag);if(css)n.className=css;if(text)n.textContent=text;return n;};
 let session, generation=0, filtered=false, allowedKey, allowedPromise, panel, binding, changed;
 const filter=el('button','bp-followup-filter','Para revisar hoy');filter.type='button';filter.hidden=true;filter.setAttribute('aria-pressed','false');
 const feedback=el('p','bp-followup-feedback');feedback.hidden=true;feedback.setAttribute('role','status');
 function clearFilter(){filtered=false;filter.setAttribute('aria-pressed','false');}
 function applyFilter(){
   const dated=[...document.querySelectorAll('#allRows tr[data-bp-followup-ready]')];
   for(const row of dated)row.hidden=filtered&&row.dataset.bpFollowupReady!=='due';
   const count=dated.filter(r=>r.dataset.bpFollowupReady==='due').length;
   filter.textContent=`Para revisar hoy · ${count}`;
   if(filtered&&!count){feedback.hidden=false;feedback.textContent='No hay boletines para revisar hoy.';}
   else if(feedback.textContent==='No hay boletines para revisar hoy.'){feedback.hidden=true;feedback.textContent='';}
 }
 filter.onclick=()=>{filtered=!filtered;filter.setAttribute('aria-pressed',String(filtered));applyFilter();};
 function datesMarkup(){return '<div class="followup-dates"><label><span class="followup-date-label">Fecha del envío</span><span class="followup-date-box"><input type="date" name="sent" required><span class="followup-date-display" aria-hidden="true"></span></span></label><label><span class="followup-date-label">Fecha de revisión <small>(opcional)</small></span><span class="followup-date-box"><input type="date" name="next"><span class="followup-date-display" aria-hidden="true"></span></span></label></div>';}
 function ensurePanel(){
   if(panel)return panel;
   panel=el('dialog','followup-sheet');panel.lang='es-ES';panel.setAttribute('aria-labelledby','bp-fu-title');
   panel.innerHTML=`<form><header class="followup-head"><div><p class="followup-kicker"></p><h2 id="bp-fu-title">Registrar envío</h2></div><button type="button" class="followup-close" aria-label="Cerrar">×</button></header>
   <p class="bp-fu-intro">Anota un correo que ya has enviado. Boletines Pro no enviará ningún mensaje.</p>
   <label class="followup-doc">Documento pendiente<select name="doc" required></select></label>${datesMarkup()}
   <p class="followup-help">La fecha de revisión indica cuándo aparece en «Para revisar hoy».</p>
   <label class="followup-confirm"><input name="confirmed" type="checkbox" required><span>Confirmo que ya envié el correo pidiendo este documento.</span></label>
   <p class="followup-error" role="alert" hidden></p><footer class="followup-actions"><button type="button" class="btn secondary followup-cancel">Cancelar</button><button type="submit" class="btn primary">Guardar seguimiento</button></footer></form>`;
   document.body.append(panel);
   for(const btn of panel.querySelectorAll('.followup-close,.followup-cancel'))btn.onclick=()=>{if(!binding?.busy)panel.close();};
   panel.addEventListener('cancel',e=>{if(binding?.busy)e.preventDefault();});
   const form=panel.querySelector('form');
   const {sent,next}=form.elements;
   const showDates=()=>{for(const input of [sent,next])input.nextElementSibling.textContent=input.value?input.value.split('-').reverse().join('/'):'dd/mm/aaaa';};
   sent.oninput=()=>{next.min=sent.value;showDates();};next.oninput=showDates;form.showDates=showDates;
   form.onsubmit=commit;
   return panel;
 }
 function open(key,reference,items){
   if(!session)return;
   const p=ensurePanel(),form=p.querySelector('form');
   form.reset();p.querySelector('.followup-error').hidden=true;
   p.querySelector('.followup-kicker').textContent=`BOLETÍN · ${reference}`;
   form.elements.doc.replaceChildren(...items.filter(x=>x.estado==='pendiente').map(x=>new Option(docs.get(x.documento),x.documento)));
   if(!form.elements.doc.options.length)return;
   form.elements.sent.max=today();form.elements.sent.value=today();form.elements.next.min=today();form.showDates();
   binding={key,reference,request:crypto.randomUUID(),userId:session.userId,busy:false};
   p.showModal();
 }
 async function commit(event){
   event.preventDefault();const form=event.currentTarget,b=binding,ctx=session;
   if(!b||!ctx||b.busy||ctx.userId!==b.userId)return;
   const {doc,sent,next,confirmed}=form.elements;
   if(!docs.has(doc.value)||!confirmed.checked||!sent.value||sent.value>today()||(next.value&&next.value<sent.value))return;
   const payload={solicitud_id:b.request,boletin_id:b.key,documento:doc.value,enviado_el:sent.value,revisar_el:next.value||null,confirmacion:true};
   const save=form.querySelector('button[type=submit]');const fields=[doc,sent,next,confirmed,save];fields.forEach(x=>x.disabled=true);b.busy=true;
   const error=panel.querySelector('.followup-error');error.hidden=true;
   try{
     const result=await ctx.client.from('seguimiento_solicitudes_boletines').upsert(payload,{onConflict:'solicitud_id',ignoreDuplicates:true});
     if(result.error)throw result.error;
     if(session?.userId!==b.userId)return;
     panel.close();changed=b.reference;render(session);
   }catch{
     error.textContent='No se guardó el seguimiento. Comprueba que el documento siga pendiente e inténtalo de nuevo.';error.hidden=false;
   }finally {b.busy=false;fields.forEach(x=>x.disabled=false);}
 }
 function summarize(cell, key, reference, items, stage){
   const row=cell.closest('tr');row.dataset.bpFollowupReady='no';
   const summary=el('div','bp-followup-cell');cell.append(summary);
   if(!items.length){summary.append(el('span','bp-fu-note','Documentación sin comprobar'));return;}
   if(items.length===4&&items.every(x=>x.estado==='recibido')){summary.append(el('strong','bp-fu-done','Documentación revisada'));if(stage==='1. Preparar')summary.append(el('span','bp-fu-note','Listo para CIEBT'));return;}
   const now=today();
   const order=item=>item.revisar_el&&item.revisar_el<=now?0:item.enviado_el?1:2;
   const pending=items.filter(x=>x.estado==='pendiente').sort((a,b)=>order(a)-order(b)||String(a.revisar_el||'9999').localeCompare(String(b.revisar_el||'9999')));
   const details=el('details','bp-fu-more');
   if(pending.length>1){const n=pending.length-1;details.append(el('summary',null,`Ver ${n} ${n===1?'documento más':'documentos más'}`));}
   for(const [index,item] of pending.entries()){
     const group=el('div','bp-fu-item'), due=item.revisar_el&&item.revisar_el<=now;
     group.append(el('strong',null,item.enviado_el?`${docs.get(item.documento)} · Pedido el ${dateText(item.enviado_el)}`:`Falta: ${docs.get(item.documento)}`));
     const message=item.revisar_el?(due?(item.revisar_el===now?`Revisar hoy · ${dateText(item.revisar_el)}`:`Revisión pendiente · ${dateText(item.revisar_el)}`):`Revisar el ${dateText(item.revisar_el)}`):(item.enviado_el?'Sin fecha de revisión':'Aún sin pedir');
     group.append(el('span',due?'bp-fu-due':'bp-fu-note',message));(index===0?summary:details).append(group);
     if(due)row.dataset.bpFollowupReady='due';
   }
   if(pending.length>1)summary.append(details);
   const remaining=items.filter(x=>x.estado==='sin_comprobar').length;
   if(remaining)summary.append(el('span','bp-fu-note',`${remaining} ${remaining===1?'documento sin comprobar':'documentos sin comprobar'}`));
   if(items.some(x=>x.estado==='pendiente')){
     const btn=el('button','followup-open','Registrar envío');btn.type='button';btn.setAttribute('aria-label',`Registrar envío para ${reference}`);
     btn.onclick=()=>open(key,reference,items);summary.append(btn);
   }
 }
 async function render(ctx){
   const ticket=++generation;
   // A tab can still have the previous app.js in its browser cache.
   if(ctx?.active&&ctx.stage===undefined)ctx={...ctx,stage:'1. Preparar'};
   const sameView=session?.userId===ctx?.userId&&session?.stage===ctx?.stage;session=ctx;
   if(!sameView||!ctx?.stage){clearFilter();filter.hidden=true;feedback.hidden=true;changed=null;if(panel?.open)panel.close();}
   if(!ctx?.stage||!ctx.userId)return;
   const list=document.querySelector('#listView');if(!list)return;
   if(!filter.isConnected){list.querySelector('.filter-clear')?.before(filter);list.querySelector('.filters')?.after(feedback);}
   const cells=[...list.querySelectorAll('#allRows :is([data-mtd-record],.record-ref-link[data-detail])')].filter(btn=>btn.closest('tr').querySelector('.status-control')?.value===ctx.stage);
   if(allowedKey!==ctx.userId){allowedKey=ctx.userId;allowedPromise=null;}
   try{
     allowedPromise??=Promise.resolve(ctx.client.rpc('bp_seguimiento_disponible')).then(r=>{if(r.error)throw r.error;return r.data===true;}).catch(err=>{allowedPromise=null;throw err;});
     const allowed=await allowedPromise;
     if(ticket!==generation)return;
     if(!allowed){filter.hidden=true;feedback.hidden=true;return;}
     const records=new Map();
     for(let i=0;i<cells.length;i+=100){
       const {data,error}=await ctx.client.rpc('bp_preparar_seguimiento',{p_boletines:cells.slice(i,i+100).map(x=>x.dataset.mtdRecord||x.dataset.detail)});
       if(error)throw error;
       if(ticket!==generation)return;
       for(const item of data||[]){if(!docs.has(item.documento))continue;if(!records.has(item.boletin_id))records.set(item.boletin_id,[]);records.get(item.boletin_id).push(item);}
     }
     if(ticket!==generation)return;
     for(const btn of cells){const cell=btn.closest('td');cell.querySelector('.bp-followup-cell')?.remove();const id=btn.dataset.mtdRecord||btn.dataset.detail,label=btn.dataset.mtdLabel||(btn.hasAttribute('data-mtd-record')?'Boletín':btn.textContent.trim());summarize(cell,id,label,records.get(id)||[],ctx.stage);}
     if(changed){feedback.hidden=false;feedback.textContent=`Seguimiento guardado para ${changed}. El estado del boletín no se ha cambiado.`;changed=null;}
     else if(feedback.textContent==='No se pudo consultar el seguimiento de documentación.'){feedback.hidden=true;feedback.textContent='';}
     filter.hidden=false;applyFilter();
   }catch{
     if(ticket!==generation)return;
     filter.hidden=true;feedback.hidden=false;feedback.textContent='No se pudo consultar el seguimiento de documentación.';
     for(const row of list.querySelectorAll('#allRows tr[data-bp-followup-ready]')){row.hidden=false;row.querySelector('.bp-followup-cell')?.remove();}
   }
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session?.stage){allowedPromise=null;render(session);}});
 window.BPPreparar={render};
})();
