import { writeFileSync } from 'node:fs';
import { normalizeCategory } from '../src/ticket-categories.js';
const q=v=>v===null?'NULL':"'"+String(v).replaceAll("'","''")+"'";
const asset=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const ticket=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const cases=[
  ['Laptop screen flickers','Hardware Repair','High','In Progress',1,100,'Operations',96,12000],
  ['Screen flicker returned','Hardware Repair','High','Open',1,100,'Operations',8,0,1],
  ['Boardroom Wi-Fi drops','Network / Connectivity','High','Pending',8,101,'Boardroom A',82,0],
  ['Boardroom Wi-Fi drops again','Network / Connectivity','High','Open',8,102,'Boardroom A',30,0,3],
  ['Microsoft 365 seat request','Software / License','Medium','Open',11,103,'Sales',5,0],
  ['Server fan replacement','Hardware Repair','Critical','In Progress',6,105,'Server room',110,34000],
  ['New starter laptop setup','Onboarding / Offboarding','Medium','Pending',14,104,'Human Resources',20,0],
  ['Monitor cable replacement','Hardware Repair','Low','Resolved',9,101,'Finance',150,1800],
  ['Switch health check','Preventive Maintenance','Medium','Closed',7,105,'HQ - Floor 2',240,4500],
  ['Figma seat renewal','Software / License','Medium','In Progress',12,103,'Sales',42,0],
  ['Meeting display input issue','General Support','Low','Open',16,100,'Boardroom A',12,0],
  ['Printer network access','Network / Connectivity','Medium','Open',17,102,'Engineering',76,0],
  ['Laptop battery replaced','Hardware Repair','Medium','Closed',3,102,'Engineering',360,9500],
  ['Offboarding license reclaim','Onboarding / Offboarding','Low','Resolved',13,104,'Human Resources',90,0]
];
const lines=['-- Optional demo tickets. Only seed an empty ticket table with the matching demo inventory.',
  'CREATE TABLE ticket_seed_gate (enabled INTEGER);',
  'INSERT INTO ticket_seed_gate SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM tickets) AND EXISTS(SELECT 1 FROM assets WHERE id='+q(asset(1))+') AND EXISTS(SELECT 1 FROM employees WHERE id='+q(asset(100))+' AND email=\'demo1@example.test\') THEN 1 ELSE 0 END;'];
cases.forEach(([title,category,priority,status,a,person,room,h,cost,parent],i)=>{
  const repair=['Hardware Repair','Preventive Maintenance'].includes(category);
  const when="datetime('now','-"+h+" hours')";
  const done=['Resolved','Closed'].includes(status);
  const values=[q(ticket(i+1)),q('TKT-'+String(i+1).padStart(4,'0')),q('SW-DEMO-'+(4821+i)),q(null),q(title),
    q('Sample service desk request for '+room+'.'),q(category),q(priority),q(status),q(asset(a)),q(asset(person)),q(room),
    q(asset(105)),q(repair?'Example Service Centre':null),q(repair?'JOB-'+(4400+i):null),String(cost*100),String(cost*100),
    q('KES'),parent?'1':'0',q(parent?ticket(parent):null),q(done?'Work completed and checked.':null),q(normalizeCategory(category)),when,when,done?when:'NULL'];
  lines.push('INSERT INTO tickets(id,ticket_number,ticket_id,url,title,description,category,priority,status,asset_id,requester_id,department_or_room,assigned_technician_id,repair_vendor,repair_rma,estimated_cost_minor,actual_cost_minor,currency,is_recurring_flag,parent_recurring_ticket_id,resolution_notes,support_category,created_at,updated_at,closed_at) SELECT '+values.join(',')+' WHERE (SELECT enabled FROM ticket_seed_gate)=1;');
});
for(const [n,note] of [[1,'Screen assembly ordered from vendor.'],[3,'Waiting for the next room availability window.'],[6,'Fan delivery expected tomorrow.'],[10,'Confirm renewal with the license owner.']]){
  lines.push('INSERT INTO ticket_handoff_notes SELECT '+[q('20000000-0000-4000-8000-'+String(n).padStart(12,'0')),q(ticket(n)),q('Leah Achieng'),q(note),'1',"datetime('now','-2 hours')"].join(',')+' WHERE (SELECT enabled FROM ticket_seed_gate)=1;');
}
lines.push("UPDATE system_settings SET value='15' WHERE key='next_ticket_number' AND (SELECT enabled FROM ticket_seed_gate)=1;",'DROP TABLE ticket_seed_gate;');
writeFileSync(new URL('../seeds/tickets-demo.sql',import.meta.url),lines.join('\n')+'\n');
console.log('Generated seeds/tickets-demo.sql');
