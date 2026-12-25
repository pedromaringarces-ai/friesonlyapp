import {KEY,validWorkbook} from './management.mjs';
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const kinds=[/papas?\s+fritas?/,/nuggets?/,/aros?\s+de\s+cebolla/,/aceite/];
export function referenceCandidates(w){
 if(w.archivedMovements.length)return [];
 const candidates=w.movements.filter(m=>m.state==='pending'&&m.type==='expense'&&m.eventId===null&&!m.employee&&m.date<='2026-12-24'&&!/^(PAY-|WEBPAY-)/.test(m.id)&&!w.purchases.some(p=>p.movementId===m.id)&&kinds.some(k=>k.test(normalize(m.concept))));
 if(candidates.length!==4||candidates.reduce((n,m)=>n+m.amount,0)!==84670||!kinds.every(k=>candidates.filter(m=>k.test(normalize(m.concept))).length===1))return [];
 return candidates;
}
export async function archiveReferenceExpenses(store,workbook,revision){
 if(workbook.archivedMovements.length)return {workbook,revision,archiveStatus:'archived'};
 const records=referenceCandidates(workbook);
 if(!records.length)return {workbook,revision,archiveStatus:workbook.movements.some(m=>m.state==='pending')?'review':'clear'};
 // Never archive a movement with a payment or purchase proof; those require human verification.
 for(const r of records)if(await store.get('movement-proof-'+r.id,{type:'json'}))return {workbook,revision,archiveStatus:'review'};
 const ids=new Set(records.map(x=>x.id)),next=structuredClone(workbook);
 next.movements=next.movements.filter(x=>!ids.has(x.id));next.archivedMovements=structuredClone(records);
 if(!validWorkbook(next))throw Error('No se pudo validar el archivo de gastos de referencia.');
 const backupKey='reference-expenses-backup-2026-12-24-v1';
 const backup=await store.get(backupKey,{type:'json'});
 if(backup&&JSON.stringify(backup.records)!==JSON.stringify(records))return {workbook,revision,archiveStatus:'review'};
 if(!backup){const result=await store.setJSON(backupKey,{records,revision,archivedAt:new Date().toISOString()},{onlyIfNew:true});if(!result.modified)return {workbook,revision,archiveStatus:'review'}}
 const result=await store.setJSON(KEY,next,revision===null?{onlyIfNew:true}:{onlyIfMatch:revision});
 if(!result.modified)return {workbook,revision,archiveStatus:'review'};
 return {workbook:next,revision:result.etag,archiveStatus:'archived'};
}
