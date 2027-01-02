import { authorized,reply,readWorkbook,storeFor,uuidOK,localDay,addDays,dateOK } from '../lib/management.mjs';
import { listQuotes } from '../lib/quotes.mjs';
const prefix='marketing/instagram/v1/',webPrefix='marketing/web/v1/',stagePrefix='marketing/stages/v1/';
const verified=r=>r.verified&&['confirmed','prepared','completed'].includes(r.status);
export function summarize(keys,quotes,reservations,start,end){
 const visits=new Set(),starts=new Set(),byDay=new Map();
 for(let day=start;day<=end;day=addDays(day,1))byDay.set(day,{date:day,visits:0,starts:0,quotes:0});
 // An event key contains only the date, a random anonymous session UUID, and event type.
 const dailySeen=new Set();
 for(const key of keys){
  if(!key.startsWith(prefix))continue;
  const [day,event,id,extra]=key.slice(prefix.length).split('/');
  if(extra!==undefined||!byDay.has(day)||!uuidOK(id)||!['visit','start'].includes(event))continue;
  (event==='visit'?visits:starts).add(id);
  const daily=day+'/'+event+'/'+id;if(dailySeen.has(daily))continue;dailySeen.add(daily);
  byDay.get(day)[event==='visit'?'visits':'starts']++;
 }
 const selected=quotes.filter(q=>q.source==='instagram'&&uuidOK(q.attributionSession)&&Number.isFinite(Date.parse(q.createdAt))&&byDay.has(localDay(new Date(q.createdAt))));
 for(const q of selected)byDay.get(localDay(new Date(q.createdAt))).quotes++;
 const quoteIds=new Set(selected.map(q=>q.id));
 const orders=reservations.filter(r=>verified(r)&&quoteIds.has(r.quoteId));
 return {visits:visits.size,starts:starts.size,quotes:selected.length,orders:orders.length,contracted:orders.reduce((n,r)=>n+r.total,0),received:orders.reduce((n,r)=>n+r.paid,0),days:[...byDay.values()]};
}
export function summarizeWeb(keys,start,end){
 // Deduplicate even if a request was retried across midnight. Use first touch.
 const seen=new Map();
 for(const key of keys){
  if(!key.startsWith(webPrefix))continue;
  const [day,source,id,extra]=key.slice(webPrefix.length).split('/');
  if(extra!==undefined||!dateOK(day)||day>end||!uuidOK(id)||!['instagram','other'].includes(source))continue;
  if(!seen.has(id)||day<seen.get(id).day)seen.set(id,{day,source});
 }
 let recent=0,instagram=0;
 for(const {day,source} of seen.values()){
  if(day>=start)recent++;
  if(source==='instagram')instagram++;
 }
 return {total:seen.size,recent,instagram};
}
export default async function handler(req){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 try{
  const raw=await req.text();if(raw.length>1024)return reply({error:'Solicitud demasiado grande.'},413);
  let b;try{b=JSON.parse(raw)}catch{return reply({error:'Solicitud inválida.'},400)}
  if(b?.action==='stage'){
   if(!uuidOK(b.session)||!['instagram','other'].includes(b.source)||!Number.isInteger(b.stage)||b.stage<1||b.stage>5)return reply({error:'Etapa inválida.'},400);
   const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origen inválido.'},403);
   await storeFor(req).setJSON(stagePrefix+localDay()+'/'+b.source+'/'+b.stage+'/'+b.session,1,{onlyIfNew:true});
   return reply({ok:true});
  }
  if(b?.action==='webVisit'){
   if(!uuidOK(b.session)||!['instagram','other'].includes(b.source))return reply({error:'Visita inválida.'},400);
   const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origen inválido.'},403);
   await storeFor(req).setJSON(webPrefix+localDay()+'/'+b.source+'/'+b.session,1,{onlyIfNew:true});
   return reply({ok:true});
  }
  if(b?.action==='webReport'){
   if(!authorized(req))return reply({error:'Acceso no autorizado.'},401);
   const end=localDay(),start=addDays(end,-29),keys=[];
   for await(const page of storeFor(req).list({prefix:webPrefix,paginate:true}))for(const item of page.blobs)keys.push(item.key);
   return reply({start,end,...summarizeWeb(keys,start,end),updatedAt:new Date().toISOString()});
  }
  if(b?.action==='track'){
   if(!['visit','start'].includes(b.event)||!uuidOK(b.session))return reply({error:'Evento inválido.'},400);
   const origin=req.headers.get('origin');if(origin&&origin!==new URL(req.url).origin)return reply({error:'Origen inválido.'},403);
   // Append-only, one key per event/session/day; never touches the administrative workbook.
   const store=storeFor(req);await store.setJSON(prefix+localDay()+'/'+b.event+'/'+b.session,1,{onlyIfNew:true});
   return reply({ok:true});
  }
  if(b?.action!=='report')return reply({error:'Acción inválida.'},400);
  if(!authorized(req))return reply({error:'Acceso no autorizado.'},401);
  const n=[7,30,90].includes(b.days)?b.days:30,end=localDay(),start=addDays(end,1-n);
  const {store,workbook}=await readWorkbook(req),keys=[];
  for await(const page of store.list({prefix,paginate:true}))for(const item of page.blobs)keys.push(item.key);
  const quotes=await listQuotes(store);
  const stages=Array.from({length:5},()=>new Set()),instagramStages=Array.from({length:5},()=>new Set());
  for await(const page of store.list({prefix:stagePrefix,paginate:true}))for(const item of page.blobs){
   const [day,source,step,id,extra]=item.key.slice(stagePrefix.length).split('/'),i=Number(step)-1;
   if(extra!==undefined||!dateOK(day)||day<start||day>end||!uuidOK(id)||!Number.isInteger(i)||i<0||i>4||!['instagram','other'].includes(source))continue;
   stages[i].add(id);if(source==='instagram')instagramStages[i].add(id);
  }
  return reply({start,end,...summarize(keys,quotes,workbook.reservations,start,end),funnel:stages.map((x,i)=>({stage:i+1,all:x.size,instagram:instagramStages[i].size})),updatedAt:new Date().toISOString()});
 }catch(e){console.error('Marketing operation failed',e?.name);return reply({error:'No se pudieron consultar o registrar las estadísticas.'},503)}
}
export const config={rateLimit:{action:'rate_limit',aggregateBy:'ip',windowSize:60,windowLimit:30}};
