import {createHash} from 'node:crypto';
import {localDay,addDays,emailOK} from './management.mjs';
import {receiptPng,summaryLines,clp} from './receipt.mjs';
const sender='santofrito1@gmail.com';
const env=k=>process.env[k]||'';
export const mailConfigured=()=>['SANTO_FRITO_GMAIL_CLIENT_ID','SANTO_FRITO_GMAIL_CLIENT_SECRET','SANTO_FRITO_GMAIL_REFRESH_TOKEN'].every(k=>!!env(k));
const b64=s=>Buffer.from(s).toString('base64');
const lines=s=>s.match(/.{1,76}/g)?.join('\r\n')||'';
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
async function gmailToken(){const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env('SANTO_FRITO_GMAIL_CLIENT_ID'),client_secret:env('SANTO_FRITO_GMAIL_CLIENT_SECRET'),refresh_token:env('SANTO_FRITO_GMAIL_REFRESH_TOKEN'),grant_type:'refresh_token'}),signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('OAuth rechazado');const d=await res.json();if(!d.access_token)throw Error('Sin token');return d.access_token}
async function sendMail({to,subject,body,attachment,copy=false,key},token){
 if(!emailOK(to))throw Error('Correo inválido');
 const boundary='sf_'+hash(key),header=['From: Santo Frito <'+sender+'>','To: '+to,...(copy?['Bcc: '+sender]:[]),'Subject: =?UTF-8?B?'+b64(subject)+'?=','Message-ID: <'+hash(key)+'@santofrito>','MIME-Version: 1.0'];
 const part='Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+lines(b64(body));
 const mime=attachment?header.concat(['Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,part,'--'+boundary,'Content-Type: image/png; name="resumen-santo-frito.png"','Content-Disposition: attachment; filename="resumen-santo-frito.png"','Content-Transfer-Encoding: base64','',lines(attachment.toString('base64')),'--'+boundary+'--']).join('\r\n'):header.concat([part]).join('\r\n');
 const res=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({raw:Buffer.from(mime).toString('base64url')}),signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error('Gmail rechazó el envío');return await res.json();
}
async function once(store,key,message,token){
 const k='mail-'+hash(key),entry=await store.get(k,{type:'json'});
 if(entry)return entry.status;
 const claim=await store.setJSON(k,{status:'sending',at:new Date().toISOString()},{onlyIfNew:true});if(!claim.modified)return 'sending';
 try{const sent=await sendMail({...message,key},token);await store.setJSON(k,{status:'sent',at:new Date().toISOString(),messageId:sent.id},{onlyIfMatch:claim.etag});return 'sent'}
 catch(e){console.error('Email delivery requires review',e?.name);await store.setJSON(k,{status:'review',at:new Date().toISOString()},{onlyIfMatch:claim.etag});return 'review'}
}
export async function mailStatus(store,r){return (await store.get('mail-'+hash('confirmation:'+r.id),{type:'json'}))?.status||'pending'}
const isActive=r=>['confirmed','prepared'].includes(r.status);
export async function processMail(store,wb,{confirmOnly=false,now=new Date(),onlyIds=null}={}){
 if(!mailConfigured())return {configured:false};
 const today=localDay(now),hour=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Santiago',hour:'2-digit',hourCycle:'h23'}).format(now),tomorrow=addDays(today,1);
 const jobs=[];
 for(const r of wb.reservations){
  if(!r.verified||!emailOK(r.email)||!['confirmed','prepared','completed'].includes(r.status)||(onlyIds&&!onlyIds.includes(r.id)))continue;
  if(isActive(r)&&r.date>=today)jobs.push({key:'confirmation:'+r.id,to:r.email,subject:'Reserva confirmada · Santo Frito',body:'Hola'+(r.name?' '+r.name:'')+', hemos verificado tu abono y confirmado tu reserva.\n\n'+summaryLines(r).join('\n')+'\n\nAdjuntamos el resumen de tu pedido.'+(r.quoteId?'\nConsulta el estado de tu reserva: https://santofritowebsite.netlify.app/seguimiento.html#'+encodeURIComponent(r.quoteId):'')+'\n¡Gracias por elegirnos!',attachment:()=>receiptPng(r),copy:true});
  if(confirmOnly)continue;
  if(isActive(r)&&r.date===tomorrow&&hour==='11')jobs.push({key:'reminder:'+r.id+':'+r.date,to:r.email,subject:'¡Mañana es tu evento! · Santo Frito',body:'Hola'+(r.name?' '+r.name:'')+', tu reserva está confirmada.\nFecha: '+r.date+'\nInicio: '+(r.start||'Por coordinar')+'\nLugar: '+r.address+', '+r.commune+'\nRecuerda considerar tiempo de instalación previo. ¡Nos vemos pronto!'});
  if(isActive(r)&&r.date===addDays(today,2)&&r.total>r.paid&&hour==='11')jobs.push({key:'balance:'+r.id+':'+r.date,to:r.email,subject:'Saldo de tu evento · Santo Frito',body:'Hola'+(r.name?' '+r.name:'')+', tu evento es el '+r.date+(r.start?' a las '+r.start:' (horario por coordinar)')+'. El saldo pendiente registrado es '+clp(r.total-r.paid)+'. Si ya pagaste, avísanos por los canales de coordinación. Gracias.'});
  if(r.status==='completed'&&r.date<today&&r.date>=addDays(today,-7)&&hour==='11')jobs.push({key:'thanks:'+r.id,to:r.email,subject:'¡Gracias por celebrar con Santo Frito!',body:'Hola'+(r.name?' '+r.name:'')+', gracias por confiar en nosotros. Nos encantaría conocer tu opinión sobre el servicio. Puedes responder a este correo.'+(r.marketing?'\nSi quieres volver a cotizar para otro evento, estaremos felices de ayudarte. Si no deseas recibir novedades, responde indicando que prefieres no recibirlas.':'')});
 }
 if(!confirmOnly&&hour==='08'){
  const next=wb.reservations.filter(r=>isActive(r)&&r.date>=today&&r.date<=addDays(today,6)).sort((a,b)=>a.date.localeCompare(b.date));
  const tasks=wb.tasks.filter(t=>!t.done&&next.some(r=>r.id===t.eventId));
  const low=wb.inventory.filter(i=>i.stock!==null&&i.min!==null&&i.stock<=i.min).map(i=>i.name);
  jobs.push({key:'digest:'+today,to:sender,subject:'Agenda de Santo Frito · '+today,body:'Próximos 7 días:\n'+(next.map(r=>r.date+' '+(r.start||'Por coordinar')+' · '+(r.name||r.email)+' · '+r.commune+' · '+r.guests+' invitados · Saldo '+clp(r.total-r.paid)).join('\n')||'Sin eventos próximos.')+'\n\nTareas pendientes: '+tasks.length+'\nStock bajo: '+(low.join(', ')||'Sin alertas registradas')+'\nRevisa el panel privado.'});
 }
 let token=null,count=0;
 for(const j of jobs){if(count>=5)break;const k='mail-'+hash(j.key);if(await store.get(k,{type:'json'}))continue;token??=await gmailToken();await once(store,j.key,{...j,attachment:j.attachment?.()},token);count++}
 return {configured:true,processed:count};
}
