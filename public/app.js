const statuses = ['In Stock', 'Assigned', 'In Repair', 'Lost', 'Retired', 'Disposed'];
const categories = ['Laptop', 'Monitor', 'Phone', 'Networking', 'Tablet', 'Desktop', 'Peripheral', 'Other'];
const currencies = ['KES', 'USD', 'EUR', 'GBP'];
const statusColors = {
  'In Stock': '#43845d', Assigned: '#477eaa', 'In Repair': '#c28c37',
  Lost: '#bf6558', Retired: '#85918b', Disposed: '#64776d'
};
const iconPaths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  box: '<path d="m3 7 9-4 9 4-9 5-9-5Zm0 0v10l9 4 9-4V7M12 12v9"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 18l9 5 9-5"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/>',
  tool: '<path d="M14 6a5 5 0 0 0-6 6L3 17l4 4 5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3Z"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
  laptop: '<rect x="4" y="4" width="16" height="12" rx="2"/><path d="m4 16-2 4h20l-2-4"/>',
  monitor: '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M12 16v5m-5 0h10"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  network: '<rect x="8" y="2" width="8" height="6" rx="1"/><path d="M12 8v5M5 16v-3h14v3"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/>',
  device: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M10 17h4"/>',
  value: '<path d="M12 2v20m5-15c-1-2-3-3-5-3-3 0-5 2-5 4 0 5 10 3 10 8 0 2-2 4-5 4-2 0-4-1-6-3"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  edit: '<path d="m4 16 12-12 4 4L8 20H4v-4Zm10-10 4 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  back: '<path d="m11 5-7 7 7 7M4 12h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5m4-1v5l3 2"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>'
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (iconPaths[name] || iconPaths.box) + '</svg>';
}
document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

const content = document.querySelector('#content');
const dialog = document.querySelector('#dialog');
const sidebar = document.querySelector('#sidebar');
let assets = [];
let page = 'overview';
let selectedId = null;
let detail = null;
let filters = { search: '', status: '', category: '', location: '' };
let noticeTimer;
let modalAction;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}
function money(value, currency) {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2
  }).format(value || 0);
}
function dateLabel(value, time = false) {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? value + 'T12:00:00' : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
    timeZone: 'Africa/Nairobi'
  }).format(date);
}
function statusPill(status) {
  return '<span class="pill" style="--status:' + statusColors[status] + '"><i></i>' + escapeHtml(status) + '</span>';
}
function deviceIcon(category) {
  const names = { Laptop: 'laptop', Monitor: 'monitor', Phone: 'phone', Networking: 'network', Tablet: 'device', Desktop: 'monitor' };
  return '<span class="device-icon">' + icon(names[category] || 'box') + '</span>';
}
function button(label, symbol, action, primary = false, extra = '') {
  return '<button type="button" class="btn' + (primary ? ' primary' : '') + '" data-action="' + action + '" ' + extra + '>' +
    (symbol ? icon(symbol) : '') + escapeHtml(label) + '</button>';
}
async function request(path, method = 'GET', body) {
  const response = await fetch(path, {
    method, headers: body ? { 'Content-Type': 'application/json' } : {},
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
  return data;
}
function notify(message, error = false) {
  const node = document.querySelector('#notice');
  node.textContent = message;
  node.className = 'notice' + (error ? ' error' : '');
  node.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { node.hidden = true; }, 4500);
}
async function refresh() {
  const connection = document.querySelector('.connection');
  try {
    const records = [];
    let cursor = '';
    do {
      const data = await request('/api/assets' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
      records.push(...data.assets);
      cursor = data.nextToken || '';
    } while (cursor);
    assets = records;
    connection.classList.add('connected');
    document.querySelector('#connection-text').textContent = 'Register connected';
    document.querySelector('#nav-count').textContent = assets.length;
    return true;
  } catch (error) {
    connection.classList.remove('connected');
    document.querySelector('#connection-text').textContent = 'Connection unavailable';
    notify(error.message, true);
    return false;
  }
}
function setPage(next) {
  page = next;
  selectedId = null;
  detail = null;
  filters = { search: '', status: '', category: '', location: '' };
  if (next === 'custody') filters.status = 'Assigned';
  if (next === 'service') filters.status = 'In Repair';
  sidebar.classList.remove('open');
  render();
}
function updateNavigation() {
  document.querySelectorAll('[data-nav]').forEach(node => {
    node.classList.toggle('active', node.dataset.nav === page);
  });
  const labels = { overview: 'Overview', register: 'Asset register', custody: 'Custody', service: 'Service queue' };
  document.querySelector('#crumb').textContent = selectedId ? (detail?.asset.asset_tag || 'Asset details') : labels[page];
}
function totals(items) {
  const amounts = new Map();
  items.forEach(item => amounts.set(item.currency, (amounts.get(item.currency) || 0) + item.value));
  return [...amounts].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => money(amount, currency)).join(' · ') || '—';
}
function metric(label, value, note, symbol, special = '') {
  return '<div class="metric ' + special + '"><div class="metric-top"><span class="metric-label">' + label +
    '</span><span class="metric-icon">' + icon(symbol) + '</span></div><div class="metric-number">' +
    escapeHtml(value) + '</div><div class="metric-note"><i></i>' + note + '</div></div>';
}
function overview() {
  const assigned = assets.filter(asset => asset.status === 'Assigned').length;
  const breakdown = statuses.map(status => ({ status, items: assets.filter(asset => asset.status === status) }));
  return '<div class="metrics">' +
    metric('TOTAL ASSETS', assets.length.toLocaleString('en-KE'), 'Assets in the register', 'box') +
    metric('TOTAL TAGGED VALUE', assets.length ? totals(assets) : money(0, 'KES'), 'Grouped by currency', 'value', 'value') +
    metric('CURRENTLY ASSIGNED', assigned.toLocaleString('en-KE'), 'Assets in employee custody', 'users') +
    '</div><section class="portfolio"><div class="section-heading"><div><div class="eyebrow">Lifecycle snapshot</div><h2>Value by status</h2></div>' +
    '<span class="section-caption">BAR SHOWS ASSET COUNT</span></div><div class="stack" aria-hidden="true">' +
    breakdown.filter(item => item.items.length).map(item => '<i style="background:' + statusColors[item.status] +
      ';flex:' + item.items.length + '"></i>').join('') + '</div><div class="status-list">' +
    breakdown.map(item => '<button class="status-item" data-status-filter="' + item.status + '">' +
      '<span class="status-name"><i style="background:' + statusColors[item.status] + '"></i>' + item.status + '</span>' +
      '<span class="status-amount">' + escapeHtml(totals(item.items)) + '</span><span class="status-count">' +
      item.items.length + ' asset' + (item.items.length === 1 ? '' : 's') + '</span></button>').join('') +
    '</div></section>';
}
function filteredAssets() {
  const needle = filters.search.trim().toLowerCase();
  return assets.filter(asset => {
    const searchable = [asset.asset_tag, asset.serial_number, asset.model, asset.make, asset.holder?.name, asset.holder?.email];
    return (!needle || searchable.some(value => String(value || '').toLowerCase().includes(needle))) &&
      (!filters.status || filters.status === asset.status) &&
      (!filters.category || filters.category === asset.category) &&
      (!filters.location || filters.location === asset.location);
  });
}
function options(items, selected, placeholder) {
  return (placeholder ? '<option value="">' + escapeHtml(placeholder) + '</option>' : '') +
    items.map(item => '<option value="' + escapeHtml(item) + '"' + (item === selected ? ' selected' : '') + '>' +
      escapeHtml(item) + '</option>').join('');
}
function register() {
  const locations = [...new Set(assets.map(asset => asset.location))].sort();
  return '<section class="register"><div class="register-head"><div><div class="eyebrow">Inventory</div>' +
    '<h2>' + (page === 'overview' ? 'Asset register' : 'Registered assets') + ' <span class="count" id="result-count"></span></h2></div>' +
    '<div class="actions">' + button('Import CSV', 'download', 'import') +
    button('Export CSV', 'download', 'export') + button('New asset', 'plus', 'new', true) + '</div></div>' +
    '<div class="filters"><label class="search">' + icon('search') +
    '<input id="search" aria-label="Search assets" placeholder="Search tag, serial, model or holder" value="' + escapeHtml(filters.search) + '"></label>' +
    '<select aria-label="Filter by status" data-filter="status">' + options(statuses, filters.status, 'All statuses') + '</select>' +
    '<select aria-label="Filter by category" data-filter="category">' + options(categories, filters.category, 'All categories') + '</select>' +
    '<select aria-label="Filter by location" data-filter="location">' + options(locations, filters.location, 'All locations') + '</select>' +
    '<button class="link-button" data-action="clear" id="clear-filters">Clear</button></div>' +
    '<div id="table-area"></div></section>';
}
function renderTable() {
  const area = document.querySelector('#table-area');
  if (!area) return;
  const found = filteredAssets();
  document.querySelector('#result-count').textContent = found.length;
  document.querySelector('#clear-filters').hidden = !Object.values(filters).some(Boolean);
  if (!found.length) {
    const narrowed = Object.values(filters).some(Boolean);
    area.innerHTML = '<div class="empty"><div class="empty-icon">' + icon(narrowed ? 'search' : 'box') +
      '</div><h3>' + (narrowed ? 'No matching assets' : 'Your register is ready') + '</h3><p>' +
      (narrowed ? 'Try a different search or clear the filters.' : 'Add your first asset to begin tracking value and custody.') +
      '</p>' + button(narrowed ? 'Clear filters' : 'Add first asset', narrowed ? '' : 'plus', narrowed ? 'clear' : 'new', !narrowed) + '</div>';
    return;
  }
  area.innerHTML = '<div class="table-scroll"><table><thead><tr><th>ASSET</th><th>TAGGED VALUE</th><th>LOCATION</th>' +
    '<th>STATUS</th><th>CURRENT HOLDER</th><th>WARRANTY</th><th></th></tr></thead><tbody>' +
    found.map(asset => '<tr class="asset-row" data-asset="' + asset.id + '"><td><div class="asset-name">' +
      deviceIcon(asset.category) + '<div><b>' + escapeHtml([asset.make, asset.model].filter(Boolean).join(' ')) +
      '</b><small>' + escapeHtml(asset.asset_tag) + ' · ' + escapeHtml(asset.category) + '</small></div></div></td>' +
      '<td class="value-cell">' + escapeHtml(money(asset.value, asset.currency)) + '</td><td>' + escapeHtml(asset.location) +
      '</td><td>' + statusPill(asset.status) + '</td><td>' + escapeHtml(asset.holder?.name || '—') +
      '</td><td>' + dateLabel(asset.warranty_expiry) + '</td><td><button class="link-button" data-open="' + asset.id +
      '" aria-label="Open ' + escapeHtml(asset.asset_tag) + '"><span class="row-arrow">' + icon('chevron') + '</span></button></td></tr>').join('') +
    '</tbody></table></div><div class="table-footer">Showing ' + found.length + ' of ' + assets.length + ' assets</div>';
}
function render() {
  updateNavigation();
  if (selectedId) {
    renderDetail();
    return;
  }
  const titles = {
    overview: ['IT OPERATIONS', 'Asset overview', 'A clear view of equipment, value and custody.'],
    register: ['INVENTORY', 'Asset register', 'Manage identifying details and financial values.'],
    custody: ['CUSTODY', 'Employee custody', 'Review assets currently assigned to employees.'],
    service: ['LIFECYCLE', 'Service queue', 'Review assets currently in repair.']
  };
  const [label, title, description] = titles[page];
  content.innerHTML = '<div class="page-heading"><div><div class="eyebrow">' + label + '</div><h1>' + title +
    '</h1><p>' + description + '</p></div>' + button('Add asset', 'plus', 'new', true) + '</div>' +
    (page === 'overview' ? overview() : '') + register();
  renderTable();
}
async function openAsset(id) {
  selectedId = Number(id);
  detail = null;
  updateNavigation();
  content.innerHTML = '<div class="loading">Loading asset details…</div>';
  try {
    const data = await request('/api/assets/' + selectedId);
    if (selectedId !== Number(id)) return;
    detail = data;
    render();
  } catch (error) {
    notify(error.message, true);
    selectedId = null;
    render();
  }
}
function info(label, value) {
  return '<div><small>' + escapeHtml(label) + '</small><b>' + escapeHtml(value || '—') + '</b></div>';
}
function renderDetail() {
  if (!detail) return;
  const asset = detail.asset;
  const holder = asset.holder;
  content.innerHTML = '<button class="link-button detail-back" data-action="back">' + icon('back') + ' Back to ' +
    (page === 'overview' ? 'overview' : 'register') + '</button>' +
    '<div class="detail-heading"><div class="detail-title">' + deviceIcon(asset.category) +
    '<div><div class="eyebrow">ASSET · ' + escapeHtml(asset.asset_tag) + '</div><h1>' +
    escapeHtml([asset.make, asset.model].filter(Boolean).join(' ')) + '</h1><p>' + escapeHtml(asset.category) +
    ' · ' + escapeHtml(asset.location) + '</p></div></div><div class="actions">' +
    button('Edit details', 'edit', 'edit') +
    (asset.status === 'In Stock' && !detail.assignments.length && detail.events.length === 1
      ? button('Delete asset', '', 'delete') : '') + '</div></div>' +
    '<div class="detail-grid"><div class="detail-column"><section class="panel value-panel"><div class="eyebrow">Tagged value</div>' +
    '<div class="big-value">' + escapeHtml(money(asset.value, asset.currency)) + '</div>' +
    '<div class="info-grid">' + info('Purchase date', dateLabel(asset.purchase_date)) +
    info('Warranty expiry', dateLabel(asset.warranty_expiry)) + '</div></section>' +
    '<section class="panel"><h2>Asset information</h2><div class="info-grid">' +
    info('Asset tag', asset.asset_tag) + info('Category', asset.category) + info('Make', asset.make) +
    info('Model', asset.model) + info('Serial number', asset.serial_number) + info('Location', asset.location) +
    '</div></section><section class="panel"><div class="section-heading"><h2>Lifecycle history</h2>' +
    (!holder ? button('Log status', 'plus', 'status') : '') + '</div>' +
    detail.events.map(event => '<div class="history-row"><span class="history-dot">' + icon('history') +
      '</span><div><b>' + escapeHtml(event.status) + '</b><small>' + escapeHtml(event.note) + '</small><small>' +
      dateLabel(event.changed_at, true) + ' · ' + escapeHtml(event.changed_by) + '</small></div></div>').join('') +
    '</section></div><div class="detail-column"><section class="panel"><h2>Current status</h2>' +
    statusPill(asset.status) + '</section><section class="panel"><h2>Current holder</h2>' +
    (holder ? '<div class="holder-box"><b>' + escapeHtml(holder.name) + '</b><small>' + escapeHtml(holder.email) +
      '</small><small>' + escapeHtml(holder.department) + '</small><small>Assigned ' + dateLabel(holder.assigned_at) +
      '</small></div>' + button('Record return', 'download', 'return', true) :
      '<p class="muted">No employee currently holds this asset.</p>' +
      (asset.status === 'In Stock' ? button('Assign to employee', 'users', 'assign', true) : '')) +
    '</section><section class="panel"><h2>Assignment history</h2>' +
    (detail.assignments.length ? detail.assignments.map(item => '<div class="history-row"><span class="history-dot">' +
      icon('users') + '</span><div><b>' + escapeHtml(item.name) + '</b><small>' + escapeHtml(item.department) +
      ' · ' + escapeHtml(item.email) + '</small><small>' + dateLabel(item.assigned_at) + ' – ' +
      (item.returned_at ? dateLabel(item.returned_at) : 'Current') + '</small></div></div>').join('') :
      '<p class="muted">No assignments recorded yet.</p>') + '</section></div></div>';
}
function field(label, name, value = '', type = 'text', required = false, full = false, extra = '') {
  return '<label class="field' + (full ? ' full' : '') + '">' + label + (required ? ' *' : '') +
    '<input name="' + name + '" type="' + type + '" value="' + escapeHtml(value) + '" ' +
    (required ? 'required ' : '') + extra + '></label>';
}
function selectField(label, name, items, value, full = false) {
  return '<label class="field' + (full ? ' full' : '') + '">' + label + ' *<select name="' + name +
    '" required>' + options(items, value) + '</select></label>';
}
function showModal(kind) {
  const asset = detail?.asset;
  let title, fields;
  if (kind === 'delete') {
    title = 'Delete asset';
    fields = '<p class="field full">Permanently delete asset ' + escapeHtml(asset.asset_tag) +
      '? This cannot be undone.</p>';
  } else if (kind === 'import') {
    title = 'Import assets from CSV';
    pendingImport = [];
    fields = '<p class="field full">Choose a CSV file with the template columns. Existing asset tags are skipped and reported.</p>' +
      '<label class="field full">CSV file *<input id="csv-file" type="file" accept=".csv,text/csv" required></label>' +
      field('Imported by', 'actor', 'IT Department', 'text', true, true) +
      '<div class="full"><button type="button" class="link-button" data-action="template">Download CSV template</button></div>' +
      '<div id="import-preview" class="import-preview full" role="status">No file selected.</div>';
  } else if (kind === 'new' || kind === 'edit') {
    const current = kind === 'edit' ? asset : {};
    title = kind === 'edit' ? 'Edit asset details' : 'Add an asset';
    fields = field('Asset tag', 'asset_tag', current.asset_tag, 'text', true, false, 'maxlength="80"') +
      selectField('Category', 'category', categories, current.category || 'Laptop') +
      field('Make', 'make', current.make) + field('Model', 'model', current.model, 'text', true) +
      field('Serial number', 'serial_number', current.serial_number) + field('Location', 'location', current.location, 'text', true) +
      field('Tagged value', 'value', current.value ?? '', 'number', true, false, 'min="0" max="999999999999" step="0.01"') +
      selectField('Currency', 'currency', currencies, current.currency || 'KES') +
      field('Purchase date', 'purchase_date', current.purchase_date, 'date') +
      field('Warranty expiry', 'warranty_expiry', current.warranty_expiry, 'date') +
      (kind === 'new' ? field('Recorded by', 'actor', 'IT Department', 'text', true, true) : '');
  } else if (kind === 'assign') {
    title = 'Assign asset';
    fields = field('Employee name', 'name', '', 'text', true, true) +
      field('Work email', 'email', '', 'email', true, true) +
      field('Department', 'department', '', 'text', true, true) +
      field('Assigned by', 'actor', 'IT Department', 'text', true, true);
  } else if (kind === 'return') {
    title = 'Record return';
    fields = field('Received by', 'actor', 'IT Department', 'text', true, true) +
      '<label class="field full">Return note *<textarea name="note" required maxlength="1000" placeholder="Condition or reason for return"></textarea></label>';
  } else {
    title = 'Log status change';
    const choices = statuses.filter(status => status !== 'Assigned' && status !== asset.status);
    fields = selectField('New status', 'status', choices, choices[0], true) +
      field('Changed by', 'actor', 'IT Department', 'text', true, true) +
      '<label class="field full">Reason or note *<textarea name="note" required maxlength="1000"></textarea></label>';
  }
  modalAction = { kind, assetId: selectedId, assignmentId: asset?.holder?.id };
  dialog.innerHTML = '<div class="dialog-head"><div><div class="eyebrow">Asset desk</div><h2 id="dialog-title">' + title +
    '</h2></div><button type="button" class="close" data-action="close" aria-label="Close">' + icon('close') +
    '</button></div><form id="record-form"><div class="form-body">' + fields +
    '<div id="form-error" class="form-error" role="alert" hidden></div></div><div class="dialog-foot">' +
    button('Cancel', '', 'close') + '<button class="btn primary" type="submit">' +
    (kind === 'delete' ? 'Delete asset' : kind === 'import' ? 'Import rows' : 'Save record') + '</button></div></form>';
  dialog.showModal();
}
async function saveForm(event) {
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form).entries());
  const submit = form.querySelector('[type=submit]');
  const errorBox = form.querySelector('#form-error');
  submit.disabled = true;
  errorBox.hidden = true;
  const { kind, assetId, assignmentId } = modalAction;
  try {
    if (kind === 'import') {
      if (!pendingImport.length) throw new Error('Choose a valid CSV file first.');
      const results = [];
      for (let i = 0; i < pendingImport.length; i += 5) {
        const batch = pendingImport.slice(i, i + 5);
        const response = await request('/api/assets/import', 'POST', {
          actor: values.actor, rows: batch.map(row => row.data)
        });
        response.results.forEach(result => results.push({
          ...result, line: batch[result.index].line
        }));
      }
      const failures = results.filter(result => !result.ok);
      const preview = form.querySelector('#import-preview');
      preview.textContent = (results.length - failures.length) + ' imported, ' + failures.length + ' skipped.' +
        (failures.length ? ' ' + failures.map(item => 'Row ' + item.line + ': ' + item.error).join(' · ') : '');
      pendingImport = [];
      form.querySelector('#csv-file').value = '';
      await refresh();
      render();
      submit.disabled = true;
      return;
    }
    if (kind === 'delete') {
      await request('/api/assets/' + assetId, 'DELETE');
      dialog.close();
      selectedId = null;
      detail = null;
      await refresh();
      render();
      notify('Asset deleted.');
      return;
    }
    if (kind === 'new') await request('/api/assets', 'POST', values);
    if (kind === 'edit') await request('/api/assets/' + assetId, 'PUT', values);
    if (kind === 'assign') await request('/api/assets/' + assetId + '/assignments', 'POST', values);
    if (kind === 'status') await request('/api/assets/' + assetId + '/status', 'POST', values);
    if (kind === 'return') await request('/api/assignments/' + assignmentId + '/return', 'POST', values);
    dialog.close();
    await refresh();
    if (assetId) await openAsset(assetId);
    else render();
    notify('Record saved.');
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    if (kind !== 'import' || pendingImport.length) submit.disabled = false;
  }
}
function exportCsv() {
  const rows = [['Asset Tag', 'Category', 'Make', 'Model', 'Serial Number', 'Location', 'Tagged Value',
    'Currency', 'Purchase Date', 'Warranty Expiry', 'Status', 'Holder', 'Email', 'Department']];
  filteredAssets().forEach(asset => rows.push([asset.asset_tag, asset.category, asset.make, asset.model,
    asset.serial_number, asset.location, asset.value, asset.currency, asset.purchase_date, asset.warranty_expiry,
    asset.status, asset.holder?.name, asset.holder?.email, asset.holder?.department]));
  downloadCsv(rows, 'asset-register.csv');
}
function downloadCsv(rows, filename) {
  const csv = rows.map(row => row.map(value => {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
let pendingImport = [];
const csvHeaders = ['Asset Tag', 'Category', 'Make', 'Model', 'Serial Number', 'Location', 'Tagged Value',
  'Currency', 'Purchase Date', 'Warranty Expiry', 'Status', 'Holder', 'Email', 'Department'];
const csvKeys = ['asset_tag', 'category', 'make', 'model', 'serial_number', 'location', 'value',
  'currency', 'purchase_date', 'warranty_expiry', 'status', 'holder', 'email', 'department'];
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === '"' && !cell && !closed) quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; closed = false; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = []; cell = ''; closed = false;
    } else {
      if (closed || char === '"') throw new Error('Invalid CSV quoting.');
      cell += char;
    }
  }
  if (quoted) throw new Error('A quoted CSV field was not closed.');
  if (cell || row.length || closed) { row.push(cell); rows.push(row); }
  return rows;
}
async function previewCsv(file) {
  const preview = dialog.querySelector('#import-preview');
  const submit = dialog.querySelector('[type=submit]');
  pendingImport = [];
  submit.disabled = true;
  if (!file) { preview.textContent = 'No file selected.'; return; }
  try {
    if (file.size > 2000000) throw new Error('Choose a CSV smaller than 2 MB.');
    const rows = parseCsv(await file.text());
    if (rows.length < 2) throw new Error('The CSV needs a header and at least one row.');
    const normalize = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
    const header = rows[0].map(normalize);
    const indexes = csvHeaders.map(label => header.indexOf(normalize(label)));
    for (const required of ['Asset Tag', 'Category', 'Model', 'Location', 'Tagged Value', 'Currency']) {
      if (!header.includes(normalize(required))) throw new Error('Missing column: ' + required);
    }
    const records = rows.slice(1).map((cells, i) => ({
      line: i + 2,
      data: Object.fromEntries(csvKeys.map((key, j) => [key, (cells[indexes[j]] || '').trim()]))
    })).filter(row => Object.values(row.data).some(Boolean));
    if (!records.length || records.length > 500) throw new Error('Import between 1 and 500 rows at a time.');
    pendingImport = records;
    preview.textContent = records.length + ' rows ready to import. The server will report any invalid or duplicate rows.';
    submit.disabled = false;
  } catch (error) {
    preview.textContent = error.message;
  }
}
document.addEventListener('click', event => {
  const nav = event.target.closest('[data-nav]');
  if (nav) { setPage(nav.dataset.nav); return; }
  const statusFilter = event.target.closest('[data-status-filter]');
  if (statusFilter) {
    setPage('register');
    filters.status = statusFilter.dataset.statusFilter;
    render();
    return;
  }
  const row = event.target.closest('[data-asset], [data-open]');
  if (row) { void openAsset(row.dataset.asset || row.dataset.open); return; }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  if (action === 'close') dialog.close();
  else if (action === 'back') { selectedId = null; detail = null; render(); }
  else if (action === 'clear') { filters = { search: '', status: '', category: '', location: '' }; render(); }
  else if (action === 'export') exportCsv();
  else if (action === 'template') downloadCsv([csvHeaders], 'asset-import-template.csv');
  else if (['new', 'edit', 'assign', 'return', 'status', 'import', 'delete'].includes(action)) showModal(action);
});
document.addEventListener('input', event => {
  if (event.target.id === 'search') { filters.search = event.target.value; renderTable(); }
});
document.addEventListener('change', event => {
  if (event.target.id === 'csv-file') void previewCsv(event.target.files[0]);
  if (event.target.dataset.filter) { filters[event.target.dataset.filter] = event.target.value; renderTable(); }
});
dialog.addEventListener('submit', saveForm);
document.querySelector('#menu-button').addEventListener('click', () => sidebar.classList.toggle('open'));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') sidebar.classList.remove('open');
});
content.innerHTML = '<div class="loading">Loading the asset register…</div>';
refresh().then(render);
