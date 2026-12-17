/* global window,document */
(() => {
'use strict';
const fields=[['cups','CUPS',null],['direccion_instalacion','Dirección del suministro',250],['titular_suministro','Titular del suministro',180],['potencia_contratada','Potencia contratada',160]];
const $=id=>document.getElementById(id);
const detail=$('detailDialog'), dialog=$('facturaRevision'), form=$('facturaRevisionForm'), input=$('facturaArchivo');
const save=$('facturaGuardar'), cancel=$('facturaCancelar'), edit=$('facturaManual');
const nodes={};
for(const [key,label,max] of fields){
 const wrap=document.createElement('div');wrap.className='factura-campo';
 const head=document.createElement('div');head.className='factura-campo-cab';
 const caption=document.createElement('label');caption.htmlFor=`factura-${key}`;caption.textContent=label;
 const badge=document.createElement('span');badge.className='factura-origen';
 const multiline=key==='potencia_contratada';
 const text=document.createElement(multiline?'textarea':'input');text.id=caption.htmlFor;
 if(multiline)text.rows=3;else text.type='text';
 if(max!==null)text.maxLength=max;text.autocomplete='off';text.spellcheck=false;
 if(key==='cups')text.autocapitalize='characters';
 const current=document.createElement('small');current.hidden=true;text.setAttribute('aria-describedby',current.id=`factura-actual-${key}`);
 head.append(caption,badge);wrap.append(head,text,current);$('facturaCampos').append(wrap);
 nodes[key]={text,badge,current};
 text.addEventListener('input',()=>{
  text.setCustomValidity('');badge.textContent='Editado';badge.classList.remove('hallado');
  if(session)current.hidden=!session.old[key]||text.value.trim()===String(session.old[key]);
 });
}
let access=null,pending=null,session=null,busy=false;
function status(text=''){$('facturaEstado').textContent=text;}
function stop(){if(pending){pending.abort();pending=null;}}
function syncBusy(state){busy=state;save.disabled=cancel.disabled=state;for(const node of Object.values(nodes))node.text.disabled=state;}
function open(old,proposal=null){
 if(!detail.open||!access||access.record.id!==old.id||dialog.open)return;
 session={old,save:access.save};$('facturaRevisionRef').textContent=old.client||old.company||'Boletín';
 $('facturaRevisionTitulo').textContent=proposal?'Revisa los datos':'Datos del suministro';
 $('facturaRevisionFuente').textContent=proposal?(proposal.format==='PDF'?'PDF leído en este dispositivo':'Texto de la foto leído en este dispositivo'):'';
 const found=proposal?.fields||{};
 $('facturaRevisionAviso').textContent=proposal&&!Object.keys(found).length?'No encontré datos claros. Puedes escribirlos tú sin cambiar lo que ya está en la ficha.':'Comprueba los datos y corrige lo que haga falta. Nada se guarda hasta que confirmes.';
 $('facturaRevisionError').textContent='';
 for(const [key] of fields){
  const {text,badge,current}=nodes[key],previous=String(old[key]??''),value=found[key]||previous;
  text.value=value;text.setCustomValidity('');badge.textContent=found[key]?'En la factura':previous?'En la ficha':proposal?'No detectado':'Sin rellenar';
  badge.classList.toggle('hallado',Boolean(found[key]));current.textContent=previous?`Ahora en la ficha: ${previous}`:'';
  current.hidden=!previous||value===previous;
 }
 syncBusy(false);dialog.showModal();
}
// This embedded reader is served by the app. No document, text or image goes to a service.
function read(file,signal){return new Promise((resolve,reject)=>{
 const frame=document.createElement('iframe');frame.hidden=true;frame.title='Lector local de facturas';
 frame.src=new URL('factura-motor.html?v=1',location.href);const channel=new MessageChannel();
 const finish=(error,result)=>{clearTimeout(timer);signal.removeEventListener('abort',abort);channel.port1.close();channel.port2.close();frame.remove();error?reject(error):resolve(result);};
 const abort=()=>finish(new DOMException('Cancelado','AbortError'));
 const timer=setTimeout(()=>finish(new Error('La lectura tardó demasiado. Prueba con una foto más pequeña o rellena a mano.')),75000);
 signal.addEventListener('abort',abort,{once:true});
 frame.addEventListener('load',()=>frame.contentWindow.postMessage({type:'bp-lectura-factura',file},location.origin,[channel.port2]),{once:true});
 channel.port1.onmessage=({data})=>data?.ok?finish(null,data):finish(new Error(data?.message||'No se pudo leer el archivo.'));
 document.body.append(frame);
});}
input.addEventListener('change',async()=>{
 const file=input.files?.[0], current=access;
 input.value='';if(!file||!current||!detail.open)return;
 stop(); const controller=pending=new AbortController();
 status('Leyendo la factura en este dispositivo…');
 try{const found=await read(file,controller.signal);if(pending===controller&&detail.open&&access?.record.id===current.record.id){status();open({...access.record},found);}}
 catch(e){if(pending===controller&&e.name!=='AbortError')status(e.message);}
 finally{if(pending===controller)pending=null;}
});
$('facturaAbrir').addEventListener('click',()=>{if(access&&!dialog.open)input.click();});
edit.addEventListener('click',()=>{if(access){stop();status();open({...access.record});}});
cancel.addEventListener('click',()=>dialog.close());
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
dialog.addEventListener('close',()=>{
 if(dialog.open)return;session=null;syncBusy(false);
 for(const node of Object.values(nodes)){node.text.value='';node.current.textContent='';}
 $('facturaRevisionError').textContent='';
});
detail.addEventListener('close',()=>{if(detail.open)return;stop();status();if(dialog.open&&!busy)dialog.close();access=null;});
form.addEventListener('submit',async e=>{
 e.preventDefault();if(!session||!detail.open||busy)return;
 const {old,save:commit}=session;
 const cups=nodes.cups.text;
 // Validate the whole normalized code, not a prefix truncated by the input.
 const normalizedCups=cups.value.replace(/[\s-]/gu,'').toUpperCase();
 if(cups.value.trim()&&cups.value.trim()!==String(old.cups??'')&&!/^ES\d{16}[A-Z]{2}(?:\d[A-Z])?$/.test(normalizedCups)){
  cups.setCustomValidity('Revisa el CUPS: debe empezar por ES y tener 20 o 22 caracteres.');cups.reportValidity();return;
 }
 const patch={};
 for(const [key] of fields){const entered=nodes[key].text.value.trim();const value=key==='cups'&&entered!==String(old.cups??'')?normalizedCups:entered;if(value!==String(old[key]??''))patch[key]=value||null;}
 if(!Object.keys(patch).length){dialog.close();return;}
 syncBusy(true);$('facturaRevisionError').textContent='Guardando…';
 try{const result=await commit(old,patch);dialog.close();if(result?.notice)status(result.notice);}
 catch(e){$('facturaRevisionError').textContent=`No se pudo guardar. ${e.message||''}`;}
 finally{syncBusy(false);}
});
window.BPFactura={show(record,saveCallback){
 if(access?.record.id!==record.id){stop();status();}
 const ready=fields.every(([key])=>Object.hasOwn(record,key));
 access=ready?{record,save:saveCallback}:null;
 $('facturaBloque').hidden=!ready;
 for(const [key] of fields){const row=$(`factura-dato-${key}`);row.hidden=!record[key];row.querySelector('dd').textContent=record[key]||'';}
}};
})();
