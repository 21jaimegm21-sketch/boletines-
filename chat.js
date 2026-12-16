/* Chat de Boletines Pro. Los avisos no llevan contenido: se lee desde tablas con RLS. */
(function(){
'use strict';
const PAGE=50, MAX_LEN=2000;
const desktop=window.matchMedia('(min-width:1024px)');
const QUICK_DRAFTS={saludo:'¡Hola, equipo! ',aviso:'Aviso de expediente: ',pregunta:'Una pregunta rápida: '};
let inboxMarkup='';
const s={uid:null,available:false,tab:'general',directory:[],general:[],inbox:[],direct:[],conv:null,manualPeer:null,
 moreGeneral:false,moreDirect:false,generalPaged:false,directPaged:false,unreadGeneral:0,channel:null,connected:false,loaded:false,
 refreshing:false,queued:false,timer:null,historyBusy:false};
const msgFields='id,author_id,body,created_at';
function result(r){if(r.error)throw r.error;return r.data;}
const ascending=(a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id);
const merge=(before,after)=>[...new Map([...before,...after].map(x=>[x.id,x])).values()].sort(ascending);
const nav=()=>document.querySelector('.nav[data-view="chat"]');
const inView=t=>view==='chat'&&s.tab===t&&document.visibilityState==='visible';
const known=id=>s.directory.find(x=>x.id===id);
const display=id=>known(id)?.display_name||'Compañero';
const partner=c=>c.member_a===s.uid?c.member_b:c.member_a;
const personLabel=d=>s.directory.filter(x=>x.display_name.trim().toLocaleLowerCase('es')===d.display_name.trim().toLocaleLowerCase('es')).length>1
 ?`${d.display_name} · ${d.work_code}`:d.display_name;
const peerLabel=id=>known(id)?personLabel(known(id)):display(id);
const compact=n=>n>99?'99+':String(n);
const totalDm=()=>s.inbox.reduce((sum,c)=>sum+c.unread,0);
const seenKey=()=>`bp-chat-v2-general-seen:${s.uid}`;
function seen(){try{return localStorage.getItem(seenKey())||'1970-01-01T00:00:00.000Z';}catch{return '1970-01-01T00:00:00.000Z';}}
function setSeen(ts){try{localStorage.setItem(seenKey(),ts);}catch{}}
const draftKey=id=>`bp-chat-v2-draft:${s.uid}:${id}`;
function readDraft(id){try{return localStorage.getItem(draftKey(id))||'';}catch{return '';}}
function writeDraft(id,text){try{if(text)localStorage.setItem(draftKey(id),text);else localStorage.removeItem(draftKey(id));}catch{}}
function stashDraft(){if(s.conv)writeDraft(s.conv,$('teamChatDirectText').value);}
function clearPrivate(){
 s.directory=[];s.general=[];s.inbox=[];s.direct=[];s.conv=null;s.manualPeer=null;s.loaded=false;
 inboxMarkup='';$('pulsoGeneralPreview').textContent='Todavía no hay mensajes';$('pulsoGeneralUnread').textContent='';$('pulsoGeneralUnread').hidden=true;
 s.moreGeneral=false;s.moreDirect=false;s.generalPaged=false;s.directPaged=false;s.unreadGeneral=0;
 for(const id of ['teamChatGeneralMessages','teamChatConversationMessages','teamChatConversationList','teamChatPickerList'])$(id).replaceChildren();
 $('pulsoMemberStack')?.replaceChildren();const mc=$('pulsoMemberCount');if(mc)mc.textContent='';
 for(const id of ['teamChatGeneralText','teamChatDirectText'])$(id).value='';
 for(const id of ['teamChatGeneralSend','teamChatDirectSend'])$(id).disabled=true;
 for(const id of ['teamChatGeneralStatus','teamChatDirectStatus','teamChatConversationTitle','teamChatConnection'])$(id).textContent='';
 const dialog=$('teamChatPickerDialog');if(dialog.open)dialog.close();
 closePickers();
}
function hide(){
 s.available=false;
 if(s.channel){const old=s.channel;s.channel=null;void sb.removeChannel(old);}
 s.connected=false;
 clearPrivate();
 nav().hidden=true;
 nav().querySelector('.unread-badge')?.remove();
 $('teamChatDirectosBadge').hidden=true;
 if(view==='chat')show('panel');
}
function badges(){
 const d=totalDm(),total=d+s.unreadGeneral;
 let n=nav().querySelector('.unread-badge');
 if(total){if(!n){n=document.createElement('span');n.className='unread-badge';nav().append(n);}n.textContent=compact(total);}
 else n?.remove();
 const b=$('teamChatDirectosBadge');b.hidden=!d;b.textContent=d?compact(d):'';
}
const AUTHOR_COLORS=['#2580d8','#7957d5','#c58b19','#0b8a74','#b23a48'];
function authorColor(id){
 const label=peerLabel(id);
 let h=0;for(const ch of label)h=(h*31+ch.codePointAt(0))>>>0;
 return AUTHOR_COLORS[h%AUTHOR_COLORS.length];
}
function dayLabel(d,friendly){
 const full=d.toLocaleDateString('es-ES',{day:'2-digit',month:'2-digit',year:'numeric'});
 if(!friendly)return full;
 const today=new Date(),yesterday=new Date();yesterday.setDate(today.getDate()-1);
 return d.toDateString()===today.toDateString()?'Hoy':d.toDateString()===yesterday.toDateString()?'Ayer':full;
}
function renderMembers(){
 const stack=$('pulsoMemberStack'),count=$('pulsoMemberCount');
 if(!stack||!count)return;
 stack.innerHTML=s.directory.slice(0,5).map(d=>`<span class="pm" style="--ac:${authorColor(d.id)}">${esc(initials(personLabel(d)))}</span>`).join('');
 count.textContent=s.directory.length?`${s.directory.length} en el equipo`:'';
}
function renderMessages(id,rows,mode){
 const el=$(id),fromBottom=el.scrollHeight-el.clientHeight-el.scrollTop,oldTop=el.scrollTop,oldHeight=el.scrollHeight;
 let lastDay='';
 el.innerHTML=rows.map((x,i)=>{
  const d=new Date(x.created_at),friendly=desktop.matches&&id==='teamChatGeneralMessages',day=dayLabel(d,friendly);
  const own=x.author_id===s.uid,who=own?'Tú':peerLabel(x.author_id);
  const sep=day===lastDay?'':`<div class="chat-day"><span>${day}</span></div>`;lastDay=day;
  const sameGroup=r=>r&&r.author_id===x.author_id&&dayLabel(new Date(r.created_at),friendly)===day;
  const first=!sameGroup(rows[i-1]),last=!sameGroup(rows[i+1]);
  const time=d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});
  const receipt=own&&Object.hasOwn(x,'read_at')?`<span class="team-chat-read${x.read_at?' read':''}" aria-label="${x.read_at?'Leído':'Enviado'}">${x.read_at?'✓✓':'✓'}</span>`:'';
  const color=own?'':authorColor(x.author_id);
  const avatar=own?'':`<span class="msg-avatar" style="--ac:${color}" aria-hidden="true">${esc(initials(who))}</span>`;
  return `${sep}<div data-chat-message="${esc(x.id)}" class="chat-message ${own?'mine':'theirs'}${first?' grp-first':''}${last?' grp-last':''}"${color?` style="--ac:${color}"`:''}>${avatar}<div class="msg-stack"><div class="chat-author">${esc(who)}</div><div class="chat-bubble">${esc(x.body).replace(/\n/g,'<br>')}<span class="chat-time-in">${time}${receipt}</span></div><div class="chat-time">${time}${receipt}</div></div></div>`;
 }).join('')||'<p class="chat-empty">Todavía no hay mensajes. Escribe el primero.</p>';
 if(mode==='older')el.scrollTop=oldTop+el.scrollHeight-oldHeight;
 else if(mode==='bottom'||fromBottom<60)el.scrollTop=el.scrollHeight;
}
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(w=>[...w][0].toLocaleUpperCase('es')).join('');
function renderInbox(){
 const markup=s.inbox.map(c=>{
  const last=c.last_at?new Date(c.last_at):null;
  const shortDate=desktop.matches&&last?.toDateString()===new Date().toDateString();
  const date=last?last.toLocaleString('es-ES',shortDate?{hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
  const label=peerLabel(partner(c));
  const current=desktop.matches&&s.tab==='directos'&&s.conv===c.id?' aria-current="true"':'';
  return `<div class="team-chat-conversation"><button type="button" class="conv-open" data-open-conversation="${esc(c.id)}"${current}><span class="conv-avatar" aria-hidden="true">${esc(initials(label))}</span><span class="conv-main"><span class="conv-name">${esc(label)}</span><span class="conv-last">${esc(c.last_body?(c.last_author===s.uid?'Tú: ':'')+c.last_body:'Sin mensajes todavía')}</span></span><span class="conv-meta">${date?`<span class="conv-time">${date}</span>`:''}${c.unread?`<span class="team-chat-unread" aria-label="${c.unread} sin leer">${compact(c.unread)}</span>`:''}</span></button><button type="button" class="conv-remove" data-hide-conversation="${esc(c.id)}" title="Quitar de mi lista" aria-label="Quitar la conversación con ${esc(label)} de mi lista">✕</button></div>`;
 }).join('')||'<p class="empty">No tienes conversaciones. Pulsa «Nuevo mensaje» para escribir a un compañero en privado.</p>';
 if(markup!==inboxMarkup){$('teamChatConversationList').innerHTML=markup;inboxMarkup=markup;}
}
function renderRail(){
 const card=document.querySelector('.pulso-general-card');
 if(s.tab==='general')card.setAttribute('aria-current','true');else card.removeAttribute('aria-current');
 const last=s.general.at(-1);
 $('pulsoGeneralPreview').textContent=last?`${last.author_id===s.uid?'Tú':peerLabel(last.author_id)}: ${last.body}`:'Todavía no hay mensajes';
 const badge=$('pulsoGeneralUnread');badge.hidden=!s.unreadGeneral;
 badge.textContent=s.unreadGeneral?compact(s.unreadGeneral):'';
 badge.setAttribute('aria-label',`${s.unreadGeneral} sin leer`);
}
function syncLayout(){
 const content=$('teamChatInboxContent');
 const target=$(desktop.matches?'pulsoDesktopInbox':'teamChatDirectosHome');
 if(content.parentElement!==target)target.append(content);
 render();
}
function render(mode){
 if(!s.available)return;
 const gen=s.tab==='general';
 for(const b of document.querySelectorAll('[data-team-chat-tab]'))b.classList.toggle('active',b.dataset.teamChatTab===s.tab);
 $('teamChatGeneral').hidden=!gen;$('teamChatDirectos').hidden=gen;
 $('teamChatGeneralOlder').hidden=!s.moreGeneral;
 $('teamChatDirectOlder').hidden=!s.moreDirect;
 const c=s.inbox.find(x=>x.id===s.conv);
 $('teamChatDirectosHome').hidden=!!s.conv;$('teamChatConversationView').hidden=!s.conv;
 if(gen)renderMessages('teamChatGeneralMessages',s.general,mode);
 else if(s.conv){const label=c?peerLabel(partner(c)):s.manualPeer?peerLabel(s.manualPeer):'';$('teamChatConversationTitle').textContent=label||'Directos';$('teamChatConversationAvatar').textContent=initials(label);renderMessages('teamChatConversationMessages',s.direct,mode);}
 if(desktop.matches){renderRail();renderInbox();renderMembers();}
 else if(!gen&&!s.conv)renderInbox();
 badges();
}
function connectionText(){
 $('teamChatConnection').textContent=s.available&&!s.connected?'Los avisos no están conectados. El chat se actualiza al volver a abrirlo.':'';
}
async function latest(table,conv,cursor){
 let q=sb.from(table).select(conv?`${msgFields},read_at`:msgFields).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(PAGE+1);
 if(conv)q=q.eq('conversation_id',conv);
 if(cursor)q=q.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
 const items=result(await q)||[];
 return {rows:items.slice(0,PAGE).reverse(),more:items.length>PAGE};
}
async function generalCount(){
 const r=await sb.from('bp_chat_general').select('id',{count:'exact',head:true}).gt('created_at',seen()).neq('author_id',s.uid);
 if(r.error)throw r.error;
 return r.count||0;
}
async function loadDirect(c,reset=false){
 const page=await latest('bp_chat_direct',c);
 if(!s.available||s.conv!==c)return;
 if(reset||!s.directPaged)s.moreDirect=page.more;
 s.direct=merge(reset?[]:s.direct,page.rows);
 if(inView('directos')&&page.rows.length){
  const unread=s.inbox.find(x=>x.id===c)?.unread;
  if(unread){
   const marked=result(await sb.rpc('bp_chat_mark_read',{p_conversation:c,p_through:page.rows.at(-1).id}));
   if(marked&&s.available&&s.conv===c)s.inbox=(result(await sb.rpc('bp_chat_inbox'))||[]);
  }
 }
}
async function refresh(){
 const uid=s.uid;
 if(!uid)return;
 if(s.refreshing){s.queued=true;return;}
 s.refreshing=true;
 try{
  const access=await sb.rpc('bp_chat_available');
  if(uid!==s.uid||user?.id!==uid)return;
  if(access.error||access.data!==true){hide();return;}
  s.available=true;
  const [dir,inbox,g]=await Promise.all([
   sb.from('bp_chat_team').select('id,display_name,work_code').order('display_name').order('work_code'),
   sb.rpc('bp_chat_inbox'),latest('bp_chat_general')
  ]);
  s.directory=result(dir)||[];s.inbox=result(inbox)||[];
  if(!s.generalPaged)s.moreGeneral=g.more;
  s.general=merge(s.general,g.rows);
  if(s.conv&&!s.manualPeer&&!s.inbox.some(x=>x.id===s.conv)){
   s.conv=null;s.direct=[];$('teamChatDirectText').value='';$('teamChatDirectSend').disabled=true;
   $('teamChatConversationMessages').replaceChildren();
  }
  if(inView('general')&&s.general.length)setSeen(s.general.at(-1).created_at);
  s.unreadGeneral=inView('general')?0:await generalCount();
  if(s.conv)await loadDirect(s.conv);
  nav().hidden=false;s.loaded=true;render();subscribe();connectionText();
 }catch(e){
  if(!s.loaded)hide();
  else $('teamChatConnection').textContent='No se pudo actualizar el chat. Vuelve a abrirlo para reintentar.';
 }finally{
  s.refreshing=false;
  if(s.queued){s.queued=false;requestRefresh(50);}
 }
}
function requestRefresh(wait=90){clearTimeout(s.timer);s.timer=setTimeout(()=>void refresh(),wait);}
function subscribe(){
 if(!s.available||s.channel)return;
 const topic=`bpchat:v2:${s.uid}`;
 const ch=sb.channel(topic,{config:{private:true,broadcast:{self:false,ack:false}}});s.channel=ch;
 ch.on('broadcast',{event:'chat_changed'},()=>requestRefresh())
  .subscribe(status=>{
   if(s.channel!==ch)return;
   s.connected=status==='SUBSCRIBED';connectionText();
   if(s.connected)requestRefresh();
  });
}
function onShow(){
 if(!s.available)return;
 closePickers();
 if(s.tab==='general'&&s.general.length){setSeen(s.general.at(-1).created_at);s.unreadGeneral=0;}
 render('bottom');requestRefresh(0);
}
async function older(kind){
 if(s.historyBusy||!s.available)return;
 const direct=kind==='direct',conv=s.conv,rows=direct?s.direct:s.general;
 if(!rows.length||direct&&!conv)return;
 s.historyBusy=true;
 const button=$(direct?'teamChatDirectOlder':'teamChatGeneralOlder');button.disabled=true;
 try{
  const page=await latest(direct?'bp_chat_direct':'bp_chat_general',direct?conv:null,rows[0]);
  if(!s.available||(direct&&conv!==s.conv))return;
  if(direct){s.direct=merge(page.rows,s.direct);s.moreDirect=page.more;s.directPaged=true;}
  else{s.general=merge(page.rows,s.general);s.moreGeneral=page.more;s.generalPaged=true;}
  render('older');
 }catch{toast('No se pudo cargar el historial.');}
 finally{s.historyBusy=false;button.disabled=false;}
}
async function send(isDirect){
 const conv=s.conv;
 if(!s.available||isDirect&&!conv)return;
 const stem=isDirect?'teamChatDirect':'teamChatGeneral';
 const input=$(stem+'Text'),button=$(stem+'Send'),status=$(stem+'Status'),body=input.value.trim();
 if(!body||body.length>MAX_LEN||button.disabled)return;
 button.disabled=true;status.textContent='Enviando…';
 try{
  const r=await sb.from(isDirect?'bp_chat_direct':'bp_chat_general').insert(isDirect?{conversation_id:conv,body}:{body}).select(isDirect?`${msgFields},read_at`:msgFields).single();
  const row=result(r);
  if(!s.available||isDirect&&conv!==s.conv)return;
  if(isDirect)s.direct=merge(s.direct,[row]);else s.general=merge(s.general,[row]);
  if(input.value.trim()===body){input.value='';if(isDirect)writeDraft(conv,'');}status.textContent='';closePickers();render('bottom');requestRefresh(0);
 }catch{if(s.available)status.textContent='No se pudo confirmar el envío. Actualiza el chat antes de volver a enviarlo.';}
 finally{button.disabled=!s.available||!input.value.trim();}
}
async function openConversation(id,manualPeer=null){
 if(!s.available)return;
 closePickers();
 if(desktop.matches){
  s.tab='directos';
  if(s.conv===id){onShow();$('teamChatDirectText').focus({preventScroll:true});return;}
 }
 if(s.conv&&s.conv!==id)stashDraft();
 s.conv=id;s.manualPeer=manualPeer;s.direct=[];s.moreDirect=false;s.directPaged=false;const draftInput=$('teamChatDirectText');draftInput.value=readDraft(id);draftInput.dispatchEvent(new Event('input',{bubbles:true}));$('teamChatDirectStatus').textContent='';
 render('bottom');
 try{await loadDirect(id,true);if(s.conv===id){render('bottom');if(s.tab==='directos')$('teamChatDirectText').focus({preventScroll:desktop.matches});}}
 catch{if(s.conv===id)$('teamChatDirectStatus').textContent='No se pudo cargar el historial.';}
}
async function startConversation(id){
 if(!s.available||!known(id)||id===s.uid)return;
 const [a,b]=[s.uid,id].sort();
 const old=s.inbox.find(c=>c.member_a===a&&c.member_b===b);
 if(old){await openConversation(old.id);return;}
 try{
  let r=await sb.from('bp_chat_conversations').insert({member_a:a,member_b:b}).select('id,member_a,member_b,created_at').single();
  if(r.error?.code==='23505'){
   r=await sb.from('bp_chat_conversations').select('id,member_a,member_b,created_at').eq('member_a',a).eq('member_b',b).single();
   const existing=result(r);
   await openConversation(existing.id,id);return;
  }
  const row=result(r);
  if(!s.available)return;
  if(!s.inbox.some(c=>c.id===row.id))s.inbox.unshift({...row,unread:0});
  await openConversation(row.id);requestRefresh(0);
 }catch{toast('No se pudo abrir la conversación. Vuelve a intentarlo.');}
}
function openPicker(){
 if(!s.available)return;
 const others=s.directory.filter(d=>d.id!==s.uid);
 $('teamChatPickerList').innerHTML=others.map(d=>{
  const duplicate=s.directory.filter(x=>x.display_name.trim().toLocaleLowerCase('es')===d.display_name.trim().toLocaleLowerCase('es')).length>1;
  return `<button type="button" class="team-chat-picker-user" data-pick-user="${esc(d.id)}"><span class="team-chat-picker-name">${esc(d.display_name)}</span>${duplicate?`<span class="team-chat-picker-code">Código ${esc(d.work_code)}</span>`:''}</button>`;
 }).join('')||'<p class="empty">No hay más compañeros habilitados para el chat.</p>';
 $('teamChatPickerDialog').showModal();
}

const EMOJI_GROUPS=[['Caritas','😀 😄 😁 😂 🤣 😉 😊 😍 😘 😎 🤔 😅 😴 😢 😭 😡 🥳 😇 🙃 🤫'],['Gestos','👍 👎 👏 🙏 💪 🤝 ✌️ 👋 🤞 ✍️'],['Cosas','❤️ 🎉 🔥 ✅ ⭐ ⚡ 💡 📄 📝 🔧 🚗 🏠 ☕ 📌 ⏰ 📅']];
function buildPicker(pop){
 pop.innerHTML=EMOJI_GROUPS.map(([name,list])=>`<h4>${name}</h4><div class="emoji-grid">${list.split(' ').map(e=>`<button type="button" data-emoji="${e}">${e}</button>`).join('')}</div>`).join('');
}
function closePickers(){
 for(const stem of ['teamChatGeneral','teamChatDirect']){
  const pop=$(stem+'EmojiPop');
  if(pop&&!pop.hidden){pop.hidden=true;$(stem+'Emoji').setAttribute('aria-expanded','false');}
 }
 const draftsPop=$('teamChatGeneralDraftsPop');
 if(draftsPop&&!draftsPop.hidden){draftsPop.hidden=true;$('teamChatGeneralDrafts').setAttribute('aria-expanded','false');}
}
function togglePicker(stem){
 const other=stem==='teamChatGeneral'?'teamChatDirect':'teamChatGeneral';
 const otherPop=$(other+'EmojiPop');
 if(otherPop&&!otherPop.hidden){otherPop.hidden=true;$(other+'Emoji').setAttribute('aria-expanded','false');}
 const pop=$(stem+'EmojiPop');
 pop.hidden=!pop.hidden;
 $(stem+'Emoji').setAttribute('aria-expanded',String(!pop.hidden));
}
function insertEmoji(stem,emoji){
 const input=$(stem+'Text');
 const start=input.selectionStart??input.value.length,end=input.selectionEnd??input.value.length;
 if(input.value.length-end+start+emoji.length>MAX_LEN){toast('El mensaje ha alcanzado el límite de caracteres.');return;}
 input.focus();
 input.setRangeText(emoji,start,end,'end');
 input.dispatchEvent(new Event('input',{bubbles:true}));
 closePickers();
}
async function hideConversation(id){
 if(!s.available)return;
 const c=s.inbox.find(x=>x.id===id);if(!c)return;
 const label=peerLabel(partner(c));
 if(!window.confirm(`¿Quitar «${label}» de tu lista? No se borra nada: la otra persona seguirá viendo la conversación y, si te escribe, volverá a aparecer.`))return;
 try{
  const uid=s.uid;
  result(await sb.rpc('bp_chat_hide_conversation',{p_conversation:id}));
  if(!s.available||s.uid!==uid||user?.id!==uid)return;
  s.inbox=s.inbox.filter(x=>x.id!==id);
  if(s.conv===id){s.conv=null;s.manualPeer=null;s.direct=[];$('teamChatDirectText').value='';$('teamChatDirectStatus').textContent='';$('teamChatDirectSend').disabled=true;$('teamChatConversationMessages').replaceChildren();closePickers();}
  render();
  if(desktop.matches&&document.visibilityState==='visible'&&view==='chat')$('teamChatNewDirect').focus({preventScroll:true});
  requestRefresh(0);
 }catch{toast('No se pudo quitar la conversación. Vuelve a intentarlo.');}
}
let wired=false;
function init(){
 if(!user?.id)return;
 if(s.uid&&s.uid!==user.id)hide();
 s.uid=user.id;
 if(!wired){
  wired=true;
  desktop.addEventListener('change',syncLayout);
  syncLayout();
  document.querySelectorAll('[data-team-chat-tab]').forEach(t=>t.addEventListener('click',()=>{s.tab=t.dataset.teamChatTab;onShow();}));
  document.querySelector('.pulso-quick').addEventListener('click',e=>{
   const b=e.target.closest('[data-pulso-draft]');
   if(!b||!desktop.matches||!s.available||s.tab!=='general'||s.general.length)return;
   const input=$('teamChatGeneralText');
   if(!input.value){input.value=QUICK_DRAFTS[b.dataset.pulsoDraft];input.dispatchEvent(new Event('input',{bubbles:true}));input.setSelectionRange(input.value.length,input.value.length);}
   input.focus();
  });
  const draftsBtn=$('teamChatGeneralDrafts'),draftsPop=$('teamChatGeneralDraftsPop');
  draftsBtn.addEventListener('click',()=>{
   const opening=draftsPop.hidden;
   closePickers();
   draftsPop.hidden=!opening;
   draftsBtn.setAttribute('aria-expanded',String(opening));
  });
  draftsPop.addEventListener('click',e=>{
   const b=e.target.closest('[data-pulso-draft]');
   if(!b||!s.available||s.tab!=='general')return;
   const input=$('teamChatGeneralText');
   if(!input.value){input.value=QUICK_DRAFTS[b.dataset.pulsoDraft];input.dispatchEvent(new Event('input',{bubbles:true}));input.setSelectionRange(input.value.length,input.value.length);}
   closePickers();
   input.focus();
  });
  $('teamChatGeneralForm').addEventListener('submit',e=>{e.preventDefault();void send(false);});
  $('teamChatDirectForm').addEventListener('submit',e=>{e.preventDefault();void send(true);});
  for(const t of ['General','Direct'])$('teamChat'+t+'Text').addEventListener('input',()=>{$('teamChat'+t+'Send').disabled=!$('teamChat'+t+'Text').value.trim();});
  $('teamChatDirectText').addEventListener('input',()=>stashDraft());
  $('teamChatGeneralOlder').addEventListener('click',()=>void older('general'));
  $('teamChatDirectOlder').addEventListener('click',()=>void older('direct'));
  $('teamChatNewDirect').addEventListener('click',openPicker);
  $('teamChatBack').addEventListener('click',()=>{s.conv=null;s.manualPeer=null;s.direct=[];closePickers();render();});
  for(const stem of ['teamChatGeneral','teamChatDirect']){
   buildPicker($(stem+'EmojiPop'));
   $(stem+'Emoji').addEventListener('click',()=>togglePicker(stem));
   $(stem+'EmojiPop').addEventListener('click',e=>{const b=e.target.closest('[data-emoji]');if(b)insertEmoji(stem,b.dataset.emoji);});
  }
  document.addEventListener('pointerdown',e=>{if(!(e.target instanceof Element))return;if(!e.target.closest('.emoji-pop')&&!e.target.closest('.chat-emoji-btn'))closePickers();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closePickers();});
  $('teamChatRetry').addEventListener('click',()=>requestRefresh(0));
  $('teamChatConversationList').addEventListener('click',e=>{const h=e.target.closest('[data-hide-conversation]');if(h){void hideConversation(h.dataset.hideConversation);return;}const b=e.target.closest('[data-open-conversation]');if(b)void openConversation(b.dataset.openConversation);});
  $('teamChatPickerList').addEventListener('click',e=>{const b=e.target.closest('[data-pick-user]');if(b){$('teamChatPickerDialog').close();void startConversation(b.dataset.pickUser);}});
  window.addEventListener('focus',()=>requestRefresh());
  window.addEventListener('online',()=>requestRefresh());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')requestRefresh();});
 }
 requestRefresh(0);
}
window.BPChat={init,onShow};
})();
