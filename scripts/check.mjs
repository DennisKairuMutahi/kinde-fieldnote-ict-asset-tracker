import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { supportCategories } from '../src/ticket-categories.js';
import { onRequest } from '../functions/api/[[path]].js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const raw=new DatabaseSync(':memory:');
raw.exec('PRAGMA foreign_keys=ON');
raw.exec(read('migrations/0001_initial.sql'));
raw.exec(`
  INSERT INTO employees VALUES(1,'legacy@example.test','Legacy Person','IT');
  INSERT INTO assets VALUES(1,'OLD-1','Laptop','Dell','Latitude','OLD-SN','HQ',1234500,'KES','','','Assigned','2025-01-01','2025-01-01');
  INSERT INTO assignments(id,asset_id,employee_id,assigned_at,assigned_by) VALUES(1,1,1,'2025-01-01','Legacy IT');
  INSERT INTO status_events VALUES(1,1,'Assigned','2025-01-01','Legacy IT','Assigned');
`);
raw.exec(read('migrations/0002_inventory.sql'));
raw.exec(read('migrations/0003_tickets.sql'));
raw.exec(read('migrations/0004_ticket_categories.sql'));
assert.equal(raw.prepare('SELECT count(*) n FROM assets').get().n,1);
assert.equal(raw.prepare('SELECT count(*) n FROM assets WHERE custodian_id IS NOT NULL').get().n,1);
assert.throws(()=>raw.exec("UPDATE audit_logs SET notes='changed'"));
assert.throws(()=>raw.exec('DELETE FROM audit_logs'));
class Statement {
  constructor(sql,args=[]){this.sql=sql;this.args=args}
  bind(...args){return new Statement(this.sql,args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v))}
  async first(){return raw.prepare(this.sql).get(...this.args)??null}
  async all(){return {results:raw.prepare(this.sql).all(...this.args)}}
  async run(){return {meta:raw.prepare(this.sql).run(...this.args)}}
}
const DB={prepare:s=>new Statement(s),async batch(ss){raw.exec('BEGIN');try{
  const results=[];for(const s of ss)results.push(await s.run());raw.exec('COMMIT');return results;
}catch(e){raw.exec('ROLLBACK');throw e}}};
async function call(method,path,data){const r=await onRequest({request:new Request('https://example.test/api/'+path,
  {method,...(data?{body:JSON.stringify(data)}:{})}),env:{DB},params:{path:path.split('/')}});return [r.status,await r.json()]}
let [s,r]=await call('POST','assets',{name:'Demo laptop',category:'Laptop',location:'HQ',purchase_cost:'123.45',currency:'KES',actor:'IT'});
assert.equal(s,201,JSON.stringify(r));const key=r.asset.id;
[s,r]=await call('POST','employees',{full_name:'Test Employee',email:'test@example.test',department:'IT',status:'Active'});
assert.equal(s,201,JSON.stringify(r));
const employee=raw.prepare("SELECT id FROM employees WHERE email='test@example.test'").get().id;
[s,r]=await call('POST','assets/'+key+'/assignments',{employee_id:employee,location:'Remote',actor:'IT',note:'Issued'});
assert.equal(s,200,JSON.stringify(r));const assignment=r.assignment_id;
[s,r]=await call('POST','assets/'+key+'/acknowledge',{assignment_id:assignment,signer:'Test Employee',acknowledged:true,actor:'IT'});
assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('POST','assets/'+key+'/return',{status:'Under Repair',note:'Screen issue',actor:'IT'});
assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('POST','assets/'+key+'/maintenance',{issue_description:'Screen',repair_vendor:'Workshop',repair_cost:'100',date_sent:'2025-01-01',actor:'IT'});
assert.equal(s,201,JSON.stringify(r));
const log=raw.prepare('SELECT id FROM maintenance_logs WHERE asset_id=?').get(key).id;
[s,r]=await call('PUT','assets/'+key+'/maintenance/'+log,{date_returned:'2025-01-03',actor:'IT'});
assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('GET','assets/'+key);assert.equal(s,200);assert.equal(r.asset.status,'In Stock');assert.ok(r.audit.length>=5);
[s,r]=await call('DELETE','assets/'+key,{actor:'IT',note:'Mistake'});assert.equal(s,409);
[s,r]=await call('POST','assets/'+key+'/status',{status:'Retired',actor:'IT',note:'End of life'});assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('POST','assets',{name:'Replacement',category:'Laptop',location:'HQ',purchase_cost:'1',currency:'KES',actor:'IT'});
assert.equal(s,201,JSON.stringify(r));assert.equal(r.asset.asset_tag,raw.prepare('SELECT asset_tag FROM assets WHERE id=?').get(key).asset_tag);
const replacement=r.asset.id;
[s,r]=await call('DELETE','assets/'+replacement,{actor:'IT',note:'Mistaken entry'});assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('GET','assets');assert.ok(!r.assets.some(a=>a.id===replacement));
[s,r]=await call('POST','assets/import',{actor:'IT',rows:[{name:'Imported',category:'Laptop',location:'HQ',
  purchase_cost:'10',currency:'KES',status:'Assigned',custodian:'Test Employee',email:'test@example.test',department:'IT'}]});
assert.equal(s,200);assert.equal(r.results[0].ok,true,JSON.stringify(r));
const imported=raw.prepare("SELECT id FROM assets WHERE name='Imported'").get().id;
[s,r]=await call('POST','assets/'+imported+'/transfer',{employee_id:raw.prepare("SELECT id FROM employees WHERE email='legacy@example.test'").get().id,location:'HQ',actor:'IT'});
assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('POST','assets/'+imported+'/documents',{actor:'IT',file_name:'receipt.pdf',file_type:'Receipt',
  mime_type:'application/pdf',data_base64:Buffer.from('%PDF-test').toString('base64')});
assert.equal(s,201,JSON.stringify(r));
[s,r]=await call('GET','assets/'+imported);assert.equal(r.documents.length,1);assert.equal(r.assignments.length,2);
const seed=new DatabaseSync(':memory:');seed.exec('PRAGMA foreign_keys=ON');
seed.exec(read('migrations/0001_initial.sql'));seed.exec(read('migrations/0002_inventory.sql'));seed.exec(read('seeds/demo.sql'));
assert.equal(seed.prepare('SELECT count(*) n FROM assets').get().n,18);
assert.equal(seed.prepare('SELECT count(*) n FROM employees').get().n,6);
seed.exec(read('seeds/demo.sql'));assert.equal(seed.prepare('SELECT count(*) n FROM assets').get().n,18);
[s,r]=await call('POST','assets',{name:'Repair device',category:'Laptop',location:'HQ',purchase_cost:'200',currency:'KES',actor:'IT'});
assert.equal(s,201,JSON.stringify(r));const repairAsset=r.asset.id;
const ticket={title:'Repair test',description:'Screen issue',category:'Hardware Repair',priority:'High',
  status:'In Progress',asset_id:repairAsset,requester_id:employee,assigned_technician_id:employee,
  currency:'KES',estimated_cost:'100.50',actual_cost:'85.25',repair_vendor:'Workshop'};
[s,r]=await call('POST','tickets',ticket);assert.equal(s,201,JSON.stringify(r));
const tid=r.ticket.id;assert.equal(r.ticket.ticket_number,'TKT-0001');
assert.equal(r.ticket.support_category,'Hardware and computer maintenance');
[s,r]=await call('POST','tickets/'+tid+'/asset-sync',{action:'start',actor:'IT'});assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('POST','tickets/'+tid+'/notes',{author_name:'IT',note_text:'Parts ordered',is_internal:true});
assert.equal(s,201,JSON.stringify(r));
[s,r]=await call('GET','tickets/'+tid);assert.equal(r.notes.length,1);assert.equal(r.notes[0].is_internal,1);
[s,r]=await call('PUT','tickets/'+tid,{...ticket,status:'Resolved'});assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('POST','tickets/'+tid+'/asset-sync',{action:'finish',actor:'IT'});
assert.equal(s,200,JSON.stringify(r));
[s,r]=await call('POST','tickets/'+tid+'/asset-sync',{action:'finish',actor:'IT'});assert.equal(s,200);
[s,r]=await call('POST','tickets/import',{rows:[{...ticket,ticket_id:'SW-1',status:'Open'}, {...ticket,ticket_id:'SW-2',requester_id:''}]});
assert.equal(s,200,JSON.stringify(r));assert.equal(r.results[0].ok,true);assert.equal(r.results[1].ok,false);
[s,r]=await call('POST','tickets/import',{rows:[{...ticket,ticket_id:'SW-1',status:'Pending'}]});
assert.equal(r.results[0].ok,true);assert.equal(raw.prepare("SELECT count(*) n FROM tickets WHERE ticket_id='SW-1'").get().n,1);
assert.equal(supportCategories.length,19);
for(const category of supportCategories){
  [s,r]=await call('POST','tickets',{...ticket,category,status:'Open'});
  assert.equal(s,201,JSON.stringify(r));assert.equal(r.ticket.support_category,category);
}
const legacy=new DatabaseSync(':memory:');legacy.exec('PRAGMA foreign_keys=ON');
for(const p of ['migrations/0001_initial.sql','migrations/0002_inventory.sql','migrations/0003_tickets.sql','seeds/demo.sql'])legacy.exec(read(p));
legacy.exec("INSERT INTO tickets(id,ticket_number,title,category,priority,status,requester_id,created_at,updated_at) SELECT 'legacy','TKT-0099','Existing service','Preventive Maintenance','Low','Open',id,'2025-01-01','2025-01-01' FROM employees LIMIT 1");
legacy.exec(read('migrations/0004_ticket_categories.sql'));
assert.equal(legacy.prepare("SELECT category,support_category FROM tickets WHERE id='legacy'").get().category,'Preventive Maintenance');
assert.equal(legacy.prepare("SELECT support_category FROM tickets WHERE id='legacy'").get().support_category,'Hardware and computer maintenance');
seed.exec(read('migrations/0003_tickets.sql'));seed.exec(read('migrations/0004_ticket_categories.sql'));seed.exec(read('seeds/tickets-demo.sql'));
assert.equal(seed.prepare('SELECT count(*) n FROM tickets').get().n,14);
seed.exec(read('seeds/tickets-demo.sql'));assert.equal(seed.prepare('SELECT count(*) n FROM tickets').get().n,14);
assert.equal(seed.prepare('SELECT count(*) n FROM ticket_handoff_notes').get().n,4);
assert.equal(seed.prepare("SELECT value FROM system_settings WHERE key='next_ticket_number'").get().value,'15');
console.log('Migration, custody, acknowledgment, maintenance, retirement, audit and demo seed checks passed.');
