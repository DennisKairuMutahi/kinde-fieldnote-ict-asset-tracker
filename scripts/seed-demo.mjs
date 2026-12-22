import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import './seed-tickets.mjs';

// Generate an optional, empty-database-only demo seed. Never run during build.
const q = s => "'" + String(s).replaceAll("'", "''") + "'";
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const people = [
  ['Alex Kamau','Operations','Operations Lead'], ['Nia Wanjiku','Finance','Accountant'],
  ['Sam Otieno','Engineering','Engineer'], ['Maya Njeri','Sales','Sales Lead'],
  ['Daniel Kariuki','Human Resources','People Officer'], ['Leah Achieng','IT','IT Analyst']
];
const items = [
  ['MacBook Pro 14','Laptop','Apple','M3',245000], ['ThinkPad T14','Laptop','Lenovo','T14',145000],
  ['Latitude 5440','Laptop','Dell','5440',138000], ['EliteDesk 800','Desktop','HP','800',92000],
  ['OptiPlex 7010','Desktop','Dell','7010',85000], ['PowerEdge T350','Server','Dell','T350',480000],
  ['Office Switch 24','Network Gear','Cisco','CBS350',73000], ['Access Point','Network Gear','Aruba','AP22',29000],
  ['USB-C Monitor','Mobile/Peripheral','Dell','P2422HE',38000], ['Galaxy A54','Mobile/Peripheral','Samsung','A54',42000],
  ['Microsoft 365 Business','Software License','Microsoft','Business',18000],
  ['Figma Professional','Software License','Figma','Professional',22000],
  ['Adobe Creative Cloud','Software License','Adobe','All Apps',69000],
  ['ThinkPad X1','Laptop','Lenovo','Carbon',210000], ['ProBook 450','Laptop','HP','G10',128000],
  ['Meeting Display','Mobile/Peripheral','LG','55 inch',96000], ['Router','Network Gear','MikroTik','RB5009',35000],
  ['Workstation','Desktop','HP','Z2',185000]
];
const lines = [
  '-- Demo data only. Applies only when both assets and employees are empty.',
  'CREATE TABLE demo_seed_gate (enabled INTEGER);',
  'INSERT INTO demo_seed_gate SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM assets) AND NOT EXISTS(SELECT 1 FROM employees) THEN 1 ELSE 0 END;',
  "UPDATE tag_sequence SET next_value=max(next_value,19) WHERE (SELECT enabled FROM demo_seed_gate)=1;"
];
people.forEach(([name,dept,title],i) => lines.push(
  'INSERT INTO employees(id,full_name,email,department,job_title) SELECT '+
  [uuid(100+i),name,'demo'+(i+1)+'@example.test',dept,title].map(q).join(',')+
  ' WHERE (SELECT enabled FROM demo_seed_gate)=1;'
));
items.forEach(([name,category,brand,model,cost],i) => {
  const status = i===5 || i===14 ? 'Under Repair' : i<5 || i===10 ? 'Assigned' : 'In Stock';
  const person = i % people.length;
  const details = category==='Software License'
    ? {seat_count:5,subscription_type:'Annual',renewal_date:'__DATE__'}
    : {ram:'16 GB',storage:'512 GB'};
  const json = JSON.stringify(details);
  lines.push('INSERT INTO assets(id,asset_tag,serial_number,name,category,brand,model,status,location,department,custodian_id,'+
    'purchase_date,purchase_cost_minor,currency,warranty_expiry,expected_lifespan_months,specs_or_license_details,created_at,updated_at,last_actor,last_note) SELECT '+
    [uuid(i+1),'AST-'+String(i+1).padStart(4,'0'),'DEMO-SN-'+(i+1),name,category,brand,model,status,
      i%3===0?'Remote':'HQ - Floor 2',status==='Assigned'?people[person][1]:''].map(q).join(',')+','+
    (status==='Assigned'?q(uuid(100+person)):'NULL')+",date('now','-12 months'),"+cost*100+
    ",'KES',date('now','+"+(20+i*6)+" days'),48,"+
    (category==='Software License' ? "json_set("+q(json)+", '$.renewal_date',date('now','+"+(15+i*4)+" days'))" : q(json))+
    ",datetime('now','-30 days'),datetime('now'), 'Demo IT','Sample asset' WHERE (SELECT enabled FROM demo_seed_gate)=1;");
  if (status==='Assigned') lines.push('INSERT INTO assignments(id,asset_id,employee_id,assigned_at,assigned_by,location) SELECT '+
    [uuid(200+i),uuid(i+1),uuid(100+person)].map(q).join(',')+",datetime('now','-7 days'),'Demo IT','HQ - Floor 2' WHERE (SELECT enabled FROM demo_seed_gate)=1;");
});
for (const i of [0,1,2,3,4,10]) lines.push("UPDATE assets SET last_action='Assigned',last_note='Sample handover',last_actor='Demo IT' WHERE id="+q(uuid(i+1))+" AND (SELECT enabled FROM demo_seed_gate)=1;");
for (const i of [5,14]) lines.push('INSERT INTO maintenance_logs(id,asset_id,issue_description,repair_vendor,repair_cost_minor,date_sent,status) SELECT '+
  [uuid(300+i),uuid(i+1),'Hardware diagnostics','Example Service Centre'].map(q).join(',')+
  ",350000,date('now','-3 days'),'In Progress' WHERE (SELECT enabled FROM demo_seed_gate)=1;");
lines.push('DROP TABLE demo_seed_gate;');
const target = fileURLToPath(new URL('../seeds/demo.sql', import.meta.url));
mkdirSync(new URL('../seeds/', import.meta.url), {recursive:true});
writeFileSync(target, lines.join('\n')+'\n');
console.log('Generated seeds/demo.sql');
