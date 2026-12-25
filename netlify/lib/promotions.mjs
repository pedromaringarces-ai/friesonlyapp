import { createHash,randomInt } from 'node:crypto';
export const PRIZES=['shipping','discount10','discount5','sauce'];
export const PRIZE_LABELS={shipping:'Traslado gratis',discount10:'10% de descuento',discount5:'5% de descuento',sauce:'Salsa especial gratis a elección'};
export function applyBenefit(q,choice='standard',wheelSauce=''){
 const rate=q.pricePlan,quantities={...q.sourcePremium};
 const isWheel=choice==='wheel';
 if(isWheel&&!PRIZES.includes(q.wheelPrize))throw Error('Primero gira la ruleta.');
 const eligible=q.guests>rate.threshold,day=new Date(q.date+'T12:00:00Z').getUTCDay();
 let freeSauce='',percent=0,shipping=rate.shipping;
 if(isWheel){
  if(q.wheelPrize==='sauce'){if(!Object.hasOwn(rate.premiumPrices,wheelSauce))throw Error('Elige tu salsa especial gratis.');freeSauce=wheelSauce;}
  if(q.wheelPrize==='discount10')percent=.1;
  if(q.wheelPrize==='discount5')percent=.05;
  if(q.wheelPrize==='shipping')shipping=0;
 }else{
  if(eligible){if(!Object.hasOwn(rate.premiumPrices,q.standardSauce))throw Error('Elige la salsa especial que recibirás gratis.');freeSauce=q.standardSauce;}
  if(day>=1&&day<=4)percent=rate.weekdayDiscount;
 }
 if(freeSauce){if(quantities[freeSauce]>=999)throw Error('Cantidad de salsa fuera del rango.');quantities[freeSauce]++;}
 const extra=Object.entries(q.sourcePremium).reduce((sum,[k,v])=>sum+v*rate.premiumPrices[k],0);
 const discount=Math.round((q.food+extra)*percent);
 const total=q.food+extra-discount+shipping;
 if(total<0||total>100000000)throw Error('Total fuera del rango.');
 const promotionText=isWheel?'Ruleta · '+PRIZE_LABELS[q.wheelPrize]+(freeSauce?' ('+freeSauce+')':''):[percent?Math.round(percent*100)+'% de descuento de lunes a jueves':'',freeSauce?'Salsa especial gratis: '+freeSauce:''].filter(Boolean).join(' · ');
 return {...q,benefitMode:choice,freeSauce,promotionText,premium:quantities,extra,discount,shipping,total};
}
export function wheelKey(q){return 'wheel-event-'+createHash('sha256').update(q.email.trim().toLowerCase()+'|'+q.date).digest('hex');}
export async function drawPrize(store,q){
 const key=wheelKey(q);let record=await store.get(key,{type:'json',consistency:'strong'});
 if(!record){const candidate={prize:PRIZES[randomInt(PRIZES.length)],createdAt:new Date().toISOString()};const result=await store.setJSON(key,candidate,{onlyIfNew:true});record=result.modified?candidate:await store.get(key,{type:'json',consistency:'strong'});}
 if(!record||!PRIZES.includes(record.prize))throw Error('No pudimos confirmar el giro. Reintenta.');
 return record.prize;
}
export function publicQuote(q){
 return {id:q.id,total:q.total,discount:q.discount,shipping:q.shipping,extra:q.extra,premium:q.premium,freeSauce:q.freeSauce||'',promotionText:q.promotionText||'',wheelPrize:q.wheelPrize||'',benefitMode:q.benefitMode||'standard',eligible:q.mode!=='fries'&&q.promoVersion===2,standardEligible:q.promoVersion===2&&(q.guests>q.pricePlan.threshold||([1,2,3,4].includes(new Date(q.date+'T12:00:00Z').getUTCDay())&&q.pricePlan.weekdayDiscount>0)),wheelResolved:!!q.wheelResolved};
}
