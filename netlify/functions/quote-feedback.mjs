import {readWorkbook,reply} from '../lib/management.mjs';
import {normalizeFeedback,saveFeedback} from '../lib/quote-feedback.mjs';
export default async function handler(req){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 try{
  const raw=await req.text();if(raw.length>6000)return reply({error:'Solicitud demasiado grande.'},413);
  let body;try{body=normalizeFeedback(JSON.parse(raw))}catch(e){return reply({error:e.message||'Solicitud inválida.'},400)}
  const {store,workbook}=await readWorkbook(req);
  try{await saveFeedback(store,body,workbook.commercial)}catch(e){if(e.message==='Conflicto de referencia.')return reply({error:'Reintenta con una nueva referencia.'},409);throw e}
  return reply({ok:true},201);
 }catch(e){console.error('Quote feedback write failed',e?.name);return reply({error:'No pudimos registrar el comentario. Intenta nuevamente.'},503)}
}
export const config={rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:10}};
