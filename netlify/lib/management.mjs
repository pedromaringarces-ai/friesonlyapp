
import { getStore } from '@netlify/blobs';
import { createHash, timingSafeEqual } from 'node:crypto';
const LEGACY_DEFAULTS={"version":1,"commercial":{"menuPrices":{"fries":{"base":95000,"first":1500,"second":850},"nuggets":{"base":115000,"first":2000,"second":1350},"rings":{"base":97500,"first":1540,"second":875},"both":{"base":120000,"first":2100,"second":1450}},"production":{"fryers":3,"friesPerHour":20,"nuggetsPerHour":45,"ringsPerHour":40,"bufferPercent":15},"weekdayDiscount":0.1,"premiumPrices":{"BBQ":1000,"Salsa tártara":1500,"Salsa Big Mac":2000},"premiumThreshold":100,"shipping":{"preferred":5000,"standard":7500}},"inventory":[{"id":"gas","name":"Gas","unit":"kg","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"oil","name":"Aceite","unit":"L","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"fries","name":"Papas fritas","unit":"kg","basis":"cones","rate":null,"stock":null,"min":null,"cost":null},{"id":"nuggets","name":"Nuggets","unit":"kg","basis":"nuggets","rate":null,"stock":null,"min":null,"cost":null},{"id":"rings","name":"Aros de cebolla","unit":"kg","basis":"rings","rate":0.06,"stock":null,"min":null,"cost":null},{"id":"cones","name":"Conos","unit":"un.","basis":"cones","rate":1,"stock":null,"min":null,"cost":null},{"id":"paper","name":"Papel antigrasa","unit":"un.","basis":"cones","rate":null,"stock":null,"min":null,"cost":null},{"id":"ketchup","name":"Ketchup","unit":"L","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"mayo","name":"Mayonesa","unit":"L","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"mustard","name":"Mostaza","unit":"L","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"saucecontainers","name":"Envases salsas","unit":"un.","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"napkins","name":"Servilletas","unit":"un.","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"stickers","name":"Stickers","unit":"un.","basis":"cones","rate":null,"stock":null,"min":null,"cost":null},{"id":"shirts","name":"Poleras","unit":"un.","basis":"event","rate":0,"stock":null,"min":null,"cost":null},{"id":"gloves","name":"Guantes","unit":"un.","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"kraft","name":"Envases kraft","unit":"un.","basis":"event","rate":null,"stock":null,"min":null,"cost":null}],"reservations":[]};
export const DEFAULTS={...structuredClone(LEGACY_DEFAULTS),version:2,inventory:LEGACY_DEFAULTS.inventory.map(i=>({...i,unit:i.id==='gas'?'L':i.unit})),legacyGas:null,preparation:[],performance:[],movements:[]};
export const KEY='management-workbook-v1';
export function authorized(req){
 const hash=process.env.SANTO_FRITO_ADMIN_SHA256||'',h=req.headers.get('authorization')||'';
 return /^[a-f0-9]{64}$/i.test(hash)&&h.startsWith('Bearer ')&&h.length<=200&&timingSafeEqual(createHash('sha256').update(h.slice(7)).digest(),Buffer.from(hash,'hex'));
}
export function storeFor(req){return getStore({name:new URL(req.url).hostname==='santofritowebsite.netlify.app'?'santo-frito-calendar':'santo-frito-calendar-preview',consistency:'strong'})}
export function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, max-age=0','Netlify-CDN-Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
const num=(v,min,max,integer=false)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max&&(!integer||Number.isInteger(v));
const nullable=(v,min,max,integer=false)=>v===null||num(v,min,max,integer);
const str=(v,max)=>typeof v==='string'&&v.length<=max;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function dateOK(v){if(!str(v,10)||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v}
export function validCommercial(c){
 if(!exact(c,Object.keys(DEFAULTS.commercial))||!exact(c.menuPrices,['fries','nuggets','rings','both'])||!exact(c.production,Object.keys(DEFAULTS.commercial.production))||!exact(c.premiumPrices,Object.keys(DEFAULTS.commercial.premiumPrices))||!exact(c.shipping,['preferred','standard']))return false;
 return Object.values(c.menuPrices).every(x=>exact(x,['base','first','second'])&&Object.values(x).every(v=>num(v,0,10000000,true)))&&num(c.production.fryers,2,20,true)&&['friesPerHour','nuggetsPerHour','ringsPerHour'].every(k=>num(c.production[k],1,10000))&&num(c.production.bufferPercent,0,100)&&num(c.weekdayDiscount,0,1)&&num(c.premiumThreshold,30,200,true)&&Object.values(c.premiumPrices).every(v=>num(v,0,10000000,true))&&Object.values(c.shipping).every(v=>num(v,0,10000000,true));
}
function validLegacy(w){
 if(!exact(w,['version','commercial','inventory','reservations'])||w.version!==1||!validCommercial(w.commercial)||!Array.isArray(w.inventory)||w.inventory.length!==LEGACY_DEFAULTS.inventory.length||!Array.isArray(w.reservations)||w.reservations.length>2000)return false;
 if(!w.inventory.every((x,i)=>{const d=LEGACY_DEFAULTS.inventory[i];return exact(x,Object.keys(d))&&['id','name','unit','basis'].every(k=>x[k]===d[k])&&['rate','stock','min','cost'].every(k=>nullable(x[k],0,100000000))}))return false;
 const ids=new Set(),dates=new Set();
 return w.reservations.every(r=>{
  if(!exact(r,['id','name','phone','date','start','commune','address','notes','guests','mode','base','premium','total','paid','labor','transport','extra','actualCost','status','duration','discount'])||!str(r.id,64)||!r.id||ids.has(r.id)||!str(r.name,150)||!r.name.trim()||!str(r.phone,30)||!/^\+?\d{8,15}$/.test(r.phone.replace(/[\s().-]/g,''))||!dateOK(r.date)||!str(r.start,5)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.start)||!str(r.commune,80)||!r.commune.trim()||!str(r.address,300)||!r.address.trim()||!str(r.notes,3000)||!num(r.guests,30,200,true)||!['fries','nuggets','rings','both'].includes(r.mode)||!Array.isArray(r.base)||new Set(r.base).size!==r.base.length||!r.base.every(x=>['Ketchup','Mayonesa','Mostaza'].includes(x))||!exact(r.premium,Object.keys(DEFAULTS.commercial.premiumPrices))||!Object.values(r.premium).every(v=>num(v,0,999,true))||!['total','paid'].every(k=>num(r[k],0,100000000,true))||r.paid>r.total||!['labor','transport','extra','actualCost'].every(k=>nullable(r[k],0,100000000,true))||!['pending','confirmed','completed','cancelled'].includes(r.status)||!num(r.duration,1,100000,true)||!num(r.discount,0,100000000,true))return false;
  ids.add(r.id);if(['confirmed','completed'].includes(r.status)){if(dates.has(r.date))return false;dates.add(r.date)}
  return true;
 });
}
export function migrateWorkbook(w){
 if(w?.version===2)return w;
 if(!validLegacy(w))throw Error('Invalid legacy workbook');
 const next=structuredClone(w),gas=next.inventory.find(i=>i.id==='gas');
 const historical=Object.fromEntries(['stock','min','rate','cost'].map(k=>[k,gas[k]]));
 next.legacyGas=Object.values(historical).every(v=>v===null)?null:historical;
 for(const k of Object.keys(historical))gas[k]=null;
 gas.unit='L';next.version=2;next.preparation=[];next.performance=[];next.movements=[];return next;
}
export function validWorkbook(w){
 if(!exact(w,['version','commercial','inventory','reservations','legacyGas','preparation','performance','movements'])||w.version!==2||!Array.isArray(w.inventory)||!Array.isArray(w.reservations)||!Array.isArray(w.preparation)||!Array.isArray(w.performance)||!Array.isArray(w.movements))return false;
 if(!w.inventory.every(i=>i&&typeof i==='object')||!w.reservations.every(r=>r&&typeof r==='object'))return false;
 if(w.inventory.find(i=>i.id==='gas')?.unit!=='L')return false;
 const legacy={version:1,commercial:w.commercial,inventory:w.inventory.map(i=>({...i,unit:i.id==='gas'?'kg':i.unit})),reservations:w.reservations.map(r=>({...r,status:r.status==='prepared'?'confirmed':r.status==='rejected'?'cancelled':r.status}))};
 if(!validLegacy(legacy))return false;
 if(w.legacyGas!==null&&(!exact(w.legacyGas,['stock','min','rate','cost'])||!Object.values(w.legacyGas).every(v=>nullable(v,0,100000000))))return false;
 const events=new Set(w.reservations.map(r=>r.id)),items=new Set(w.inventory.map(i=>i.id)),unique=(arr,check)=>{const seen=new Set();return arr.every(x=>{if(!check(x))return false;const k=JSON.stringify([x.eventId,x.itemId]);if(seen.has(k))return false;seen.add(k);return true})};
 const pair=x=>events.has(x.eventId)&&items.has(x.itemId);
 if(w.preparation.length>32000||w.performance.length>32000||w.movements.length>20000)return false;
 if(!unique(w.preparation,x=>exact(x,['eventId','itemId','amount','prepared'])&&pair(x)&&nullable(x.amount,0,100000000)&&typeof x.prepared==='boolean'))return false;
 if(!unique(w.performance,x=>exact(x,['eventId','itemId','used','output','remaining'])&&pair(x)&&['used','output','remaining'].every(k=>nullable(x[k],0,100000000))))return false;
 const ids=new Set();
 return w.movements.every(m=>{if(!exact(m,['id','eventId','date','type','category','concept','amount','state','employee'])||!str(m.id,64)||!m.id||ids.has(m.id)||!(m.eventId===null||events.has(m.eventId))||!dateOK(m.date)||!['income','expense'].includes(m.type)||!str(m.category,100)||!m.category.trim()||!str(m.concept,300)||!num(m.amount,1,100000000,true)||!['paid','pending'].includes(m.state)||!str(m.employee,150))return false;ids.add(m.id);return true});
}
export async function readWorkbook(req){
 const store=storeFor(req),entry=await store.getWithMetadata(KEY,{type:'json',consistency:'strong'});
 const workbook=entry?migrateWorkbook(entry.data):structuredClone(DEFAULTS);
 if(!validWorkbook(workbook))throw Error('Invalid workbook');
 return {store,workbook,revision:entry?.etag??null};
}
export function reservedDates(w){return w.reservations.filter(r=>['confirmed','prepared','completed'].includes(r.status)).map(r=>r.date)}

