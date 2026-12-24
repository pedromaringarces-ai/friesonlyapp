import {readWorkbook} from '../lib/management.mjs';
import {mailConfigured,processMail} from '../lib/mail.mjs';
export default async function handler(){
 if(!mailConfigured())return new Response('Email not configured');
 try{const {store,workbook}=await readWorkbook(new Request('https://santofritowebsite.netlify.app/'));await processMail(store,workbook);return new Response('OK')}catch(e){console.error('Scheduled email job failed',e?.name);return new Response('Delivery requires review',{status:503})}
}
export const config={schedule:'0 * * * *'};
