import { readWorkbook, reservedDates } from '../lib/management.mjs';
import { getStore } from '@netlify/blobs';
import { createHash, timingSafeEqual } from 'node:crypto';

// Only the dates are public. Admin authentication is verified on the server.
const initialDates = [];
const KEY='calendar-v1';
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, max-age=0','Netlify-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
function validDate(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
}
function validDates(list){return Array.isArray(list)&&list.length<=4000&&list.every(validDate)}
function authorized(req){
 const hash=process.env.SANTO_FRITO_ADMIN_SHA256||'';
 const header=req.headers.get('authorization')||'';
 if(!/^[a-f0-9]{64}$/i.test(hash)||!header.startsWith('Bearer ')||header.length>200)return false;
 return timingSafeEqual(createHash('sha256').update(header.slice(7)).digest(),Buffer.from(hash,'hex'));
}
export default async function handler(req){
 if(req.method!=='GET'&&req.method!=='POST')return response({error:'Método no permitido.'},405);
 try{
  if(req.method==='POST'&&!authorized(req))return response({error:'Clave incorrecta o acceso no configurado.'},401);
  // A separate store is used on preview and branch URLs. Production is never edited from previews.
  const name=new URL(req.url).hostname==='santofritowebsite.netlify.app'?'santo-frito-calendar':'santo-frito-calendar-preview';
  const store=getStore({name,consistency:'strong'});
  const entry=await store.getWithMetadata(KEY,{type:'json',consistency:'strong'});
  const dates=entry?entry.data.blockedDates:initialDates;
  if(!validDates(dates))return response({error:'El calendario necesita revisión.'},503);
  const snapshot={blockedDates:[...new Set(dates)].sort(),revision:entry?.etag??null};
  if(req.method==='GET'){const {workbook}=await readWorkbook(req);return response({blockedDates:[...new Set([...snapshot.blockedDates,...reservedDates(workbook)])].sort(),commercial:workbook.commercial});}
  const bodyText=await req.text();if(bodyText.length>70000)return response({error:'Solicitud demasiado grande.'},413);
  let body;try{body=JSON.parse(bodyText)}catch{return response({error:'Solicitud inválida.'},400)}
  if(body?.action==='login')return response(snapshot);
  if(body?.action!=='save'||!validDates(body.blockedDates)||!(body.revision===null||typeof body.revision==='string'))return response({error:'Fechas inválidas.'},400);
  if(body.revision!==snapshot.revision)return response({error:'El calendario cambió. Vuelve a cargarlo antes de guardar.'},409);
  const blockedDates=[...new Set(body.blockedDates)].sort();
  if(JSON.stringify(blockedDates)===JSON.stringify(snapshot.blockedDates))return response(snapshot);
  const result=await store.setJSON(KEY,{blockedDates},entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
  if(!result.modified)return response({error:'El calendario cambió. Vuelve a cargarlo antes de guardar.'},409);
  return response({blockedDates,revision:result.etag});
 }catch(err){console.error('Calendar operation failed',err?.name);return response({error:'No se pudo consultar o guardar el calendario. Intenta nuevamente.'},503)}
}
