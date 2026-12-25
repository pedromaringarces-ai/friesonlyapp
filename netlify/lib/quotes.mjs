import {storeFor,uuidOK,emailOK,dateOK,localDay,productNeeds,needed,taskLabels} from './management.mjs';
import {applyBenefit} from './promotions.mjs';
const preferred=['Lo Barnechea','Las Condes','Vitacura','Providencia','Colina'];
const bases=['Ketchup','Mayonesa','Mostaza'];
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const optional=(v,max)=>v===undefined||typeof v==='string'&&v.length<=max;
const optionalTime=v=>v===undefined||v===''||typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
export function canonicalQuote(b,c){
 if(!b||b.promoVersion!==2||!uuidOK(b.id)||!optional(b.name,150)||!emailOK(b.email)||!dateOK(b.date)||b.date<localDay()||!optionalTime(b.start)||!clean(b.commune,80)||!clean(b.address,300)||!optional(b.notes,2600)||!Number.isInteger(b.guests)||b.guests<30||b.guests>200||!Object.hasOwn(c.menuPrices,b.mode)||!Array.isArray(b.base)||!b.base.every(v=>bases.includes(v))||new Set(b.base).size!==b.base.length||!b.premium||!Object.keys(c.premiumPrices).every(k=>Number.isInteger(b.premium[k])&&b.premium[k]>=0&&b.premium[k]<=998)||typeof b.standardSauce!=='string')throw Error('Revisa los datos y actualiza la cotización.');
 const sourcePremium=Object.fromEntries(Object.keys(c.premiumPrices).map(k=>[k,b.premium[k]])),s=c.menuPrices[b.mode],food=s.base+(Math.min(b.guests,80)-30)*s.first+Math.max(0,b.guests-80)*s.second,p=c.production,x=productNeeds(b);
 const duration=Math.ceil(Math.max(x.cones*60/((b.mode==='fries'?p.fryers:p.fryers-1)*p.friesPerHour),x.nuggets*60/p.nuggetsPerHour+x.rings*60/p.ringsPerHour)*(100+p.bufferPercent)/100-1e-9);
 if(duration>100000)throw Error('Duración fuera del rango.');
 const standardSauce=b.guests>c.premiumThreshold?b.standardSauce:'';
 const pricePlan={threshold:c.premiumThreshold,weekdayDiscount:c.weekdayDiscount,premiumPrices:{...c.premiumPrices},shipping:preferred.includes(b.commune)?c.shipping.preferred:c.shipping.standard};
 return applyBenefit({id:b.id,promoVersion:2,name:(b.name||'').trim(),email:b.email.trim(),date:b.date,start:b.start||'',commune:b.commune.trim(),address:b.address.trim(),notes:(b.notes||'').trim(),guests:b.guests,mode:b.mode,base:b.base,sourcePremium,standardSauce,pricePlan,marketing:b.marketing===true,food,duration,wheelPrize:'',wheelResolved:false,createdAt:new Date().toISOString()});
}
export async function listQuotes(store){
 const records=[];for await(const page of store.list({prefix:'quote-',paginate:true})){for(const batch of Array.from({length:Math.ceil(page.blobs.length/20)},(_,i)=>page.blobs.slice(i*20,i*20+20))){const data=await Promise.all(batch.map(x=>store.get(x.key,{type:'json'})));records.push(...data.filter(Boolean))}}
 return records.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}
export function importQuote(w,q,total,paid,blocked=[],coordination={}){
 if(!q||!Number.isInteger(total)||total<1||total>100000000||!Number.isInteger(paid)||paid<Math.ceil(total/2)||paid>total)throw Error('El abono verificado debe ser de al menos el 50% del total acordado.');
 if(w.reservations.some(r=>r.quoteId===q.id))throw Error('Esta cotización ya se convirtió en pedido.');
 if(w.rejectedQuotes.includes(q.id))throw Error('La cotización está rechazada.');
 if(q.date<localDay()||blocked.includes(q.date)||w.reservations.some(r=>r.date===q.date&&['confirmed','prepared','completed'].includes(r.status)))throw Error('La fecha ya no está disponible.');
 const name=coordination.name??q.name??'',start=coordination.start??q.start??'';if(!optional(name,150)||!optionalTime(start))throw Error('Revisa el nombre y la hora coordinada.');
 const r={id:'SF-'+q.id,name:name.trim(),email:q.email,phone:'',quoteId:q.id,receivedAt:q.createdAt,marketing:q.marketing,verified:true,date:q.date,start,commune:q.commune,address:q.address,notes:[q.notes,q.promotionText?'Promoción: '+q.promotionText:''].filter(Boolean).join(' · ').slice(0,3000),guests:q.guests,mode:q.mode,base:q.base,premium:{...q.premium,'Salsa cheddar':q.premium['Salsa cheddar']??0},total,paid,labor:null,transport:null,extra:null,actualCost:null,status:'confirmed',duration:q.duration,discount:q.discount};
 w.reservations.push(r);
 w.movements.push({id:'WEBPAY-'+q.id,eventId:r.id,date:localDay(),type:'income',category:'Anticipo',concept:'Abono web verificado',amount:paid,state:'paid',employee:''});
 for(const i of w.inventory)w.preparation.push({eventId:r.id,itemId:i.id,amount:needed(i,r),prepared:false});
 for(let i=0;i<taskLabels.length;i++)w.tasks.push({id:r.id+'-'+i,eventId:r.id,label:taskLabels[i],done:false});
 return r;
}
