/**
 * expenses.js
 * Stage 3 frontend: master expense list (filterable by category), add/edit
 * form with category-specific fields, and camera/photo receipt capture
 * (compressed client-side before upload to keep requests small).
 */

const EXPENSE_CATEGORIES = [
  'Vehicle Expenses', 'Materials & Job Costs', 'Tools & Equipment',
  'Labour & Contractors', 'Business Operations', 'Insurance',
  'Premises & Overheads', 'Assets', 'Miscellaneous'
];

Router.register('expenses', async () => {
  // last-known list shows instantly; fresh data swaps in quietly
  let cached = window._expensesCache;
  if (!cached) {
    try { cached = JSON.parse(localStorage.getItem('tradesapp_expenses_cache') || 'null'); } catch (e) { cached = null; }
  }
  const refresh = Api.get('getExpenses').then(list => {
    window._expensesCache = list;
    try { localStorage.setItem('tradesapp_expenses_cache', JSON.stringify(list.slice(0, 300))); } catch (e) {}
    return list;
  });
  if (cached) {
    window._expensesCache = cached;
    refresh.then(() => {
      const listEl = document.getElementById('expense-list');
      const search = document.getElementById('expense-search');
      if (listEl && !(search && search.value)) {
        const activeTab = document.querySelector('#expense-cat-tabs button.active');
        document.getElementById('page-container').innerHTML = renderExpensesList(window._expensesCache, activeTab ? activeTab.dataset.cat : 'All');
        wireExpensesPage();
      }
    }).catch(() => {});
    return renderExpensesList(cached, 'All');
  }
  let expenses = [];
  try { expenses = await refresh; } catch (e) {}
  return renderExpensesList(expenses, 'All');
});

function expMoney(n) {
  const num = parseFloat(n) || 0;
  return '$' + num.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function renderExpensesList(expenses, activeFilter) {
  const expNum = e => parseInt(String(e['Expense ID'] || '').replace(/\D/g, ''), 10) || 0;
  const newestFirst = (expenses || []).slice().sort((a, b) => (new Date(b['Date']) - new Date(a['Date'])) || (expNum(b) - expNum(a)));
  const filtered = activeFilter === 'All' ? newestFirst : newestFirst.filter(e => e['Category'] === activeFilter);
  const tabs = ['All', ...EXPENSE_CATEGORIES].map(c =>
    `<button data-cat="${escapeHtml(c)}" class="${c === activeFilter ? 'active' : ''}">${escapeHtml(c)}</button>`
  ).join('');

  const total = filtered.reduce((s, e) => s + (parseFloat(e['Total Amount']) || 0), 0);

  const rows = filtered.map(e => `
    <div class="list-item" data-expense-id="${escapeHtml(e['Expense ID'])}">
      <div class="li-main">
        <div class="li-title">${escapeHtml(e['Supplier'] || e['Description'] || 'Expense')}</div>
        <div class="li-sub">${formatDate(e['Date'])} · ${escapeHtml(e['Category'] || '')}${e['Receipt Link'] ? ' · 📎' : ''}</div>
      </div>
      <div class="li-amount">${expMoney(e['Total Amount'])}</div>
    </div>
  `).join('');

  return `
    <h1>Expenses</h1>
    <div class="search-bar"><span>🔍</span><input id="expense-search" placeholder="Search expenses..." /></div>
    <div class="tab-strip" id="expense-cat-tabs">${tabs}</div>
    <div class="card-row" style="margin-bottom:8px"><span class="label">Total (${escapeHtml(activeFilter)})</span><span class="value">${expMoney(total)}</span></div>
    <div id="expense-list">${filtered.length ? rows : '<div class="empty-state">No expenses in this view. Tap + to add one.</div>'}</div>
    <button class="fab" id="add-expense-fab">+</button>
  `;
}

function wireExpensesPage() {
  const searchInput = document.getElementById('expense-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      document.querySelectorAll('#expense-list .list-item').forEach(item => {
        item.style.display = item.textContent.toLowerCase().includes(q) ? '' : 'none';
      });
    });
  }
  document.querySelectorAll('#expense-cat-tabs button').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById('page-container').innerHTML = renderExpensesList(window._expensesCache || [], btn.dataset.cat);
      wireExpensesPage();
    });
  });
  document.querySelectorAll('#expense-list .list-item').forEach(item => {
    item.addEventListener('click', () => {
      const exp = (window._expensesCache || []).find(e => e['Expense ID'] === item.dataset.expenseId);
      if (exp) showExpenseForm(exp);
    });
  });
  const fab = document.getElementById('add-expense-fab');
  if (fab) fab.addEventListener('click', () => showExpenseForm(null));
}

// ---------- Category-specific field blocks ----------

function categoryExtraFieldsHtml(category, e, contractors) {
  e = e || {};
  contractors = contractors || [];
  if (category === 'Vehicle Expenses') {
    return `
      <div class="field"><label>Vehicle</label><input name="vehicle" value="${escapeHtml(e['Vehicle'] || '')}" placeholder="e.g. Hilux, Van 1..." /></div>
      <div class="field-row">
        <div class="field"><label>Odometer Reading</label><input name="odometerReading" value="${escapeHtml(e['Odometer Reading'] || '')}" /></div>
        <div class="field"><label>Business Use %</label><input name="businessUsePercent" type="number" value="${escapeHtml(e['Business Use %'] || '')}" /></div>
      </div>
    `;
  }
  if (category === 'Insurance') {
    return `
      <div class="field"><label>Provider</label><input name="provider" value="${escapeHtml(e['Provider'] || '')}" /></div>
      <div class="field-row">
        <div class="field"><label>Policy Number</label><input name="policyNumber" value="${escapeHtml(e['Policy Number'] || '')}" /></div>
        <div class="field"><label>Renewal Date</label><input name="renewalDate" type="date" value="${formatDateForInput(e['Renewal Date'])}" /></div>
      </div>
      <div class="field"><label>Premium ($)</label><input name="premium" type="number" step="0.01" value="${escapeHtml(e['Premium'] || '')}" /></div>
    `;
  }
  return '';
}

function recurringFieldsHtml(e) {
  e = e || {};
  const checked = e['Is Recurring'] === true || e['Is Recurring'] === 'TRUE' ? 'checked' : '';
  return `
    <div class="field">
      <label><input type="checkbox" id="is-recurring" name="isRecurring" ${checked} /> Recurring expense</label>
    </div>
    <div class="field" id="recurrence-freq-field" style="${checked ? '' : 'display:none'}">
      <label>Frequency</label>
      <select name="recurrenceFrequency">
        ${['Weekly', 'Fortnightly', 'Monthly', 'Quarterly', 'Annually'].map(f =>
          `<option value="${f}" ${e['Recurrence Frequency'] === f ? 'selected' : ''}>${f}</option>`
        ).join('')}
      </select>
    </div>
  `;
}

// ---------- Add / edit form ----------

// Form data (jobs, settings, contractor names) is cached in memory + localStorage
// so the form opens instantly; a fresh copy is fetched quietly in the background.
function loadExpenseBootstrapCached() {
  let cached = window._expenseBootstrap;
  if (!cached) {
    try { cached = JSON.parse(localStorage.getItem('tradesapp_expense_bootstrap') || 'null'); } catch (e) { cached = null; }
  }
  const refresh = Api.get('getExpenseFormBootstrap').then(b => {
    window._expenseBootstrap = b;
    window._contractorNames = b.contractorNames || [];
    if (typeof renderSupplierSelect === 'function') renderSupplierSelect();
    try { localStorage.setItem('tradesapp_expense_bootstrap', JSON.stringify(b)); } catch (e) {}
    return b;
  });
  if (cached) {
    window._expenseBootstrap = cached;
    window._contractorNames = cached.contractorNames || [];
    refresh.catch(() => {});
    return Promise.resolve(cached);
  }
  return refresh;
}

/**
 * Supplier dropdown: lists suppliers previously used in the SELECTED category
 * (A-Z). Choose one, or pick "+ New supplier" to type a new name. With no
 * history yet for a category it's just a text box.
 */
function renderSupplierSelect() {
  const sel = document.getElementById('supplier-select');
  const input = document.getElementById('supplier-input');
  const cat = document.getElementById('expense-category');
  if (!sel || !input || !cat) return;
  const boot = window._expenseBootstrap || {};
  const names = ((boot.suppliersByCategory || {})[cat.value] || []).slice()
    .sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1);
  if (!names.length) {
    sel.style.display = 'none';
    input.style.display = '';
    input.placeholder = '';
    return;
  }
  const current = input.value.trim();
  const match = names.find(n => n.toLowerCase() === current.toLowerCase());
  const noun = cat.value === 'Labour & Contractors' ? 'contractor' : 'supplier';
  sel.innerHTML = `<option value="">— Choose ${noun} —</option>` +
    names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('') +
    `<option value="__new__">+ New ${noun}…</option>`;
  sel.style.display = '';
  if (match) { sel.value = match; input.value = match; input.style.display = 'none'; }
  else if (current) { sel.value = '__new__'; input.style.display = ''; }
  else { sel.value = ''; input.style.display = 'none'; }
  input.placeholder = `Type new ${noun} name`;
}

function wireSupplierSelect() {
  const sel = document.getElementById('supplier-select');
  const input = document.getElementById('supplier-input');
  sel.addEventListener('change', () => {
    if (sel.value === '__new__') { input.value = ''; input.style.display = ''; input.focus(); }
    else { input.value = sel.value; input.style.display = 'none'; }
  });
}

async function showExpenseForm(expense) {
  let jobs = [], settings = {}, contractors = [];
  if (!window._expenseBootstrap) document.getElementById('page-container').innerHTML = '<div class="spinner"></div>';
  try {
    const bootstrap = await loadExpenseBootstrapCached();
    jobs = bootstrap.jobs || [];
    settings = bootstrap.settings || {};
    contractors = bootstrap.contractors || [];
  } catch (e) {}

  const jobOptions = `<option value="">— None —</option>` + jobs.map(j =>
    `<option value="${escapeHtml(j['Job ID'])}" ${expense && expense['Job ID'] === j['Job ID'] ? 'selected' : ''}>${escapeHtml(jobDropdownLabel(j))}</option>`
  ).join('');

  const category = expense ? expense['Category'] : EXPENSE_CATEGORIES[0];
  // For Labour & Contractors the Supplier box IS the contractor's name.
  let supplierInitial = expense ? (expense['Supplier'] || '') : '';
  if (expense && category === 'Labour & Contractors' && !supplierInitial) {
    supplierInitial = expense['Contractor Name'] || '';
    if (!supplierInitial && expense['Contractor ID']) {
      const prof = contractors.find(c => c['Contractor ID'] === expense['Contractor ID']);
      if (prof) supplierInitial = prof['Name'] || '';
    }
  }
  // An existing expense with no GST on a real amount is GST free
  const isGstFree = !!expense && (parseFloat(expense['Total Amount']) || 0) > 0 && (parseFloat(expense['GST Amount']) || 0) === 0;
  const dateVal = expense ? formatDateForInput(expense['Date']) : formatDateForInput(new Date());

  document.getElementById('page-container').innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <button class="icon-btn" id="back-to-expenses">←</button>
      <h1 style="margin:0">${expense ? 'Edit Expense' : 'New Expense'}</h1>
    </div>
    <form id="expense-form">
      <div class="field">
        <label>Category</label>
        <select id="expense-category" name="category">
          ${EXPENSE_CATEGORIES.map(c => `<option value="${c}" ${c === category ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
      </div>
      <div class="field-row">
        <div class="field"><label>Date</label><input name="date" type="date" value="${dateVal}" required /></div>
        <div class="field" id="supplier-field"><label id="supplier-label">Supplier</label><select id="supplier-select"></select><input id="supplier-input" name="supplier" value="${escapeHtml(supplierInitial)}" autocomplete="off" placeholder="Type new name" style="margin-top:6px" /></div>
      </div>
      <div class="field"><label>Description</label><input name="description" value="${escapeHtml(expense ? expense['Description'] : '')}" /></div>
      <div class="field"><label>Link to Job (optional)</label><select name="jobId">${jobOptions}</select></div>

      <div class="field">
        <label>Amount is</label>
        <div style="display:flex;gap:16px;padding:4px 0">
          <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer">
            <input type="radio" name="gstMode" value="exclusive" id="gst-mode-exclusive" ${isGstFree ? '' : 'checked'} /> Excl. GST
          </label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer">
            <input type="radio" name="gstMode" value="inclusive" id="gst-mode-inclusive" /> Incl. GST
          </label>
          <label style="display:flex;align-items:center;gap:6px;font-weight:500;cursor:pointer">
            <input type="radio" name="gstMode" value="free" id="gst-mode-free" ${isGstFree ? 'checked' : ''} /> GST free
          </label>
        </div>
      </div>
      <div class="field-row">
        <div class="field"><label id="exp-amount-label">Amount ($)</label><input id="exp-amount" name="amount" type="number" step="0.01" value="${expense ? expense['Amount Ex GST'] : ''}" required /></div>
        <div class="field"><label>Payment Method</label><input name="paymentMethod" value="${escapeHtml(expense ? expense['Payment Method'] : '')}" placeholder="Card, cash..." /></div>
      </div>
      <div class="card-row"><span class="label">GST (${((parseFloat(settings['Default GST Rate']) || 0.10) * 100).toFixed(0)}%)</span><span class="value" id="exp-gst-preview">${expMoney(expense ? expense['GST Amount'] : 0)}</span></div>
      <div class="card-row"><span class="label">Total incl. GST</span><span class="value" id="exp-total-preview">${expMoney(expense ? expense['Total Amount'] : 0)}</span></div>

      <div class="field" style="margin-top:10px">
        <label>Amount to Charge Customer ($) <span style="font-weight:400;text-transform:none">— optional, only if different from what you paid. Used when adding this as an invoice line item.</span></label>
        <input id="exp-charge-amount" name="chargeAmount" type="number" step="0.01" value="${expense && expense['Charge Amount'] !== '' && expense['Charge Amount'] !== undefined ? expense['Charge Amount'] : ''}" placeholder="Leave blank to bill the same as cost" />
      </div>

      <div id="category-extra-fields">${categoryExtraFieldsHtml(category, expense, contractors)}</div>
      <div id="recurring-fields">${recurringFieldsHtml(expense)}</div>

      <div class="field">
        <label>Receipt Photo or File</label>
        <input id="receipt-input" type="file" accept="image/*,application/pdf" />
        <div id="receipt-preview" style="margin-top:8px">
          ${expense && expense['Receipt Link'] ? `<a href="${escapeHtml(expense['Receipt Link'])}" target="_blank">📎 View current receipt</a>` : ''}
        </div>
      </div>

      <div class="field"><label>Notes</label><textarea name="notes">${escapeHtml(expense ? expense['Notes'] : '')}</textarea></div>

      <button class="btn btn-primary btn-block" type="submit" id="expense-submit-btn">${expense ? 'Save Changes' : 'Save Expense'}</button>
      <div style="height:10px"></div>
      ${expense ? `<button class="btn btn-danger btn-block" type="button" id="delete-expense-btn">Delete Expense</button><div style="height:10px"></div>` : ''}
      <button class="btn btn-secondary btn-block" type="button" id="cancel-expense-btn">Cancel</button>
    </form>
  `;

  document.getElementById('back-to-expenses').addEventListener('click', () => navigateAndWire('expenses'));
  document.getElementById('cancel-expense-btn').addEventListener('click', () => navigateAndWire('expenses'));

  const gstRate = parseFloat(settings['Default GST Rate']) || 0.10;
  const amountInput = document.getElementById('exp-amount');
  const amountLabel = document.getElementById('exp-amount-label');
  function currentGstMode() {
    if (document.getElementById('gst-mode-free').checked) return 'free';
    return document.getElementById('gst-mode-inclusive').checked ? 'inclusive' : 'exclusive';
  }
  function updateAmountPreview() {
    const amt = parseFloat(amountInput.value) || 0;
    const mode = currentGstMode();
    let exGst, gst, total;
    if (mode === 'free') {
      exGst = amt; gst = 0; total = amt;
      amountLabel.textContent = 'Amount - GST free ($)';
    } else if (mode === 'inclusive') {
      exGst = Math.round((amt / (1 + gstRate)) * 100) / 100;
      gst = Math.round((amt - exGst) * 100) / 100;
      total = amt;
      amountLabel.textContent = 'Amount incl. GST ($)';
    } else {
      exGst = amt;
      gst = Math.round(amt * gstRate * 100) / 100;
      total = Math.round((amt + gst) * 100) / 100;
      amountLabel.textContent = 'Amount excl. GST ($)';
    }
    document.getElementById('exp-gst-preview').textContent = expMoney(gst);
    document.getElementById('exp-total-preview').textContent = expMoney(total);
  }
  amountInput.addEventListener('input', updateAmountPreview);
  document.getElementById('gst-mode-exclusive').addEventListener('change', updateAmountPreview);
  document.getElementById('gst-mode-inclusive').addEventListener('change', updateAmountPreview);
  document.getElementById('gst-mode-free').addEventListener('change', updateAmountPreview);
  updateAmountPreview();

  function syncSupplierLabel() {
    const isLabour = document.getElementById('expense-category').value === 'Labour & Contractors';
    document.getElementById('supplier-label').textContent = isLabour ? 'Contractor name' : 'Supplier';
    const inp = document.getElementById('supplier-input');
    renderSupplierSelect();
  }
  wireSupplierSelect();
  syncSupplierLabel();
  document.getElementById('expense-category').addEventListener('change', (e) => {
    // a supplier picked from the old category's list doesn't carry over
    const ss = document.getElementById('supplier-select');
    if (ss.style.display !== 'none' && ss.value !== '__new__') document.getElementById('supplier-input').value = '';
    syncSupplierLabel();
    document.getElementById('category-extra-fields').innerHTML = categoryExtraFieldsHtml(e.target.value, expense, contractors);
  });

  wireRecurringToggle();

  let pendingReceipt = null; // { base64, mimeType, fileName }
  const receiptInput = document.getElementById('receipt-input');
  receiptInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    document.getElementById('receipt-preview').innerHTML = '<span class="li-sub">Processing file…</span>';
    try {
      pendingReceipt = await processReceiptFile(file);
      document.getElementById('receipt-preview').innerHTML = `<span class="li-sub">✅ File ready to attach (${pendingReceipt.fileName})</span>`;
    } catch (err) {
      document.getElementById('receipt-preview').innerHTML = `<span class="li-sub">Couldn't process photo: ${err.message}</span>`;
    }
  });

  const deleteBtn = document.getElementById('delete-expense-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      if (!confirm('Delete this expense?')) return;
      try {
        await Api.post('deleteExpense', { expenseId: expense['Expense ID'] });
        Toast.show('Expense deleted');
        navigateAndWire('expenses');
      } catch (err) {
        Toast.show('Error: ' + err.message);
      }
    });
  }

  document.getElementById('expense-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('expense-submit-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';
    const data = Object.fromEntries(new FormData(e.target).entries());
    data.isRecurring = document.getElementById('is-recurring').checked;
    if (data.category === 'Labour & Contractors') data.contractorName = (data.supplier || '').trim();
    // Save the expense FIRST without the photo so it returns fast; the photo
    // uploads in the background and attaches itself when done.
    const receiptToUpload = pendingReceipt;
    try {
      let savedId;
      if (expense) {
        data.expenseId = expense['Expense ID'];
        await Api.post('updateExpense', data);
        savedId = expense['Expense ID'];
        Toast.show('Expense updated');
      } else {
        const rec = await Api.post('createExpense', data);
        savedId = rec['Expense ID'];
        Toast.show('Expense saved');
      }
      if (data.supplier && window._expenseBootstrap) {
        const m = (window._expenseBootstrap.suppliersByCategory = window._expenseBootstrap.suppliersByCategory || {});
        const list = (m[data.category] = m[data.category] || []);
        if (!list.some(n => n.toLowerCase() === data.supplier.trim().toLowerCase())) list.push(data.supplier.trim());
        try { localStorage.setItem('tradesapp_expense_bootstrap', JSON.stringify(window._expenseBootstrap)); } catch (e) {}
      }
      if (data.category === 'Labour & Contractors' && data.contractorName) {
        window._contractorNames = [data.contractorName, ...(window._contractorNames || []).filter(n => n.toLowerCase() !== data.contractorName.toLowerCase())];
      }
      if (receiptToUpload && savedId) {
        Toast.show('Saved — receipt uploading in the background…');
        Api.post('updateExpense', {
          expenseId: savedId,
          receiptBase64: receiptToUpload.base64,
          receiptMimeType: receiptToUpload.mimeType,
          receiptFileName: receiptToUpload.fileName
        }).then(() => Toast.show('Receipt attached'))
          .catch(err => Toast.show('Receipt upload failed: ' + err.message + ' — re-open the expense to retry'));
      }
      navigateAndWire('expenses');
    } catch (err) {
      Toast.show('Error: ' + err.message);
      submitBtn.disabled = false;
      submitBtn.textContent = expense ? 'Save Changes' : 'Save Expense';
    }
  });
}

function wireRecurringToggle() {
  const checkbox = document.getElementById('is-recurring');
  if (!checkbox) return;
  checkbox.addEventListener('change', () => {
    document.getElementById('recurrence-freq-field').style.display = checkbox.checked ? '' : 'none';
  });
}

// ---------- Receipt image compression ----------

/**
 * Resizes an image file down to a max dimension and moderate JPEG quality
 * before upload, since raw phone camera photos (3-10MB) are overkill for
 * a receipt and would make every expense save slow on-site.
 */
function processReceiptFile(file) {
  // Non-image files (e.g. a scanned PDF receipt) can't go through canvas
  // compression — read them as-is.
  if (!file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.onload = () => {
        const base64 = reader.result.split(',')[1];
        resolve({
          base64,
          mimeType: file.type || 'application/octet-stream',
          fileName: file.name || ('receipt-' + Date.now())
        });
      };
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not read image'));
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) { height = Math.round(height * (maxDim / width)); width = maxDim; }
          else { width = Math.round(width * (maxDim / height)); height = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        const base64 = dataUrl.split(',')[1];
        resolve({
          base64,
          mimeType: 'image/jpeg',
          fileName: 'receipt-' + Date.now() + '.jpg'
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ---------- Picker used from Job Detail to add expenses to an invoice ----------
// (formatDate / formatDateForInput are defined globally in jobs.js / timesheets.js,
// both of which load before this file — see index.html script order.)

async function showExpensePickerForInvoice(jobId) {
  let entries = [];
  try { entries = await Api.get('getUnbilledExpensesForJob', { jobId }); } catch (e) {}

  if (!entries.length) {
    document.getElementById('page-container').innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
        <button class="icon-btn" id="back-to-job-exp">←</button>
        <h1 style="margin:0">Add from Expenses</h1>
      </div>
      <div class="empty-state">No unbilled expenses linked to this job.<br>Tag an expense with this job in the Expenses tab first.</div>
    `;
    document.getElementById('back-to-job-exp').addEventListener('click', () => showJobDetail(jobId));
    return;
  }

  const billAmountFor = e => {
    const charge = e['Charge Amount'];
    return (charge !== '' && charge !== undefined && charge !== null) ? parseFloat(charge) : (parseFloat(e['Amount Ex GST']) || 0);
  };

  const totalAmount = entries.reduce((s, e) => s + billAmountFor(e), 0);

  const rows = entries.map(e => {
    const billAmount = billAmountFor(e);
    const hasCustomCharge = e['Charge Amount'] !== '' && e['Charge Amount'] !== undefined && e['Charge Amount'] !== null;
    return `
    <div class="list-item">
      <label style="display:flex;align-items:center;gap:10px;width:100%;cursor:pointer">
        <input type="checkbox" class="exp-pick" data-exp-id="${escapeHtml(e['Expense ID'])}" data-amount="${billAmount}" data-desc="${escapeHtml(e['Description'] || e['Supplier'] || 'Materials')}" data-date="${formatDate(e['Date'])}" checked style="width:20px;height:20px" />
        <div class="li-main" style="flex:1">
          <div class="li-title">${formatDate(e['Date'])} — ${expMoney(billAmount)}${hasCustomCharge ? ` <span style="color:var(--text-muted);font-weight:400">(cost was ${expMoney(e['Amount Ex GST'])})</span>` : ''}</div>
          <div class="li-sub">${escapeHtml(e['Category'])} · ${escapeHtml(e['Supplier'] || '')} · ${escapeHtml(e['Description'] || '')}</div>
        </div>
      </label>
    </div>
  `;
  }).join('');

  document.getElementById('page-container').innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <button class="icon-btn" id="back-to-job-exp">←</button>
      <h1 style="margin:0">Add from Expenses</h1>
    </div>
    <div class="card">${rows}</div>

    <div class="card">
      <h3>How should this appear on the invoice?</h3>
      <div class="field">
        <label><input type="radio" name="exp-mode" value="breakdown" checked /> Show each expense as its own line</label>
      </div>
      <div class="field">
        <label><input type="radio" name="exp-mode" value="lumpsum" /> Lump sum total only (no itemised detail)</label>
      </div>
      <div id="exp-lumpsum-fields" style="display:none">
        <div class="field"><label>Line description</label><input id="exp-lumpsum-desc" value="Materials" /></div>
        <div class="field"><label>Total amount ($)</label><input id="exp-lumpsum-amount" type="number" step="0.01" value="${totalAmount.toFixed(2)}" /></div>
        <p>Suggested total is the sum of selected expenses (excl. GST). Edit freely — e.g. add a markup, or enter a rounder figure.</p>
      </div>
    </div>

    <button class="btn btn-primary btn-block" id="add-selected-exp-btn">Add to Invoice</button>
    <div style="height:10px"></div>
    <button class="btn btn-secondary btn-block" id="cancel-exp-picker-btn">Cancel</button>
  `;

  document.getElementById('back-to-job-exp').addEventListener('click', () => showJobDetail(jobId));
  document.getElementById('cancel-exp-picker-btn').addEventListener('click', () => showJobDetail(jobId));

  document.querySelectorAll('input[name="exp-mode"]').forEach(radio => {
    radio.addEventListener('change', () => {
      document.getElementById('exp-lumpsum-fields').style.display =
        document.querySelector('input[name="exp-mode"]:checked').value === 'lumpsum' ? 'block' : 'none';
    });
  });

  document.getElementById('add-selected-exp-btn').addEventListener('click', () => {
    const checked = Array.from(document.querySelectorAll('.exp-pick:checked'));
    if (!checked.length) { Toast.show('Select at least one expense'); return; }
    const mode = document.querySelector('input[name="exp-mode"]:checked').value;
    const expenseIds = checked.map(c => c.dataset.expId);

    let pendingLines;
    if (mode === 'breakdown') {
      pendingLines = checked.map(c => ({
        description: `${c.dataset.date} — ${c.dataset.desc}`,
        quantity: 1,
        unitPrice: c.dataset.amount,
        sourceType: 'Expense',
        sourceId: c.dataset.expId
      }));
    } else {
      pendingLines = [{
        description: document.getElementById('exp-lumpsum-desc').value || 'Materials',
        quantity: 1,
        unitPrice: document.getElementById('exp-lumpsum-amount').value,
        sourceType: 'Expense',
        sourceId: expenseIds.join(',')
      }];
    }

    window._pendingExpenseLines = pendingLines;
    showJobDetail(jobId);
  });
}
