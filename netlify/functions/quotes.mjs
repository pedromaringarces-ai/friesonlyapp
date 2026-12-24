import {readWorkbook,reply,reservedDates,uuidOK} from '../lib/management.mjs';
import {canonicalQuote} from '../lib/quotes.mjs';
export default async function handler(req){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 try{
  const raw=await req.text();if(raw.length>16000)return reply({error:'Solicitud demasiado grande.'},413);
  let b;try{b=JSON.parse(raw)}catch{return reply({error:'Solicitud inválida.'},400)}
  const {store,workbook}=await readWorkbook(req);
  let q;try{q=canonicalQuote(b,workbook.commercial)}catch{return reply({error:'Revisa los datos de tu cotización.'},400)}
  const key='quote-'+q.id,old=await store.get(key,{type:'json'});
  if(old){const {createdAt:a,...prev}=old,{createdAt:c,...next}=q;if(JSON.stringify(prev)!==JSON.stringify(next))return reply({error:'La cotización cambió. Vuelve a calcular.'},409);return reply({id:q.id,total:old.total});}
  const cal=await store.get('calendar-v1',{type:'json'});
  if([...(cal?.blockedDates||[]),...reservedDates(workbook)].includes(q.date))return reply({error:'La fecha ya no está disponible.'},409);
  if(b.total!==q.total)return reply({error:'La tarifa cambió. Actualiza y revisa el precio.'},409);
  const result=await store.setJSON(key,q,{onlyIfNew:true});
  if(!result.modified)return reply({error:'Reintenta para confirmar la cotización.'},409);
  return reply({id:q.id,total:q.total},201);
 }catch(e){console.error('Quote write failed',e?.name);return reply({error:'No pudimos registrar la cotización. Inténtalo nuevamente.'},503)}
}
export const config={rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:12}};
