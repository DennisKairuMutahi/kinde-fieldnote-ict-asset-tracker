CREATE TABLE IF NOT EXISTS assets (
    id INTEGER PRIMARY KEY,
    asset_tag TEXT NOT NULL UNIQUE COLLATE NOCASE,
    category TEXT NOT NULL,
    make TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL,
    serial_number TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL,
    tagged_value_minor INTEGER NOT NULL CHECK (tagged_value_minor >= 0),
    currency TEXT NOT NULL,
    purchase_date TEXT NOT NULL DEFAULT '',
    warranty_expiry TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('In Stock','Assigned','In Repair','Lost','Retired','Disposed')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    department TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assignments (
    id INTEGER PRIMARY KEY,
    asset_id INTEGER NOT NULL REFERENCES assets(id),
    employee_id INTEGER NOT NULL REFERENCES employees(id),
    assigned_at TEXT NOT NULL,
    returned_at TEXT,
    assigned_by TEXT NOT NULL,
    returned_by TEXT,
    return_note TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_assignment ON assignments(asset_id) WHERE returned_at IS NULL;
CREATE INDEX IF NOT EXISTS assignments_asset ON assignments(asset_id, assigned_at);

CREATE TABLE IF NOT EXISTS status_events (
    id INTEGER PRIMARY KEY,
    asset_id INTEGER NOT NULL REFERENCES assets(id),
    status TEXT NOT NULL CHECK (status IN ('In Stock','Assigned','In Repair','Lost','Retired','Disposed')),
    changed_at TEXT NOT NULL,
    changed_by TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS status_events_asset ON status_events(asset_id, changed_at);
