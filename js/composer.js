/**
 * composer.js
 * One-screen "New Invoice / New Quote": pick an existing customer + job OR type
 * new ones right on the same screen, add a scope of work and line items, and
 * save everything in a SINGLE request (saveDocument).
 *
 * Speed notes:
 *  - customers / jobs / settings are cached (memory + localStorage), so the
 *    screen opens instantly and refreshes quietly in the background.
 *  - the save returns the finished job, so the next screen renders without
 *    another network round trip.
 */

const COMPOSER_CACHE_KEY = 'tradesapp_composer_cache';

function composerCached() {
  if (window._composerData) return window._composerData;
  try {
    const raw = localStorage.getItem(COMPOSER_CACHE_KEY);
    if (raw) { window._composerData = JSON.parse(raw); return window._composerData; }
  } catch (e) {}
  return null;
}

function composerRefresh() {
  return Api.get('getComposerBootstrap').then(d => {
    window._composerData = d;
    try { localStorage.setItem(COMPOSER_CACHE_KEY, JSON.stringify(d)); } catch (e) {}
    return d;
  });
}

// ---------- "New" tab: choose what to create ----------

Router.register('new', async () => {
  // warm the cache so the composer opens instantly after this tap
  if (!composerCached()) composerRefresh().catch(() => {}); else composerRefresh().catch(() => {});
  return `
    <h1>Create New</h1>
    <div class="card" id="new-invoice-card" style="cursor:pointer">
      <div class="card-row"><span class="label" style="font-size:1.05rem;font-weight:700">🧾 New Invoice</span><span>→</span></div>
      <p style="margin-top:4px">Pick or add the customer and job, write the scope, add line items — all on one screen.</p>
    </div>
    <div class="card" id="new-quote-card" style="cursor:pointer">
      <div class="card-row"><span class="label" style="font-size:1.05rem;font-weight:700">📝 New Quote</span><span>→</span></div>
      <p style="margin-top:4px">Same one-screen flow for quotes.</p>
    </div>
    <div class="card" id="new-expense-card" style="cursor:pointer">
      <div class="card-row"><span class="label" style="font-size:1.05rem;font-weight:700">💸 New Expense</span><span>→</span></div>
    </div>
  `;
});

function wireNewPage() {
  const inv = document.getElementById('new-invoice-card');
  const quo = document.getElementById('new-quote-card');
  const exp = document.getElementById('new-expense-card');
  if (inv) inv.addEventListener('click', () => showComposer('invoice'));
  if (quo) quo.addEventListener('click', () => showComposer('quote'));
  if (exp) exp.addEventListener('click', () => { if (typeof showExpenseForm === 'function') showExpenseForm(); });
}

// ---------- Composer ----------

async function showComposer(initialType) {
  let data = composerCached();
  if (!data) {
    document.getElementById('page-container').innerHTML = '<div class="spinner"></div>';
    try { data = await composerRefresh(); } catch (err) {
      document.getElementById('page-container').innerHTML = `<div class="empty-state">Couldn't load.<br><small>${escapeHtml(err.message)}</small></div>`;
      return;
    }
  } else {
    // refresh quietly; update dropdowns if the user hasn't started choosing
    composerRefresh().then(fresh => { data = fresh; if (typeof state !== 'undefined') refreshCustomerOptions(); }).catch(() => {});
  }

  const state = {
    type: initialType === 'quote' ? 'quote' : 'invoice',
    customerMode: (data.customers || []).length ? 'existing' : 'new',
    jobMode: 'new'
  };
  const gstRate = () => parseFloat((data.settings || {})['Default GST Rate']) || 0.10;
  const container = document.getElementById('page-container');

  function customerLabel(c) {
    const n = c['Customer Name'] || '';
    const b = c['Business Name'] || '';
    return n && b ? `${n} (${b})` : (n || b || c['Customer ID']);
  }
  function sortedCustomers() {
    return (data.customers || []).slice().sort((a, b) => customerLabel(a).localeCompare(customerLabel(b)));
  }

  container.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <button class="icon-btn" id="cp-back" aria-label="Back">←</button>
      <h1 style="margin:0" id="cp-title"></h1>
    </div>

    <div class="tab-strip" id="cp-type">
      <button data-type="invoice">Invoice</button>
      <button data-type="quote">Quote</button>
    </div>

    <div class="card">
      <h3>Customer</h3>
      <div class="tab-strip" id="cp-cust-mode">
        <button data-mode="existing">Choose existing</button>
        <button data-mode="new">+ New customer</button>
      </div>
      <div id="cp-cust-existing">
        <div class="field"><select id="cp-customer"></select></div>
      </div>
      <div id="cp-cust-new" style="display:none">
        <div class="field-row">
          <div class="field"><label>Name</label><input id="cp-new-name" autocomplete="off" /></div>
          <div class="field"><label>Business (optional)</label><input id="cp-new-business" autocomplete="off" /></div>
        </div>
        <div class="field-row">
          <div class="field"><label>Phone</label><input id="cp-new-phone" type="tel" /></div>
          <div class="field"><label>Email</label><input id="cp-new-email" type="email" /></div>
        </div>
      </div>
    </div>

    <div class="card">
      <h3>Job</h3>
      <div class="tab-strip" id="cp-job-mode">
        <button data-mode="new">+ New job</button>
        <button data-mode="existing">Choose existing</button>
      </div>
      <div id="cp-job-new">
        <div class="field"><label>Job title / description</label><input id="cp-job-desc" placeholder="e.g. Bathroom reno - 12 Smith St" autocomplete="off" /></div>
        <div class="field"><label>Job address</label><textarea id="cp-job-address" rows="2"></textarea></div>
      </div>
      <div id="cp-job-existing" style="display:none">
        <div class="field"><select id="cp-job"></select></div>
        <div id="cp-job-warning"></div>
      </div>
    </div>

    <div class="card">
      <h3>Scope of Work</h3>
      <div class="field"><textarea id="cp-scope" rows="4" placeholder="Describe the work. This prints on the quote / invoice."></textarea></div>
    </div>

    <div class="card">
      <h3>Line Items</h3>
      <table class="li-table">
        <thead><tr><th>Description</th><th>Qty</th><th>Price</th><th></th></tr></thead>
        <tbody id="cp-lines"></tbody>
      </table>
      <button class="btn btn-secondary btn-block" id="cp-add-line" type="button">+ Add Line Item</button>
      <div style="height:10px"></div>
      <div class="field">
        <label>Prices entered above are</label>
        <div style="display:flex;gap:16px;padding:4px 0">
          <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer"><input type="radio" name="cpGst" value="exclusive" checked /> Excl. GST</label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer"><input type="radio" name="cpGst" value="inclusive" /> Incl. GST</label>
        </div>
      </div>
      <div class="summary-line"><span>Subtotal</span><span id="cp-sub">$0.00</span></div>
      <div class="summary-line"><span>GST</span><span id="cp-gst">$0.00</span></div>
      <div class="summary-line total"><span>Total</span><span id="cp-total">$0.00</span></div>
    </div>

    <button class="btn btn-primary btn-block" id="cp-save" type="button"></button>
    <div style="height:10px"></div>
    <button class="btn btn-secondary btn-block" id="cp-cancel" type="button">Cancel</button>
  `;

  const $ = (id) => document.getElementById(id);

  function refreshCustomerOptions() {
    const sel = $('cp-customer');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = '<option value="">— Choose customer —</option>' +
      sortedCustomers().map(c => `<option value="${escapeHtml(c['Customer ID'])}">${escapeHtml(customerLabel(c))}</option>`).join('');
    if (current) sel.value = current;
    refreshJobOptions();
  }

  function refreshJobOptions() {
    const custId = $('cp-customer').value;
    const jobs = (data.jobs || []).filter(j => !custId || j['Customer ID'] === custId)
      .sort((a, b) => String(b['Job ID']).localeCompare(String(a['Job ID'])));
    const sel = $('cp-job');
    const current = sel.value;
    sel.innerHTML = '<option value="">— Choose job —</option>' +
      jobs.map(j => `<option value="${escapeHtml(j['Job ID'])}">${escapeHtml(jobDropdownLabel(j))}</option>`).join('');
    if (current && jobs.some(j => j['Job ID'] === current)) sel.value = current;
  }

  function applyModes() {
    $('cp-title').textContent = state.type === 'quote' ? 'New Quote' : 'New Invoice';
    document.querySelectorAll('#cp-type button').forEach(b => b.classList.toggle('active', b.dataset.type === state.type));
    document.querySelectorAll('#cp-cust-mode button').forEach(b => b.classList.toggle('active', b.dataset.mode === state.customerMode));
    document.querySelectorAll('#cp-job-mode button').forEach(b => b.classList.toggle('active', b.dataset.mode === state.jobMode));
    $('cp-cust-existing').style.display = state.customerMode === 'existing' ? '' : 'none';
    $('cp-cust-new').style.display = state.customerMode === 'new' ? '' : 'none';
    $('cp-job-new').style.display = state.jobMode === 'new' ? '' : 'none';
    $('cp-job-existing').style.display = state.jobMode === 'existing' ? '' : 'none';
    $('cp-save').textContent = state.type === 'quote' ? 'Save Quote' : 'Save Invoice';
    checkExistingJobWarning();
  }

  function selectedJob() {
    const id = $('cp-job').value;
    return id ? (data.jobs || []).find(j => j['Job ID'] === id) : null;
  }

  function checkExistingJobWarning() {
    const box = $('cp-job-warning');
    box.innerHTML = '';
    if (state.jobMode !== 'existing') return;
    const job = selectedJob();
    if (!job) return;
    const key = state.type === 'quote' ? 'Quote Number' : 'Invoice Number';
    if (job[key]) {
      box.innerHTML = `<p style="margin:8px 0">This job already has ${escapeHtml(state.type)} <strong>${escapeHtml(job[key])}</strong>. Saving here will <strong>replace its line items</strong>.
        <a href="#" id="cp-open-existing">Open it instead</a></p>`;
      $('cp-open-existing').addEventListener('click', (e) => { e.preventDefault(); showJobDetail(job['Job ID']); });
    }
  }

  // ----- line items -----
  function addLine(desc = '', qty = 1, price = '') {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input class="cp-desc" placeholder="Description" value="${escapeHtml(desc)}" /></td>
      <td style="width:60px"><input class="cp-qty" type="number" step="0.01" inputmode="decimal" value="${qty}" /></td>
      <td style="width:90px"><input class="cp-price" type="number" step="0.01" inputmode="decimal" value="${price}" /></td>
      <td style="width:34px"><button type="button" class="cp-remove">×</button></td>`;
    $('cp-lines').appendChild(tr);
    tr.querySelector('.cp-remove').addEventListener('click', () => { tr.remove(); recalc(); });
    tr.querySelectorAll('input').forEach(i => i.addEventListener('input', recalc));
    return tr;
  }

  function currentGstMode() {
    return document.querySelector('input[name="cpGst"]:checked').value;
  }

  function recalc() {
    let amount = 0;
    document.querySelectorAll('#cp-lines tr').forEach(tr => {
      amount += (parseFloat(tr.querySelector('.cp-qty').value) || 0) * (parseFloat(tr.querySelector('.cp-price').value) || 0);
    });
    let sub, gst, total;
    if (currentGstMode() === 'inclusive') {
      total = Math.round(amount * 100) / 100;
      sub = Math.round((total / (1 + gstRate())) * 100) / 100;
      gst = Math.round((total - sub) * 100) / 100;
    } else {
      sub = Math.round(amount * 100) / 100;
      gst = Math.round(sub * gstRate() * 100) / 100;
      total = Math.round((sub + gst) * 100) / 100;
    }
    $('cp-sub').textContent = money(sub);
    $('cp-gst').textContent = money(gst);
    $('cp-total').textContent = money(total);
  }

  // ----- events -----
  $('cp-back').addEventListener('click', () => navigateAndWire('new'));
  $('cp-cancel').addEventListener('click', () => navigateAndWire('new'));
  document.querySelectorAll('#cp-type button').forEach(b => b.addEventListener('click', () => { state.type = b.dataset.type; applyModes(); }));
  document.querySelectorAll('#cp-cust-mode button').forEach(b => b.addEventListener('click', () => {
    state.customerMode = b.dataset.mode;
    if (state.customerMode === 'new') state.jobMode = 'new'; // a brand-new customer has no old jobs
    applyModes();
  }));
  document.querySelectorAll('#cp-job-mode button').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.mode === 'existing' && state.customerMode === 'new') {
      Toast.show('Choose an existing customer to pick one of their jobs');
      return;
    }
    state.jobMode = b.dataset.mode;
    applyModes();
  }));
  $('cp-customer').addEventListener('change', () => {
    refreshJobOptions();
    // default the job address from the customer when starting a new job
    const c = (data.customers || []).find(x => x['Customer ID'] === $('cp-customer').value);
    if (c && !$('cp-job-address').value) $('cp-job-address').value = c['Job Address'] || '';
    checkExistingJobWarning();
  });
  $('cp-job').addEventListener('change', () => {
    const job = selectedJob();
    if (job) {
      const existingScope = state.type === 'quote' ? job['Quote Scope'] : job['Invoice Scope'];
      if (!$('cp-scope').value) $('cp-scope').value = existingScope || '';
    }
    checkExistingJobWarning();
  });
  $('cp-add-line').addEventListener('click', () => { addLine().querySelector('.cp-desc').focus(); });
  document.querySelectorAll('input[name="cpGst"]').forEach(r => r.addEventListener('change', recalc));

  $('cp-save').addEventListener('click', async () => {
    const lineItems = Array.from(document.querySelectorAll('#cp-lines tr')).map(tr => ({
      description: tr.querySelector('.cp-desc').value.trim(),
      quantity: tr.querySelector('.cp-qty').value,
      unitPrice: tr.querySelector('.cp-price').value
    })).filter(li => li.description !== '');

    const payload = { type: state.type, scope: $('cp-scope').value, gstMode: currentGstMode(), lineItems };

    if (state.customerMode === 'existing') {
      if (!$('cp-customer').value) { Toast.show('Choose a customer, or tap + New customer'); return; }
      payload.customerId = $('cp-customer').value;
    } else {
      const name = $('cp-new-name').value.trim(), biz = $('cp-new-business').value.trim();
      if (!name && !biz) { Toast.show('Enter a customer name or business name'); return; }
      payload.newCustomer = {
        customerName: name, businessName: biz,
        phone: $('cp-new-phone').value.trim(), email: $('cp-new-email').value.trim(),
        jobAddress: $('cp-job-address').value
      };
    }

    if (state.jobMode === 'existing') {
      if (!$('cp-job').value) { Toast.show('Choose a job, or tap + New job'); return; }
      payload.jobId = $('cp-job').value;
    } else {
      payload.newJob = { jobDescription: $('cp-job-desc').value.trim(), jobAddress: $('cp-job-address').value };
    }

    if (!lineItems.length && !confirm('No line items yet — save anyway? You can add them later on the job.')) return;

    const btn = $('cp-save');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      const job = await Api.post('saveDocument', payload);
      Toast.show(state.type === 'quote' ? 'Quote saved' : 'Invoice saved');
      window._jobsCache = null;
      composerRefresh().catch(() => {}); // pick up the new customer / job for next time
      renderJobInPlace(job);
    } catch (err) {
      Toast.show('Error: ' + err.message);
      btn.disabled = false;
      applyModes();
    }
  });

  // ----- initial state -----
  refreshCustomerOptions();
  addLine();
  applyModes();
  recalc();
}
