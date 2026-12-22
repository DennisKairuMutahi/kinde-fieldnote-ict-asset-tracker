const tkCategories=[
  'Hardware and computer maintenance','Printers and printing','Network and internet',
  'Email and Microsoft 365','User accounts and access management','Software and applications',
  'Data backup and recovery','VoIP and communication','IT support and training',
  'Cybersecurity and antivirus','Onboarding and offboarding','IT procurement and asset management',
  'Audio/visual (AV) and conferencing','CCTV and physical security','Mobile device management (MDM)',
  'Server and infrastructure','Website and domain management','ERP and business systems','General inquiry and other'
];
const tkRepairCategory=c=>[tkCategories[0],tkCategories[1],tkCategories[12]].includes(c);
const tkPriorities=['Critical','High','Medium','Low'];
const tkStatuses=['Open','Pending','In Progress','Resolved','Closed'];
const tkPresets=['Open High-Priority & Overdue Tickets','Monthly Repairs & Vendor Costs',
  'Tickets by Technician','Recurring Issues & Asset Reliability'];
let tkTickets=[],tkSettings={},tkFilter={search:'',status:'All',priority:'',quick:'',tech:'',category:'',group:true,hours:72};
let tkReport=tkPresets[0];
const tkRepair=t=>['Hardware Repair','Preventive Maintenance'].includes(t.category);
const tkDone=t=>['Resolved','Closed'].includes(t.status);
const tkHours=t=>Math.max(0,(Date.now()-Date.parse(t.created_at))/3600000)||0;
const tkStalled=(t,h=Number(tkSettings.overdue_hours)||72)=>!tkDone(t)&&tkHours(t)>h;
const tkBtn=(label,action,id='',primary=false)=>'<button type="button" class="btn '+(primary?'primary':'')+'" data-tk="'+esc(action)+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
const tkAsset=t=>t.asset_id?'<button class="tk-link" data-tk="drawer" data-id="'+esc(t.asset_id)+'">'+esc(t.asset_tag||'Asset')+'</button>':'—';
const tkTicketLink=t=>'<button class="tk-link" data-tk="detail" data-id="'+esc(t.id)+'">'+esc(t.ticket_number)+'</button>';
const tkBadge=(label,kind='')=>'<span class="tk-badge '+esc(kind)+'">'+esc(label)+'</span>';
function tkAge(t){
  if(tkDone(t))return '';
  const h=tkHours(t),warn=Number(tkSettings.aging_hours)||24,late=Number(tkSettings.overdue_hours)||72;
  return h>late?tkBadge(late+'h+ Overdue','late'):h>warn?tkBadge(warn+'h+','aging'):'';
}
function tkRecurring(t){return t.is_recurring_flag||t.parent_recurring_ticket_id
  ?tkBadge('Recurring (x'+Math.max(2,Number(t.related_count)||1)+')','repeat'):''}
async function tkLoad(){
  const r=await api('tickets');tkTickets=r.tickets;tkSettings=r.settings;
  const badge=document.querySelector('#ticket-count');if(badge)badge.textContent=tkTickets.filter(t=>t.status==='Open').length;
}
function tkCounts(){
  const count=fn=>tkTickets.filter(fn).length;
  return '<div class="tk-metrics">'+[
    ['Open',count(t=>t.status==='Open')],['Pending / In Progress',count(t=>['Pending','In Progress'].includes(t.status))],
    ['Closed / Resolved',count(tkDone)],['Overdue / Stalled',count(t=>tkStalled(t))]
  ].map(([l,n])=>metric(l,n,'Tickets')).join('')+'</div>';
}
function tkDashboard(){return '<section class="portfolio"><div class="section-heading"><div><div class="eyebrow">Service desk</div>'+
  '<h2>Ticket overview</h2></div>'+tkBtn('View tickets','navigate')+'</div>'+tkCounts()+'</section>'}
function tkPill(label,action,value,active){return '<button type="button" class="tk-pill '+(active?'active':'')+
  '" data-tk="'+action+'" data-id="'+esc(value)+'">'+esc(label)+'</button>'}
function tkPage(){
  const last=tkSettings.last_sync_at?new Date(tkSettings.last_sync_at).toLocaleString():'Never';
  return heading('Service desk','Tickets','Track support work alongside your asset register.',
    tkBtn('New ticket','new','',true))+tkCounts()+
    '<section class="portfolio tk-sync"><div><b>Last sync / refresh</b><small>'+esc(last)+' · Local register</small></div>'+
    tkBtn('Refresh / Sync Now','sync')+'<a class="btn" href="https://kinde.on.spiceworks.com/portal/" target="_blank" rel="noopener">Open Spiceworks</a></section>'+
    '<section class="register"><div class="register-head"><h2>Ticket queue</h2>'+tkBtn(tkFilter.group?'Show flat list':'Group by category','toggle-group')+'</div><div class="tk-filters">'+
    '<label class="search"><input id="tk-search" placeholder="Search ticket, title, asset tag or serial" value="'+esc(tkFilter.search)+'"></label>'+
    choice('Support category','tk-category-filter',[{value:'',label:'All support categories'},...tkCategories.map(c=>({value:c,label:c}))],tkFilter.category)+
    '<div class="tk-pills"><b>Status</b>'+['All','Open','Pending','In Progress','Resolved','Closed'].map(s=>tkPill(s,'filter-status',s,tkFilter.status===s)).join('')+'</div>'+
    '<div class="tk-pills"><b>Priority</b>'+tkPriorities.map(s=>tkPill(s,'filter-priority',s,tkFilter.priority===s)).join('')+'</div>'+
    '<div class="tk-pills"><b>Quick filters</b>'+[['My Tickets','mine'],['Overdue >24h','late24'],['Overdue >72h','late72'],['Recurring Issues','repeat']].map(([l,v])=>tkPill(l,'filter-quick',v,tkFilter.quick===v)).join('')+
    tkPill(tkFilter.tech?'Technician: '+(employees.find(e=>e.id===tkFilter.tech)?.full_name||'Selected'):'Technician','technician','',!!tkFilter.tech)+
    tkPill('Clear','clear','',false)+'</div></div><div id="tk-rows"></div></section>'+tkReportBar();
}
function tkFiltered(){
  const q=tkFilter.search.toLowerCase();
  return tkTickets.filter(t=>(!q||[t.ticket_number,t.ticket_id,t.title,t.asset_tag,t.serial_number].join(' ').toLowerCase().includes(q))&&
    (tkFilter.status==='All'||t.status===tkFilter.status)&&(!tkFilter.priority||t.priority===tkFilter.priority)&&
    (!tkFilter.category||t.support_category===tkFilter.category)&&
    (!tkFilter.tech||t.assigned_technician_id===tkFilter.tech)&&
    (!tkFilter.quick||(tkFilter.quick==='mine'?t.assigned_technician_id===localStorage.getItem('fieldnote_technician'):
      tkFilter.quick==='late24'?tkStalled(t,24):tkFilter.quick==='late72'?tkStalled(t,72):!!(t.is_recurring_flag||t.parent_recurring_ticket_id))));
}
function tkRows(){
  const node=document.querySelector('#tk-rows');if(!node)return;
  const rows=tkFiltered();
  const makeTable=list=>table(['Ticket','Category','Priority','Status','Asset','Technician','Age'],list.map(t=>[
    tkTicketLink(t)+'<small class="sub">'+esc(t.title)+'</small>'+tkRecurring(t),
    esc(t.support_category||t.category),
    tkBadge(t.priority,t.priority.toLowerCase()),tkBadge(t.status),tkAsset(t),esc(t.technician_name||'Unassigned'),
    esc(Math.floor(tkHours(t))+'h')+' '+tkAge(t)
  ]));
  node.innerHTML=tkFilter.group&&rows.length?tkCategories.map(c=>{
    const list=rows.filter(t=>t.support_category===c);
    return list.length?'<div class="register-head"><h3>'+esc(c)+' · '+list.length+'</h3></div>'+makeTable(list):'';
  }).join(''):makeTable(rows);
}
function tkAssetPanel(a){
  const rows=tkTickets.filter(t=>t.asset_id===a.id);
  return '<section class="portfolio"><div class="section-heading"><h2>Linked support tickets</h2>'+tkBtn('Report an issue','new-asset',a.id)+'</div>'+
    table(['Ticket','Title','Status'],rows.map(t=>[tkTicketLink(t),esc(t.title),tkBadge(t.status)]))+'</section>';
}
function tkForm(id='',assetId=''){
  const t=tkTickets.find(x=>x.id===id)||{},active=employees.filter(e=>e.status==='Active');
  const people=[{value:'',label:'Choose employee'},...active.map(e=>({value:e.id,label:e.full_name+' · '+e.department}))];
  const assetOptions=[{value:'',label:'No linked asset'},...assets.filter(a=>a.status!=='Retired').map(a=>({value:a.id,label:a.asset_tag+' · '+a.name}))];
  const parents=[{value:'',label:'No parent ticket'},...tkTickets.filter(x=>x.id!==id&&!x.parent_recurring_ticket_id).map(x=>({value:x.id,label:x.ticket_number+' · '+x.title}))];
  const fields=input('Title','title',t.title,'text',true)+'<label class="field full">Description<textarea name="description">'+esc(t.description||'')+'</textarea></label>'+
    choice('Category','category',tkCategories,t.support_category||tkCategories[0])+choice('Priority','priority',tkPriorities,t.priority||'Medium')+
    choice('Status','status',tkStatuses,t.status||'Open')+choice('Requester','requester_id',people,t.requester_id||assets.find(a=>a.id===assetId)?.custodian_id||'')+
    choice('Linked asset','asset_id',assetOptions,t.asset_id||assetId)+choice('Technician','assigned_technician_id',people,t.assigned_technician_id||'')+
    input('Department / room','department_or_room',t.department_or_room)+input('External ticket ID','ticket_id',t.ticket_id)+
    input('Original ticket URL','url',t.url,'url')+
    '<div class="full spec-fields" id="tk-repair-fields"><div class="eyebrow">Repair & vendor</div><div class="form-body">'+
    input('Vendor','repair_vendor',t.repair_vendor)+input('RMA / job number','repair_rma',t.repair_rma)+
    input('Estimated cost','estimated_cost',((t.estimated_cost_minor||0)/100).toFixed(2),'number')+
    input('Actual cost','actual_cost',((t.actual_cost_minor||0)/100).toFixed(2),'number')+
    choice('Currency','currency',['KES','USD','EUR','GBP'],t.currency||'KES')+'</div></div>'+
    '<label class="field full"><span><input type="checkbox" name="recurring" '+(t.is_recurring_flag?'checked':'')+'> Recurring / repeat issue</span></label>'+
    choice('Parent recurring ticket','parent_recurring_ticket_id',parents,t.parent_recurring_ticket_id||'')+
    '<div class="full tk-suggestion" id="tk-suggestion"></div><label class="field full">Public resolution notes<textarea name="resolution_notes">'+esc(t.resolution_notes||'')+'</textarea></label>';
  if(dialog.open)dialog.close();
  modal(id?'Edit '+t.ticket_number:'New ticket',fields,async v=>{
    v.is_recurring_flag=v.recurring==='on';delete v.recurring;
    const result=await api(id?'tickets/'+id:'tickets',id?'PUT':'POST',v);
    dialog.close();await refresh();
    if(selected)await openAsset(selected);else render();
    toast('Ticket saved');
    if(id&&t.status!==v.status&&result.ticket.asset_id&&tkRepair(result.ticket)&&['In Progress','Resolved','Closed'].includes(v.status))
      tkSyncPrompt(result.ticket);
  },'Save ticket');
  const form=dialog.querySelector('form');
  function suggest(){
    const cat=form.elements.category.value,asset=form.elements.asset_id.value,room=form.elements.department_or_room.value.trim().toLowerCase();
    dialog.querySelector('#tk-repair-fields').hidden=!tkRepairCategory(cat);
    const matches=tkTickets.filter(x=>x.id!==id&&tkHours(x)<=60*24&&
      ((asset&&x.asset_id===asset)||(room&&x.department_or_room?.toLowerCase()===room&&x.support_category===cat)));
    const box=dialog.querySelector('#tk-suggestion');
    box.innerHTML=matches.length>=2?'Similar issues in the last 60 days. '+tkBtn('Mark as recurring','suggest',''):'';
  }
  form.addEventListener('change',suggest);form.elements.department_or_room.addEventListener('input',suggest);suggest();
}
function tkSyncPrompt(t){
  const finish=['Resolved','Closed'].includes(t.status),action=finish?'finish':'start';
  modal(finish?'Complete asset repair':'Start asset repair',
    '<p class="full">'+(finish?'Log the repair cost and return the asset to In Stock.':'Set the linked asset to Under Repair.')+
    ' Assigned assets must be returned through the custody workflow first.</p>'+actor(),async v=>{
      await api('tickets/'+t.id+'/asset-sync','POST',{action,actor:v.actor});await refresh();render();toast('Asset lifecycle updated');
    },'Update asset');
}
function tkDetail(id){return api('tickets/'+id).then(({ticket:t,notes})=>{
  document.querySelector('#tk-overlay').hidden=true;
  const url=t.url?'<a class="btn" href="'+esc(t.url)+'" target="_blank" rel="noopener">Open original</a>':'';
  const fields='<div class="full tk-detail-summary"><b>'+esc(t.title)+'</b><p>'+esc(t.description||'')+'</p>'+
    tkBadge(t.status)+' '+tkBadge(t.priority,t.priority.toLowerCase())+' '+tkAge(t)+' '+tkRecurring(t)+'</div>'+
    '<div class="full actions">'+tkBtn('Edit ticket','edit',id)+url+(t.asset_id?tkBtn('Asset history','drawer',t.asset_id):'')+'</div>'+
    '<div class="full"><div class="eyebrow">Shift handoff notes</div>'+
    notes.map(n=>'<div class="history-row"><b>'+esc(n.author_name)+'</b> '+tkBadge(n.is_internal?'Internal':'Public')+
      '<small>'+esc(n.created_at)+' · '+esc(n.note_text)+'</small></div>').join('')+
    tkBtn('Add handoff note','note',id)+'</div>';
  if(dialog.open)dialog.close();modal(t.ticket_number,fields,async()=>{},'Close');
}).catch(e=>toast(e.message))}
function tkNote(id){
  if(dialog.open)dialog.close();
  modal('Add handoff note',input('Author','author_name','IT Department','text',true)+
    '<label class="field full">Note *<textarea name="note_text" required></textarea></label>'+
    '<label class="field full"><span><input type="checkbox" name="internal" checked> Internal note</span></label>',async v=>{
      await api('tickets/'+id+'/notes','POST',{author_name:v.author_name,note_text:v.note_text,is_internal:v.internal==='on'});
      dialog.close();await tkDetail(id);toast('Handoff note saved');
    },'Save note');
}
async function tkDrawer(id){
  try{
    const d=await api('assets/'+id),a=d.asset,linked=tkTickets.filter(t=>t.asset_id===id);
    const repairTotal=linked.filter(tkRepair).reduce((m,t)=>(m[t.currency]=(m[t.currency]||0)+t.actual_cost_minor,m),{});
    const logged=new Set(linked.map(t=>t.maintenance_log_id));
    d.maintenance.filter(m=>!logged.has(m.id)).forEach(m=>{repairTotal[a.currency]=(repairTotal[a.currency]||0)+m.repair_cost_minor});
    const cost=Object.entries(repairTotal).map(([c,n])=>money(n,c)).join(' · ')||money(0,a.currency);
    const potential=repairTotal[a.currency]&&a.purchase_cost_minor?Math.round(100*repairTotal[a.currency]/a.purchase_cost_minor):0;
    const history=[...linked.map(t=>({when:t.created_at,label:t.ticket_number+' · '+t.title,tid:t.id})),
      ...d.maintenance.map(m=>({when:m.date_sent,label:'Maintenance · '+m.issue_description}))].sort((x,y)=>y.when.localeCompare(x.when));
    if(dialog.open)dialog.close();
    const overlay=document.querySelector('#tk-overlay');overlay.hidden=false;
    overlay.innerHTML='<aside class="tk-drawer" role="dialog" aria-label="Asset history"><div class="section-heading"><h2>Asset history</h2>'+
      tkBtn('Close','drawer-close')+'</div><div class="info-grid">'+[
        ['Asset tag',a.asset_tag],['Serial',a.serial_number],['Custodian',a.custodian_name],['Status',a.status],
        ['Purchased',dateText(a.purchase_date)],['Warranty',dateText(a.warranty_expiry)]
      ].map(([k,v])=>info(k,v||'—')).join('')+'</div><section class="portfolio"><h3>Reliability</h3><p>'+
      linked.length+' lifetime tickets · '+esc(cost)+' repair costs</p><p>Purchase cost '+esc(money(a.purchase_cost_minor,a.currency))+
      ' · '+potential+'% in '+esc(a.currency)+'</p>'+(potential>=50||linked.length>=5?tkBadge('Review reliability','aging'):'')+
      '</section><h3>Ticket & maintenance history</h3>'+history.map(h=>'<div class="history-row"><small>'+esc(dateText(h.when))+
        '</small>'+(h.tid?'<button class="tk-link" data-tk="detail" data-id="'+esc(h.tid)+'">'+esc(h.label)+'</button>':esc(h.label))+'</div>').join('')+
      '<div class="actions">'+tkBtn('Open full asset','open-asset',id,true)+'</div></aside>';
  }catch(e){toast(e.message)}
}

function tkReportData(){
  if(tkReport==='Filtered ticket queue')return {
    head:['Ticket','External ID','Title','Category','Priority','Status','Asset','Requester','Technician','Created'],
    rows:tkFiltered().map(t=>[t.ticket_number,t.ticket_id,t.title,t.support_category||t.category,t.priority,t.status,t.asset_tag,
      t.requester_name,t.technician_name,t.created_at])
  };
  if(tkReport==='Tickets by support category')return {
    head:['Support category','Total','Active','Resolved / Closed'],
    rows:tkCategories.map(c=>{const list=tkTickets.filter(t=>t.support_category===c);return [c,list.length,
      list.filter(t=>!tkDone(t)).length,list.filter(tkDone).length]})
  };
  if(tkReport===tkPresets[0])return {
    head:['Ticket','Title','Priority','Status','Asset','Technician','Age (hours)'],
    rows:tkTickets.filter(t=>!tkDone(t)&&(['High','Critical'].includes(t.priority)||tkStalled(t)))
      .map(t=>[t.ticket_number,t.title,t.priority,t.status,t.asset_tag,t.technician_name,Math.floor(tkHours(t))])
  };
  if(tkReport===tkPresets[1]){
    const month=new Date().toISOString().slice(0,7);
    return {head:['Ticket','Asset','Serial','Vendor','RMA / job','Estimated','Actual','Currency','Status'],
      rows:tkTickets.filter(t=>tkRepair(t)&&t.created_at.slice(0,7)===month)
        .map(t=>[t.ticket_number,t.asset_tag,t.serial_number,t.repair_vendor,t.repair_rma,
          (t.estimated_cost_minor/100).toFixed(2),(t.actual_cost_minor/100).toFixed(2),t.currency,t.status])};
  }
  if(tkReport===tkPresets[2]){
    const groups=new Map();
    tkTickets.forEach(t=>{const k=t.technician_name||'Unassigned',g=groups.get(k)||[0,0,0];
      g[0]++;if(tkDone(t))g[1]++;else g[2]++;groups.set(k,g)});
    return {head:['Technician','Total','Resolved / Closed','Active'],rows:[...groups].map(([k,v])=>[k,...v])};
  }
  const groups=new Map();
  tkTickets.forEach(t=>{
    const k=[t.asset_tag||'No asset',t.department_or_room||'No room',t.support_category||t.category,t.currency].join('\u001f');
    const g=groups.get(k)||[0,0];g[0]++;g[1]+=t.actual_cost_minor;groups.set(k,g);
  });
  return {head:['Asset','Department / room','Category','Currency','Tickets','Actual repair cost'],
    rows:[...groups].filter(([,v])=>v[0]>1).map(([k,v])=>[...k.split('\u001f'),v[0],(v[1]/100).toFixed(2)])};
}
function tkReportBar(){
  return '<section class="portfolio tk-reports"><div class="eyebrow">Service desk reporting</div><h2>Quick export presets</h2>'+
    '<div class="tk-pills">'+[...tkPresets,'Tickets by support category','Filtered ticket queue'].map(p=>tkPill(p,'report-select',p,p===tkReport)).join('')+'</div>'+
    '<div class="actions">'+tkBtn('CSV','report-csv')+tkBtn('Excel','report-xls')+tkBtn('Print / Save PDF','report-print')+'</div></section>';
}
function tkExport(kind){
  const {head,rows}=tkReportData(),name=tkReport.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  if(kind==='csv')csvDownload(name+'.csv',head,rows);
  if(kind==='print')printDocument(tkReport,'<h1>'+esc(tkReport)+'</h1><p>Prepared '+today()+'</p>'+table(head,rows.map(r=>r.map(esc))));
  if(kind==='xls'){
    const cells=r=>'<Row>'+r.map(v=>'<Cell><Data ss:Type="String">'+esc(v)+'</Data></Cell>').join('')+'</Row>';
    const xml='<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>'+
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
      '<Worksheet ss:Name="Tickets"><Table>'+[head,...rows].map(cells).join('')+'</Table></Worksheet></Workbook>';
    downloadFile(name+'.xls',xml,'application/vnd.ms-excel');
  }
}
function tkSyncModal(){
  if(dialog.open)dialog.close();
  modal('Refresh or import tickets','<p class="full">Refresh the local register or import a CSV exported from your helpdesk. No automatic Spiceworks connection is configured.</p>'+
    '<div class="full actions">'+tkBtn('Refresh local register','refresh')+tkBtn('Import CSV','import')+'</div>',async()=>{},'Close');
}
function tkImport(){
  let records=[];
  if(dialog.open)dialog.close();
  modal('Import helpdesk CSV','<p class="full">Use the template or a CSV with matching column names. Existing external ticket IDs are updated. Employee and asset references must match the register.</p>'+
    '<div class="full">'+tkBtn('Download template','template')+'</div>'+
    '<label class="field full">CSV file<input type="file" name="csv" accept=".csv,text/csv" required></label>'+
    '<p class="full" id="tk-preview">No file selected.</p>',async()=>{
      if(!records.length)throw Error('Choose a valid CSV first.');
      let ok=0,fail=[];
      for(let i=0;i<records.length;i+=25){
        const r=await api('tickets/import','POST',{rows:records.slice(i,i+25)});
        r.results.forEach(x=>{if(x.ok)ok++;else fail.push('Row '+(i+x.index+2)+': '+x.error)});
      }
      await refresh();render();records=[];
      if(fail.length){dialog.querySelector('#tk-preview').textContent=ok+' imported. '+fail.join(' · ');throw Error('Some rows were skipped. Review the results.')}
      toast(ok+' tickets imported');
    },'Import tickets');
  dialog.querySelector('[name=csv]').onchange=async e=>{
    records=[];const preview=dialog.querySelector('#tk-preview');
    try{
      const f=e.target.files[0];if(!f||f.size>2000000)throw Error('Choose a CSV under 2 MB.');
      const rows=parseCSV(await f.text()),keys=rows.shift().map(v=>v.trim().toLowerCase().replace(/[ /-]+/g,'_'));
      const aliases={id:'ticket_id',summary:'title',requester:'requester',assignee:'technician',asset:'asset_tag',created:'created_at'};
      const names=keys.map(k=>aliases[k]||k);
      for(const k of ['ticket_id','title','requester'])if(!names.includes(k))throw Error('Missing column: '+k);
      const parsed=rows.filter(r=>r.some(Boolean)).map((r,i)=>{
        const v=Object.fromEntries(names.map((k,j)=>[k,(r[j]||'').trim()]));
        const findPerson=s=>employees.find(e=>[e.email,e.full_name].some(x=>x?.toLowerCase()===s?.toLowerCase()));
        const person=findPerson(v.requester),tech=v.technician?findPerson(v.technician):null;
        const asset=v.asset_tag||v.serial_number?assets.find(a=>(v.asset_tag&&a.asset_tag.toLowerCase()===v.asset_tag.toLowerCase())||
          (v.serial_number&&a.serial_number?.toLowerCase()===v.serial_number.toLowerCase())):null;
        if(!person||(v.technician&&!tech)||((v.asset_tag||v.serial_number)&&!asset))throw Error('Row '+(i+2)+': employee or asset not found.');
        const canonical=(s,list,fallback)=>s?(list.find(x=>x.toLowerCase()===s.toLowerCase())||s):fallback;
        return {...v,requester_id:person.id,assigned_technician_id:tech?.id||'',asset_id:asset?.id||'',
          category:canonical(v.category,tkCategories,'General inquiry and other'),priority:canonical(v.priority,tkPriorities,'Medium'),
          status:canonical(v.status,tkStatuses,'Open'),currency:v.currency||'KES'};
      });
      if(!parsed.length||parsed.length>500)throw Error('Import 1–500 rows.');
      records=parsed;preview.textContent=records.length+' rows ready for import.';
    }catch(err){preview.textContent=err.message}
  };
}
document.addEventListener('input',e=>{if(e.target.id==='tk-search'){tkFilter.search=e.target.value;tkRows()}});
document.addEventListener('click',async e=>{
  const el=e.target.closest('[data-tk]');
  if(!el){if(e.target.id==='tk-overlay')document.querySelector('#tk-overlay').hidden=true;return}
  const action=el.dataset.tk,id=el.dataset.id;
  try{
    if(action==='navigate')navigate('tickets');
    if(action==='new')tkForm();
    if(action==='new-asset')tkForm('',id);
    if(action==='edit')tkForm(id);
    if(action==='detail')await tkDetail(id);
    if(action==='note')tkNote(id);
    if(action==='drawer')await tkDrawer(id);
    if(action==='drawer-close')document.querySelector('#tk-overlay').hidden=true;
    if(action==='open-asset'){document.querySelector('#tk-overlay').hidden=true;await openAsset(id)}
    if(action==='suggest')dialog.querySelector('[name=recurring]').checked=true;
    if(action==='filter-status'){tkFilter.status=id;render()}
    if(action==='filter-priority'){tkFilter.priority=tkFilter.priority===id?'':id;render()}
    if(action==='filter-quick'){
      if(id==='mine'&&!localStorage.getItem('fieldnote_technician')){tkTechnician(true);return}
      tkFilter.quick=tkFilter.quick===id?'':id;render();
    }
    if(action==='technician')tkTechnician();
    if(action==='toggle-group'){tkFilter.group=!tkFilter.group;render()}
    if(action==='clear'){tkFilter={search:'',status:'All',priority:'',quick:'',tech:'',category:'',group:true,hours:72};render()}
    if(action==='sync')tkSyncModal();
    if(action==='refresh'){await api('tickets/refresh','POST',{});if(dialog.open)dialog.close();await refresh();render();toast('Local ticket register refreshed')}
    if(action==='import')tkImport();
    if(action==='template')csvDownload('ticket-import-template.csv',
      ['ticket_id','title','description','category','priority','status','requester','technician','asset_tag','serial_number','department_or_room','url','created_at','repair_vendor','repair_rma','estimated_cost','actual_cost','currency'],[]);
    if(action==='report-select'){tkReport=id;render()}
    if(action.startsWith('report-'))tkExport(action.slice(7));
  }catch(err){toast(err.message)}
});
document.addEventListener('change',e=>{
  if(e.target.name==='tk-category-filter'){tkFilter.category=e.target.value;tkRows()}
});
function tkTechnician(mine=false){
  if(dialog.open)dialog.close();
  modal(mine?'Choose your technician filter':'Filter by technician',
    choice('Technician','technician',[{value:'',label:'All technicians'},...employees.filter(e=>e.status==='Active')
      .map(e=>({value:e.id,label:e.full_name}))],tkFilter.tech||localStorage.getItem('fieldnote_technician')||''),
    async v=>{if(mine&&!v.technician)throw Error('Choose a technician.');
      if(mine){localStorage.setItem('fieldnote_technician',v.technician);tkFilter.quick='mine'}
      else tkFilter.tech=v.technician;
      dialog.close();render();
    },'Apply filter');
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelector('#tk-overlay').hidden=true});
