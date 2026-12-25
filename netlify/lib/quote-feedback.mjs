const MODES=['fries','nuggets','rings','both'];
const REASONS=['not_interested','price','browsing','other'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function normalizeFeedback(payload){
 if(!payload||typeof payload.id!=='string'||!UUID.test(payload.id)||!MODES.includes(payload.mode)||!Number.isInteger(payload.guests)||payload.guests<30||payload.guests>200||!Number.isInteger(payload.referencePrice)||payload.referencePrice<0||payload.referencePrice>10000000000||!REASONS.includes(payload.reason)||typeof payload.comment!=='string'||payload.comment.length>1000)throw Error('Solicitud inválida.');
 const comment=payload.comment.trim();if(payload.reason==='other'&&!comment)throw Error('Escribe tu motivo.');
 return {id:payload.id,mode:payload.mode,guests:payload.guests,referencePrice:payload.referencePrice,reason:payload.reason,comment:payload.reason==='other'?comment:''};
}
export function canonicalPrice(commercial,mode,guests){const s=commercial.menuPrices[mode];return s.base+(Math.min(guests,80)-30)*s.first+Math.max(0,guests-80)*s.second}
export async function saveFeedback(store,payload,commercial){
 const normalized=normalizeFeedback(payload),key='abandonment-feedback-'+normalized.id;
 const old=await store.get(key,{type:'json'});
 if(old){const fields=Object.fromEntries(Object.keys(normalized).map(k=>[k,old[k]]));if(JSON.stringify(fields)!==JSON.stringify(normalized))throw Error('Conflicto de referencia.');return old}
 const item={...normalized,configuredPrice:canonicalPrice(commercial,normalized.mode,normalized.guests),createdAt:new Date().toISOString()};
 const result=await store.setJSON(key,item,{onlyIfNew:true});
 if(!result.modified){
 const existing=await store.get(key,{type:'json'});if(!existing||Object.keys(normalized).some(k=>existing[k]!==normalized[k]))throw Error('Conflicto de referencia.');return existing}
 return item;
}
export async function listFeedback(store){
 const list=[];for await(const page of store.list({prefix:'abandonment-feedback-',paginate:true})){
  for(let i=0;i<page.blobs.length;i+=25){const results=await Promise.all(page.blobs.slice(i,i+25).map(b=>store.get(b.key,{type:'json'})));list.push(...results.filter(x=>x&&typeof x.createdAt==='string'))}
 }
 return list.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}
