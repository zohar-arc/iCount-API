/**
 * iCount -> Google Sheets (read import + approved deal issuance).
 * Install as a private bound Apps Script project. No credential in this file.
 * Source contracts: https://apiv3.icount.co.il/
 */
const VERSION = '0.2.0';
const BASE = 'https://api.icount.co.il/api/v3.php/';
const SANDBOX = 'https://sandbox.icount.co.il/api/v3.php/';
const CAPACITY = 1000;
const READ = new Set(['doc/types','doc/search','doc/info','expense/search','client/get_list','supplier/get_list','inventory/get_items']);
const TAB = {docs:'מסמכי iCount',expenses:'הוצאות iCount',clients:'לקוחות',suppliers:'ספקים',products:'מוצרים ושירותים',log:'יומן סנכרון',settings:'הגדרות',requests:'דרישות תשלום',receipts:'תקבולים',alloc:'שיוך תקבולים',operatingExpenses:'הוצאות',payments:'תשלומים'};
function onOpen() {
  SpreadsheetApp.getUi().createMenu('ניהול כספים')
    .addItem('הגדרת חיבור iCount','openConnectionDialog')
    .addItem('בדיקת חיבור (ללא כתיבה ב־iCount)','testConnection')
    .addItem('הפקת חשבון עסקה מדרישה מאושרת','issueSelectedDeal')
    .addSeparator().addItem('סנכרון מסמכים והוצאות לפי תאריכים','syncPeriod')
    .addItem('סנכרון לקוחות וספקים','syncContacts')
    .addItem('ייבוא קטלוג פריטים (אם זמין בחשבון)','syncProducts')
    .addItem('שליפת קישור PDF למסמך בשורה נבחרת','fetchSelectedPdf')
    .addSeparator().addItem('הקצאת מזהה לשורה תפעולית','assignIdToSelectedRow')
    .addItem('ייצוא CSV להנהלת חשבונות לפי תקופה','exportAccountingPeriod')
    .addToUi();
}
function openConnectionDialog(){
 const html=HtmlService.createHtmlOutput('<!doctype html><html dir="rtl"><meta charset="utf-8"><body style="font:14px Arial;padding:18px"><p>הזן טוקן API של משתמש ייעודי בעל הרשאות מוגבלות לקריאה ולהפקת חשבון עסקה. הטוקן נשמר ב-User Properties שלך, לא בגיליון.</p><label>API token <input id="token" type="password" autocomplete="off" style="width:95%"></label><p><label><input id="sand" type="checkbox">סביבת Sandbox בלבד</label></p><button id="btn" onclick="save()">שמור</button><p id="result"></p><script>function save(){let t=document.getElementById("token"),b=document.getElementById("btn");b.disabled=true;google.script.run.withSuccessHandler(()=>{t.value="";document.getElementById("result").textContent="נשמר. כעת הפעל בדיקת חיבור.";b.disabled=false}).withFailureHandler(()=>{t.value="";document.getElementById("result").textContent="לא נשמר. בדוק הרשאות.";b.disabled=false}).saveConnection(t.value,document.getElementById("sand").checked)}</script></body></html>').setWidth(435).setHeight(280);
 SpreadsheetApp.getUi().showModalDialog(html,'הגדרת iCount');
}
function saveConnection(token,sandbox) {
  if(typeof token!=='string'||token.trim().length<16||/\s/.test(token.trim())) throw new Error('Invalid token format');
  const value=token.trim();
  if(Boolean(sandbox)!==value.startsWith('sandbox_')) throw new Error('Sandbox token mismatch');
  PropertiesService.getUserProperties().setProperties({ICOUNT_API_TOKEN:value,ICOUNT_SANDBOX:sandbox?'1':'0'});
  return true;
}
function config_(){
  const p=PropertiesService.getUserProperties();
  const token=p.getProperty('ICOUNT_API_TOKEN');
  if(!token) throw new Error('יש להגדיר טוקן API בתפריט');
  const sandbox=p.getProperty('ICOUNT_SANDBOX')==='1';
  if(sandbox!==token.startsWith('sandbox_'))throw new Error('Environment mismatch');
  return {token,sandbox};
}
function request_(endpoint,body){
  if(!READ.has(endpoint)) throw new Error('Only documented read operations are enabled');
  return post_(endpoint,body);
}
// Internal transport, called only by the read guard or the fixed deal workflow.
function post_(endpoint,body){
  if(!READ.has(endpoint)&&endpoint!=='doc/create')throw new Error('Endpoint not allowed');
  const c=config_();
  const response=UrlFetchApp.fetch((c.sandbox?SANDBOX:BASE)+endpoint,{
    method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+c.token},payload:JSON.stringify(body||{}),
    muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true
  });
  const code=response.getResponseCode();
  if(code<200||code>=300)throw new Error('iCount HTTP '+code+' ('+endpoint+')');
  let data;try{data=JSON.parse(response.getContentText());}catch(e){throw new Error('Non-JSON iCount response ('+endpoint+')')}
  if(!data||typeof data!=='object')throw new Error('Unexpected iCount response');
  if(data.status===false || data.status===0 || data.status==='false' || data.status==='0' || data.error){
    const reason=String(data.reason||data.error||'api_error');
    if(reason==='no_results_found'&&endpoint==='doc/search')return {results_count:0,results_list:[]};
    throw new Error('iCount operation failed: '+endpoint+' ('+(/^[a-z_]{1,50}$/.test(reason)?reason:'api_error')+')');
  }
  Utilities.sleep(2200); // conservative pacing; no automated write retry
  return data;
}
function ss_(){return SpreadsheetApp.getActiveSpreadsheet()}
function sh_(name){const s=ss_().getSheetByName(name);if(!s)throw new Error('Missing sheet '+name);return s}
function text_(v){if(v===null||v===undefined)return '';if(typeof v==='object')return '';const s=String(v);return /^[=+@\-\t\r]/.test(s)?"'"+s:s;}
function num_(v){if(v===null||v===undefined||v===''||typeof v==='boolean')return '';const n=Number(v);return Number.isFinite(n)?n:'';}
function date_(v){
 if(v===null||v===undefined||v==='')return '';
 const s=String(v), m=s.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
 if(!m)return '';
 const y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),dt=new Date(Date.UTC(y,mo-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return '';
 return Math.round((dt.valueOf()-Date.UTC(1899,11,30))/86400000);
}
function boolean_(v){return v===true||v===1||v==='1'||v==='true'}
function link_(v){const s=String(v||'');return /^https:\/\/[^\s]+$/i.test(s)?s:'';}
function key_(v,label){const s=String(v??'').trim();if(!s||!/^[A-Za-z0-9_.:-]+$/.test(s))throw new Error('Missing or invalid '+label);return s;}
function docRow_(d,stamp){
 const t=key_(d.doctype,'document type'),n=key_(d.docnum,'document number'),net=num_(d.afterdiscount),gross=num_(d.totalwithvat),paid=num_(d.paid);
 const isTax=['invoice','invrec','refund'].includes(t);
 const vat=isTax&&net!==''&&gross!==''?Math.round((gross-net)*100)/100:'';
 const currency=text_(d.currency_code);
 const cancel=boolean_(d.is_cancelled)?'בוטל':boolean_(d.is_cancellation)?'מסמך מבטל':'';
 const review=cancel||(!currency?'מטבע חסר':currency!=='ILS'?'מטבע זר: נדרש אימות':'בדיקת שיוך ותקבול');
 return [t+':'+n,t,n,date_(d.dateissued),text_(d.client_id),text_(d.client_name),net,vat,gross,currency,text_(d.status),link_(d.doc_url),paid,review,stamp,text_(d.invoice_reference_number),date_(d.paydate),num_(d.remainingsum),num_(d.totalwht),cancel,num_(d.totalwithvat_currency),num_(d.vat_percent)];
}
function expenseRow_(d,stamp){
 const id=key_(d.expense_id,'expense ID'),storno=boolean_(d.is_storno)?'סטורנו':boolean_(d.is_stornoed)?'בוטל':'';
 // expense_sum has no universal tax-basis guarantee in the source docs. Keep it as a reported value, not an invented net/gross.
 const vat=boolean_(d.adv_expense)?num_(d.expense_manual_vat):boolean_(d.manual_no_vat)?0:'';
 return [id,text_(d.supplier_id),text_(d.supplier_name),text_(d.expense_docnum),date_(d.invoice_date),text_(d.expense_type_id),'',vat,'','',text_(d.status_text),link_(d.scan),stamp,num_(d.expense_sum),text_(d.currency_id),num_(d.total_paid),num_(d.deduction),date_(d.vat_date),date_(d.expense_date),text_(d.allocation_number),storno,text_(d.expense_doctype)];
}
function list_(v){if(Array.isArray(v))return v;if(v&&typeof v==='object')return Object.entries(v).map(([k,row])=>Object.assign({_id:k},row));throw new Error('Expected a list from iCount')}
function allPages_(endpoint,base,field,countField,keyFn){
  const size=100,out=[],seen=new Set();
  for(let offset=0;offset<=CAPACITY;offset+=size){
    const d=request_(endpoint,Object.assign({},base,{limit:size,offset}));
    const rows=list_(d[field]);
    for(const row of rows){const k=keyFn(row);if(seen.has(k))throw new Error('Duplicate source ID across pages; stop and check source paging');seen.add(k);out.push(row);}
    const total=num_(d[countField]);
    if(total!==''&&total>CAPACITY)throw new Error('Source exceeds current capacity; use narrower period or expand schema');
    if(out.length>CAPACITY)throw new Error('Capacity exceeded');
    if(rows.length<size){if(total!==''&&total>out.length)throw new Error('Partial source results; refusing import');return out;}
  }throw new Error('Pagination limit reached');
}
function sourcePlan_(name,rows,width,matchColumn){
  const s=sh_(name),data=s.getRange(2,1,CAPACITY,width).getDisplayValues();
  const map=new Map(),empty=[];
  data.forEach((row,i)=>{const v=row[matchColumn-1];if(v){if(map.has(v))throw new Error('Duplicate existing key on '+name);map.set(v,i+2)}else if(row.every(v=>v===''))empty.push(i+2)});
  const unique=new Set();const changes=[];let added=0,updated=0;
  for(const row of rows){if(row.length!==width)throw new Error('Schema width mismatch '+name);const k=String(row[matchColumn-1]);if(!k||unique.has(k))throw new Error('Duplicate or invalid import key');unique.add(k);
    let target=map.get(k),isNew=!target;
    if(isNew){target=empty.shift();if(!target)throw new Error('Table capacity reached '+name);added++;}else updated++;
    changes.push({target,row,isNew,existing:!isNew?data[target-2]:null});
  }return {s,changes,added,updated};
}
function applySource_(plan){
 // Group consecutive rows to avoid hundreds of separate API calls.
 const ordered=plan.changes.slice().sort((a,b)=>a.target-b.target),groups=[];
 for(const c of ordered){
  if(plan.s.getName()===TAB.docs&&c.existing&&!c.row[11]&&c.existing[11])c.row[11]=c.existing[11];
  const last=groups[groups.length-1];
  if(last&&last.start+last.rows.length===c.target)last.rows.push(c.row);
  else groups.push({start:c.target,rows:[c.row]});
 }
 for(const g of groups)plan.s.getRange(g.start,1,g.rows.length,g.rows[0].length).setValues(g.rows);
 return {added:plan.added,updated:plan.updated};
}
function applyMaster_(plan,fields){
  // Preserve local IDs, project links, notes, and user edits. Fill only blank imported fields.
  for(const c of plan.changes){
    if(c.isNew){for(const idx of fields){if(c.row[idx-1]!=='')plan.s.getRange(c.target,idx).setValue(c.row[idx-1]);}}
    else {const old=c.existing;for(const idx of fields){if(!old[idx-1]&&c.row[idx-1]!=='')plan.s.getRange(c.target,idx).setValue(c.row[idx-1]);}}
  }return {added:plan.added,updated:plan.updated};
}
function log_(action,status,added,updated,period,note){
  const s=sh_(TAB.log);const r=s.getLastRow()+1;if(r>CAPACITY+1)throw new Error('Sync log capacity reached');
  s.getRange(r,1,1,8).setValues([[Utilities.getUuid(),new Date(),action,status,added||0,updated||0,period||'',text_(note)]]);
}
function withLock_(operation){
 const lock=LockService.getDocumentLock();
 if(!lock.tryLock(10000))throw new Error('Sync already running');
 try{return operation()}finally{lock.releaseLock()}
}
function testConnection(){
 const c=config_();const x=request_('doc/types',{});
 if(!x.doctypes||typeof x.doctypes!=='object')throw new Error('Unexpected doc/types response');
 if(!c.sandbox)sh_(TAB.settings).getRange('C6').setValue('חיבור API אומת; טרם הושלם ייבוא');
 log_('בדיקת חיבור','תקין',0,0,c.sandbox?'sandbox':'production','No iCount document changed');
 SpreadsheetApp.getUi().alert('החיבור עבר בדיקה בקריאה בלבד ('+(c.sandbox?'Sandbox':'Production')+').');
}

// Production deal only; no payment fields, no email/SMS, no pay link.
function dealPayload_(clientId,description,gross,sanity){
 const id=String(clientId).trim();
 if(!/^[1-9]\d*$/.test(id)||!Number.isSafeInteger(Number(id)))throw new Error('Invalid existing client ID');
 if(typeof description!=='string'||!description.trim()||description.trim().length>500)throw new Error('Invalid description');
 if(typeof gross!=='number'||!Number.isFinite(gross)||gross<=0||gross>10000000||Math.abs(gross*100-Math.round(gross*100))>0.000001)throw new Error('Invalid gross ILS amount');
 if(typeof sanity!=='string'||!/^deal-[a-f0-9]{25}$/.test(sanity))throw new Error('Invalid idempotency key');
 return {doctype:'deal',client_id:Number(id),currency_code:'ILS',items:[{description:description.trim(),quantity:1,unitprice_incvat:gross}],totalwithvat:gross,sanity_string:sanity,send_email:false,send_sms:false,enable_paynow:false};
}
function dealKey_(requestId){
 const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(requestId),Utilities.Charset.UTF_8);
 return 'deal-'+digest.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('').slice(0,25);
}
function readDealRow_(sheet,row){
 if(sheet.getName()!==TAB.requests||row<2||row>CAPACITY+1)throw new Error('בחר שורת דרישה מאושרת');
 const v=sheet.getRange(row,1,1,14).getValues()[0];
 const id=String(v[0]).trim(),client=String(v[2]).trim(),desc=String(v[3]).trim(),gross=v[7];
 if(!/^REQ-[A-Za-z0-9-]+$/.test(id)||!client||!desc||v[10]!=='מאושרת'||v[12])throw new Error('נדרשת דרישה מאושרת עם מזהה, לקוח ותיאור, ללא מסמך iCount קיים');
 const requests=sheet.getRange(2,1,CAPACITY,1).getDisplayValues().filter(r=>r[0]===id);
 if(requests.length!==1)throw new Error('Duplicate/missing request identifier');
 const clients=sh_(TAB.clients).getRange(2,1,CAPACITY,3).getDisplayValues().filter(r=>r[0]===client);
 if(clients.length!==1||!clients[0][1])throw new Error('בחר לקוח יחיד עם מזהה iCount קיים');
 const [,name,clientId]=clients[0];
 return {id,client,name,desc,gross,net:v[5],vat:v[6],payload:dealPayload_(clientId,desc,gross,dealKey_(id))};
}
function issueSelectedDeal(){
 const c=config_();if(c.sandbox)throw new Error('הפקה בגיליון הייצור אסורה עם טוקן Sandbox');
 const sheet=ss_().getActiveSheet(),row=sheet.getActiveRange().getRow(),ui=SpreadsheetApp.getUi();
 const draft=readDealRow_(sheet,row);
 const answer=ui.alert('אישור הפקת חשבון עסקה אמיתי',
   'לקוח: '+draft.name+' (iCount '+draft.payload.client_id+')\nתיאור: '+draft.desc+'\nסה״כ כולל מע״מ: '+draft.gross.toFixed(2)+' ₪\nמע״מ לפי הגדרות iCount. אין תשלום, אין שליחת הודעות ואין קישור לתשלום.\nלהפיק מסמך אחד?',ui.ButtonSet.YES_NO);
 if(answer!==ui.Button.YES)return;
 // Lock after modal confirmation; Apps Script UI suspends execution.
 const result=withLock_(()=>{
  const current=readDealRow_(sheet,row);
  if(JSON.stringify(current)!==JSON.stringify(draft))throw new Error('הדרישה השתנתה; יש לאשר מחדש');
  const props=PropertiesService.getDocumentProperties(),journal='ISSUE_'+draft.payload.sanity_string;
  if(props.getProperty(journal))throw new Error('ניסיון הפקה קודם קיים; בדוק את iCount לפני כל פעולה נוספת');
  // Verify that the ID still refers to the approved client on the source account.
  const clients=allPages_('client/get_list',{detail_level:1,list_type:'array'},'clients','clients_count',d=>key_(d.client_id||d._id,'client'));
  const match=clients.filter(d=>String(d.client_id||d._id)===String(draft.payload.client_id));
  if(match.length!==1||String(match[0].client_name).trim()!==draft.name.trim())throw new Error('לקוח לא אומת מול iCount; סנכרן לקוחות ובדוק את השיוך');
  const log=sh_(TAB.log);if(log.getLastRow()>=CAPACITY+1)throw new Error('יומן מלא; לא ניתן להפיק');
  // Record intent before the write. After timeout/error leave the guard in place.
  props.setProperty(journal,JSON.stringify({state:'PENDING',at:new Date().toISOString()}));
  log_('הפקת חשבון עסקה','ממתין לאימות',0,0,'',draft.payload.sanity_string);
  let result;
  try{
   result=post_('doc/create',draft.payload);
   if(result.doctype!=='deal'||!/^\d+$/.test(String(result.docnum))||Number(result.docnum)<=0||Number(result.client_id)!==draft.payload.client_id)throw new Error('Unexpected creation response');
  }catch(e){
   props.setProperty(journal,JSON.stringify({state:'UNKNOWN',at:new Date().toISOString()}));
   log_('הפקת חשבון עסקה','נדרש בירור',0,0,'',draft.payload.sanity_string+' — no automatic retry');
   throw new Error('תוצאת הפקה אינה ודאית. אין לנסות שוב. בדוק ב-iCount לפי הלקוח והדרישה.');
  }
  const docKey='deal:'+result.docnum;
  props.setProperty(journal,JSON.stringify({state:'ISSUED',docKey,at:new Date().toISOString()}));
  // If saving fails, the persistent guard still blocks retry.
  if(String(sheet.getRange(row,1).getValue())!==draft.id||sheet.getRange(row,13).getValue())throw new Error('מסמך הופק; שייך ידנית '+docKey+' לאחר בדיקה. אין להפיק שוב.');
  sheet.getRange(row,13).setValue(docKey);
  log_('הפקת חשבון עסקה','התקבל מספר מסמך',0,1,'',docKey+' — verify totals and PDF in iCount');
  return docKey;
 });
 ui.alert('התקבל מספר מסמך '+result+'. יש לאמת סכום וקובץ PDF ב-iCount לפני שליחה. סנכרן את תקופת ההפקה כדי להציגו בגיליון.');
}

function periodPrompt_(){
 const ui=SpreadsheetApp.getUi(),a=ui.prompt('תחילת תקופה','YYYY-MM-DD',ui.ButtonSet.OK_CANCEL);
 if(a.getSelectedButton()!==ui.Button.OK)return null;
 const b=ui.prompt('סוף תקופה','YYYY-MM-DD',ui.ButtonSet.OK_CANCEL);
 if(b.getSelectedButton()!==ui.Button.OK)return null;
 const start=a.getResponseText().trim(),end=b.getResponseText().trim();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)||date_(start)===''||date_(end)===''||start>end)throw new Error('Invalid date range');
 return {start,end,period:start+' — '+end};
}
function syncPeriod(){
 const p=periodPrompt_();if(!p)return;
 if(config_().sandbox)throw new Error('Sandbox data must use a separate test workbook; production import refused');
 withLock_(()=>{
  let added=0,updated=0;
  try{
   const docs=allPages_('doc/search',{start_date:p.start,end_date:p.end,max_results:1000,detail_level:4,get_doc_url:true,sort_field:'dateissued',sort_order:'ASC'},'results_list','results_count',d=>key_(d.doctype,'doctype')+':'+key_(d.docnum,'docnum'));
   const exp=allPages_('expense/search',{start_date:p.start,end_date:p.end,show_both:true,get_status_tag:true,get_total_paid:true,get_supplier_name:true,sort_field:'expense_id'},'results_list','total_count',d=>key_(d.expense_id,'expense'));
   const when=new Date();
   const docPlan=sourcePlan_(TAB.docs,docs.map(d=>docRow_(d,when)),22,1);
   const expPlan=sourcePlan_(TAB.expenses,exp.map(d=>expenseRow_(d,when)),22,1);
   const docResult=applySource_(docPlan);added+=docResult.added;updated+=docResult.updated;
   const expResult=applySource_(expPlan);added+=expResult.added;updated+=expResult.updated;
   sh_(TAB.settings).getRange('C6').setValue('ייבוא מקור: '+p.period+' (נדרש אימות תנועות)');
   log_('ייבוא מסמכים והוצאות','תקין',added,updated,p.period,'Source rows only; no transaction postings');
   SpreadsheetApp.getUi().alert('ייבוא הסתיים. נוספו '+added+', עודכנו '+updated+'. בדוק שיוכים ותקבולים לפני סיכום.');
  }catch(e){sh_(TAB.settings).getRange('C6').setValue('ייבוא לא הושלם; נדרש אימות');log_('ייבוא מסמכים והוצאות','שגיאה',added,updated,p.period,'No iCount changes; review partial sheet import');throw e;}
 });
}
function syncContacts(){
 if(config_().sandbox)throw new Error('Sandbox import refused on production workbook');
 withLock_(()=>{
 const clients=allPages_('client/get_list',{detail_level:1,list_type:'array'},'clients','clients_count',d=>key_(d.client_id||d._id,'client'));
 const suppliers=allPages_('supplier/get_list',{detail_level:1,list_type:'array'},'suppliers','suppliers_count',d=>key_(d.supplier_id||d._id,'supplier'));
 const c=clients.map(d=>{let id=key_(d.client_id||d._id,'client');return ['IC-C-'+id,text_(d.client_name),id,text_(d.vat_id),text_(d.email),text_(d.phone||d.mobile),'','','']});
 const s=suppliers.map(d=>{let id=key_(d.supplier_id||d._id,'supplier');return ['IC-S-'+id,text_(d.supplier_name),id,text_(d.vat_id),text_(d.email),text_(d.phone||d.mobile),'','']});
 const cp=sourcePlan_(TAB.clients,c,9,3),sp=sourcePlan_(TAB.suppliers,s,8,3);
 const x=applyMaster_(cp,[1,2,3,4,5,6]),y=applyMaster_(sp,[1,2,3,4,5,6]);
 log_('לקוחות וספקים','תקין',x.added+y.added,x.updated+y.updated,'','Existing local fields preserved');
 SpreadsheetApp.getUi().alert('ייבוא לקוחות וספקים הסתיים.');
 });
}
function syncProducts(){
 if(config_().sandbox)throw new Error('Sandbox import refused on production workbook');
 withLock_(()=>{
 const items=allPages_('inventory/get_items',{list_type:'array',sort:'inventory_item_id'},'items','items_count',d=>key_(d.inventory_item_id||d._id,'item'));
 const rows=items.map(d=>{let id=key_(d.inventory_item_id||d._id,'item');return ['IC-P-'+id,text_(d.description),text_(d.type_id),text_(d.unit_type_id),'','','',id,'','מחיר/מע״מ לאימות מול קטלוג המקור']});
 const p=sourcePlan_(TAB.products,rows,10,8);
 const x=applyMaster_(p,[1,2,3,4,8,10]);log_('קטלוג','תקין',x.added,x.updated,'','Price and VAT deliberately require manual validation');
 SpreadsheetApp.getUi().alert('פריטים יובאו ללא מחירים לא מאומתים.');
 });
}
function fetchSelectedPdf(){
 if(config_().sandbox)throw new Error('Sandbox import refused on production workbook');
 const s=ss_().getActiveSheet(),row=s.getActiveRange().getRow();
 if(s.getName()!==TAB.docs||row<2)throw new Error('בחר שורת מסמך בלשונית מסמכי iCount');
 const [id,doctype,docnum]=s.getRange(row,1,1,3).getDisplayValues()[0];
 if(id!==doctype+':'+docnum||!/^\d+$/.test(docnum))throw new Error('Invalid document key');
 const data=request_('doc/info',{doctype,docnum:Number(docnum),get_items:false,get_payments:false,get_custom_info:false,get_pdf_link:true,shortlink:false});
 if(!link_(data.pdf_link))throw new Error('No PDF link returned');
 s.getRange(row,12).setValue(data.pdf_link);
 log_('שליפת PDF','תקין',0,1,'','Private workbook only');
}
function assignIdToSelectedRow(){
 const s=ss_().getActiveSheet(),row=s.getActiveRange().getRow();
 const map={'פרויקטים':'PRJ','דרישות תשלום':'REQ','תקבולים':'REC','שיוך תקבולים':'ALC','הוצאות':'EXP','תשלומים':'PAY','לקוחות':'CLI','ספקים':'SUP','מוצרים ושירותים':'SKU'};
 if(!map[s.getName()]||row<2||row>CAPACITY+1)throw new Error('בחר שורת נתונים תפעולית בטווח');
 withLock_(()=>{const a=s.getRange(row,1);if(a.getValue())throw new Error('ID already exists; never overwrite');a.setValue(map[s.getName()]+'-'+Utilities.getUuid());});
}
function csvQuote_(v){let s=String(v??'');if(/^[=+@\-\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function exportAccountingPeriod(){
 const p=periodPrompt_();if(!p)return;
 const first=date_(p.start),last=date_(p.end);
 const cfg=[{tab:TAB.docs,dateCol:4},{tab:TAB.expenses,dateCol:5},{tab:TAB.receipts,dateCol:2},{tab:TAB.payments,dateCol:2}];
 const files=[];
 for(const {tab,dateCol} of cfg){
  const s=sh_(tab),width=s.getLastColumn(),raw=s.getRange(1,1,CAPACITY+1,width).getValues(),display=s.getRange(1,1,CAPACITY+1,width).getDisplayValues();
  const rows=[display[0]];
  for(let i=1;i<raw.length;i++){const v=raw[i][dateCol-1];const n=v instanceof Date?date_(Utilities.formatDate(v,'Asia/Jerusalem','yyyy-MM-dd')):typeof v==='number'?Math.floor(v):date_(v);if(raw[i][0]!==''&&n!==''&&n>=first&&n<=last)rows.push(display[i]);}
  const csv='\uFEFF'+rows.map(r=>r.map(csvQuote_).join(',')).join('\r\n');
  files.push({name:tab+'.csv',content:csv});
 }
 files.push({name:'README.txt',content:'Export for accountant review only. Not a statutory accounting file. Actual/operational rows and original iCount documents are separate. Validate cancellations, withholding, currency, tax basis, missing links and reconciliation against source. Downloaded copies contain private business data.'});
 SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(exportHtml_(files)).setWidth(460).setHeight(420),'ייצוא להנהלת חשבונות');
}

// Encode data as base64, not HTML/script text. Downloads are user-initiated within the private dialog.
function exportHtml_(files){
 const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const links=files.map(f=>{
  const name=esc(f.name),mime=f.name.endsWith('.csv')?'text/csv':'text/plain';
  const encoded=Utilities.base64Encode(f.content,Utilities.Charset.UTF_8);
  return '<li style="margin:14px 0"><a download="'+name+'" href="data:'+mime+';charset=utf-8;base64,'+encoded+'">'+name+'</a></li>';
 }).join('');
 return '<!doctype html><html dir="rtl"><meta charset="utf-8"><body style="font:14px Arial;padding:18px"><p>הורד כל קובץ בנפרד לתיקייה פרטית. נדרש אימות רואה החשבון לפני שימוש. אין שיתוף אוטומטי.</p><ul>'+links+'</ul></body></html>';
}
