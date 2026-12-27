import { authorized,reply,readWorkbook,validWorkbook,KEY,uuidOK,prepareConfirmed,validMovementChanges,recordActivity } from '../lib/management.mjs';
import { listQuotes,importQuote } from '../lib/quotes.mjs';
import {listFeedback} from '../lib/quote-feedback.mjs';
import {archiveReferenceExpenses} from '../lib/reference-archive.mjs';
import {mailConfigured,mailStatus,processMail} from '../lib/mail.mjs';
import {receiptPng} from '../lib/receipt.mjs';
export default async function handler(req,context){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 if(!authorized(req))return reply({error:'Acceso no autorizado.'},401);
 try{
  const raw=await req.text();if(raw.length>3000000)return reply({error:'El documento supera el tamaño permitido.'},413);
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Solicitud inválida.'},400)}
  let {store,workbook,revision}=await readWorkbook(req);
  if(body?.action==='load'){
   let archiveStatus='';if(new URL(req.url).hostname==='santofritowebsite.netlify.app'){const archived=await archiveReferenceExpenses(store,workbook,revision);workbook=archived.workbook;revision=archived.revision;archiveStatus=archived.archiveStatus;}
   const feedback=await listFeedback(store);const quotes=await listQuotes(store),mail=Object.fromEntries(await Promise.all(workbook.reservations.filter(r=>r.verified).map(async r=>[r.id,await mailStatus(store,r)])));
   return reply({workbook,revision,quotes,feedback,archiveStatus,mail,mailConfigured:mailConfigured()});
  }
  if(body?.action==='proofGet'||body?.action==='proofUpload'){
   const movement=workbook.movements.find(m=>m.id===body.id);
   if(!movement||!/^[A-Za-z0-9-]{1,64}$/.test(movement.id))return reply({error:'Movimiento no encontrado.'},404);
   const key='movement-proof-'+movement.id;
   if(body.action==='proofGet'){const proof=await store.get(key,{type:'json'});return reply({proof:proof||null});}
   const {name,mime,data}=body;
   if(typeof name!=='string'||name.length<1||name.length>150||!['image/jpeg','image/png','application/pdf'].includes(mime)||typeof data!=='string'||data.length>1400000||!(/^[A-Za-z0-9+/]+={0,2}$/.test(data)))return reply({error:'Usa JPG, PNG o PDF de hasta 1 MB.'},400);
   const bytes=Buffer.from(data,'base64');
   const ok=bytes.length>4&&bytes.length<=1048576&&(mime==='image/jpeg'&&bytes[0]===255&&bytes[1]===216||mime==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||mime==='application/pdf'&&bytes.subarray(0,5).toString()==='%PDF-');
   if(!ok)return reply({error:'Archivo inválido o supera 1 MB.'},400);
   // Independent authenticated storage; no data or public links in the commercial workbook.
   const result=await store.setJSON(key,{name,mime,data,at:new Date().toISOString()},{onlyIfNew:true});
   if(!result.modified)return reply({error:'Este movimiento ya tiene un comprobante. Descárgalo antes de cualquier corrección.'},409);
   return reply({proof:{name,mime},saved:true});
  }
  if(body?.action==='receipt'){const r=workbook.reservations.find(r=>r.id===body.id&&r.verified);if(!r)return reply({error:'Pedido no confirmado.'},404);return reply({png:receiptPng(r).toString('base64')});}
  if(body?.action==='confirmQuote'){
   if(body.revision!==revision)return reply({error:'Recarga los cambios antes de confirmar.'},409);
   if(!uuidOK(body.id))return reply({error:'Referencia inválida.'},400);
   const q=await store.get('quote-'+body.id,{type:'json'}),cal=await store.get('calendar-v1',{type:'json'});
   const previous=structuredClone(workbook);let r;try{r=importQuote(workbook,q,body.total,body.paid,cal?.blockedDates||[],{name:body.name,start:body.start});recordActivity(previous,workbook)}catch(e){return reply({error:e.message},409)}
   if(!validWorkbook(workbook))return reply({error:'El pedido no se pudo validar.'},400);
   const result=await store.setJSON(KEY,workbook,revision===null?{onlyIfNew:true}:{onlyIfMatch:revision});
   if(!result.modified)return reply({error:'Otra sesión guardó cambios. Recarga.'},409);
   const job=processMail(store,workbook,{confirmOnly:true,onlyIds:[r.id]}).catch(e=>console.error('Confirmation email pending review',e?.name));
   if(context?.waitUntil)context.waitUntil(job);else await job;
   return reply({workbook,revision:result.etag,confirmed:r.id,mailConfigured:mailConfigured()});
  }
  // Administrative pages already open before this release may omit the new savings ledger.
  // Preserve the server ledger in that case; revision guards still reject stale concurrent edits.
  if(body?.action==='save'&&body.workbook&&typeof body.workbook==='object'&&!Array.isArray(body.workbook)&&!Object.hasOwn(body.workbook,'savings'))body.workbook.savings=workbook.savings;
  if(body?.action==='save'&&body.workbook&&typeof body.workbook==='object'&&!Array.isArray(body.workbook)&&!Object.hasOwn(body.workbook,'financeGoals'))body.workbook.financeGoals=workbook.financeGoals;
  if(body?.action==='save'&&body.workbook&&typeof body.workbook==='object'&&!Array.isArray(body.workbook)){
   if(!Object.hasOwn(body.workbook,'removedMovements'))body.workbook.removedMovements=workbook.removedMovements;
   body.workbook.activity=workbook.activity;
  }
  if(body?.action!=='save'||!validWorkbook(body.workbook))return reply({error:'Revisa los datos: cantidades, montos, contacto y fechas. No puede haber dos reservas confirmadas el mismo día.'},400);
  if(body.revision!==revision)return reply({error:'Otra sesión guardó cambios. Descarga tu borrador si lo necesitas y recarga antes de continuar.'},409);
  if(!validMovementChanges(workbook,body.workbook))return reply({error:'Los pagos confirmados y movimientos vinculados no se eliminan. Usa la papelera para retirar o recuperar pendientes.'},409);
  prepareConfirmed(body.workbook);recordActivity(workbook,body.workbook);
  if(!validWorkbook(body.workbook))return reply({error:'No se pudo validar la preparación del pedido.'},400);
  if(JSON.stringify(workbook)===JSON.stringify(body.workbook))return reply({workbook,revision});
  const result=await store.setJSON(KEY,body.workbook,revision===null?{onlyIfNew:true}:{onlyIfMatch:revision});
  if(!result.modified)return reply({error:'Otra sesión guardó cambios. Recarga antes de continuar.'},409);
  const ids=body.workbook.reservations.filter(r=>r.verified&&!workbook.reservations.some(x=>x.id===r.id&&x.verified)).map(r=>r.id);
  if(ids.length){const job=processMail(store,body.workbook,{confirmOnly:true,onlyIds:ids}).catch(e=>console.error('Confirmation email pending review',e?.name));if(context?.waitUntil)context.waitUntil(job);else await job}
  return reply({workbook:body.workbook,revision:result.etag,mailConfigured:mailConfigured()});
 }catch(e){console.error('Management workbook operation failed',e?.name);return reply({error:'No se pudo consultar o guardar la gestión. Intenta nuevamente.'},503)}
}

