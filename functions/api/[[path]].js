import { ticketRequest } from '../../src/tickets-api.js';
const categories = ['Laptop','Desktop','Server','Network Gear','Software License','Mobile/Peripheral'];
const statuses = ['In Stock','Assigned','Under Repair','Lost/Stolen','Retired'];
const types = ['Receipt','Warranty','Handover Form','Disposal Cert'];
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const query = (db, sql, ...args) => db.prepare(sql).bind(...args);
const one = (db, sql, ...args) => query(db, sql, ...args).first();
const many = async (db, sql, ...args) => (await query(db, sql, ...args).all()).results;
const response = (data, status = 200) => Response.json(data, { status, headers: {'Cache-Control':'no-store'} });
function str(data, key, required = false, max = 500) {
  const value = data[key] ?? '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw fail('Invalid ' + key.replaceAll('_',' ') + '.');
  return value.trim();
}
function date(data, key, required = false) {
  const value = str(data, key, required);
  if (value && (!/^\d{4}-\d\d-\d\d$/.test(value) || Number.isNaN(Date.parse(value)) ||
      new Date(value).toISOString().slice(0,10) !== value)) throw fail('Invalid date: ' + key);
  return value;
}
function minor(value) {
  const s = String(value ?? '0');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s)) throw fail('Enter a nonnegative amount with up to two decimal places.');
  return Math.round(Number(s) * 100);
}
function assetValues(data) {
  const category = str(data,'category',true);
  const currency = str(data,'currency',true);
  if (!categories.includes(category) || !['KES','USD','EUR','GBP'].includes(currency)) throw fail('Choose a valid category and currency.');
  const purchase = date(data,'purchase_date'), warranty = date(data,'warranty_expiry');
  if (purchase && warranty && warranty < purchase) throw fail('Warranty cannot end before purchase.');
  const lifespan = data.expected_lifespan_months === '' || data.expected_lifespan_months == null ? null : Number(data.expected_lifespan_months);
  if (lifespan !== null && (!Number.isInteger(lifespan) || lifespan < 1 || lifespan > 1200)) throw fail('Invalid lifespan.');
  const details = data.specs_or_license_details ?? {};
  if (!details || typeof details !== 'object' || Array.isArray(details) || JSON.stringify(details).length > 12000) throw fail('Invalid specifications.');
  if (details.renewal_date) date(details,'renewal_date');
  return [str(data,'name',true), category, str(data,'brand'), str(data,'model'), str(data,'serial_number'),
    str(data,'location',true), str(data,'department'), purchase, str(data,'vendor'), str(data,'po_invoice_ref'),
    minor(data.purchase_cost), currency, warranty, lifespan, JSON.stringify(details)];
}
async function assetById(db, key) {
  const a = await one(db, `SELECT a.*, e.full_name AS custodian_name,e.email AS custodian_email
    FROM assets a LEFT JOIN employees e ON e.id=a.custodian_id WHERE a.id=? OR a.legacy_id=? LIMIT 1`, key, /^\d+$/.test(key) ? Number(key) : -1);
  if (!a) throw fail('Asset not found.',404);
  return a;
}
async function nextTag(db) {
  const reusable=await one(db,`SELECT a.asset_tag FROM assets a WHERE a.status='Retired'
    AND a.asset_tag GLOB 'AST-[0-9]*' AND NOT EXISTS(SELECT 1 FROM assets b
      WHERE b.asset_tag=a.asset_tag AND b.status<>'Retired') ORDER BY a.updated_at LIMIT 1`);
  if (reusable) return reusable.asset_tag;
  for (let i=0;i<100;i++) {
    const n = await one(db,'UPDATE tag_sequence SET next_value=next_value+1 WHERE id=1 RETURNING next_value-1 AS n');
    const tag = 'AST-' + String(n.n).padStart(4,'0');
    if (!await one(db,"SELECT id FROM assets WHERE asset_tag=? AND status<>'Retired'",tag)) return tag;
  }
  throw fail('Could not allocate a tag. Please retry.',409);
}
async function create(db, data, importing=false) {
  const values = assetValues(data), actor = str(data,'actor',true);
  const tag = str(data,'asset_tag') || await nextTag(db), key = id(), time = now();
  const statements=[query(db,`INSERT INTO assets(id,asset_tag,name,category,brand,model,serial_number,location,department,
    purchase_date,vendor,po_invoice_ref,purchase_cost_minor,currency,warranty_expiry,expected_lifespan_months,
    specs_or_license_details,status,created_at,updated_at,last_actor,last_note)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'In Stock',?,?,?,'Asset registered')`,key,tag,...values,time,time,actor)];
  const status=importing ? str(data,'status') || 'In Stock' : 'In Stock';
  if (!statuses.includes(status)) throw fail('Invalid imported status.');
  if (status==='Assigned') {
    const email=str(data,'email',true), name=str(data,'custodian',true), department=str(data,'department',true);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail('An assigned row needs a valid employee email.');
    const existing=await one(db,'SELECT status FROM employees WHERE email=?',email);
    if (existing?.status==='Offboarded') throw fail('The employee is offboarded.',409);
    statements.push(query(db,`INSERT INTO employees(id,full_name,email,department,status) VALUES(?,?,?,?,'Active')
      ON CONFLICT(email) DO NOTHING`,id(),name,email,department));
    statements.push(query(db,`INSERT INTO assignments(id,asset_id,employee_id,assigned_at,assigned_by,location)
      SELECT ?,?,id,?,?,? FROM employees WHERE email=? AND status='Active'`,id(),key,time,actor,str(data,'location',true),email));
    statements.push(query(db,`UPDATE assets SET status='Assigned',custodian_id=(SELECT id FROM employees WHERE email=?),
      department=(SELECT department FROM employees WHERE email=?),last_action='Assigned',last_note='Imported custody'
      WHERE id=? AND EXISTS(SELECT 1 FROM employees WHERE email=? AND status='Active')`,email,email,key,email));
  } else if (status!=='In Stock') {
    statements.push(query(db,`UPDATE assets SET status=?,last_action='Status Changed',last_note='Imported status' WHERE id=?`,status,key));
  }
  const results=await db.batch(statements);
  if (status==='Assigned' && !results.at(-1).meta.changes) throw fail('Employee is offboarded.',409);
  return await assetById(db,key);
}
export async function onRequest({request,env,params}) {
  const segments=Array.isArray(params.path)?params.path:String(params.path||'').split('/').filter(Boolean);
  if(segments[0]==='tickets')return ticketRequest({request,env,params:{path:segments}});
  if (!env.DB) return response({error:'Database binding DB is missing.'},503);
  const db=env.DB, p=Array.isArray(params.path) ? params.path : String(params.path || '').split('/').filter(Boolean);
  const method=request.method;
  try {
    if (method==='GET' && p[0]==='assets' && p.length===1) {
      const assets=await many(db,`SELECT a.*,e.full_name AS custodian_name,e.email AS custodian_email FROM assets a
        LEFT JOIN employees e ON e.id=a.custodian_id WHERE a.removed_at IS NULL ORDER BY a.created_at DESC,a.id`);
      return response({assets});
    }
    if (method==='GET' && p[0]==='employees' && p.length===1)
      return response({employees:await many(db,'SELECT * FROM employees ORDER BY full_name')});
    if (method==='GET' && p[0]==='maintenance' && p.length===1)
      return response({maintenance:await many(db,`SELECT m.*,a.asset_tag,a.name,a.currency FROM maintenance_logs m
        JOIN assets a ON a.id=m.asset_id ORDER BY m.date_sent DESC`)});
    if (method==='GET' && p[0]==='documents' && p[1]) {
      const doc=await one(db,'SELECT * FROM attachments WHERE id=?',p[1]);
      if (!doc) throw fail('Document not found.',404);
      return new Response(new Uint8Array(doc.file_data),{headers:{'Content-Type':doc.mime_type,
        'Content-Disposition':"inline; filename*=UTF-8''"+encodeURIComponent(doc.file_name),'Cache-Control':'no-store'}});
    }
    if (method==='GET' && p[0]==='assets' && p.length===2) {
      const asset=await assetById(db,p[1]), key=asset.id;
      const [audit,assignments,maintenance,documents]=await Promise.all([
        many(db,'SELECT * FROM audit_logs WHERE asset_id=? ORDER BY timestamp DESC,id DESC',key),
        many(db,`SELECT s.*,e.full_name,e.email,e.department FROM assignments s JOIN employees e ON e.id=s.employee_id
          WHERE s.asset_id=? ORDER BY s.assigned_at DESC`,key),
        many(db,'SELECT * FROM maintenance_logs WHERE asset_id=? ORDER BY date_sent DESC',key),
        many(db,'SELECT id,file_name,file_type,file_url,uploaded_at,mime_type FROM attachments WHERE asset_id=? ORDER BY uploaded_at DESC',key)
      ]);
      return response({asset,audit,assignments,maintenance,documents});
    }
    const data=await request.json().catch(()=>({}));
    const actor=()=>str(data,'actor',true);
    if (method==='POST' && p[0]==='employees' && p.length===1) {
      const email=str(data,'email',true);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail('Enter a valid email.');
      const status=str(data,'status') || 'Active';
      if (!['Active','Offboarded'].includes(status)) throw fail('Invalid employee status.');
      await query(db,'INSERT INTO employees(id,full_name,email,department,job_title,status) VALUES(?,?,?,?,?,?)',
        id(),str(data,'full_name',true),email,str(data,'department',true),str(data,'job_title'),status).run();
      return response({ok:true},201);
    }
    if (method==='PUT' && p[0]==='employees' && p.length===2) {
      const status=str(data,'status',true);
      if (!['Active','Offboarded'].includes(status)) throw fail('Invalid employee status.');
      if (status==='Offboarded' && await one(db,'SELECT id FROM assets WHERE custodian_id=? LIMIT 1',p[1]))
        throw fail('Return or transfer this employee’s assets before offboarding.',409);
      const email=str(data,'email',true);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail('Enter a valid email.');
      const result=await query(db,'UPDATE employees SET full_name=?,email=?,department=?,job_title=?,status=? WHERE id=?',
        str(data,'full_name',true),email,str(data,'department',true),str(data,'job_title'),status,p[1]).run();
      if (!result.meta.changes) throw fail('Employee not found.',404);
      return response({ok:true});
    }
    if (method==='POST' && p[0]==='assets' && p[1]==='import') {
      if (!Array.isArray(data.rows) || data.rows.length<1 || data.rows.length>10) throw fail('Import 1–10 rows per request.');
      const results=[];
      for (let i=0;i<data.rows.length;i++) {
        try { await create(db,{...data.rows[i],actor:actor()},true); results.push({index:i,ok:true}); }
        catch (e) { results.push({index:i,ok:false,error:e.status ? e.message : 'Duplicate tag or serial, or database error.'}); }
      }
      return response({results});
    }
    if (method==='POST' && p[0]==='assets' && p.length===1) return response({asset:await create(db,data)},201);
    if (p[0]==='assets' && p[1]) {
      const a=await assetById(db,p[1]), key=a.id, time=now(), who=actor();
      if (a.removed_at) throw fail('This asset was removed from the register.',409);
      if (method==='PUT' && p.length===2) {
        const values=assetValues(data);
        await query(db,`UPDATE assets SET name=?,category=?,brand=?,model=?,serial_number=?,location=?,department=?,
          purchase_date=?,vendor=?,po_invoice_ref=?,purchase_cost_minor=?,currency=?,warranty_expiry=?,
          expected_lifespan_months=?,specs_or_license_details=?,updated_at=?,last_actor=?,last_action='Edited',last_note=? WHERE id=?`,
          ...values,time,who,str(data,'note') || 'Asset details updated',key).run();
        return response({ok:true});
      }
      if (method==='DELETE' && p.length===2) {
        const result=await query(db,`UPDATE assets SET status='Retired',removed_at=?,updated_at=?,last_actor=?,last_action='Status Changed',
          last_note=? WHERE id=? AND status='In Stock' AND custodian_id IS NULL AND removed_at IS NULL
          AND NOT EXISTS(SELECT 1 FROM assignments WHERE asset_id=assets.id)
          AND NOT EXISTS(SELECT 1 FROM maintenance_logs WHERE asset_id=assets.id)
          AND NOT EXISTS(SELECT 1 FROM attachments WHERE asset_id=assets.id)
            AND NOT EXISTS(SELECT 1 FROM tickets WHERE asset_id=assets.id)
          AND NOT EXISTS(SELECT 1 FROM audit_logs WHERE asset_id=assets.id AND action_type NOT IN ('Created','Edited'))`,
          time,time,who,str(data,'note',true),key).run();
        if (!result.meta.changes) throw fail('Only unused, newly registered assets can be deleted. Retire assets with history instead.',409);
        return response({ok:true});
      }
      if (method==='POST' && p[2]==='status') {
        const status=str(data,'status',true);
        if (!statuses.includes(status) || status==='Assigned' || a.custodian_id) throw fail('Return the asset before changing its status.',409);
        await query(db,`UPDATE assets SET status=?,updated_at=?,last_actor=?,last_action='Status Changed',last_note=?
          WHERE id=? AND custodian_id IS NULL`,status,time,who,str(data,'note',true),key).run();
        return response({ok:true});
      }
      if (method==='POST' && ['assignments','transfer'].includes(p[2])) {
        const employee=await one(db,"SELECT * FROM employees WHERE id=? AND status='Active'",str(data,'employee_id',true));
        if (!employee) throw fail('Choose an active employee.');
        const transfer=p[2]==='transfer', location=str(data,'location',true), assignment=id();
        if ((!transfer && a.status!=='In Stock') || (transfer && !a.custodian_id)) throw fail('Asset is not available for this action.',409);
        const statements=[];
        if (transfer) statements.push(query(db,`UPDATE assignments SET returned_at=?,returned_by=?,return_note='Transferred'
          WHERE asset_id=? AND returned_at IS NULL AND employee_id=?`,time,who,key,a.custodian_id));
        statements.push(query(db,`INSERT INTO assignments(id,asset_id,employee_id,assigned_at,assigned_by,location)
          SELECT ?,id,?,?,?,? FROM assets WHERE id=? AND `+(transfer ? 'custodian_id=?' : "status='In Stock' AND custodian_id IS NULL"),
          assignment,employee.id,time,who,location,key,...(transfer ? [a.custodian_id] : [])));
        statements.push(query(db,`UPDATE assets SET status='Assigned',custodian_id=?,department=?,location=?,updated_at=?,
          last_actor=?,last_action=?,last_note=? WHERE id=? AND EXISTS(SELECT 1 FROM assignments WHERE id=?)`,
          employee.id,employee.department,location,time,who,transfer?'Transferred':'Assigned',str(data,'note'),key,assignment));
        const results=await db.batch(statements);
        if (!results.at(-1).meta.changes) throw fail('Asset changed. Refresh and try again.',409);
        return response({assignment_id:assignment});
      }
      if (method==='POST' && p[2]==='return') {
        const status=str(data,'status',true);
        if (!['In Stock','Under Repair'].includes(status) || !a.custodian_id) throw fail('No active custody to return.',409);
        const note=str(data,'note',true);
        const results=await db.batch([
          query(db,'UPDATE assignments SET returned_at=?,returned_by=?,return_note=? WHERE asset_id=? AND returned_at IS NULL',time,who,note,key),
          query(db,`UPDATE assets SET status=?,custodian_id=NULL,department='',updated_at=?,last_actor=?,last_action='Returned',
            last_note=? WHERE id=? AND custodian_id IS NOT NULL`,status,time,who,note,key)
        ]);
        if (!results[1].meta.changes) throw fail('No active custody to return.',409);
        return response({ok:true});
      }
      if (method==='POST' && p[2]==='acknowledge') {
        const assignment=str(data,'assignment_id',true), signer=str(data,'signer',true);
        if (data.acknowledged !== true) throw fail('Confirm the acknowledgment.');
        const results=await db.batch([
          query(db,`UPDATE assignments SET acknowledged_at=?,acknowledged_by=? WHERE id=? AND asset_id=? AND acknowledged_at IS NULL`,time,signer,assignment,key),
          query(db,`INSERT INTO audit_logs SELECT ?,?,?,'Edited',NULL,?,?,? FROM assignments
            WHERE id=? AND asset_id=? AND acknowledged_at=?`,id(),key,who,JSON.stringify({assignment_id:assignment,signer}),'Handover acknowledged',time,assignment,key,time)
        ]);
        if (!results[0].meta.changes) throw fail('Handover already acknowledged or not found.',409);
        return response({ok:true});
      }
      if (method==='POST' && p[2]==='maintenance') {
        const sent=date(data,'date_sent',true), returned=date(data,'date_returned');
        if (returned && returned<sent) throw fail('Return date cannot precede sent date.');
        if (a.custodian_id) throw fail('Return the asset before logging a repair.',409);
        const status=returned?'Completed':'In Progress';
        const log=id();
        const statements=[query(db,'INSERT INTO maintenance_logs VALUES(?,?,?,?,?,?,?,?)',log,key,str(data,'issue_description',true),
          str(data,'repair_vendor'),minor(data.repair_cost),sent,returned,status),
          query(db,'INSERT INTO audit_logs VALUES(?,?,?,\'Edited\',NULL,?,?,?)',id(),key,who,JSON.stringify({maintenance_id:log,status}),'Maintenance logged',time)];
        if (!returned) statements.push(query(db,`UPDATE assets SET status='Under Repair',updated_at=?,last_actor=?,last_action='Status Changed',last_note='Sent for repair' WHERE id=? AND custodian_id IS NULL`,time,who,key));
        await db.batch(statements);
        return response({ok:true},201);
      }
      if (method==='PUT' && p[2]==='maintenance' && p[3]) {
        const returned=date(data,'date_returned',true);
        const log=await one(db,'SELECT * FROM maintenance_logs WHERE id=? AND asset_id=? AND status=\'In Progress\'',p[3],key);
        if (!log || returned<log.date_sent) throw fail('Invalid maintenance return date.');
        await db.batch([
          query(db,"UPDATE maintenance_logs SET date_returned=?,status='Completed' WHERE id=? AND asset_id=?",returned,p[3],key),
          query(db,`INSERT INTO audit_logs VALUES(?,?,?,'Repaired',NULL,?,?,?)`,id(),key,who,JSON.stringify({maintenance_id:p[3],date_returned:returned}),'Repair completed',time),
          query(db,`UPDATE assets SET status='In Stock',updated_at=?,last_actor=?,last_action='Repaired',last_note='Repair completed'
            WHERE id=? AND status='Under Repair' AND NOT EXISTS(SELECT 1 FROM maintenance_logs WHERE asset_id=? AND status='In Progress')`,time,who,key,key)
        ]);
        return response({ok:true});
      }
      if (method==='POST' && p[2]==='documents') {
        const type=str(data,'file_type',true), mime=str(data,'mime_type',true), name=str(data,'file_name',true);
        if (!types.includes(type) || !['application/pdf','image/png','image/jpeg'].includes(mime)) throw fail('Choose a PDF, PNG or JPEG.');
        const encoded=str(data,'data_base64',true,950000);
        let bytes; try { bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)); } catch { throw fail('Invalid file data.'); }
        if (bytes.length>700000) throw fail('File must be 700 KB or smaller.');
        const doc=id();
        await db.batch([
          query(db,'INSERT INTO attachments VALUES(?,?,?,?,?,?,?,?)',doc,key,name,type,'/api/documents/'+doc,time,mime,bytes.buffer),
          query(db,`INSERT INTO audit_logs VALUES(?,?,?,'Edited',NULL,?,?,?)`,id(),key,who,JSON.stringify({file_name:name,file_type:type}),'Document uploaded',time)
        ]);
        return response({ok:true},201);
      }
    }
    return response({error:'Endpoint not found.'},404);
  } catch(e) {
    const message=String(e.message || '');
    return response({error:e.status ? message : message.includes('UNIQUE constraint') ? 'That tag, serial number or email is already in use.' : 'The database could not complete the request.'},e.status || (message.includes('UNIQUE constraint')?409:500));
  }
}
