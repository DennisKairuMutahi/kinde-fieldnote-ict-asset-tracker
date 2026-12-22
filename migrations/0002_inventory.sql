-- Apply after 0001_initial.sql. Existing records are copied before legacy tables are removed.
ALTER TABLE assets RENAME TO legacy_assets;
ALTER TABLE employees RENAME TO legacy_employees;
ALTER TABLE assignments RENAME TO legacy_assignments;
ALTER TABLE status_events RENAME TO legacy_status_events;

CREATE TABLE employees (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  department TEXT NOT NULL,
  job_title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Offboarded'))
);
CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  legacy_id INTEGER UNIQUE,
  asset_tag TEXT NOT NULL COLLATE NOCASE,
  serial_number TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('Laptop','Desktop','Server','Network Gear','Software License','Mobile/Peripheral')),
  brand TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('In Stock','Assigned','Under Repair','Lost/Stolen','Retired')),
  custodian_id TEXT REFERENCES employees(id),
  department TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL,
  purchase_date TEXT NOT NULL DEFAULT '',
  vendor TEXT NOT NULL DEFAULT '',
  po_invoice_ref TEXT NOT NULL DEFAULT '',
  purchase_cost_minor INTEGER NOT NULL DEFAULT 0 CHECK(purchase_cost_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'KES',
  warranty_expiry TEXT NOT NULL DEFAULT '',
  expected_lifespan_months INTEGER,
  specs_or_license_details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  removed_at TEXT,
  last_actor TEXT NOT NULL DEFAULT 'Migration',
  last_action TEXT NOT NULL DEFAULT 'Edited',
  last_note TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX assets_current_tag ON assets(asset_tag) WHERE status <> 'Retired';
CREATE UNIQUE INDEX assets_serial ON assets(serial_number) WHERE serial_number <> '' AND removed_at IS NULL;
CREATE INDEX assets_custodian ON assets(custodian_id);
CREATE TABLE assignments (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  assigned_at TEXT NOT NULL,
  assigned_by TEXT NOT NULL,
  returned_at TEXT,
  returned_by TEXT,
  return_note TEXT,
  location TEXT NOT NULL DEFAULT '',
  acknowledged_at TEXT,
  acknowledged_by TEXT
);
CREATE UNIQUE INDEX assignments_active ON assignments(asset_id) WHERE returned_at IS NULL;
CREATE INDEX custody_asset_idx ON assignments(asset_id,assigned_at);
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id),
  actor_name TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK(action_type IN ('Created','Assigned','Transferred','Returned','Status Changed','Edited','Repaired')),
  previous_value TEXT,
  new_value TEXT,
  notes TEXT NOT NULL DEFAULT '',
  timestamp TEXT NOT NULL
);
CREATE INDEX audit_asset ON audit_logs(asset_id,timestamp);
CREATE TABLE maintenance_logs (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id),
  issue_description TEXT NOT NULL,
  repair_vendor TEXT NOT NULL DEFAULT '',
  repair_cost_minor INTEGER NOT NULL DEFAULT 0 CHECK(repair_cost_minor >= 0),
  date_sent TEXT NOT NULL,
  date_returned TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('In Progress','Completed'))
);
CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES assets(id),
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK(file_type IN ('Receipt','Warranty','Handover Form','Disposal Cert')),
  file_url TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_data BLOB NOT NULL
);
CREATE TABLE tag_sequence (id INTEGER PRIMARY KEY CHECK(id=1), next_value INTEGER NOT NULL);
INSERT INTO tag_sequence VALUES(1,1);

INSERT INTO employees(id,legacy_id,full_name,email,department)
SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
       id,name,email,department FROM legacy_employees;
INSERT INTO assets(id,legacy_id,asset_tag,serial_number,name,category,brand,model,status,department,location,
  purchase_date,purchase_cost_minor,currency,warranty_expiry,created_at,updated_at)
SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
  a.id,a.asset_tag,a.serial_number,trim(a.make||' '||a.model),
  CASE a.category WHEN 'Desktop' THEN 'Desktop' WHEN 'Networking' THEN 'Network Gear'
    WHEN 'Other' THEN 'Mobile/Peripheral' WHEN 'Laptop' THEN 'Laptop' ELSE 'Mobile/Peripheral' END,
  a.make,a.model,CASE a.status WHEN 'In Repair' THEN 'Under Repair' WHEN 'Lost' THEN 'Lost/Stolen'
    WHEN 'Disposed' THEN 'Retired' ELSE a.status END,
  coalesce((SELECT e.department FROM legacy_assignments s JOIN legacy_employees e ON e.id=s.employee_id
    WHERE s.asset_id=a.id AND s.returned_at IS NULL LIMIT 1),''),
  a.location,a.purchase_date,a.tagged_value_minor,a.currency,a.warranty_expiry,a.created_at,a.updated_at
FROM legacy_assets a;
INSERT INTO assignments(id,asset_id,employee_id,assigned_at,assigned_by,returned_at,returned_by,return_note,location)
SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
  a.id,e.id,s.assigned_at,s.assigned_by,s.returned_at,s.returned_by,s.return_note,a.location
FROM legacy_assignments s JOIN assets a ON a.legacy_id=s.asset_id JOIN employees e ON e.legacy_id=s.employee_id;
UPDATE assets SET custodian_id=(SELECT employee_id FROM assignments WHERE asset_id=assets.id AND returned_at IS NULL);
INSERT INTO audit_logs(id,asset_id,actor_name,action_type,previous_value,new_value,notes,timestamp)
SELECT lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
  a.id,s.changed_by,CASE WHEN s.id=(SELECT min(id) FROM legacy_status_events WHERE asset_id=s.asset_id) THEN 'Created'
    WHEN s.status='Assigned' THEN 'Assigned' ELSE 'Status Changed' END,
  NULL,json_object('status',s.status),s.note,s.changed_at
FROM legacy_status_events s JOIN assets a ON a.legacy_id=s.asset_id;
DROP TABLE legacy_status_events;
DROP TABLE legacy_assignments;
DROP TABLE legacy_assets;
DROP TABLE legacy_employees;

CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_logs BEGIN
  SELECT RAISE(ABORT,'Audit logs are immutable');
END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_logs BEGIN
  SELECT RAISE(ABORT,'Audit logs are immutable');
END;
CREATE TRIGGER asset_no_delete BEFORE DELETE ON assets BEGIN
  SELECT RAISE(ABORT,'Retire assets to preserve history');
END;
CREATE TRIGGER asset_created AFTER INSERT ON assets BEGIN
  INSERT INTO audit_logs VALUES(
    lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
    NEW.id,NEW.last_actor,'Created',NULL,json_object('tag',NEW.asset_tag,'name',NEW.name,'status',NEW.status),
    NEW.last_note,NEW.created_at);
END;
CREATE TRIGGER asset_edited AFTER UPDATE ON assets BEGIN
  INSERT INTO audit_logs VALUES(
    lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-8'||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))),
    NEW.id,NEW.last_actor,NEW.last_action,
    json_object('tag',OLD.asset_tag,'name',OLD.name,'category',OLD.category,'brand',OLD.brand,'model',OLD.model,
      'serial',OLD.serial_number,'status',OLD.status,'custodian',OLD.custodian_id,'department',OLD.department,
      'location',OLD.location,'cost_minor',OLD.purchase_cost_minor,'currency',OLD.currency,'purchase_date',OLD.purchase_date,
      'vendor',OLD.vendor,'invoice',OLD.po_invoice_ref,'warranty',OLD.warranty_expiry,'lifespan',OLD.expected_lifespan_months,'details',OLD.specs_or_license_details),
    json_object('tag',NEW.asset_tag,'name',NEW.name,'category',NEW.category,'brand',NEW.brand,'model',NEW.model,
      'serial',NEW.serial_number,'status',NEW.status,'custodian',NEW.custodian_id,'department',NEW.department,
      'location',NEW.location,'cost_minor',NEW.purchase_cost_minor,'currency',NEW.currency,'purchase_date',NEW.purchase_date,
      'vendor',NEW.vendor,'invoice',NEW.po_invoice_ref,'warranty',NEW.warranty_expiry,'lifespan',NEW.expected_lifespan_months,'details',NEW.specs_or_license_details),
    NEW.last_note,NEW.updated_at);
END;
