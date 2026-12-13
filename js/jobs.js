/**
 * jobs.js
 * Stage 2 frontend: Jobs & Invoices list, filtering, job detail with
 * invoice line items and payment tracking.
 */

const JOB_STATUSES = ['Quote', 'Approved', 'Scheduled', 'In Progress', 'Complete', 'Invoiced', 'Paid', 'Cancelled'];

function jobBadgeClass(status) {
  const map = {
    'Quote': 'badge-quote', 'Approved': 'badge-approved', 'Scheduled': 'badge-scheduled',
    'In Progress': 'badge-progress', 'Complete': 'badge-complete', 'Invoiced': 'badge-invoiced',
    'Paid': 'badge-paid', 'Cancelled': 'badge-cancelled'
  };
  return map[status] || 'badge-quote';
}

function paymentBadgeClass(status) {
  const map = {
    'Draft': 'badge-draft', 'Sent': 'badge-sent', 'Paid': 'badge-paid',
    'Part Paid': 'badge-part-paid', 'Overdue': 'badge-overdue'
  };
  return map[status] || 'badge-draft';
}

function quoteBadgeClass(status) {
  const map = {
    'Draft': 'badge-draft', 'Sent': 'badge-sent', 'Accepted': 'badge-paid',
    'Declined': 'badge-overdue', 'Expired': 'badge-cancelled'
  };
  return map[status] || 'badge-draft';
}

function money(n) {
  const num = parseFloat(n) || 0;
  return '$' + num.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---------- List view ----------

function renderJobsList(jobs, activeFilter) {
  const filtered = activeFilter === 'All' ? jobs : jobs.filter(j => j['Job Status'] === activeFilter);
  const tabs = ['All', ...JOB_STATUSES].map(s =>
    `<button data-status="${s}" class="${s === activeFilter ? 'active' : ''}">${s}</button>`
  ).join('');

  const rows = filtered.map(j => `
    <div class="list-item" data-job-id="${j['Job ID']}">
      <div class="li-main">
        <div class="li-title">${escapeHtml(j['Customer Name'] || 'Unknown customer')}</div>
        <div class="li-sub">${escapeHtml(j['Job ID'])} · ${escapeHtml(j['Job Address'] || '')}</div>
      </div>
      <div style="text-align:right">
        <div class="li-amount">${money(j['Total Amount'] || j['Quote Amount'])}</div>
        <span class="badge ${jobBadgeClass(j['Job Status'])}">${escapeHtml(j['Job Status'])}</span>
      </div>
    </div>
  `).join('');

  return `
    <h1>Jobs & Invoices</h1>
    <div class="search-bar"><span>🔍</span><input id="job-search" placeholder="Search jobs..." /></div>
    <div class="tab-strip" id="job-status-tabs">${tabs}</div>
    <div id="job-list">${filtered.length ? rows : '<div class="empty-state">No jobs in this view. Tap + to add one.</div>'}</div>
    <button class="fab" id="add-job-fab">+</button>
  `;
}

function wireJobsListPage() {
  const searchInput = document.getElementById('job-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      document.querySelectorAll('#job-list .list-item').forEach(item => {
        item.style.display = item.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    });
  }
  document.querySelectorAll('#job-status-tabs button').forEach(btn => {
    btn.addEventListener('click', () => {
      const status = btn.dataset.status;
      document.getElementById('page-container').innerHTML = renderJobsList(window._jobsCache || [], status);
      wireJobsListPage();
    });
  });
  document.querySelectorAll('#job-list .list-item').forEach(item => {
    item.addEventListener('click', () => showJobDetail(item.dataset.jobId));
  });
  const fab = document.getElementById('add-job-fab');
  if (fab) fab.addEventListener('click', () => showComposer('invoice'));
}

// ---------- Add job form ----------

async function showAddJobForm() {
  let customers = [];
  try { customers = await Api.get('getCustomers'); } catch (e) {}

  if (!customers.length) {
    document.getElementById('page-container').innerHTML = `
      <h1>New Job</h1>
      <div class="empty-state">Add a customer first before creating a job.</div>
      <button class="btn btn-secondary btn-block" onclick="navigateAndWire('customers')">Go to Customers</button>
    `;
    return;
  }

  const options = customers.map(c => `<option value="${escapeHtml(c['Customer ID'])}">${escapeHtml(c['Customer Name'])}</option>`).join('');

  document.getElementById('page-container').innerHTML = `
    <h1>New Job</h1>
    <form id="job-form">
      <div class="field"><label>Customer</label><select name="customerId" required>${options}</select></div>
      <div class="field"><label>Job Address</label><textarea name="jobAddress"></textarea></div>
      <div class="field"><label>Job Description</label><textarea name="jobDescription"></textarea></div>
      <div class="field-row">
        <div class="field"><label>Quote Amount ($)</label><input name="quoteAmount" type="number" step="0.01" /></div>
        <div class="field"><label>Status</label>
          <select name="jobStatus">${JOB_STATUSES.map(s => `<option value="${s}">${s}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field-row">
        <div class="field"><label>Start Date</label><input name="startDate" type="date" /></div>
        <div class="field"><label>Completion Date</label><input name="completionDate" type="date" /></div>
      </div>
      <div class="field"><label>Notes</label><textarea name="notes"></textarea></div>
      <button class="btn btn-primary btn-block" type="submit">Save Job</button>
      <div style="height:10px"></div>
      <button class="btn btn-secondary btn-block" type="button" id="cancel-job-btn">Cancel</button>
    </form>
  `;
  document.getElementById('cancel-job-btn').addEventListener('click', () => navigateAndWire('jobs'));
  document.getElementById('job-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target).entries());
    try {
      await Api.post('createJob', data);
      Toast.show('Job created');
      navigateAndWire('jobs');
    } catch (err) {
      Toast.show('Error: ' + err.message);
    }
  });
}

// ---------- Job detail ----------

/** Render a job we already have (e.g. the result of a save) with no extra fetch. */
function renderJobInPlace(job) {
  window._jobsCache = null;
  const container = document.getElementById('page-container');
  container.innerHTML = renderJobDetail(job);
  wireJobDetail(job);
  window.scrollTo(0, 0);
}

async function showJobDetail(jobId) {
  const container = document.getElementById('page-container');
  container.innerHTML = '<div class="spinner"></div>';
  let job;
  try {
    job = await Api.get('getJob', { id: jobId });
  } catch (err) {
    container.innerHTML = `<div class="empty-state">Couldn't load job.<br><small>${err.message}</small></div>`;
    return;
  }
  container.innerHTML = renderJobDetail(job);
  wireJobDetail(job);

  const pendingLines = [
    ...(window._pendingQuoteLines || [])
  ];
  if (pendingLines.length) {
    const tbody = document.getElementById('line-items-body');
    if (tbody) {
      pendingLines.forEach(line => {
        const row = document.createElement('tr');
        row.dataset.sourceType = line.sourceType || '';
        row.dataset.sourceId = line.sourceId || '';
        row.innerHTML = `
          <td><input class="li-desc" value="${escapeHtml(line.description)}" /></td>
          <td style="width:60px"><input class="li-qty" type="number" step="0.01" value="${line.quantity}" /></td>
          <td style="width:90px"><input class="li-price" type="number" step="0.01" value="${line.unitPrice}" /></td>
          <td style="width:34px"><button type="button" class="li-remove">×</button></td>
        `;
        tbody.appendChild(row);
      });
      wireLineItemRemoveButtons();
      Toast.show(`${pendingLines.length} line(s) added — review and hit Save Line Items`);
    }
    window._pendingQuoteLines = null;
  }
}

function renderJobDetail(job) {
  const hasInvoice = !!job['Invoice Number'];
  const hasQuote = !!job['Quote Number'];
  const lineItems = job._lineItems || [];
  const quoteLineItems = job._quoteLineItems || [];

  const lineItemRows = lineItems.map((li, i) => `
    <tr data-index="${i}" data-source-type="${escapeHtml(li['Source Type'] || '')}" data-source-id="${escapeHtml(li['Source ID'] || '')}">
      <td><input class="li-desc" value="${escapeHtml(li['Description'] || '')}" placeholder="Description" /></td>
      <td style="width:60px"><input class="li-qty" type="number" step="0.01" value="${li['Quantity'] || 1}" /></td>
      <td style="width:90px"><input class="li-price" type="number" step="0.01" value="${li['Unit Price'] || 0}" /></td>
      <td style="width:34px"><button type="button" class="li-remove">×</button></td>
    </tr>
  `).join('');

  const quoteLineItemRows = quoteLineItems.map((li, i) => `
    <tr data-index="${i}">
      <td><input class="qli-desc" value="${escapeHtml(li['Description'] || '')}" placeholder="Description" /></td>
      <td style="width:60px"><input class="qli-qty" type="number" step="0.01" value="${li['Quantity'] || 1}" /></td>
      <td style="width:90px"><input class="qli-price" type="number" step="0.01" value="${li['Unit Price'] || 0}" /></td>
      <td style="width:34px"><button type="button" class="qli-remove">×</button></td>
    </tr>
  `).join('');

  return `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <button class="icon-btn" id="back-to-jobs" aria-label="Back">←</button>
      <h1 style="margin:0">${escapeHtml(job['Job ID'])}</h1>
    </div>

    <div class="card">
      <div class="card-row"><span class="label">Customer</span><span class="value">${escapeHtml(job['Customer Name'] || '')}</span></div>
      <div class="card-row"><span class="label">Address</span><span class="value">${escapeHtml(job['Job Address'] || '—')}</span></div>
      <div class="card-row"><span class="label">Description</span><span class="value">${escapeHtml(job['Job Description'] || '—')}</span></div>
      <div class="card-row"><span class="label">Rough Quote Amount</span><span class="value">${money(job['Quote Amount'])}</span></div>
      <div class="field" style="margin-top:12px">
        <label>Job Status</label>
        <select id="job-status-select">
          ${JOB_STATUSES.map(s => `<option value="${s}" ${s === job['Job Status'] ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="card">
      <h3>Quote</h3>
      ${hasQuote ? `
        <div class="card-row"><span class="label">Quote Number</span><span class="value">${escapeHtml(job['Quote Number'])}</span></div>
        <div class="card-row"><span class="label">Valid Until</span><span class="value">${formatDate(job['Quote Expiry Date'])}</span></div>
        <div class="card-row"><span class="label">Status</span><span class="badge ${quoteBadgeClass(job['Quote Status'])}">${escapeHtml(job['Quote Status'] || 'Draft')}</span></div>

        <div class="field" style="margin-top:12px">
          <label>Scope of Work <span style="font-weight:400;text-transform:none">— prints on the quote</span></label>
          <textarea id="quote-scope" rows="4" placeholder="Describe the work being quoted">${escapeHtml(job['Quote Scope'] || '')}</textarea>
        </div>
        <table class="li-table" id="quote-line-items-table" style="margin-top:12px">
          <thead><tr><th>Description</th><th>Qty</th><th>Price</th><th></th></tr></thead>
          <tbody id="quote-line-items-body">${quoteLineItemRows}</tbody>
        </table>
        <button class="btn btn-secondary btn-block" id="add-quote-line-item-btn" type="button">+ Add Line Item</button>
        <div style="height:10px"></div>
        <div class="field">
          <label>Prices entered above are</label>
          <div style="display:flex;gap:16px;padding:4px 0">
            <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer">
              <input type="radio" name="quoteGstMode" value="exclusive" id="quote-gst-exclusive" ${job['Quote GST Mode'] !== 'inclusive' ? 'checked' : ''} /> Excl. GST
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer">
              <input type="radio" name="quoteGstMode" value="inclusive" id="quote-gst-inclusive" ${job['Quote GST Mode'] === 'inclusive' ? 'checked' : ''} /> Incl. GST
            </label>
          </div>
        </div>
        <button class="btn btn-primary btn-block" id="save-quote-line-items-btn" type="button">Save</button>

        <div style="margin-top:14px">
          <div class="summary-line"><span>Subtotal</span><span>${money(job['Quote Subtotal'])}</span></div>
          <div class="summary-line"><span>GST</span><span>${money(job['Quote GST'])}</span></div>
          <div class="summary-line total"><span>Total</span><span>${money(job['Quote Total'])}</span></div>
        </div>

        <div style="height:16px"></div>
        <h3>PDF & Email</h3>
        ${job['Quote PDF Link'] ? `<div class="card-row"><span class="label">Current PDF</span><span class="value"><a href="${escapeHtml(job['Quote PDF Link'])}" target="_blank">📄 View / Download</a></span></div>` : '<p>No PDF generated yet.</p>'}
        <button class="btn btn-secondary btn-block" id="generate-quote-pdf-btn">${job['Quote PDF Link'] ? 'Regenerate PDF' : 'Generate PDF'}</button>
        <div style="height:10px"></div>
        <button class="btn btn-primary btn-block" id="email-quote-btn">✉️ Email Quote to Customer</button>

        <div style="height:16px"></div>
        <div class="field">
          <label>Update Status</label>
          <select id="quote-status-select">
            ${['Draft', 'Sent', 'Accepted', 'Declined', 'Expired'].map(s => `<option value="${s}" ${s === job['Quote Status'] ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        ${job['Quote Status'] === 'Accepted' ? `<button class="btn btn-secondary btn-block" id="copy-quote-to-invoice-btn">📋 Copy Quote Lines to Invoice</button>` : ''}
      ` : `
        <p>No quote yet.</p>
        <button class="btn btn-primary btn-block" id="generate-quote-btn">Generate Quote</button>
      `}
    </div>

    <div class="card">
      <h3>Job Costs</h3>
      <p style="margin-top:4px">Materials & Contractor costs total from Expenses tagged to this job, plus any manual top-up below — handy if you don't want every cost itemised as a formal expense.</p>

      <div class="card-row"><span class="label">Materials — from Expenses</span><span class="value">${money((parseFloat(job['Materials Cost']) || 0) - (parseFloat(job['Materials Cost Manual']) || 0))}</span></div>
      <div class="field"><label>Materials — manual top-up ($)</label><input id="cost-materials-manual" type="number" step="0.01" value="${job['Materials Cost Manual'] || 0}" /></div>
      <div class="card-row" style="border-top:1px solid var(--border);margin-top:4px"><span class="label" style="font-weight:700">Total Materials Cost</span><span class="value">${money(job['Materials Cost'])}</span></div>

      <div style="height:14px"></div>

      <div class="card-row"><span class="label">Contractors — Expenses + Payments log</span><span class="value">${money((parseFloat(job['Contractor Cost']) || 0) - (parseFloat(job['Contractor Cost Manual']) || 0))}</span></div>
      <div class="field"><label>Contractors — manual top-up ($)</label><input id="cost-contractor-manual" type="number" step="0.01" value="${job['Contractor Cost Manual'] || 0}" /></div>
      <div class="card-row" style="border-top:1px solid var(--border);margin-top:4px"><span class="label" style="font-weight:700">Total Contractor Cost</span><span class="value">${money(job['Contractor Cost'])}</span></div>

      <div style="height:14px"></div>
      <div class="field"><label>Other Costs ($) <span style="font-weight:400;text-transform:none">— for anything else not logged as an Expense</span></label><input id="cost-other" type="number" step="0.01" value="${job['Other Job Costs'] || 0}" /></div>

      <button class="btn btn-secondary btn-block" id="save-costs-btn">Save Costs</button>
      <div class="card-row" style="margin-top:10px">
        <span class="label">Job Profit</span>
        <span class="value ${parseFloat(job['Job Profit']) >= 0 ? 'positive' : 'negative'}">${money(job['Job Profit'])} (${job['Job Profit %'] || 0}%)</span>
      </div>
    </div>

    <div class="card">
      <h3>Invoice</h3>
      ${hasInvoice ? `
        <div class="card-row"><span class="label">Invoice Number</span><span class="value">${escapeHtml(job['Invoice Number'])}</span></div>
        <div class="card-row"><span class="label">Due Date</span><span class="value">${formatDate(job['Due Date'])}</span></div>
        <div class="card-row"><span class="label">Payment Status</span><span class="badge ${paymentBadgeClass(job['Payment Status'])}">${escapeHtml(job['Payment Status'] || 'Draft')}</span></div>

        <div class="field" style="margin-top:12px">
          <label>Scope of Work <span style="font-weight:400;text-transform:none">— prints on the invoice</span></label>
          <textarea id="invoice-scope" rows="4" placeholder="Describe the work completed">${escapeHtml(job['Invoice Scope'] || '')}</textarea>
        </div>
        <table class="li-table" id="line-items-table" style="margin-top:12px">
          <thead><tr><th>Description</th><th>Qty</th><th>Price</th><th></th></tr></thead>
          <tbody id="line-items-body">${lineItemRows}</tbody>
        </table>
        <button class="btn btn-secondary btn-block" id="add-line-item-btn" type="button">+ Add Line Item</button>
        <div style="height:10px"></div>
        ${(job['Quote Subtotal'] || job['Quote Amount']) ? `
        <div style="height:10px"></div>
        <button class="btn btn-secondary btn-block" id="add-quote-total-btn" type="button">💰 Add Quote Amount as Line Item</button>
        ` : ''}
        <div style="height:10px"></div>
        <div class="field">
          <label>Prices entered above are</label>
          <div style="display:flex;gap:16px;padding:4px 0">
            <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer">
              <input type="radio" name="invoiceGstMode" value="exclusive" id="invoice-gst-exclusive" ${job['Invoice GST Mode'] !== 'inclusive' ? 'checked' : ''} /> Excl. GST
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer">
              <input type="radio" name="invoiceGstMode" value="inclusive" id="invoice-gst-inclusive" ${job['Invoice GST Mode'] === 'inclusive' ? 'checked' : ''} /> Incl. GST
            </label>
          </div>
        </div>
        <button class="btn btn-primary btn-block" id="save-line-items-btn" type="button">Save</button>

        <div style="margin-top:14px">
          <div class="summary-line"><span>Subtotal</span><span>${money(job['Subtotal'])}</span></div>
          <div class="summary-line"><span>GST</span><span>${money(job['GST'])}</span></div>
          <div class="summary-line total"><span>Total</span><span>${money(job['Total Amount'])}</span></div>
        </div>

        <div style="height:16px"></div>
        <h3>Payment</h3>
        <div class="field"><label>Amount Paid ($)</label><input id="amount-paid" type="number" step="0.01" value="${job['Amount Paid'] || 0}" /></div>
        <div class="field-row">
          <div class="field"><label>Method</label><input id="payment-method" value="${escapeHtml(job['Payment Method'] || '')}" placeholder="Bank transfer, cash..." /></div>
          <div class="field"><label>Reference</label><input id="payment-reference" value="${escapeHtml(job['Payment Reference'] || '')}" /></div>
        </div>
        <div class="card-row"><span class="label">Remaining Balance</span><span class="value">${money(job['Remaining Balance'])}</span></div>
        <button class="btn btn-primary btn-block" id="record-payment-btn">Record Payment</button>
        <div style="height:10px"></div>
        <button class="btn btn-secondary btn-block" id="mark-paid-full-btn">✅ Mark Paid in Full</button>

        <div style="height:16px"></div>
        <h3>PDF & Email</h3>
        ${job['PDF Link'] ? `<div class="card-row"><span class="label">Current PDF</span><span class="value"><a href="${escapeHtml(job['PDF Link'])}" target="_blank">📄 View / Download</a></span></div>` : '<p>No PDF generated yet.</p>'}
        <button class="btn btn-secondary btn-block" id="generate-pdf-btn">${job['PDF Link'] ? 'Regenerate PDF' : 'Generate PDF'}</button>
        <div style="height:10px"></div>
        <button class="btn btn-primary btn-block" id="email-invoice-btn">✉️ Email Invoice to Customer</button>
      ` : `
        <p>No invoice yet.</p>
        <button class="btn btn-primary btn-block" id="generate-invoice-btn">Generate Invoice</button>
      `}
    </div>

    <button class="btn btn-danger btn-block" id="delete-job-btn">Delete Job</button>
  `;
}

function formatDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d)) return String(val);
  return d.toLocaleDateString('en-AU');
}

function wireJobDetail(job) {
  document.getElementById('back-to-jobs').addEventListener('click', () => navigateAndWire('jobs'));

  document.getElementById('job-status-select').addEventListener('change', async (e) => {
    try {
      await Api.post('updateJobStatus', { jobId: job['Job ID'], status: e.target.value });
      Toast.show('Status updated');
    } catch (err) {
      Toast.show('Error: ' + err.message);
    }
  });

  // ---------- Quote ----------
  const genQuoteBtn = document.getElementById('generate-quote-btn');
  if (genQuoteBtn) {
    genQuoteBtn.addEventListener('click', async () => {
      try {
        const updated = await Api.post('generateQuote', { jobId: job['Job ID'] });
        Toast.show('Quote generated');
        renderJobInPlace(updated);
      } catch (err) {
        Toast.show('Error: ' + err.message);
      }
    });
  }

  const addQuoteLineItemBtn = document.getElementById('add-quote-line-item-btn');
  if (addQuoteLineItemBtn) {
    addQuoteLineItemBtn.addEventListener('click', () => {
      const tbody = document.getElementById('quote-line-items-body');
      const row = document.createElement('tr');
      row.innerHTML = `
        <td><input class="qli-desc" placeholder="Description" /></td>
        <td style="width:60px"><input class="qli-qty" type="number" step="0.01" value="1" /></td>
        <td style="width:90px"><input class="qli-price" type="number" step="0.01" value="0" /></td>
        <td style="width:34px"><button type="button" class="qli-remove">×</button></td>
      `;
      tbody.appendChild(row);
      wireQuoteLineItemRemoveButtons();
    });
    wireQuoteLineItemRemoveButtons();
  }

  const saveQuoteLineItemsBtn = document.getElementById('save-quote-line-items-btn');
  if (saveQuoteLineItemsBtn) {
    saveQuoteLineItemsBtn.addEventListener('click', async () => {
      const rows = document.querySelectorAll('#quote-line-items-body tr');
      const lineItems = Array.from(rows).map(row => ({
        description: row.querySelector('.qli-desc').value,
        quantity: row.querySelector('.qli-qty').value,
        unitPrice: row.querySelector('.qli-price').value
      })).filter(li => li.description.trim() !== '');
      const gstMode = document.getElementById('quote-gst-inclusive').checked ? 'inclusive' : 'exclusive';
      try {
        const updated = await Api.post('saveQuoteLineItems', { jobId: job['Job ID'], lineItems, gstMode, scope: document.getElementById('quote-scope').value });
        Toast.show('Quote saved');
        renderJobInPlace(updated);
      } catch (err) {
        Toast.show('Error: ' + err.message);
      }
    });
  }

  const genQuotePdfBtn = document.getElementById('generate-quote-pdf-btn');
  if (genQuotePdfBtn) {
    genQuotePdfBtn.addEventListener('click', async () => {
      genQuotePdfBtn.disabled = true;
      genQuotePdfBtn.textContent = 'Generating...';
      try {
        await Api.post('generateQuotePdf', { jobId: job['Job ID'] });
        Toast.show('Quote PDF generated');
        showJobDetail(job['Job ID']);
      } catch (err) {
        Toast.show('Error: ' + err.message);
        genQuotePdfBtn.disabled = false;
        genQuotePdfBtn.textContent = 'Generate PDF';
      }
    });
  }

  const emailQuoteBtn = document.getElementById('email-quote-btn');
  if (emailQuoteBtn) {
    emailQuoteBtn.addEventListener('click', () => showEmailQuoteForm(job));
  }

  const quoteStatusSelect = document.getElementById('quote-status-select');
  if (quoteStatusSelect) {
    quoteStatusSelect.addEventListener('change', async (e) => {
      try {
        await Api.post('updateQuoteStatus', { jobId: job['Job ID'], status: e.target.value });
        Toast.show('Quote status updated');
        showJobDetail(job['Job ID']);
      } catch (err) {
        Toast.show('Error: ' + err.message);
      }
    });
  }

  const copyQuoteToInvoiceBtn = document.getElementById('copy-quote-to-invoice-btn');
  if (copyQuoteToInvoiceBtn) {
    copyQuoteToInvoiceBtn.addEventListener('click', () => {
      const quoteLines = (job._quoteLineItems || []).map(li => ({
        description: li['Description'], quantity: li['Quantity'], unitPrice: li['Unit Price']
      }));
      if (!quoteLines.length) { Toast.show('No quote line items to copy'); return; }
      window._pendingQuoteLines = quoteLines;
      if (job['Invoice Number']) {
        showJobDetail(job['Job ID']); // invoice exists — lines inject immediately
      } else {
        Toast.show('Generate the invoice first — these lines will be waiting for you');
      }
    });
  }

  document.getElementById('save-costs-btn').addEventListener('click', async () => {
    try {
      await Api.post('updateJob', {
        jobId: job['Job ID'],
        materialsCostManual: document.getElementById('cost-materials-manual').value,
        contractorCostManual: document.getElementById('cost-contractor-manual').value,
        otherJobCosts: document.getElementById('cost-other').value
      });
      Toast.show('Costs saved');
      showJobDetail(job['Job ID']);
    } catch (err) {
      Toast.show('Error: ' + err.message);
    }
  });

  const genInvoiceBtn = document.getElementById('generate-invoice-btn');
  if (genInvoiceBtn) {
    genInvoiceBtn.addEventListener('click', async () => {
      try {
        const updated = await Api.post('generateInvoice', { jobId: job['Job ID'] });
        Toast.show('Invoice generated');
        renderJobInPlace(updated);
      } catch (err) {
        Toast.show('Error: ' + err.message);
      }
    });
  }

  const genPdfBtn = document.getElementById('generate-pdf-btn');
  if (genPdfBtn) {
    genPdfBtn.addEventListener('click', async () => {
      genPdfBtn.disabled = true;
      genPdfBtn.textContent = 'Generating...';
      try {
        await Api.post('generateInvoicePdf', { jobId: job['Job ID'] });
        Toast.show('PDF generated');
        showJobDetail(job['Job ID']);
      } catch (err) {
        Toast.show('Error: ' + err.message);
        genPdfBtn.disabled = false;
        genPdfBtn.textContent = 'Generate PDF';
      }
    });
  }

  const emailInvoiceBtn = document.getElementById('email-invoice-btn');
  if (emailInvoiceBtn) {
    emailInvoiceBtn.addEventListener('click', () => showEmailInvoiceForm(job));
  }

  const addLineItemBtn = document.getElementById('add-line-item-btn');
  if (addLineItemBtn) {
    addLineItemBtn.addEventListener('click', () => {
      const tbody = document.getElementById('line-items-body');
      const row = document.createElement('tr');
      row.innerHTML = `
        <td><input class="li-desc" placeholder="Description" /></td>
        <td style="width:60px"><input class="li-qty" type="number" step="0.01" value="1" /></td>
        <td style="width:90px"><input class="li-price" type="number" step="0.01" value="0" /></td>
        <td style="width:34px"><button type="button" class="li-remove">×</button></td>
      `;
      tbody.appendChild(row);
      wireLineItemRemoveButtons();
    });
    wireLineItemRemoveButtons();
  }

  const saveLineItemsBtn = document.getElementById('save-line-items-btn');
  if (saveLineItemsBtn) {
    saveLineItemsBtn.addEventListener('click', async () => {
      const rows = document.querySelectorAll('#line-items-body tr');
      const lineItems = Array.from(rows).map(row => ({
        description: row.querySelector('.li-desc').value,
        quantity: row.querySelector('.li-qty').value,
        unitPrice: row.querySelector('.li-price').value,
        sourceType: row.dataset.sourceType || '',
        sourceId: row.dataset.sourceId || ''
      })).filter(li => li.description.trim() !== '');
      const gstMode = document.getElementById('invoice-gst-inclusive').checked ? 'inclusive' : 'exclusive';
      try {
        const updated = await Api.post('saveLineItems', { jobId: job['Job ID'], lineItems, gstMode, scope: document.getElementById('invoice-scope').value });
        Toast.show('Invoice saved');
        renderJobInPlace(updated);
      } catch (err) {
        Toast.show('Error: ' + err.message);
      }
    });
  }

  const addQuoteTotalBtn = document.getElementById('add-quote-total-btn');
  if (addQuoteTotalBtn) {
    addQuoteTotalBtn.addEventListener('click', () => {
      const amount = parseFloat(job['Quote Subtotal']) || parseFloat(job['Quote Amount']) || 0;
      if (!amount) { Toast.show('No quote amount to add'); return; }
      window._pendingQuoteLines = [{
        description: job['Job Description'] || 'Quoted work',
        quantity: 1,
        unitPrice: amount
      }];
      showJobDetail(job['Job ID']);
    });
  }

  const recordPaymentBtn = document.getElementById('record-payment-btn');
  if (recordPaymentBtn) {
    recordPaymentBtn.addEventListener('click', async () => {
      try {
        const updated = await Api.post('recordPayment', {
          jobId: job['Job ID'],
          amountPaid: document.getElementById('amount-paid').value,
          paymentMethod: document.getElementById('payment-method').value,
          paymentReference: document.getElementById('payment-reference').value
        });
        Toast.show('Payment recorded');
        renderJobInPlace(updated);
      } catch (err) {
        Toast.show('Error: ' + err.message);
      }
    });
  }

  const markPaidFullBtn = document.getElementById('mark-paid-full-btn');
  if (markPaidFullBtn) {
    markPaidFullBtn.addEventListener('click', async () => {
      markPaidFullBtn.disabled = true;
      markPaidFullBtn.textContent = 'Marking as paid...';
      try {
        const updated = await Api.post('recordPayment', {
          jobId: job['Job ID'],
          amountPaid: job['Total Amount'],
          paymentMethod: document.getElementById('payment-method').value,
          paymentReference: document.getElementById('payment-reference').value
        });
        Toast.show('Marked as paid in full');
        renderJobInPlace(updated);
      } catch (err) {
        Toast.show('Error: ' + err.message);
        markPaidFullBtn.disabled = false;
        markPaidFullBtn.textContent = '✅ Mark Paid in Full';
      }
    });
  }

  document.getElementById('delete-job-btn').addEventListener('click', async () => {
    if (!confirm('Delete this job and its line items? This cannot be undone.')) return;
    try {
      await Api.post('deleteJob', { jobId: job['Job ID'] });
      Toast.show('Job deleted');
      navigateAndWire('jobs');
    } catch (err) {
      Toast.show('Error: ' + err.message);
    }
  });
}

async function showEmailQuoteForm(job) {
  document.getElementById('page-container').innerHTML = '<div class="spinner"></div>';
  let customerEmail = '';
  let settings = {};
  try {
    const bootstrap = await Api.get('getEmailFormBootstrap', { customerId: job['Customer ID'] });
    if (bootstrap.customer) customerEmail = bootstrap.customer['Email'] || '';
    settings = bootstrap.settings || {};
  } catch (e) {}

  const tokens = {
    customerName: job['Customer Name'] || '',
    quoteNumber: job['Quote Number'] || '',
    total: money(job['Quote Total']),
    expiryDate: formatDate(job['Quote Expiry Date']),
    businessName: settings['Business Name'] || ''
  };
  function fillTemplate(template) {
    return Object.keys(tokens).reduce((str, key) => str.split(`{${key}}`).join(tokens[key]), template);
  }
  const defaultSubject = fillTemplate(settings['Quote Email Subject'] || 'Quote {quoteNumber} from {businessName}');
  const defaultMessage = fillTemplate(settings['Quote Email Body'] || 'Hi {customerName},\n\nPlease find attached your quote {quoteNumber} for {total}. This quote is valid until {expiryDate}.\n\nThanks,\n{businessName}');

  document.getElementById('page-container').innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <button class="icon-btn" id="back-to-job-from-quote-email">←</button>
      <h1 style="margin:0">Email Quote</h1>
    </div>
    <form id="email-quote-form">
      <div class="field"><label>To</label><input name="toEmail" type="email" value="${escapeHtml(customerEmail)}" placeholder="customer@email.com" required /></div>
      <div class="field"><label>Subject</label><input name="subject" value="${escapeHtml(defaultSubject)}" /></div>
      <div class="field"><label>Message</label><textarea name="message" rows="6">${escapeHtml(defaultMessage)}</textarea></div>
      <p>The current quote PDF will be attached (regenerated fresh from the latest line items). Edit the subject/message defaults anytime in <strong>More → Settings</strong>.</p>
      <button class="btn btn-primary btn-block" type="submit" id="send-quote-email-btn">Send Email</button>
      <div style="height:10px"></div>
      <button class="btn btn-secondary btn-block" type="button" id="cancel-quote-email-btn">Cancel</button>
    </form>
  `;

  document.getElementById('back-to-job-from-quote-email').addEventListener('click', () => showJobDetail(job['Job ID']));
  document.getElementById('cancel-quote-email-btn').addEventListener('click', () => showJobDetail(job['Job ID']));

  document.getElementById('email-quote-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const sendBtn = document.getElementById('send-quote-email-btn');
    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';
    const data = Object.fromEntries(new FormData(e.target).entries());
    try {
      await Api.post('emailQuote', { jobId: job['Job ID'], toEmail: data.toEmail, subject: data.subject, message: data.message });
      Toast.show('Quote emailed');
      showJobDetail(job['Job ID']);
    } catch (err) {
      Toast.show('Error: ' + err.message);
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send Email';
    }
  });
}

function wireLineItemRemoveButtons() {
  document.querySelectorAll('.li-remove').forEach(btn => {
    btn.onclick = () => btn.closest('tr').remove();
  });
}

function wireQuoteLineItemRemoveButtons() {
  document.querySelectorAll('.qli-remove').forEach(btn => {
    btn.onclick = () => btn.closest('tr').remove();
  });
}

// ---------- Email invoice ----------

async function showEmailInvoiceForm(job) {
  document.getElementById('page-container').innerHTML = '<div class="spinner"></div>';
  let customerEmail = '';
  let settings = {};
  try {
    const bootstrap = await Api.get('getEmailFormBootstrap', { customerId: job['Customer ID'] });
    if (bootstrap.customer) customerEmail = bootstrap.customer['Email'] || '';
    settings = bootstrap.settings || {};
  } catch (e) {}

  const tokens = {
    customerName: job['Customer Name'] || '',
    invoiceNumber: job['Invoice Number'] || '',
    total: money(job['Total Amount']),
    dueDate: formatDate(job['Due Date']),
    businessName: settings['Business Name'] || ''
  };
  function fillTemplate(template) {
    return Object.keys(tokens).reduce((str, key) => str.split(`{${key}}`).join(tokens[key]), template);
  }
  const defaultSubject = fillTemplate(settings['Invoice Email Subject'] || 'Invoice {invoiceNumber} from {businessName}');
  const defaultMessage = fillTemplate(settings['Invoice Email Body'] || 'Hi {customerName},\n\nPlease find attached invoice {invoiceNumber} for {total}, due {dueDate}.\n\nThanks,\n{businessName}');

  document.getElementById('page-container').innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <button class="icon-btn" id="back-to-job-from-email">←</button>
      <h1 style="margin:0">Email Invoice</h1>
    </div>
    <form id="email-invoice-form">
      <div class="field"><label>To</label><input name="toEmail" type="email" value="${escapeHtml(customerEmail)}" placeholder="customer@email.com" required /></div>
      <div class="field"><label>Subject</label><input name="subject" value="${escapeHtml(defaultSubject)}" /></div>
      <div class="field"><label>Message</label><textarea name="message" rows="6">${escapeHtml(defaultMessage)}</textarea></div>
      <p>The current invoice PDF will be attached (regenerated fresh from the latest line items and totals). Edit the subject/message defaults anytime in <strong>More → Settings</strong>.</p>
      <button class="btn btn-primary btn-block" type="submit" id="send-email-btn">Send Email</button>
      <div style="height:10px"></div>
      <button class="btn btn-secondary btn-block" type="button" id="cancel-email-btn">Cancel</button>
    </form>
  `;

  document.getElementById('back-to-job-from-email').addEventListener('click', () => showJobDetail(job['Job ID']));
  document.getElementById('cancel-email-btn').addEventListener('click', () => showJobDetail(job['Job ID']));

  document.getElementById('email-invoice-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const sendBtn = document.getElementById('send-email-btn');
    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';
    const data = Object.fromEntries(new FormData(e.target).entries());
    try {
      await Api.post('emailInvoice', { jobId: job['Job ID'], toEmail: data.toEmail, subject: data.subject, message: data.message });
      Toast.show('Invoice emailed');
      showJobDetail(job['Job ID']);
    } catch (err) {
      Toast.show('Error: ' + err.message);
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send Email';
    }
  });
}
