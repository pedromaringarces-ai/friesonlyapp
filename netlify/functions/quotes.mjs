import {readWorkbook,reply,reservedDates,uuidOK} from '../lib/management.mjs';
import {canonicalQuote} from '../lib/quotes.mjs';
import {applyBenefit,drawPrize,publicQuote,PRIZES} from '../lib/promotions.mjs';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const requestFields=q=>[q.email,q.date,q.commune,q.address,q.guests,q.mode,q.base,q.sourcePremium,q.standardSauce,q.name,q.start,q.notes,q.marketing];
export default async function handler(req){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 try{
  const raw=await req.text();if(raw.length>16000)return reply({error:'Solicitud demasiado grande.'},413);
  let b;try{b=JSON.parse(raw)}catch{return reply({error:'Solicitud inválida.'},400)}
  if(!uuidOK(b?.id))return reply({error:'Referencia inválida.'},400);
  const {store,workbook}=await readWorkbook(req);
  const key='quote-'+b.id,entry=await store.getWithMetadata(key,{type:'json',consistency:'strong'}),old=entry?.data;
  if(b.action==='spin'||b.action==='choose'){
   if(!old||old.promoVersion!==2||old.mode==='fries')return reply({error:'Necesitas una cotización completa con menú combinado.'},400);
   if(workbook.rejectedQuotes.includes(old.id)||workbook.reservations.some(r=>r.quoteId===old.id))return reply({error:'La cotización ya fue gestionada. Contacta a Santo Frito.'},409);
   let q={...old};
   if(b.action==='spin'){
    if(q.wheelPrize)return reply(publicQuote(q));
    q.wheelPrize=await drawPrize(store,q);
   }else{
    if(!PRIZES.includes(q.wheelPrize)||!['standard','wheel'].includes(b.choice))return reply({error:'Primero gira la ruleta.'},400);
    try{q=applyBenefit(q,b.choice,b.sauce||'');q.wheelResolved=true}catch(e){return reply({error:e.message},400)}
   }
   const saved=await store.setJSON(key,q,{onlyIfMatch:entry.etag});
   if(!saved.modified)return reply({error:'La cotización cambió. Reintenta para recuperar el mismo premio.'},409);
   return reply(publicQuote(q));
  }
  if(b.action&&b.action!=='register')return reply({error:'Acción inválida.'},400);
  let q;try{q=canonicalQuote(b,workbook.commercial)}catch(e){return reply({error:e.message||'Revisa los datos de tu cotización.'},400)}
  if(old){
   if(old.promoVersion!==2||!same(requestFields(old),requestFields(q)))return reply({error:'La cotización cambió. Vuelve a calcular.'},409);
   return reply(publicQuote(old));
  }
  if(uuidOK(b.attributionSession)){q.source='instagram';q.attributionSession=b.attributionSession;}
  const cal=await store.get('calendar-v1',{type:'json'});
  if([...(cal?.blockedDates||[]),...reservedDates(workbook)].includes(q.date))return reply({error:'La fecha ya no está disponible.'},409);
  if(b.total!==q.total)return reply({error:'La tarifa cambió. Actualiza y revisa el precio.'},409);
  const result=await store.setJSON(key,q,{onlyIfNew:true});
  if(!result.modified)return reply({error:'Reintenta para confirmar la cotización.'},409);
  return reply(publicQuote(q),201);
 }catch(e){console.error('Quote operation failed',e?.name);return reply({error:'No pudimos registrar o actualizar la cotización. Inténtalo nuevamente.'},503)}
}
export const config={rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:16}};
