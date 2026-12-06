import { authorized,reply,readWorkbook,validWorkbook,KEY } from '../lib/management.mjs';
export default async function handler(req){
 if(req.method!=='POST')return reply({error:'Método no permitido.'},405);
 if(!authorized(req))return reply({error:'Acceso no autorizado.'},401);
 try{
  const raw=await req.text();if(raw.length>3000000)return reply({error:'El documento supera el tamaño permitido.'},413);
  let body;try{body=JSON.parse(raw)}catch{return reply({error:'Solicitud inválida.'},400)}
  const {store,workbook,revision}=await readWorkbook(req);
  if(body?.action==='load')return reply({workbook,revision});
  if(body?.action!=='save'||!validWorkbook(body.workbook))return reply({error:'Revisa los datos: cantidades, montos, contacto y fechas. No puede haber dos reservas confirmadas el mismo día.'},400);
  if(body.revision!==revision)return reply({error:'Otra sesión guardó cambios. Descarga tu borrador si lo necesitas y recarga antes de continuar.'},409);
  if(JSON.stringify(workbook)===JSON.stringify(body.workbook))return reply({workbook,revision});
  const result=await store.setJSON(KEY,body.workbook,revision===null?{onlyIfNew:true}:{onlyIfMatch:revision});
  if(!result.modified)return reply({error:'Otra sesión guardó cambios. Recarga antes de continuar.'},409);
  return reply({workbook:body.workbook,revision:result.etag});
 }catch(e){console.error('Management workbook operation failed',e?.name);return reply({error:'No se pudo consultar o guardar la gestión. Intenta nuevamente.'},503)}
}
