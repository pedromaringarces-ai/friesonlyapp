import { readWorkbook, reply, uuidOK, emailOK } from '../lib/management.mjs';
export default async function handler(req){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 try{
  const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origen inválido.'},403);
  const raw=await req.text();if(raw.length>1024)return reply({error:'Solicitud inválida.'},400);
  let b;try{b=JSON.parse(raw)}catch{return reply({error:'Solicitud inválida.'},400)}
  if(!uuidOK(b?.id)||!emailOK(b?.email))return reply({error:'Ingresa tu referencia y correo electrónico.'},400);
  const {store,workbook}=await readWorkbook(req);
  const q=await store.get('quote-'+b.id,{type:'json',consistency:'strong'});
  if(!q||typeof q.email!=='string'||q.email.trim().toLowerCase()!==b.email.trim().toLowerCase())return reply({error:'No encontramos una reserva con esos datos.'},404);
  const r=workbook.reservations.find(x=>x.quoteId===q.id);
  const status=r?.status||(workbook.rejectedQuotes.includes(q.id)?'rejected':'pending');
  return reply({status,verified:!!r?.verified,date:r?.date||q.date,start:r?.start||q.start||'',guests:r?.guests||q.guests,mode:r?.mode||q.mode,total:r?.total??q.total,paid:r?.paid??0});
 }catch(e){console.error('Tracking lookup failed',e?.name);return reply({error:'No pudimos consultar tu reserva. Intenta nuevamente.'},503)}
}
export const config={rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:12}};
