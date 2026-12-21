const STATUSES = ['In Stock', 'Assigned', 'In Repair', 'Lost', 'Retired', 'Disposed'];
const CATEGORIES = ['Laptop', 'Monitor', 'Phone', 'Networking', 'Tablet', 'Desktop', 'Peripheral', 'Other'];
const CURRENCIES = ['KES', 'USD', 'EUR', 'GBP'];

class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function field(data, key, required = false, max = 200) {
  const raw = data[key] ?? '';
  if (typeof raw !== 'string') throw new Problem('Invalid ' + key + '.');
  const value = raw.trim();
  if (required && !value) throw new Problem(key.replaceAll('_', ' ') + ' is required.');
  if (value.length > max) throw new Problem(key.replaceAll('_', ' ') + ' is too long.');
  return value;
}
function dateField(data, key) {
  const value = field(data, key);
  if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value)) {
    throw new Problem('Enter a valid ' + key.replaceAll('_', ' ') + '.');
  }
  return value;
}
function assetFields(data) {
  const category = field(data, 'category', true);
  const currency = field(data, 'currency', true);
  if (!CATEGORIES.includes(category) || !CURRENCIES.includes(currency)) {
    throw new Problem('Choose a valid category and currency.');
  }
  const amount = String(data.value ?? '');
  if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) > 999999999999) {
    throw new Problem('Enter a nonnegative value with up to two decimal places.');
  }
  const [whole, fraction = ''] = amount.split('.');
  const purchase = dateField(data, 'purchase_date');
  const warranty = dateField(data, 'warranty_expiry');
  if (purchase && warranty && warranty < purchase) throw new Problem('Warranty expiry cannot precede purchase date.');
  return [
    field(data, 'asset_tag', true, 80), category, field(data, 'make'), field(data, 'model', true),
    field(data, 'serial_number'), field(data, 'location', true),
    Number(whole) * 100 + Number(fraction.padEnd(2, '0')), currency, purchase, warranty
  ];
}
function employeeFields(data, nameKey = 'name') {
  const name = field(data, nameKey, true);
  const email = field(data, 'email', true);
  const department = field(data, 'department', true);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Problem('Enter a valid work email.');
  return { name, email, department };
}
function timestamp() { return new Date().toISOString(); }
function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}
function holderView(row) {
  const { tagged_value_minor, assignment_id, employee_id, holder_name, holder_email,
    holder_department, assigned_at, assigned_by, ...asset } = row;
  return {
    ...asset, value: tagged_value_minor / 100,
    holder: assignment_id ? {
      id: assignment_id, asset_id: asset.id, employee_id, name: holder_name,
      email: holder_email, department: holder_department, assigned_at, assigned_by
    } : null
  };
}
const ASSET_SELECT = `
  SELECT a.*, s.id AS assignment_id, s.employee_id, s.assigned_at, s.assigned_by,
    e.name AS holder_name, e.email AS holder_email, e.department AS holder_department
  FROM assets a
  LEFT JOIN assignments s ON s.asset_id = a.id AND s.returned_at IS NULL
  LEFT JOIN employees e ON e.id = s.employee_id
`;
function statement(db, sql, ...values) { return db.prepare(sql).bind(...values); }
async function getAsset(db, id) {
  const row = await statement(db, ASSET_SELECT + ' WHERE a.id = ?', id).first();
  if (!row) throw new Problem('Asset not found.', 404);
  return holderView(row);
}
async function createAsset(db, data, importing = false) {
  const values = assetFields(data);
  const actor = field(data, 'actor', true);
  const status = importing ? field(data, 'status') || 'In Stock' : 'In Stock';
  if (!STATUSES.includes(status)) throw new Problem('Choose a valid status.');
  const employee = status === 'Assigned' ? employeeFields(data, 'holder') : null;
  const time = timestamp();
  const queries = [];
  if (employee) {
    queries.push(statement(db,
      'INSERT INTO employees(email,name,department) VALUES (?,?,?) ' +
      'ON CONFLICT(email) DO UPDATE SET name=excluded.name,department=excluded.department',
      employee.email, employee.name, employee.department));
  }
  queries.push(statement(db, `
    INSERT INTO assets(asset_tag,category,make,model,serial_number,location,tagged_value_minor,
      currency,purchase_date,warranty_expiry,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
  `, ...values, status, time, time));
  if (employee) {
    queries.push(statement(db, `
      INSERT INTO assignments(asset_id,employee_id,assigned_at,assigned_by)
      SELECT a.id,e.id,?,? FROM assets a, employees e WHERE a.asset_tag=? AND e.email=?
    `, time, actor, values[0], employee.email));
  }
  queries.push(statement(db, `
    INSERT INTO status_events(asset_id,status,changed_at,changed_by,note)
    SELECT id,?,?,?,? FROM assets WHERE asset_tag=?
  `, status, time, actor, importing ? 'Imported asset' : 'Asset registered', values[0]));
  await db.batch(queries);
  if (importing) return null;
  const row = await statement(db, ASSET_SELECT + ' WHERE a.asset_tag=?', values[0]).first();
  return holderView(row);
}
async function readBody(request) {
  const body = await request.text();
  if (body.length > 1000000) throw new Problem('Request is too large.', 413);
  try {
    const data = JSON.parse(body);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new Problem('Invalid request body.');
  }
}
function errorMessage(error) {
  const message = String(error?.message || error);
  return message.includes('UNIQUE constraint failed') ? 'That asset tag is already in use.' : 'The database could not complete the request.';
}

export async function onRequest({ request, env, params }) {
  if (!env.DB) return json({ error: 'The D1 database binding DB is missing.' }, 503);
  const db = env.DB;
  const path = Array.isArray(params.path) ? params.path.join('/') : String(params.path || '');
  const method = request.method;
  const parts = path.split('/').filter(Boolean);
  try {
    if (method === 'GET' && path === 'assets') {
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor && !/^\d+$/.test(cursor)) throw new Problem('Invalid page cursor.');
      const result = await statement(db, ASSET_SELECT + ' WHERE a.id < ? ORDER BY a.id DESC LIMIT 101',
        cursor ? Number(cursor) : Number.MAX_SAFE_INTEGER).all();
      const rows = result.results;
      const more = rows.length > 100;
      const page = rows.slice(0, 100);
      return json({ assets: page.map(holderView), nextToken: more ? String(page[page.length - 1].id) : null });
    }
    if (method === 'GET' && parts[0] === 'assets' && /^\d+$/.test(parts[1]) && parts.length === 2) {
      const id = Number(parts[1]);
      const [asset, events, assignments] = await Promise.all([
        getAsset(db, id),
        statement(db, 'SELECT * FROM status_events WHERE asset_id=? ORDER BY changed_at DESC,id DESC', id).all(),
        statement(db, `
          SELECT a.*, e.name,e.email,e.department FROM assignments a
          JOIN employees e ON e.id=a.employee_id WHERE a.asset_id=? ORDER BY a.assigned_at DESC,a.id DESC
        `, id).all()
      ]);
      return json({ asset, events: events.results, assignments: assignments.results });
    }
    if (method === 'POST' && path === 'assets') {
      return json({ asset: await createAsset(db, await readBody(request)) }, 201);
    }
    if (method === 'POST' && path === 'assets/import') {
      const data = await readBody(request);
      if (!Array.isArray(data.rows) || !data.rows.length || data.rows.length > 10) {
        throw new Problem('Import between 1 and 10 rows per request.');
      }
      const actor = field(data, 'actor', true);
      const results = [];
      for (let i = 0; i < data.rows.length; i++) {
        try {
          const row = data.rows[i];
          if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Problem('Invalid row.');
          await createAsset(db, { ...row, actor }, true);
          results.push({ index: i, ok: true });
        } catch (error) {
          results.push({ index: i, ok: false, error: error instanceof Problem ? error.message : errorMessage(error) });
        }
      }
      return json({ results });
    }
    if (method === 'DELETE' && parts[0] === 'assets' && /^\d+$/.test(parts[1]) && parts.length === 2) {
      const id = Number(parts[1]);
      await getAsset(db, id);
      // Keep assets with custody or lifecycle history in the register.
      const results = await db.batch([
        statement(db, `
          DELETE FROM status_events WHERE asset_id IN (
            SELECT id FROM assets WHERE id=? AND status='In Stock'
              AND NOT EXISTS (SELECT 1 FROM assignments WHERE asset_id=assets.id)
              AND (SELECT COUNT(*) FROM status_events WHERE asset_id=assets.id)=1
          )
        `, id),
        statement(db, `
          DELETE FROM assets WHERE id=? AND status='In Stock'
            AND NOT EXISTS (SELECT 1 FROM assignments WHERE asset_id=assets.id)
            AND NOT EXISTS (SELECT 1 FROM status_events WHERE asset_id=assets.id)
        `, id)
      ]);
      if (!results[0].meta.changes || !results[1].meta.changes) {
        throw new Problem('Only newly registered assets without custody or status changes can be deleted.', 409);
      }
      return json({ ok: true });
    }
    if (method === 'PUT' && parts[0] === 'assets' && /^\d+$/.test(parts[1]) && parts.length === 2) {
      const id = Number(parts[1]);
      await getAsset(db, id);
      const values = assetFields(await readBody(request));
      await statement(db, `
        UPDATE assets SET asset_tag=?,category=?,make=?,model=?,serial_number=?,location=?,
          tagged_value_minor=?,currency=?,purchase_date=?,warranty_expiry=?,updated_at=? WHERE id=?
      `, ...values, timestamp(), id).run();
      return json({ ok: true });
    }
    if (method === 'POST' && parts[0] === 'assets' && /^\d+$/.test(parts[1]) && parts.length === 3) {
      const id = Number(parts[1]);
      const data = await readBody(request);
      const actor = field(data, 'actor', true);
      const time = timestamp();
      if (parts[2] === 'status') {
        const status = field(data, 'status', true);
        const note = field(data, 'note', true, 1000);
        if (!STATUSES.includes(status) || status === 'Assigned') throw new Problem('Use Assign to record custody.');
        const results = await db.batch([
          statement(db, `
            INSERT INTO status_events(asset_id,status,changed_at,changed_by,note)
            SELECT id,?,?,?,? FROM assets WHERE id=? AND status<>?
              AND NOT EXISTS (SELECT 1 FROM assignments WHERE asset_id=assets.id AND returned_at IS NULL)
          `, status, time, actor, note, id, status),
          statement(db, `
            UPDATE assets SET status=?,updated_at=? WHERE id=? AND status<>?
              AND NOT EXISTS (SELECT 1 FROM assignments WHERE asset_id=assets.id AND returned_at IS NULL)
          `, status, time, id, status)
        ]);
        if (!results[0].meta.changes) throw new Problem('Asset not found, status unchanged, or custody must be returned first.', 409);
        return json({ ok: true });
      }
      if (parts[2] === 'assignments') {
        const employee = employeeFields(data);
        const results = await db.batch([
          statement(db, `
            INSERT INTO employees(email,name,department) VALUES (?,?,?)
            ON CONFLICT(email) DO UPDATE SET name=excluded.name,department=excluded.department
          `, employee.email, employee.name, employee.department),
          statement(db, `
            INSERT INTO assignments(asset_id,employee_id,assigned_at,assigned_by)
            SELECT a.id,e.id,?,? FROM assets a, employees e WHERE a.id=? AND e.email=?
              AND a.status='In Stock' AND NOT EXISTS
              (SELECT 1 FROM assignments WHERE asset_id=a.id AND returned_at IS NULL)
          `, time, actor, id, employee.email),
          statement(db, `
            INSERT INTO status_events(asset_id,status,changed_at,changed_by,note)
            SELECT a.id,'Assigned',?,?,? FROM assets a JOIN assignments s ON s.asset_id=a.id
            WHERE a.id=? AND a.status='In Stock' AND s.returned_at IS NULL AND s.assigned_at=?
          `, time, actor, 'Assigned to ' + employee.name, id, time),
          statement(db, `
            UPDATE assets SET status='Assigned',updated_at=? WHERE id=? AND status='In Stock'
              AND EXISTS (SELECT 1 FROM assignments WHERE asset_id=assets.id AND returned_at IS NULL)
          `, time, id)
        ]);
        if (!results[1].meta.changes) throw new Problem('Only assets in stock can be assigned.', 409);
        return json({ ok: true });
      }
    }
    if (method === 'POST' && parts[0] === 'assignments' && /^\d+$/.test(parts[1]) &&
        parts[2] === 'return' && parts.length === 3) {
      const id = Number(parts[1]);
      const data = await readBody(request);
      const actor = field(data, 'actor', true);
      const note = field(data, 'note', true, 1000);
      const time = timestamp();
      const results = await db.batch([
        statement(db, 'UPDATE assignments SET returned_at=?,returned_by=?,return_note=? WHERE id=? AND returned_at IS NULL',
          time, actor, note, id),
        statement(db, `
          INSERT INTO status_events(asset_id,status,changed_at,changed_by,note)
          SELECT asset_id,'In Stock',?,?,? FROM assignments WHERE id=? AND returned_at=?
        `, time, actor, note, id, time),
        statement(db, `
          UPDATE assets SET status='In Stock',updated_at=?
          WHERE id IN (SELECT asset_id FROM assignments WHERE id=? AND returned_at=?)
        `, time, id, time)
      ]);
      if (!results[0].meta.changes) throw new Problem('Active assignment not found.', 404);
      return json({ ok: true });
    }
    return json({ error: 'Endpoint not found.' }, 404);
  } catch (error) {
    if (error instanceof Problem) return json({ error: error.message }, error.status);
    return json({ error: errorMessage(error) }, String(error?.message || error).includes('UNIQUE constraint failed') ? 409 : 500);
  }
}
