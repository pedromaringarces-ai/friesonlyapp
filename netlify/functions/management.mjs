import { authorized,reply,readWorkbook,validWorkbook,KEY,uuidOK } from '../lib/management.mjs';
import { listQuotes,importQuote } from '../lib/quotes.mjs';
import {mailConfigured,mailStatus,processMail} from '../lib/mail.mjs';
import {receiptPng} from '../lib/receipt.mjs';
export default async function handler(req,context){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 if(!authorized(req))return reply({error:'Acceso no autorizado.'},401);
 try{
  const raw=await req.text();if(raw.length>3000000)return reply({error:'El documento supera el tamaño permitido.'},413);
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Solicitud inválida.'},400)}
  const {store,workbook,revision}=await readWorkbook(req);
  if(body?.action==='load'){
   const quotes=await listQuotes(store),mail=Object.fromEntries(await Promise.all(workbook.reservations.filter(r=>r.verified).map(async r=>[r.id,await mailStatus(store,r)])));
   return reply({workbook,revision,quotes,mail,mailConfigured:mailConfigured()});
  }
  if(body?.action==='receipt'){const r=workbook.reservations.find(r=>r.id===body.id&&r.verified);if(!r)return reply({error:'Pedido no confirmado.'},404);return reply({png:receiptPng(r).toString('base64')});}
  if(body?.action==='confirmQuote'){
   if(body.revision!==revision)return reply({error:'Recarga los cambios antes de confirmar.'},409);
   if(!uuidOK(body.id))return reply({error:'Referencia inválida.'},400);
   const q=await store.get('quote-'+body.id,{type:'json'}),cal=await store.get('calendar-v1',{type:'json'});
   let r;try{r=importQuote(workbook,q,body.total,body.paid,cal?.blockedDates||[])}catch(e){return reply({error:e.message},409)}
   if(!validWorkbook(workbook))return reply({error:'El pedido no se pudo validar.'},400);
   const result=await store.setJSON(KEY,workbook,revision===null?{onlyIfNew:true}:{onlyIfMatch:revision});
   if(!result.modified)return reply({error:'Otra sesión guardó cambios. Recarga.'},409);
   const job=processMail(store,workbook,{confirmOnly:true,onlyIds:[r.id]}).catch(e=>console.error('Confirmation email pending review',e?.name));
   if(context?.waitUntil)context.waitUntil(job);else await job;
   return reply({workbook,revision:result.etag,confirmed:r.id,mailConfigured:mailConfigured()});
  }
  if(body?.action!=='save'||!validWorkbook(body.workbook))return reply({error:'Revisa los datos: cantidades, montos, contacto y fechas. No puede haber dos reservas confirmadas el mismo día.'},400);
  if(body.revision!==revision)return reply({error:'Otra sesión guardó cambios. Descarga tu borrador si lo necesitas y recarga antes de continuar.'},409);
  if(JSON.stringify(workbook)===JSON.stringify(body.workbook))return reply({workbook,revision});
  const result=await store.setJSON(KEY,body.workbook,revision===null?{onlyIfNew:true}:{onlyIfMatch:revision});
  if(!result.modified)return reply({error:'Otra sesión guardó cambios. Recarga antes de continuar.'},409);
  const ids=body.workbook.reservations.filter(r=>r.verified&&!workbook.reservations.some(x=>x.id===r.id&&x.verified)).map(r=>r.id);
  if(ids.length){const job=processMail(store,body.workbook,{confirmOnly:true,onlyIds:ids}).catch(e=>console.error('Confirmation email pending review',e?.name));if(context?.waitUntil)context.waitUntil(job);else await job}
  return reply({workbook:body.workbook,revision:result.etag,mailConfigured:mailConfigured()});
 }catch(e){console.error('Management workbook operation failed',e?.name);return reply({error:'No se pudo consultar o guardar la gestión. Intenta nuevamente.'},503)}
}

