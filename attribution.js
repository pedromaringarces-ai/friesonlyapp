/* Santo Frito: first-party Instagram attribution. No personal identifiers or third-party trackers. */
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
})();
