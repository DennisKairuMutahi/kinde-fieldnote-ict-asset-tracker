const categories=['Laptop','Desktop','Server','Network Gear','Software License','Mobile/Peripheral'];
const statuses=['In Stock','Assigned','Under Repair','Lost/Stolen','Retired'];
const docTypes=['Receipt','Warranty','Handover Form','Disposal Cert'];
const colors=['#43845d','#477eaa','#c28c37','#bf6558','#85918b'];
const content=document.querySelector('#content'), dialog=document.querySelector('#dialog');
let assets=[], employees=[], maintenance=[], page='overview', selected=null, detail=null, tab='Overview & Specs';
let filters={search:'',category:'',status:'',department:'',custodian:'',location:''}, days=90, report='Inventory Summary', reportEmployee='';
let submitHandler=null, noticeTimer;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Date().toISOString().slice(0,10);
const dateText=v=>v?String(v).slice(0,10):'—';
const money=(n,c='KES')=>new Intl.NumberFormat('en-KE',{style:'currency',currency:c,maximumFractionDigits:2}).format((n||0)/100);
const icon=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  box:'<path d="m3 7 9-4 9 4-9 5-9-5Zm0 0v10l9 4 9-4V7M12 12v9"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/>',
  tool:'<path d="M14 6a5 5 0 0 0-6 6L3 17l4 4 5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3Z"/>',
  layers:'<path d="m3 8 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 18l9 4 9-4"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',chevron:'<path d="m9 6 6 6-6 6"/>'
}[n]||'<path d="M12 4v16M4 12h16"/>')+'</svg>';
document.querySelectorAll('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon));
const btn=(label,action,primary=false,id='')=>'<button type="button" class="btn'+(primary?' primary':'')+'" data-action="'+esc(action)+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
const pill=s=>'<span class="pill" style="--status:'+colors[statuses.indexOf(s)]+'"><i></i>'+esc(s)+'</span>';
const opts=(arr,val)=>arr.map(x=>{let v=typeof x==='string'?x:x.value, label=typeof x==='string'?x:x.label;return '<option value="'+esc(v)+'" '+(v===val?'selected':'')+'>'+esc(label)+'</option>'}).join('');
const select=(name,arr,val)=>'<select name="'+esc(name)+'">'+opts(arr,val)+'</select>';
const input=(label,name,val='',type='text',required=false)=>'<label class="field">'+esc(label)+(required?' *':'')+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(val)+'" '+(type==='number'?'min="0" step="any" ':'')+(required?'required':'')+'></label>';
const choice=(label,name,arr,val)=>'<label class="field">'+esc(label)+select(name,arr,val)+'</label>';
const note=(label='Notes')=>'<label class="field full">'+esc(label)+'<textarea name="note" required></textarea></label>';
const actor=()=>input('Recorded by','actor','IT Department','text',true);
function toast(s){const n=document.querySelector('#notice');n.textContent=s;n.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.hidden=true,4000)}
async function api(path,method='GET',data){const r=await fetch('/api/'+path,{method,...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});const j=await r.json();if(!r.ok)throw Error(j.error||'Request failed');return j}
async function refresh(){try{const [a,e,m]=await Promise.all([api('assets'),api('employees'),api('maintenance'),tkLoad()]);assets=a.assets;employees=e.employees;maintenance=m.maintenance;document.querySelector('#nav-count').textContent=assets.filter(x=>x.status!=='Retired').length;document.querySelector('.connection').classList.add('connected');document.querySelector('#connection-text').textContent='Register connected'}catch(e){document.querySelector('#connection-text').textContent='Connection unavailable';toast(e.message)}}
function heading(k,title,desc,actions=''){return '<div class="page-heading"><div><div class="eyebrow">'+esc(k)+'</div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div><div class="actions">'+actions+'</div></div>'}
function navigate(p){page=p;selected=null;detail=null;document.querySelector('#sidebar').classList.remove('open');render()}
function render(){
  document.querySelectorAll('[data-nav]').forEach(n=>n.classList.toggle('active',n.dataset.nav===page));
  document.querySelector('#crumb').textContent=selected?'Asset details':({overview:'Overview',register:'Asset register',tickets:'Tickets',custody:'Employees & custody',service:'Maintenance',reports:'Reports'}[page]);
  if(selected&&detail){renderDetail();return}
  content.innerHTML=page==='overview'?overview():page==='register'?register():page==='tickets'?tkPage():page==='custody'?custody():page==='service'?service():reports();
  if(page==='register')renderRows();
  if(page==='tickets')tkRows();
}
function totals(list){const t={};list.forEach(a=>t[a.currency]=(t[a.currency]||0)+a.purchase_cost_minor);return Object.entries(t).map(([c,n])=>money(n,c)).join(' · ')||'—'}
function metric(label,value,sub,highlight=false){return '<div class="metric '+(highlight?'value':'')+'"><div class="metric-label">'+esc(label)+'</div><div class="metric-number">'+esc(value)+'</div><div class="metric-note">'+esc(sub)+'</div></div>'}
function chart(title,items){const max=Math.max(1,...items.map(x=>x[1]));return '<section class="portfolio"><div class="section-heading"><h2>'+esc(title)+'</h2></div><div class="bars">'+items.map(([label,n],i)=>'<div class="bar-row"><span>'+esc(label)+'</span><div><i style="width:'+100*n/max+'%;background:'+colors[i%colors.length]+'"></i></div><b>'+n+'</b></div>').join('')+'</div></section>'}
function expirations(n){const start=today(), end=new Date(Date.now()+n*86400000).toISOString().slice(0,10);let rows=[];assets.filter(a=>a.status!=='Retired').forEach(a=>{let d;try{d=JSON.parse(a.specs_or_license_details)}catch{d={}};for(const [kind,when] of [['Warranty',a.warranty_expiry],['License renewal',a.category==='Software License'?d.renewal_date:'']])if(when&&when>=start&&when<=end)rows.push({a,kind,when})});return rows.sort((a,b)=>a.when.localeCompare(b.when))}
function expirationWidget(){let rows=expirations(days);return '<section class="portfolio"><div class="section-heading"><div><div class="eyebrow">Upcoming</div><h2>Expiring warranties & licenses</h2></div>'+select('days',['30','60','90'],String(days))+'</div>'+table(['Asset','Type','Expires'],rows.map(r=>[linkAsset(r.a),esc(r.kind),esc(r.when)]))+'</section>'}
function overview(){const active=assets.filter(a=>a.status!=='Retired');const count=s=>active.filter(a=>a.status===s).length;
  return heading('IT operations','Asset overview','Inventory, custody and upcoming renewals.',btn('Add asset','new',true))+
    '<div class="metrics">'+metric('TOTAL ASSETS',active.length,'Active inventory')+metric('TOTAL ASSET VALUE',totals(active),'Grouped by currency',true)+metric('ASSIGNED / IN STOCK',count('Assigned')+' / '+count('In Stock'),'Custody and availability')+metric('UNDER REPAIR',count('Under Repair'),'Assets in service')+'</div>'+
    '<div class="chart-grid">'+chart('By category',categories.map(c=>[c,active.filter(a=>a.category===c).length]))+
    chart('By status',statuses.map(s=>[s,assets.filter(a=>a.status===s).length]))+'</div>'+expirationWidget()+
    '<section class="portfolio"><div class="section-heading"><h2>Value by status</h2></div>'+table(['Status','Assets','Value'],statuses.map(s=>[pill(s),String(assets.filter(a=>a.status===s).length),esc(totals(assets.filter(a=>a.status===s)))]))+'</section>'+tkDashboard();
}
function table(head,rows){return '<div class="table-scroll"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+ (rows.length?rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+head.length+'">No records to display.</td></tr>')+'</tbody></table></div>'}
function linkAsset(a){return '<button class="link-button" data-action="open" data-id="'+esc(a.id)+'">'+esc(a.asset_tag)+' · '+esc(a.name)+'</button>'}
function filtered(){const q=filters.search.toLowerCase();return assets.filter(a=>
  (!q||[a.asset_tag,a.serial_number,a.name,a.brand,a.model,a.custodian_name].join(' ').toLowerCase().includes(q))&&
  (!filters.category||a.category===filters.category)&&(!filters.status||a.status===filters.status)&&
  (!filters.department||a.department===filters.department)&&(!filters.custodian||a.custodian_id===filters.custodian)&&(!filters.location||a.location===filters.location))}
const allOpt=(label,values)=>[{value:'',label},...values.map(x=>typeof x==='string'?{value:x,label:x}:x)];
function register(){return heading('Inventory','Asset register','Manage identifying details and financial values.',btn('Import CSV','import')+btn('Export CSV','export')+btn('Add asset','new',true))+
  '<section class="register"><div class="register-head"><h2>Registered assets <span class="count" id="row-count"></span></h2></div><div class="filters">'+
  '<label class="search"><input name="search" placeholder="Search tag, serial, name or custodian" value="'+esc(filters.search)+'"></label>'+
  select('category',allOpt('All categories',categories),filters.category)+select('status',allOpt('All statuses',statuses),filters.status)+
  select('department',allOpt('All departments',[...new Set(assets.map(a=>a.department).filter(Boolean))].sort()),filters.department)+
  select('custodian',allOpt('All custodians',employees.map(e=>({value:e.id,label:e.full_name}))),filters.custodian)+
  select('location',allOpt('All locations',[...new Set(assets.map(a=>a.location))].sort()),filters.location)+'</div><div id="rows"></div></section>'}
function renderRows(){const list=filtered(), n=document.querySelector('#rows');if(!n)return;document.querySelector('#row-count').textContent=list.length;
  n.innerHTML=table(['Asset','Value','Location','Status','Custodian'],list.map(a=>[linkAsset(a),esc(money(a.purchase_cost_minor,a.currency)),esc(a.location),pill(a.status),esc(a.custodian_name||'—')]))}
function custody(){return heading('People','Employees & custody','Review equipment and licenses held by each employee.',btn('Add employee','employee',true))+
  '<section class="portfolio">'+table(['Employee','Department','Status','Held assets',''],employees.map(e=>[esc(e.full_name)+'<small class="sub">'+esc(e.email)+'</small>',esc(e.department),esc(e.status),String(assets.filter(a=>a.custodian_id===e.id).length),btn('View holdings','holdings',false,e.id)+btn('Edit','employee-edit',false,e.id)]))+'</section>'}
function service(){return heading('Operations','Maintenance','Repair history and current service work.',btn('Log maintenance','maintenance-select',true))+
  '<section class="portfolio">'+table(['Asset','Issue','Vendor','Sent','Status',''],maintenance.map(m=>[
    btn(m.asset_tag,'open',false,m.asset_id),esc(m.issue_description),esc(m.repair_vendor),esc(m.date_sent),esc(m.status),
    btn('View','open',false,m.asset_id)]))+'</section>'}
function reports(){return heading('Reporting','Reports','Export or print summaries for operational reporting.')+tkReportBar()+
  '<section class="portfolio"><div class="report-controls">'+choice('Report','report',['Inventory Summary','Employee Accountability','Upcoming Expirations','Filtered Inventory','Maintenance Costs'],report)+
  (report==='Employee Accountability'?choice('Employee','reportEmployee',employees.map(e=>({value:e.id,label:e.full_name})),reportEmployee):'')+
  (report==='Upcoming Expirations'?choice('Window (days)','days',['30','60','90'],String(days)):'')+
  '<div class="actions">'+btn('Export CSV','report-csv')+btn('Print / Save PDF','report-print',true)+'</div></div><div id="report-preview">'+reportTable()+'</div></section>'}
function reportData(){
  if(report==='Maintenance Costs')return {head:['Asset','Issue','Vendor','Status','Cost'],rows:maintenance.map(m=>[m.asset_tag,m.issue_description,m.repair_vendor,m.status,money(m.repair_cost_minor,m.currency)])};
  if(report==='Employee Accountability')return {head:['Tag','Asset','Category','Location'],rows:assets.filter(a=>a.custodian_id===(reportEmployee||employees[0]?.id)).map(a=>[a.asset_tag,a.name,a.category,a.location])};
  if(report==='Upcoming Expirations')return {head:['Tag','Asset','Type','Expiry'],rows:expirations(days).map(r=>[r.a.asset_tag,r.a.name,r.kind,r.when])};
  if(report==='Filtered Inventory')return {head:['Tag','Asset','Category','Status','Location','Value','Custodian'],rows:filtered().map(a=>[a.asset_tag,a.name,a.category,a.status,a.location,money(a.purchase_cost_minor,a.currency),a.custodian_name||''])};
  const groups=new Map();assets.forEach(a=>{const k=[a.category,a.status,a.currency].join('|');let v=groups.get(k)||[a.category,a.status,a.currency,0,0];v[3]++;v[4]+=a.purchase_cost_minor;groups.set(k,v)});
  return {head:['Category','Status','Currency','Count','Value'],rows:[...groups.values()].map(([c,s,cur,n,v])=>[c,s,cur,n,money(v,cur)])};
}
function reportTable(){const r=reportData();return table(r.head,r.rows.map(row=>row.map(esc)))}
async function openAsset(key){try{detail=await api('assets/'+encodeURIComponent(key));selected=detail.asset.id;tab='Overview & Specs';render();window.scrollTo(0,0)}catch(e){toast(e.message)}}
function info(label,v){return '<div class="info-item"><small>'+esc(label)+'</small><b>'+esc(v??'—')+'</b></div>'}
function renderDetail(){const a=detail.asset;let specs={};try{specs=JSON.parse(a.specs_or_license_details)}catch{}
  const unused=a.status==='In Stock'&&!detail.assignments.length&&!detail.maintenance.length&&!detail.documents.length&&
    detail.audit.every(l=>['Created','Edited'].includes(l.action_type));
  let actions=btn('Edit details','edit')+(!a.custodian_id?btn('Log status','status')+btn('Retire asset','retire'):'')+
    (unused?btn('Delete asset','delete'):'');
  const tabs=['Overview & Specs','Custody & Audit Trail','Maintenance & Repairs','Documents'];
  let body='';
  if(tab===tabs[0])body='<div class="info-grid">'+[
    ['Asset tag',a.asset_tag],['Serial number',a.serial_number],['Category',a.category],['Brand',a.brand],['Model',a.model],
    ['Status',a.status],['Custodian',a.custodian_name],['Department',a.department],['Location',a.location],['Purchase date',a.purchase_date],
    ['Vendor',a.vendor],['PO / invoice',a.po_invoice_ref],['Purchase cost',money(a.purchase_cost_minor,a.currency)],['Warranty expiry',a.warranty_expiry],
    ['Lifespan (months)',a.expected_lifespan_months],...Object.entries(specs).map(([k,v])=>[k.replaceAll('_',' '),String(v)])
  ].map(([k,v])=>info(k,v||'—')).join('')+'</div><div class="actions">'+
  (a.status==='In Stock'?btn('Assign asset','assign',true):a.custodian_id?btn('Return asset','return',true)+btn('Transfer asset','transfer'):'')+'</div>';
  if(tab===tabs[1])body='<h2>Custody history</h2>'+table(['Employee','Assigned','Returned','Acknowledged',''],detail.assignments.map(s=>[esc(s.full_name),esc(dateText(s.assigned_at)),esc(dateText(s.returned_at)),esc(dateText(s.acknowledged_at)),btn('Handover form','handover',false,s.id)]))+
    '<h2>Audit trail</h2>'+detail.audit.map(l=>'<div class="history-row"><div><b>'+esc(l.action_type)+'</b><small>'+esc(l.notes)+' · '+esc(l.actor_name)+' · '+esc(l.timestamp)+'</small><details><summary>Values</summary><pre>'+esc(JSON.stringify({previous:l.previous_value?JSON.parse(l.previous_value):null,new:l.new_value?JSON.parse(l.new_value):null},null,2))+'</pre></details></div></div>').join('');
  if(tab===tabs[2])body=btn('Log maintenance','maintenance',true)+table(['Issue','Vendor','Cost','Sent','Returned','Status',''],detail.maintenance.map(m=>[esc(m.issue_description),esc(m.repair_vendor),esc(money(m.repair_cost_minor,a.currency)),esc(m.date_sent),esc(dateText(m.date_returned)),esc(m.status),m.status==='In Progress'?btn('Complete','complete',false,m.id):'']));
  if(tab===tabs[3])body=btn('Upload document','document',true)+table(['File','Type','Uploaded',''],detail.documents.map(d=>[esc(d.file_name),esc(d.file_type),esc(dateText(d.uploaded_at)),btn('Preview','preview',false,d.id)]));
  content.innerHTML='<button class="link-button" data-action="back">← Back to '+esc(page)+'</button><div class="detail-heading"><div><div class="eyebrow">'+esc(a.asset_tag)+'</div><h1>'+esc(a.name)+'</h1>'+pill(a.status)+'</div><div class="actions">'+actions+'</div></div>'+
    '<div class="tabs">'+tabs.map(t=>'<button class="'+(t===tab?'active':'')+'" data-action="tab" data-id="'+esc(t)+'">'+esc(t)+'</button>').join('')+'</div><section class="portfolio detail-body">'+body+'</section>'+(tab===tabs[0]?tkAssetPanel(a):'');
}
function modal(title,fields,handler,label='Save'){
  submitHandler=handler;
  dialog.innerHTML='<div class="dialog-head"><div><div class="eyebrow">IT workspace</div><h2 id="dialog-title">'+esc(title)+'</h2></div><button class="close" type="button" data-action="close">×</button></div>'+
    '<form id="record-form"><div class="form-body">'+fields+'<div class="form-error" hidden role="alert"></div></div><div class="dialog-foot">'+
    '<button class="btn" type="button" data-action="close">Cancel</button><button class="btn primary" type="submit">'+esc(label)+'</button></div></form>';
  dialog.showModal();
}
async function finish(message='Record saved'){const currentTab=tab;await refresh();if(selected){await openAsset(selected);tab=currentTab;renderDetail()}else render();toast(message)}
function assetForm(edit=false){
  const a=edit?detail.asset:{};let d={};try{d=JSON.parse(a.specs_or_license_details||'{}')}catch{}
  const fields=input('Asset name','name',a.name,'text',true)+choice('Category','category',categories,a.category||categories[0])+
    input('Brand','brand',a.brand)+input('Model','model',a.model)+input('Serial number','serial_number',a.serial_number)+
    input('Location','location',a.location,'text',true)+input('Department','department',a.department)+
    input('Purchase date','purchase_date',a.purchase_date,'date')+input('Vendor','vendor',a.vendor)+input('PO / invoice reference','po_invoice_ref',a.po_invoice_ref)+
    input('Purchase cost','purchase_cost',edit?(a.purchase_cost_minor/100).toFixed(2):'0','number',true)+
    choice('Currency','currency',['KES','USD','EUR','GBP'],a.currency||'KES')+input('Warranty expiry','warranty_expiry',a.warranty_expiry,'date')+
    input('Lifespan (months)','expected_lifespan_months',a.expected_lifespan_months,'number')+
    '<div class="full spec-fields" id="spec-fields"></div>'+actor()+(edit?note('Reason for edit'):'');
  modal(edit?'Edit asset':'Add asset',fields,async v=>{
    const keys=['cpu','ram','storage','mac','ip','license_key','seat_count','subscription_type','renewal_date'];
    const specs={};for(const k of keys){if(v[k])specs[k]=k==='seat_count'?Number(v[k]):v[k];delete v[k]}
    v.specs_or_license_details=specs;
    await api(edit?'assets/'+selected:'assets',edit?'PUT':'POST',v);
    await finish(edit?'Asset updated':'Asset added');
  });
  const specBox=dialog.querySelector('#spec-fields'), cat=dialog.querySelector('[name=category]');
  function specs(){const software=cat.value==='Software License';
    specBox.innerHTML='<div class="eyebrow">'+(software?'License details':'Hardware specifications')+'</div><div class="form-body">'+
      (software?input('License key','license_key',d.license_key)+input('Seat count','seat_count',d.seat_count,'number')+
      choice('Subscription type','subscription_type',['','Perpetual','Annual','Monthly'],d.subscription_type||'')+
      input('Renewal date','renewal_date',d.renewal_date,'date'):
      ['cpu','ram','storage','mac','ip'].map(k=>input(k.toUpperCase(),k,d[k])).join(''))+'</div>';
  }
  specs();cat.addEventListener('change',specs);
}
function employeeForm(key){
  const e=employees.find(x=>x.id===key)||{};
  modal(key?'Edit employee':'Add employee',input('Full name','full_name',e.full_name,'text',true)+input('Email','email',e.email,'email',true)+
    input('Department','department',e.department,'text',true)+input('Job title','job_title',e.job_title)+
    choice('Status','status',['Active','Offboarded'],e.status||'Active'),async v=>{
      await api(key?'employees/'+key:'employees',key?'PUT':'POST',v);await finish('Employee saved');
    });
}
function custodyForm(kind){
  const a=detail.asset, returning=kind==='return', transfer=kind==='transfer';
  const active=employees.filter(e=>e.status==='Active'&&(!transfer||e.id!==a.custodian_id)).map(e=>({value:e.id,label:e.full_name+' · '+e.department}));
  if(!returning&&!active.length){toast('Add an active employee first.');return}
  modal(returning?'Return asset':transfer?'Transfer asset':'Assign asset',
    (returning?choice('Return status','status',['In Stock','Under Repair'],'In Stock'):
      choice('Employee','employee_id',active,active[0]?.value)+input('New location','location',a.location,'text',true))+
      actor()+note(returning?'Return condition':'Handover notes'),async v=>{
        const r=await api('assets/'+selected+'/'+(returning?'return':transfer?'transfer':'assignments'),'POST',v);
        dialog.close();await finish(returning?'Return recorded':'Custody recorded');
        if(!returning)handover(r.assignment_id);
      },returning?'Record return':'Record handover');
}
function statusForm(){const a=detail.asset;
  modal('Change status',choice('New status','status',statuses.filter(s=>s!=='Assigned'&&s!==a.status),a.status)+actor()+note('Reason'),async v=>{
    await api('assets/'+selected+'/status','POST',v);await finish('Status updated');
  });
}
function retireForm(){modal('Retire asset','<p class="full">Retiring removes this asset from active inventory and releases its tag. Its history remains available.</p>'+actor()+note('Reason'),async v=>{
  await api('assets/'+selected+'/status','POST',{...v,status:'Retired'});await finish('Asset retired');
},'Retire asset')}
function deleteForm(){modal('Delete asset','<p class="full">Remove this unused asset from the register? Its audit record will be retained.</p>'+actor()+note('Reason'),async v=>{
  await api('assets/'+selected,'DELETE',v);selected=null;detail=null;await refresh();render();toast('Asset removed');
},'Delete asset')}
function maintenanceForm(){
  modal('Log maintenance',input('Issue description','issue_description','','text',true)+input('Repair vendor','repair_vendor')+
    input('Repair cost ('+detail.asset.currency+')','repair_cost','0','number',true)+input('Date sent','date_sent',today(),'date',true)+
    input('Date returned (if complete)','date_returned','','date')+actor(),async v=>{
      await api('assets/'+selected+'/maintenance','POST',v);await finish('Maintenance logged');
    });
}
function completeForm(key){modal('Complete repair',input('Date returned','date_returned',today(),'date',true)+actor(),async v=>{
  await api('assets/'+selected+'/maintenance/'+key,'PUT',v);await finish('Repair completed');
})}
function readBase64(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file)})}
function documentForm(){modal('Upload document',choice('Document type','file_type',docTypes,docTypes[0])+
  '<label class="field full">PDF, PNG or JPEG · maximum 700 KB<input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required></label>'+actor(),async v=>{
    const f=dialog.querySelector('[name=file]').files[0];if(!f||f.size>700000)throw Error('Choose a file up to 700 KB.');
    await api('assets/'+selected+'/documents','POST',{actor:v.actor,file_type:v.file_type,file_name:f.name,mime_type:f.type,data_base64:await readBase64(f)});
    await finish('Document uploaded');
  },'Upload');
}
function preview(key){const d=detail.documents.find(x=>x.id===key);if(!d)return;
  modal(d.file_name,'<div class="full document-preview">'+(d.mime_type==='application/pdf'?'<iframe title="PDF preview" src="'+esc(d.file_url)+'"></iframe>':
    '<img alt="Document preview" src="'+esc(d.file_url)+'">')+'</div><a class="link-button" href="'+esc(d.file_url)+'" target="_blank" rel="noopener">Open full document</a>',async()=>{},'Close');
  dialog.querySelector('[type=submit]').onclick=e=>{e.preventDefault();dialog.close()};
}
function handover(key){
  const s=detail.assignments.find(x=>x.id===key);if(!s)return;
  const a=detail.asset;
  const html='<h1>ICT Asset Handover</h1><p>Kinde Fieldnote ICT Asset Tracker</p><hr>'+
    [['Asset tag',a.asset_tag],['Asset',a.name],['Serial number',a.serial_number],['Employee',s.full_name],['Department',s.department],
      ['Location',s.location],['Assigned',dateText(s.assigned_at)],['Recorded by',s.assigned_by],['Acknowledged by',s.acknowledged_by||'Pending'],
      ['Acknowledged at',s.acknowledged_at||'Pending']].map(([k,v])=>'<p><b>'+esc(k)+'</b> · '+esc(v||'—')+'</p>').join('')+
    '<p>☐ I acknowledge receipt of the asset described above.</p><p>Signature: ____________________ &nbsp; Date: __________</p>';
  modal('Digital handover form','<div class="full handover-sheet">'+html+'</div><div class="actions full">'+
    '<button type="button" class="btn" data-action="print-handover">Print / Save PDF</button><button type="button" class="btn" data-action="download-handover">Download form</button></div>'+
    (!s.acknowledged_at?input('Acknowledged by','signer',s.full_name,'text',true)+
    '<label class="field full"><span><input type="checkbox" name="acknowledged" required> Employee acknowledges receipt</span></label>'+actor():''),
    async v=>{if(!s.acknowledged_at){await api('assets/'+selected+'/acknowledge','POST',{...v,assignment_id:key,acknowledged:true});await finish('Acknowledgment recorded')}},s.acknowledged_at?'Close':'Record acknowledgment');
  currentDocument={title:'Asset Handover',html};
}
let currentDocument=null;
function documentPage(title,html){return '<!doctype html><html><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>body{font:14px Arial,sans-serif;color:#20382d;max-width:900px;margin:32px auto;padding:16px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cbd6cc;padding:8px;text-align:left}h1{font-size:24px}@media print{body{margin:0}}</style></head><body>'+html+'</body></html>'}
function printDocument(title,html){const w=window.open('','_blank');if(!w){toast('Allow pop-ups to print.');return}w.document.write(documentPage(title,html));w.document.close();w.focus();w.print()}
function downloadFile(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function csvDownload(name,head,rows){const csv=[head,...rows].map(r=>r.map(v=>{let s=String(v??'');if(/^\s*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n');downloadFile(name,csv,'text/csv;charset=utf-8')}
const csvFields=['asset_tag','serial_number','name','category','brand','model','location','department','purchase_date','vendor','po_invoice_ref','purchase_cost','currency','warranty_expiry','expected_lifespan_months','specs_or_license_details'];
function exportInventory(){csvDownload('asset-register.csv',[...csvFields,'status','custodian','email'],filtered().map(a=>[
  ...csvFields.map(k=>k==='purchase_cost'?(a.purchase_cost_minor/100).toFixed(2):a[k]),a.status,a.custodian_name||'',a.custodian_email||'']))}
function parseCSV(s){let rows=[],row=[],cell='',quoted=false,closed=false;s=s.replace(/^\uFEFF/,'');
  for(let i=0;i<s.length;i++){let c=s[i];if(quoted){if(c==='"'&&s[i+1]==='"'){cell+='"';i++}else if(c==='"'){quoted=false;closed=true}else cell+=c}
    else if(c==='"'&&!cell&&!closed)quoted=true;else if(c===','){row.push(cell);cell='';closed=false}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';closed=false}
    else{if(closed||c==='"')throw Error('Invalid CSV quoting.');cell+=c}}
  if(quoted)throw Error('Unclosed CSV field.');if(cell||row.length||closed){row.push(cell);rows.push(row)}return rows;
}
function importForm(){
  let records=[];
  modal('Import assets','<p class="full">Download the template, fill in the columns, then select your CSV. Rows without a status start In Stock.</p>'+
    '<div class="full"><button type="button" class="link-button" data-action="template">Download CSV template</button></div>'+
    '<label class="field full">CSV file<input type="file" name="csv" accept=".csv,text/csv" required></label>'+
    '<p class="full" id="csv-preview">No file selected.</p>'+actor(),async v=>{
      if(!records.length)throw Error('Choose a valid CSV first.');
      let ok=0,errors=[];
      for(let i=0;i<records.length;i+=10){const batch=records.slice(i,i+10);const r=await api('assets/import','POST',{actor:v.actor,rows:batch});
        r.results.forEach(x=>{if(x.ok)ok++;else errors.push('Row '+(i+x.index+2)+': '+x.error)})}
      await refresh();render();if(errors.length){dialog.querySelector('#csv-preview').textContent=ok+' imported. '+errors.join(' · ');records=[];throw Error('Import completed with skipped rows. Review the results before closing.')}
      toast(ok+' assets imported');
    },'Import rows');
  dialog.querySelector('[name=csv]').onchange=async e=>{records=[];const preview=dialog.querySelector('#csv-preview');try{
    const f=e.target.files[0];if(!f||f.size>2000000)throw Error('Choose a CSV under 2 MB.');
    const rows=parseCSV(await f.text()),header=rows.shift().map(x=>x.trim().toLowerCase().replaceAll(' ','_'));
    const aliases={make:'brand',tagged_value:'purchase_cost',holder:'custodian'};
    const names=header.map(k=>aliases[k]||k);
    for(const k of ['category','location','purchase_cost','currency'])if(!names.includes(k))throw Error('Missing column: '+k);
    if(!names.includes('name')&&!names.includes('model'))throw Error('Missing name or model.');
    records=rows.filter(r=>r.some(Boolean)).map(r=>{
      const v=Object.fromEntries([...csvFields,'status','custodian','email'].map(k=>[k,(r[names.indexOf(k)]||'').trim()]));
      v.name=v.name||[v.brand,v.model].filter(Boolean).join(' ');
      v.category=({Networking:'Network Gear',Phone:'Mobile/Peripheral',Monitor:'Mobile/Peripheral',Tablet:'Mobile/Peripheral',Peripheral:'Mobile/Peripheral',Other:'Mobile/Peripheral'})[v.category]||v.category;
      v.status=({'In Repair':'Under Repair',Lost:'Lost/Stolen',Disposed:'Retired'})[v.status]||v.status;
      try{v.specs_or_license_details=JSON.parse(v.specs_or_license_details||'{}')}catch{throw Error('Invalid specifications JSON.')}
      return v;
    });
    if(!records.length||records.length>500){records=[];throw Error('Import 1–500 rows.')}
    preview.textContent=records.length+' rows ready for validation.';
  }catch(err){preview.textContent=err.message}};
}
dialog.addEventListener('submit',async e=>{
  e.preventDefault();const form=e.target,submit=form.querySelector('[type=submit]'),error=form.querySelector('.form-error');
  submit.disabled=true;error.hidden=true;
  try{await submitHandler(Object.fromEntries(new FormData(form).entries()));
    if(dialog.open&&dialog.querySelector('form')===form)dialog.close();
  }catch(err){error.textContent=err.message;error.hidden=false}finally{submit.disabled=false}
});
document.addEventListener('click',async e=>{
  const nav=e.target.closest('[data-nav]');if(nav){navigate(nav.dataset.nav);return}
  const el=e.target.closest('[data-action]');if(!el)return;
  const action=el.dataset.action,key=el.dataset.id;
  try{
    if(action==='close'){dialog.close();return}
    if(action==='open'){await openAsset(key);return}
    if(action==='back'){selected=null;detail=null;render();return}
    if(action==='tab'){tab=key;renderDetail();return}
    if(action==='new')assetForm();
    if(action==='edit')assetForm(true);
    if(action==='employee')employeeForm();
    if(action==='employee-edit')employeeForm(key);
    if(action==='holdings'){filters={search:'',category:'',status:'',department:'',custodian:key,location:''};navigate('register')}
    if(['assign','return','transfer'].includes(action))custodyForm(action);
    if(action==='status')statusForm();
    if(action==='retire')retireForm();
    if(action==='delete')deleteForm();
    if(action==='maintenance')maintenanceForm();
    if(action==='complete')completeForm(key);
    if(action==='maintenance-select'){
      const list=assets.filter(a=>!a.custodian_id&&a.status!=='Retired').map(a=>({value:a.id,label:a.asset_tag+' · '+a.name}));
      if(!list.length){toast('No available assets.');return}
      modal('Choose asset',choice('Asset','asset',list,list[0].value),async v=>{dialog.close();await openAsset(v.asset);tab='Maintenance & Repairs';renderDetail();maintenanceForm()},'Continue');
    }
    if(action==='document')documentForm();
    if(action==='preview')preview(key);
    if(action==='handover')handover(key);
    if(action==='print-handover')printDocument(currentDocument.title,currentDocument.html);
    if(action==='download-handover')downloadFile('asset-handover.html',documentPage(currentDocument.title,currentDocument.html),'text/html');
    if(action==='import')importForm();
    if(action==='template')csvDownload('asset-import-template.csv',csvFields,[]);
    if(action==='export')exportInventory();
    if(action==='report-csv'){const r=reportData();csvDownload(report.toLowerCase().replaceAll(' ','-')+'.csv',r.head,r.rows)}
    if(action==='report-print'){const r=reportData();printDocument(report,'<h1>'+esc(report)+'</h1><p>Prepared '+today()+'</p>'+table(r.head,r.rows.map(row=>row.map(esc))))}
  }catch(err){toast(err.message)}
});
document.addEventListener('input',e=>{if(e.target.name==='search'&&page==='register'){filters.search=e.target.value;renderRows()}});
document.addEventListener('change',e=>{
  const n=e.target.name,v=e.target.value;
  if(page==='register'&&['category','status','department','custodian','location'].includes(n)&&e.target.closest('.filters')){filters[n]=v;renderRows()}
  if(n==='days'&&e.target.closest('.portfolio')){days=Number(v);render()}
  if(n==='report'){report=v;reportEmployee='';render()}
  if(n==='reportEmployee'){reportEmployee=v;document.querySelector('#report-preview').innerHTML=reportTable()}
});
document.querySelector('#menu-button').addEventListener('click',()=>document.querySelector('#sidebar').classList.toggle('open'));
content.innerHTML='<div class="loading">Loading the asset register…</div>';
refresh().then(render);
