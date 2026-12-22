import { normalizeCategory, legacyCategory } from './ticket-categories.js';
const priorities=['Low','Medium','High','Critical'];
const statuses=['Open','Pending','In Progress','Resolved','Closed'];
const repairs=['Hardware Repair','Preventive Maintenance'];
const sql=(db,s,...v)=>db.prepare(s).bind(...v);
const one=(db,s,...v)=>sql(db,s,...v).first();
const all=async(db,s,...v)=>(await sql(db,s,...v).all()).results;
const err=(message,status=400)=>Object.assign(new Error(message),{status});
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const now=()=>new Date().toISOString();
const uuid=()=>crypto.randomUUID();
function text(d,k,required=false,max=2000){
  const v=d[k]??'';
  if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw err('Invalid '+k.replaceAll('_',' ')+'.');
  return v.trim();
}
function amount(v){
  const s=String(v||'0');
  if(!/^\d{1,10}(\.\d{1,2})?$/.test(s))throw err('Enter a nonnegative cost with up to two decimal places.');
  return Math.round(Number(s)*100);
}
function timestamp(v){
  if(!v)return now();
  const d=new Date(v);if(Number.isNaN(d.getTime()))throw err('Invalid date.');
  return d.toISOString();
}
function link(v){
  if(!v)return null;
  let u;try{u=new URL(v)}catch{throw err('Enter a full ticket URL.')}
  if(!['https:','http:'].includes(u.protocol))throw err('Enter a web URL.');
  return u.href;
}
const select=`SELECT t.*,a.asset_tag,a.serial_number,a.name AS asset_name,
  r.full_name AS requester_name,e.full_name AS technician_name,
  (SELECT COUNT(*) FROM tickets x WHERE julianday(x.created_at)>=julianday('now','-60 days')
    AND ((t.asset_id IS NOT NULL AND x.asset_id=t.asset_id)
      OR (coalesce(t.department_or_room,'')<>'' AND x.department_or_room=t.department_or_room
        AND coalesce(x.support_category,x.category)=coalesce(t.support_category,t.category)))) AS related_count
  FROM tickets t LEFT JOIN assets a ON a.id=t.asset_id
  JOIN employees r ON r.id=t.requester_id LEFT JOIN employees e ON e.id=t.assigned_technician_id`;
async function getTicket(db,id){
  const t=await one(db,select+' WHERE t.id=?',id);
  if(!t)throw err('Ticket not found.',404);
  return t;
}
async function fields(db,d,id=null){
  const incoming=text(d,'category',true),supportCategory=normalizeCategory(incoming);
  const previous=id?await one(db,'SELECT category,support_category FROM tickets WHERE id=?',id):null;
  const category=legacyCategory(supportCategory,previous?.category||incoming);
  const priority=text(d,'priority',true),status=text(d,'status',true);
  if(!supportCategory||!category||!priorities.includes(priority)||!statuses.includes(status))throw err('Choose a valid category, priority and status.');
  const requester=text(d,'requester_id',true),asset=text(d,'asset_id')||null,tech=text(d,'assigned_technician_id')||null;
  if(!await one(db,'SELECT id FROM employees WHERE id=?',requester))throw err('Requester not found.');
  if(tech&&!await one(db,"SELECT id FROM employees WHERE id=? AND status='Active'",tech))throw err('Choose an active technician.');
  if(asset&&!await one(db,'SELECT id FROM assets WHERE id=? AND removed_at IS NULL',asset))throw err('Asset not found.');
  const parent=text(d,'parent_recurring_ticket_id')||null;
  if(parent&&(parent===id||!await one(db,'SELECT id FROM tickets WHERE id=? AND parent_recurring_ticket_id IS NULL',parent)))
    throw err('Choose a root recurring ticket.');
  const currency=text(d,'currency')||'KES';
  if(!['KES','USD','EUR','GBP'].includes(currency))throw err('Invalid currency.');
  return [text(d,'ticket_id')||null,link(text(d,'url')),text(d,'title',true,250),text(d,'description',false,12000),
    category,priority,status,asset,requester,text(d,'department_or_room')||null,tech,
    repairs.includes(category)?text(d,'repair_vendor')||null:null,repairs.includes(category)?text(d,'repair_rma')||null:null,
    repairs.includes(category)?amount(d.estimated_cost):0,repairs.includes(category)?amount(d.actual_cost):0,currency,
    d.is_recurring_flag||parent?1:0,parent,text(d,'resolution_notes',false,8000)||null,supportCategory];
}
async function save(db,d,id=null,importing=false){
  const values=await fields(db,d,id),time=now(),status=values[6];
  const closed=['Resolved','Closed'].includes(status)?time:null;
  if(id){
    const prev=await getTicket(db,id);
    await sql(db,`UPDATE tickets SET ticket_id=?,url=?,title=?,description=?,category=?,priority=?,status=?,asset_id=?,
      requester_id=?,department_or_room=?,assigned_technician_id=?,repair_vendor=?,repair_rma=?,estimated_cost_minor=?,
      actual_cost_minor=?,currency=?,is_recurring_flag=?,parent_recurring_ticket_id=?,resolution_notes=?,support_category=?,updated_at=?,
      closed_at=? WHERE id=?`,...values,time,closed?(prev.closed_at||time):null,id).run();
    return await getTicket(db,id);
  }
  const n=await one(db,"UPDATE system_settings SET value=CAST(value AS INTEGER)+1 WHERE key='next_ticket_number' RETURNING CAST(value AS INTEGER)-1 AS n");
  const key=uuid(),number='TKT-'+String(n.n).padStart(4,'0'),created=importing?timestamp(d.created_at):time;
  await sql(db,`INSERT INTO tickets(id,ticket_number,ticket_id,url,title,description,category,priority,status,asset_id,
    requester_id,department_or_room,assigned_technician_id,repair_vendor,repair_rma,estimated_cost_minor,actual_cost_minor,
    currency,is_recurring_flag,parent_recurring_ticket_id,resolution_notes,support_category,created_at,updated_at,closed_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,key,number,...values,created,time,closed).run();
  return await getTicket(db,key);
}
export async function ticketRequest({request,env,params}){
  const db=env.DB,p=Array.isArray(params.path)?params.path:String(params.path||'').split('/').filter(Boolean);
  if(!db)return json({error:'Database binding DB is missing.'},503);
  try{
    if(request.method==='GET'&&p.length===1){
      const tickets=await all(db,select+' ORDER BY t.created_at DESC');
      const settings=Object.fromEntries((await all(db,'SELECT key,value FROM system_settings')).map(x=>[x.key,x.value]));
      return json({tickets,settings});
    }
    if(request.method==='GET'&&p.length===2){
      const ticket=await getTicket(db,p[1]);
      const notes=await all(db,'SELECT * FROM ticket_handoff_notes WHERE ticket_id=? ORDER BY created_at DESC',ticket.id);
      return json({ticket,notes});
    }
    const raw=await request.text();if(raw.length>1000000)throw err('Request too large.',413);
    let d;try{d=JSON.parse(raw||'{}')}catch{throw err('Invalid request.')}
    if(request.method==='POST'&&p[1]==='refresh'){
      const time=now();await sql(db,"UPDATE system_settings SET value=? WHERE key='last_sync_at'",time).run();
      return json({last_sync_at:time});
    }
    if(request.method==='POST'&&p[1]==='import'){
      if(!Array.isArray(d.rows)||!d.rows.length||d.rows.length>25)throw err('Import 1–25 rows per batch.');
      const results=[];
      for(let i=0;i<d.rows.length;i++){
        try{
          const row=d.rows[i],external=text(row,'ticket_id',true);
          const existing=await one(db,'SELECT id FROM tickets WHERE ticket_id=?',external);
          const t=await save(db,row,existing?.id||null,true);results.push({index:i,ok:true,ticket_number:t.ticket_number});
        }catch(e){results.push({index:i,ok:false,error:e.status?e.message:'Could not import row.'})}
      }
      const time=now();await sql(db,"UPDATE system_settings SET value=? WHERE key='last_sync_at'",time).run();
      return json({results,last_sync_at:time});
    }
    if(request.method==='POST'&&p.length===1)return json({ticket:await save(db,d)},201);
    if(request.method==='PUT'&&p.length===2)return json({ticket:await save(db,d,p[1])});
    if(request.method==='POST'&&p[2]==='notes'){
      await getTicket(db,p[1]);
      await sql(db,'INSERT INTO ticket_handoff_notes VALUES(?,?,?,?,?,?)',uuid(),p[1],text(d,'author_name',true),
        text(d,'note_text',true,4000),d.is_internal===false?0:1,now()).run();
      return json({ok:true},201);
    }
    if(request.method==='POST'&&p[2]==='asset-sync'){
      const t=await getTicket(db,p[1]),actor=text(d,'actor',true);
      if(!t.asset_id||!repairs.includes(t.category))throw err('A linked repair ticket is required.');
      const a=await one(db,'SELECT * FROM assets WHERE id=?',t.asset_id);
      if(!a||a.custodian_id)throw err('Return the assigned asset before changing its repair status.',409);
      const time=now();
      if(d.action==='start'&&t.status==='In Progress'){
        const r=await sql(db,`UPDATE assets SET status='Under Repair',updated_at=?,last_actor=?,last_action='Status Changed',
          last_note=? WHERE id=? AND custodian_id IS NULL AND status IN ('In Stock','Under Repair')`,
          time,actor,'Repair ticket '+t.ticket_number,a.id).run();
        if(!r.meta.changes)throw err('Asset cannot enter repair from its current status.',409);
        return json({ok:true});
      }
      if(d.action==='finish'&&['Resolved','Closed'].includes(t.status)){
        if(t.maintenance_log_id)return json({ok:true,already_logged:true});
        if(a.status!=='Under Repair'&&a.status!=='In Stock')throw err('Review the asset status first.',409);
        if(t.currency!==a.currency&&t.actual_cost_minor)throw err('Repair cost currency must match the asset currency before logging maintenance.',409);
        const log=uuid(),date=time.slice(0,10),sent=t.created_at.slice(0,10);
        await db.batch([
          sql(db,`INSERT INTO maintenance_logs(id,asset_id,issue_description,repair_vendor,repair_cost_minor,date_sent,date_returned,status)
            VALUES(?,?,?,?,?,?,?,'Completed')`,log,a.id,t.title+' ('+t.ticket_number+')',t.repair_vendor||'',t.actual_cost_minor,sent,date),
          sql(db,'UPDATE tickets SET maintenance_log_id=?,updated_at=? WHERE id=?',log,time,t.id),
          sql(db,`UPDATE assets SET status='In Stock',updated_at=?,last_actor=?,last_action='Repaired',last_note=?
            WHERE id=? AND custodian_id IS NULL AND status IN ('Under Repair','In Stock')`,time,actor,'Repair completed: '+t.ticket_number,a.id)
        ]);
        return json({ok:true});
      }
      throw err('This action does not match the ticket status.');
    }
    return json({error:'Endpoint not found.'},404);
  }catch(e){
    const m=String(e.message||'');
    return json({error:e.status?m:m.includes('UNIQUE constraint')?'That external ticket ID is already in use.':'Ticket request could not be completed.'},
      e.status||(m.includes('UNIQUE constraint')?409:500));
  }
}
