/* Santo Frito: anonymous first-party website visits and Instagram attribution. */
(()=>{
 const key='sf-ig-session-v1',ttl=24*60*60*1000;
 let state=null,storage=null,sending=new Set();
 try{storage=window.sessionStorage;state=JSON.parse(storage.getItem(key)||'null')}catch{}
 const isInstagram=(()=>{try{const u=new URL(location.href),source=u.searchParams.get('utm_source');if(source)return source.toLowerCase()==='instagram';const host=new URL(document.referrer).hostname;return /(^|\.)instagram\.com$/i.test(host)}catch{return false}})();
 const valid=s=>s&&typeof s.id==='string'&&Date.now()-s.at<ttl&&Date.now()>=s.at;
 if(!valid(state))state=null;
 if(isInstagram&&!state&&window.crypto?.randomUUID)state={id:crypto.randomUUID(),at:Date.now(),sent:{}};
 const save=()=>{try{if(state)storage?.setItem(key,JSON.stringify(state))}catch{}};
 save();
 function read(){
  try{const fresh=JSON.parse(storage?.getItem(key)||'null');if(valid(fresh))state=fresh}catch{}
  return valid(state)?state:null;
 }
 function send(event){
  const s=read();if(!s||s.sent?.[event]||sending.has(event))return;
  sending.add(event);
  fetch('/.netlify/functions/marketing',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',keepalive:true,body:JSON.stringify({action:'track',event,session:s.id})})
   .then(r=>{if(r.ok){const active=read();if(active&&active.id===s.id){active.sent={...active.sent,[event]:true};save()}}})
   .catch(()=>{}).finally(()=>sending.delete(event));
 }
 window.sfMarketing={start(){send('visit');send('start')},quote(){const s=read();if(s){send('visit');send('start');return {attributionSession:s.id}}return {}}};
 send('visit');
 // Keep the same anonymous visit while navigating the site or reloading the
 // quote iframe. A tab session expires after 24 hours.
 const webKey='sf-web-session-v1';
 let web=null;
 try{web=JSON.parse(storage?.getItem(webKey)||'null')}catch{}
 if(!valid(web)&&window.crypto?.randomUUID){
  web={id:crypto.randomUUID(),at:Date.now(),source:isInstagram||read()?'instagram':'other',sent:false};
  try{storage?.setItem(webKey,JSON.stringify(web))}catch{}
 }
 const stagePending=new Set();
 window.sfMarketing.stage=function(stage){
  if(!Number.isInteger(stage)||stage<1||stage>5||!valid(web))return;
  try{const latest=JSON.parse(storage?.getItem(webKey)||'null');if(valid(latest)&&latest.id===web.id)web=latest}catch{}
  if(web.stages?.includes(stage)||stagePending.has(stage))return;
  stagePending.add(stage);const id=web.id,source=web.source;
  fetch('/.netlify/functions/marketing',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',keepalive:true,body:JSON.stringify({action:'stage',session:id,source,stage})})
   .then(r=>{if(r.ok){try{const latest=JSON.parse(storage?.getItem(webKey)||'null');if(latest?.id===id)storage?.setItem(webKey,JSON.stringify({...latest,stages:[...new Set([...(latest.stages||[]),stage])]}))}catch{}}})
   .catch(()=>{}).finally(()=>stagePending.delete(stage));
 };
 if(valid(web)&&!web.sent){
  const active=web;
  fetch('/.netlify/functions/marketing',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',keepalive:true,body:JSON.stringify({action:'webVisit',session:active.id,source:active.source})})
   .then(r=>{if(r.ok){try{const latest=JSON.parse(storage?.getItem(webKey)||'null');if(latest?.id===active.id)storage?.setItem(webKey,JSON.stringify({...latest,sent:true}))}catch{}}})
   .catch(()=>{});
 }
})();
