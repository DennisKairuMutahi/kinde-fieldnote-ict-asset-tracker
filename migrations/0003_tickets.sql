-- Additive migration. Existing inventory tables are unchanged.
CREATE TABLE tickets (
  id TEXT PRIMARY KEY,
  ticket_number TEXT NOT NULL UNIQUE,
  ticket_id TEXT,
  url TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK(category IN ('Hardware Repair','Preventive Maintenance','Software / License',
    'Network / Connectivity','Onboarding / Offboarding','General Support','Others')),
  priority TEXT NOT NULL CHECK(priority IN ('Low','Medium','High','Critical')),
  status TEXT NOT NULL CHECK(status IN ('Open','Pending','In Progress','Resolved','Closed')),
  asset_id TEXT REFERENCES assets(id),
  requester_id TEXT NOT NULL REFERENCES employees(id),
  department_or_room TEXT,
  assigned_technician_id TEXT REFERENCES employees(id),
  repair_vendor TEXT,
  repair_rma TEXT,
  estimated_cost_minor INTEGER NOT NULL DEFAULT 0 CHECK(estimated_cost_minor >= 0),
  actual_cost_minor INTEGER NOT NULL DEFAULT 0 CHECK(actual_cost_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'KES',
  is_recurring_flag INTEGER NOT NULL DEFAULT 0 CHECK(is_recurring_flag IN (0,1)),
  parent_recurring_ticket_id TEXT REFERENCES tickets(id),
  resolution_notes TEXT,
  maintenance_log_id TEXT REFERENCES maintenance_logs(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE UNIQUE INDEX ticket_external_id ON tickets(ticket_id) WHERE ticket_id IS NOT NULL AND ticket_id <> '';
CREATE INDEX ticket_asset ON tickets(asset_id,created_at);
CREATE INDEX ticket_status ON tickets(status,created_at);
CREATE INDEX ticket_technician ON tickets(assigned_technician_id,status);
CREATE INDEX ticket_room ON tickets(department_or_room,category,created_at);
CREATE TABLE ticket_handoff_notes (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES tickets(id),
  author_name TEXT NOT NULL,
  note_text TEXT NOT NULL,
  is_internal INTEGER NOT NULL DEFAULT 1 CHECK(is_internal IN (0,1)),
  created_at TEXT NOT NULL
);
CREATE INDEX ticket_notes_time ON ticket_handoff_notes(ticket_id,created_at);
CREATE TABLE system_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO system_settings(key,value) VALUES
  ('next_ticket_number','1'),('last_sync_at',''),('aging_hours','24'),('overdue_hours','72');
