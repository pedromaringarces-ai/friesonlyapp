
import { getStore } from '@netlify/blobs';
import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
const LEGACY_DEFAULTS={"version":1,"commercial":{"menuPrices":{"fries":{"base":95000,"first":1500,"second":850},"nuggets":{"base":115000,"first":2000,"second":1350},"rings":{"base":97500,"first":1540,"second":875},"both":{"base":120000,"first":2100,"second":1450}},"production":{"fryers":3,"friesPerHour":20,"nuggetsPerHour":45,"ringsPerHour":40,"bufferPercent":15},"weekdayDiscount":0.1,"premiumPrices":{"BBQ":1000,"Salsa tártara":1500,"Salsa Big Mac":2000},"premiumThreshold":100,"shipping":{"preferred":5000,"standard":7500}},"inventory":[{"id":"gas","name":"Gas","unit":"kg","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"oil","name":"Aceite","unit":"L","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"fries","name":"Papas fritas","unit":"kg","basis":"cones","rate":null,"stock":null,"min":null,"cost":null},{"id":"nuggets","name":"Nuggets","unit":"kg","basis":"nuggets","rate":null,"stock":null,"min":null,"cost":null},{"id":"rings","name":"Aros de cebolla","unit":"kg","basis":"rings","rate":0.06,"stock":null,"min":null,"cost":null},{"id":"cones","name":"Conos","unit":"un.","basis":"cones","rate":1,"stock":null,"min":null,"cost":null},{"id":"paper","name":"Papel antigrasa","unit":"un.","basis":"cones","rate":null,"stock":null,"min":null,"cost":null},{"id":"ketchup","name":"Ketchup","unit":"L","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"mayo","name":"Mayonesa","unit":"L","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"mustard","name":"Mostaza","unit":"L","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"saucecontainers","name":"Envases salsas","unit":"un.","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"napkins","name":"Servilletas","unit":"un.","basis":"guests","rate":null,"stock":null,"min":null,"cost":null},{"id":"stickers","name":"Stickers","unit":"un.","basis":"cones","rate":null,"stock":null,"min":null,"cost":null},{"id":"shirts","name":"Poleras","unit":"un.","basis":"event","rate":0,"stock":null,"min":null,"cost":null},{"id":"gloves","name":"Guantes","unit":"un.","basis":"event","rate":null,"stock":null,"min":null,"cost":null},{"id":"kraft","name":"Envases kraft","unit":"un.","basis":"event","rate":null,"stock":null,"min":null,"cost":null}],"reservations":[]};
const V2_DEFAULTS={...structuredClone(LEGACY_DEFAULTS),version:2,inventory:LEGACY_DEFAULTS.inventory.map(i=>({...i,unit:i.id==='gas'?'L':i.unit})),legacyGas:null,preparation:[],performance:[],movements:[]};
export const DEFAULTS={...structuredClone(V2_DEFAULTS),version:3,stockHistory:[],lots:[],suppliers:[],tasks:[],employees:[],assignments:[],rejectedQuotes:[],purchases:[],archivedMovements:[],savings:[],financeGoals:{savings:null,expense:null},removedMovements:[],activity:[]};
DEFAULTS.commercial.premiumPrices['Salsa cheddar']=3500;
DEFAULTS.commercial.premiumThreshold=80;
const premiumKeys=Object.keys(DEFAULTS.commercial.premiumPrices);
const compatiblePremium=o=>exact(o,premiumKeys)||exact(o,premiumKeys.filter(k=>k!=='Salsa cheddar'));
export const emailOK=v=>typeof v==='string'&&v.length<=254&&/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(v);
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
 if(!exact(c,Object.keys(DEFAULTS.commercial))||!exact(c.menuPrices,['fries','nuggets','rings','both'])||!exact(c.production,Object.keys(DEFAULTS.commercial.production))||!compatiblePremium(c.premiumPrices)||!exact(c.shipping,['preferred','standard']))return false;
 return Object.values(c.menuPrices).every(x=>exact(x,['base','first','second'])&&Object.values(x).every(v=>num(v,0,10000000,true)))&&num(c.production.fryers,2,20,true)&&['friesPerHour','nuggetsPerHour','ringsPerHour'].every(k=>num(c.production[k],1,10000))&&num(c.production.bufferPercent,0,100)&&num(c.weekdayDiscount,0,1)&&num(c.premiumThreshold,30,200,true)&&Object.values(c.premiumPrices).every(v=>num(v,0,10000000,true))&&Object.values(c.shipping).every(v=>num(v,0,10000000,true));
}
function validLegacy(w){
 if(!exact(w,['version','commercial','inventory','reservations'])||w.version!==1||!validCommercial(w.commercial)||!Array.isArray(w.inventory)||w.inventory.length<LEGACY_DEFAULTS.inventory.length||w.inventory.length>200||!Array.isArray(w.reservations)||w.reservations.length>2000)return false;
 const itemIDs=new Set();if(!w.inventory.every((x,i)=>{if(!x||typeof x!=='object'||Array.isArray(x))return false;const d=LEGACY_DEFAULTS.inventory[i],keys=['id','name','unit','basis','rate','stock','min','cost'];if(!keys.every(k=>Object.hasOwn(x,k))||!Object.keys(x).every(k=>keys.includes(k)||['archived','group','supplierId'].includes(k)))return false;
 if(!str(x.id,64)||!/^[A-Za-z0-9-]+$/.test(x.id)||itemIDs.has(x.id)||!str(x.name,150)||!x.name.trim()||!['kg','L','un.'].includes(x.unit)||!['event','cones','guests','nuggets','rings'].includes(x.basis)||!['rate','stock','min','cost'].every(k=>nullable(x[k],0,100000000))||(Object.hasOwn(x,'archived')&&typeof x.archived!=='boolean')||(Object.hasOwn(x,'group')&&!['Alimentos','Aceite y gas','Envases','Salsas','Implementos'].includes(x.group))||(Object.hasOwn(x,'supplierId')&&!str(x.supplierId,64)))return false;
 if(d&&!['id','name','unit','basis'].every(k=>x[k]===d[k]))return false;itemIDs.add(x.id);return true;}))return false;
 const ids=new Set(),dates=new Set();
 return w.reservations.every(r=>{
  if(!exact(r,['id','name','phone','date','start','commune','address','notes','guests','mode','base','premium','total','paid','labor','transport','extra','actualCost','status','duration','discount'])||!str(r.id,64)||!r.id||ids.has(r.id)||!str(r.name,150)||!r.name.trim()||!str(r.phone,30)||!/^\+?\d{8,15}$/.test(r.phone.replace(/[\s().-]/g,''))||!dateOK(r.date)||!str(r.start,5)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.start)||!str(r.commune,80)||!r.commune.trim()||!str(r.address,300)||!r.address.trim()||!str(r.notes,3000)||!num(r.guests,30,200,true)||!['fries','nuggets','rings','both'].includes(r.mode)||!Array.isArray(r.base)||new Set(r.base).size!==r.base.length||!r.base.every(x=>['Ketchup','Mayonesa','Mostaza'].includes(x))||!compatiblePremium(r.premium)||!Object.values(r.premium).every(v=>num(v,0,999,true))||!['total','paid'].every(k=>num(r[k],0,100000000,true))||r.paid>r.total||!['labor','transport','extra','actualCost'].every(k=>nullable(r[k],0,100000000,true))||!['pending','confirmed','completed','cancelled'].includes(r.status)||!num(r.duration,1,100000,true)||!num(r.discount,0,100000000,true))return false;
  ids.add(r.id);if(['confirmed','completed'].includes(r.status)){if(dates.has(r.date))return false;dates.add(r.date)}
  return true;
 });
}
function migrateV2(w){
 if(w?.version===2)return w;
 if(!validLegacy(w))throw Error('Invalid legacy workbook');
 const next=structuredClone(w),gas=next.inventory.find(i=>i.id==='gas');
 const historical=Object.fromEntries(['stock','min','rate','cost'].map(k=>[k,gas[k]]));
 next.legacyGas=Object.values(historical).every(v=>v===null)?null:historical;
 for(const k of Object.keys(historical))gas[k]=null;
 gas.unit='L';next.version=2;next.preparation=[];next.performance=[];next.movements=[];return next;
}
function validV2(w){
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
export function migrateWorkbook(w){
 let next;
 if(w?.version===3)next={...w,purchases:w.purchases??[],archivedMovements:w.archivedMovements??[],savings:w.savings??[],financeGoals:w.financeGoals??{savings:null,expense:null},removedMovements:w.removedMovements??[],activity:w.activity??[]};
 else {const v=migrateV2(w);next={...v,version:3,reservations:v.reservations.map(r=>({...r,email:'',quoteId:null,receivedAt:null,marketing:false,verified:false})),stockHistory:[],lots:[],suppliers:[],tasks:[],employees:[],assignments:[],rejectedQuotes:[],purchases:[],archivedMovements:[],savings:[],financeGoals:{savings:null,expense:null},removedMovements:[],activity:[]};}
 if(!Object.hasOwn(next.commercial.premiumPrices,'Salsa cheddar')){
  next.commercial={...next.commercial,weekdayDiscount:0.1,premiumThreshold:80,premiumPrices:{...next.commercial.premiumPrices,'Salsa cheddar':3500}};
 }
 next.reservations=next.reservations.map(r=>({...r,premium:{...r.premium,'Salsa cheddar':r.premium['Salsa cheddar']??0}}));
 return next;
}
export function validWorkbook(w){
 if(!exact(w,Object.keys(DEFAULTS))||w.version!==3||!Array.isArray(w.reservations)||!exact(w.commercial?.premiumPrices,premiumKeys))return false;
 if(!Array.isArray(w.removedMovements)||w.removedMovements.length>20000||!Array.isArray(w.activity)||w.activity.length>200||!w.activity.every(x=>exact(x,['at','summary'])&&str(x.at,40)&&Number.isFinite(Date.parse(x.at))&&str(x.summary,500)))return false;
 if(!exact(w.financeGoals,['savings','expense'])||!Object.values(w.financeGoals).every(v=>nullable(v,1,1000000000,true)))return false;
 const extras=['stockHistory','lots','suppliers','tasks','employees','assignments','rejectedQuotes','purchases','archivedMovements','savings'];
 if(!extras.every(k=>Array.isArray(w[k])&&w[k].length<=20000))return false;
 const legacy=Object.fromEntries(Object.keys(V2_DEFAULTS).map(k=>[k,w[k]]));legacy.version=2;
 if(!w.reservations.every(r=>r&&exact(r,['id','name','phone','date','start','commune','address','notes','guests','mode','base','premium','total','paid','labor','transport','extra','actualCost','status','duration','discount','email','quoteId','receivedAt','marketing','verified'])&&typeof r.name==='string'&&typeof r.start==='string'&&(r.email===''||emailOK(r.email))&&(r.quoteId===null||uuidOK(r.quoteId))&&(r.receivedAt===null||str(r.receivedAt,40)&&Number.isFinite(Date.parse(r.receivedAt)))&&typeof r.marketing==='boolean'&&typeof r.verified==='boolean'&&(!r.verified||r.paid>=Math.ceil(r.total/2))))return false;
 const quoteIds=w.reservations.filter(r=>r.quoteId).map(r=>r.quoteId);if(new Set(quoteIds).size!==quoteIds.length)return false;
 // Empty name/hour are permitted only for web quotes with contact email. The legacy validator receives substitutes solely for validation; no fictional values are stored.
 if(w.reservations.some(r=>(!r.name.trim()||!r.start)&&!(r.quoteId&&emailOK(r.email)&&r.verified)))return false;
 legacy.reservations=w.reservations.map(({email,quoteId,receivedAt,marketing,verified,...r})=>({...r,name:!r.name.trim()&&quoteId?email.slice(0,150):r.name,start:!r.start&&quoteId?'00:00':r.start,phone:!r.phone&&emailOK(email)?'00000000':r.phone}));
 if(w.archivedMovements.some(m=>!m||m.state!=='pending'||m.eventId!==null||m.type!=='expense'||m.employee||w.purchases.some(p=>p.movementId===m.id)))return false;
 if(!w.removedMovements.every(x=>exact(x,['movement','removedAt'])&&str(x.removedAt,40)&&Number.isFinite(Date.parse(x.removedAt))&&x.movement?.state==='pending'&&!/^(PAY-|WEBPAY-)/.test(x.movement.id)&&!w.purchases.some(p=>p.movementId===x.movement.id)))return false;
 legacy.movements=[...w.movements,...w.archivedMovements,...w.removedMovements.map(x=>x.movement)];
 if(!validV2(legacy))return false;
 const items=new Set(w.inventory.map(i=>i.id)),events=new Set(w.reservations.map(r=>r.id));
 if(!w.inventory.every(i=>!i.supplierId||w.suppliers.some(s=>s.id===i.supplierId)))return false;
 const unique=(arr,fn)=>{const seen=new Set();return arr.every(x=>{if(!x||!str(x.id,64)||!x.id||seen.has(x.id)||!fn(x))return false;seen.add(x.id);return true})};
 let saved=0;
 if(!unique(w.savings,x=>exact(x,['id','date','kind','amount'])&&dateOK(x.date)&&['deposit','withdraw'].includes(x.kind)&&num(x.amount,1,100000000,true)&&(saved+=(x.kind==='deposit'?x.amount:-x.amount))>=0))return false;
 return unique(w.stockHistory,x=>exact(x,['id','itemId','at','previous','next','reason'])&&items.has(x.itemId)&&str(x.at,40)&&Number.isFinite(Date.parse(x.at))&&nullable(x.previous,0,100000000)&&nullable(x.next,0,100000000)&&str(x.reason,300))&&
 unique(w.suppliers,x=>(exact(x,['id','name','contact','notes'])||exact(x,['id','name','contact','notes','favorite'])&&typeof x.favorite==='boolean')&&str(x.name,150)&&!!x.name.trim()&&str(x.contact,200)&&str(x.notes,1000))&&
 unique(w.lots,x=>exact(x,['id','itemId','quantity','expiry','supplierId','notes'])&&items.has(x.itemId)&&num(x.quantity,0,100000000)&&dateOK(x.expiry)&&(x.supplierId===''||w.suppliers.some(s=>s.id===x.supplierId))&&str(x.notes,300))&&
 unique(w.tasks,x=>exact(x,['id','eventId','label','done'])&&events.has(x.eventId)&&str(x.label,150)&&!!x.label.trim()&&typeof x.done==='boolean')&&
 unique(w.employees,x=>exact(x,['id','name','contact','role'])&&str(x.name,150)&&!!x.name.trim()&&str(x.contact,200)&&str(x.role,100))&&
 unique(w.assignments,x=>exact(x,['id','eventId','employeeId','arrival','role','hours','pay','state','date'])&&events.has(x.eventId)&&w.employees.some(e=>e.id===x.employeeId)&&str(x.arrival,5)&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x.arrival)&&str(x.role,100)&&num(x.hours,0,100)&&num(x.pay,0,100000000,true)&&['pending','paid'].includes(x.state)&&dateOK(x.date))&&
 unique(w.purchases,x=>{
 if(!exact(x,['id','itemId','supplierId','quantity','unitCost','date','received','movementId','reference'])||!items.has(x.itemId)||!(x.supplierId===''||w.suppliers.some(s=>s.id===x.supplierId))||!num(x.quantity,0.001,100000000)||!num(x.unitCost,0.001,100000000)||!dateOK(x.date)||typeof x.received!=='boolean'||!str(x.reference,300)||!str(x.movementId,64))return false;
 const m=w.movements.find(m=>m.id===x.movementId);return !!m&&m.type==='expense'&&m.amount===Math.round(x.quantity*x.unitCost);
 })&&new Set(w.purchases.map(p=>p.movementId)).size===w.purchases.length&&
 w.rejectedQuotes.every(uuidOK)&&new Set(w.rejectedQuotes).size===w.rejectedQuotes.length&&!w.rejectedQuotes.some(id=>quoteIds.includes(id));
}
export const uuidOK=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export function localDay(date=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)}
export function addDays(d,n){const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)}
export function productNeeds(r){return {guests:r.guests,cones:r.mode==='fries'?Math.ceil(r.guests*1.5):r.guests,nuggets:['nuggets','both'].includes(r.mode)?r.guests:0,rings:['rings','both'].includes(r.mode)?r.guests:0,event:1}}
export function needed(i,r){const p=productNeeds(r);return (['Ketchup','Mayonesa','Mostaza'].includes(i.name)&&!r.base.includes(i.name))||p[i.basis]===0?0:i.rate===null?null:i.rate*p[i.basis]}
export const taskLabels=['Confirmar dirección y acceso','Revisar compra de insumos','Revisar equipos y gas','Coordinar personal','Preparar y cargar materiales','Confirmar traslado y horario'];
export async function readWorkbook(req){
 const store=storeFor(req),entry=await store.getWithMetadata(KEY,{type:'json',consistency:'strong'});
 const workbook=entry?migrateWorkbook(entry.data):structuredClone(DEFAULTS);
 if(!validWorkbook(workbook))throw Error('Invalid workbook');
 return {store,workbook,revision:entry?.etag??null};
}
export function reservedDates(w){return w.reservations.filter(r=>['confirmed','prepared','completed'].includes(r.status)).map(r=>r.date)}


// Prepare newly confirmed manual/WhatsApp reservations exactly once; keep existing adjustments.
export function prepareConfirmed(w){
 for(const r of w.reservations.filter(r=>r.verified&&['confirmed','prepared'].includes(r.status))){
  if(!w.tasks.some(t=>t.eventId===r.id)){
   for(const label of taskLabels)w.tasks.push({id:randomUUID(),eventId:r.id,label,done:false});
  }
  for(const i of w.inventory.filter(i=>!i.archived)){
   if(!w.preparation.some(p=>p.eventId===r.id&&p.itemId===i.id))w.preparation.push({eventId:r.id,itemId:i.id,amount:null,prepared:false});
  }
 }
}
export function validMovementChanges(previous,next){
 const oldRemoved=new Map(previous.removedMovements.map(x=>[x.movement.id,x])),nextRemoved=new Map(next.removedMovements.map(x=>[x.movement.id,x]));
 const oldActive=new Map(previous.movements.map(m=>[m.id,m])),nextActive=new Map(next.movements.map(m=>[m.id,m]));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 for(const [id,x] of nextRemoved){
  if(oldRemoved.has(id)){if(!same(x,oldRemoved.get(id)))return false;}
  else if(!same(x.movement,oldActive.get(id))||x.movement.state!=='pending'||previous.purchases.some(p=>p.movementId===id)||/^(PAY-|WEBPAY-)/.test(id))return false;
 }
 for(const [id,x] of oldRemoved)if(!nextRemoved.has(id)&&!same(nextActive.get(id),x.movement))return false;
 for(const [id,m] of oldActive)if(!nextActive.has(id)&&!nextRemoved.has(id))return false;
 return true;
}
export function recordActivity(previous,next){
 const labels={reservations:'Pedidos',movements:'Movimientos',removedMovements:'Papelera',inventory:'Inventario',stockHistory:'Stock',tasks:'Checklist',preparation:'Preparación',performance:'Consumo',assignments:'Personal',employees:'Empleados',commercial:'Configuración',suppliers:'Proveedores',lots:'Lotes',purchases:'Compras',savings:'Ahorros',financeGoals:'Metas',rejectedQuotes:'Cotizaciones'};
 const changed=Object.keys(labels).filter(k=>JSON.stringify(previous[k])!==JSON.stringify(next[k]));
 next.activity=previous.activity.slice(-199);
 if(changed.length)next.activity.push({at:new Date().toISOString(),summary:changed.map(k=>labels[k]).join(' · ')});
}
