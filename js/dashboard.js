/**
 * dashboard.js
 * Stage 6: pulls getDashboardData() and renders stat cards + charts.
 * Charts use Chart.js (loaded via CDN in index.html). Chart instances are
 * tracked and destroyed on re-render to avoid leaking canvases when the
 * user navigates away and back.
 */

let dashboardCharts = [];

function dbMoney(n) {
  const num = parseFloat(n) || 0;
  return '$' + num.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

Router.register('dashboard', async () => {
  if (!Api.getBaseUrl()) {
    return `
      <h1>Dashboard</h1>
      <div class="empty-state">Not connected yet.<br>Head to <strong>More → Settings</strong> to add your Apps Script URL.</div>
    `;
  }
  // Show the last dashboard instantly, then refresh it in the background.
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem('tradesapp_dashboard_cache') || 'null'); } catch (e) {}
  const refresh = Api.get('getDashboardData').then(d => {
    window._dashboardData = d;
    try { localStorage.setItem('tradesapp_dashboard_cache', JSON.stringify(d)); } catch (e) {}
    return d;
  });
  if (cached && cached.income && cached.expenses) {
    window._dashboardData = cached;
    refresh.then(d => {
      if (document.getElementById('dash-root')) {
        document.getElementById('page-container').innerHTML = renderDashboard(d);
        wireDashboardPage();
      }
    }).catch(() => {});
    return renderDashboard(cached);
  }
  let data = null, loadError = null;
  try { data = await refresh; } catch (e) { loadError = e.message; }
  if (!data) {
    return `<h1>Dashboard</h1><div class="empty-state">Couldn't load dashboard data.${loadError ? `<br><small>${escapeHtml(loadError)}</small>` : ''}</div>`;
  }
  return renderDashboard(data);
});

function renderContractorSection(c, period) {
  if (!c) return '<div class="card"><p>No contractor data yet.</p></div>';
  const lists = { month: c.month, quarter: c.quarter, fy: c.fy };
  const labels = { month: 'This Month', quarter: c.quarterLabel || 'This Quarter', fy: 'FY ' + (c.fyLabel || '') };
  const list = (lists[period] || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const total = list.reduce((s, x) => s + (parseFloat(x.total) || 0), 0);
  const tabs = ['month', 'quarter', 'fy'].map(k =>
    `<button data-period="${k}" class="${k === period ? 'active' : ''}">${escapeHtml(labels[k])}</button>`).join('');
  const rows = list.length ? list.map(x => `
      <div class="card-row"><span class="label">${escapeHtml(x.name)} <span style="opacity:.6">· ${x.count} payment${x.count === 1 ? '' : 's'}</span></span><span class="value">${dbMoney(x.total)}</span></div>
    `).join('') : '<p>No contractor payments in this period.</p>';
  return `
    <div class="tab-strip" id="contractor-period-tabs">${tabs}</div>
    <div class="card" id="contractor-card">
      ${rows}
      ${list.length ? `<div class="card-row" style="border-top:1px solid var(--border);margin-top:4px;padding-top:8px"><span class="label" style="font-weight:700">Total (incl. GST)</span><span class="value" style="font-weight:800">${dbMoney(total)}</span></div>` : ''}
    </div>
  `;
}

function renderTaxEstimate(t) {
  if (!t) return '';
  const bal = (v) => v >= 0
    ? `<span class="value negative" style="font-weight:800">${dbMoney(v)} to pay</span>`
    : `<span class="value positive" style="font-weight:800">${dbMoney(Math.abs(v))} refund</span>`;
  return `
    <h3 style="margin-top:20px">Tax Estimate (FY to date)</h3>
    <div class="card">
      <div class="card-row"><span class="label">Income (ex GST)</span><span class="value">${dbMoney(t.incomeExGst)}</span></div>
      <div class="card-row"><span class="label">minus Expenses (ex GST)</span><span class="value">${dbMoney(t.expensesExGst)}</span></div>
      <div class="card-row" style="border-top:1px solid var(--border);margin-top:4px;padding-top:8px"><span class="label">Taxable profit so far</span><span class="value">${dbMoney(t.taxableSoFar)}</span></div>
      <div class="card-row"><span class="label">Income tax</span><span class="value">${dbMoney(t.incomeTaxSoFar)}</span></div>
      <div class="card-row"><span class="label">Medicare levy (2%)</span><span class="value">${dbMoney(t.medicareSoFar)}</span></div>
      <div class="card-row"><span class="label">Tax already paid (PAYG)</span><span class="value">${dbMoney(t.taxPaid)}</span></div>
      <div class="card-row" style="border-top:1px solid var(--border);margin-top:4px;padding-top:8px"><span class="label" style="font-weight:700">Estimated so far</span>${bal(t.balanceSoFar)}</div>
    </div>
    <div class="card">
      <div class="card-row"><span class="label">If the year finishes at this pace</span>${bal(t.balanceProjected)}</div>
      <p style="margin-top:6px">Based on ${t.monthsElapsed} month${t.monthsElapsed === 1 ? '' : 's'} so far: about ${dbMoney(t.taxableProjected)} taxable profit and ${dbMoney(t.taxProjected)} total tax for the year.</p>
      <p style="margin-top:6px"><strong>Estimate only.</strong> Counts invoices by invoice date and expenses ex GST. Doesn't include other income, depreciation, home office or vehicle claims, HELP debt, or super. Set your PAYG amount in More → Settings. Check with your accountant.</p>
    </div>
  `;
}

function renderDashboard(data) {
  const netClass = data.profit.netFYTD >= 0 ? 'positive' : 'negative';
  const gstClass = data.gst.netPayable >= 0 ? 'negative' : 'positive';

  return `
    <div id="dash-root"></div>
    <h1>Dashboard</h1>

    <h3>Income</h3>
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">This Month</div><div class="stat-value">${dbMoney(data.income.thisMonth)}</div></div>
      <div class="stat-card"><div class="stat-label">FY to Date</div><div class="stat-value">${dbMoney(data.income.fytd)}</div></div>
      <div class="stat-card"><div class="stat-label">Paid Invoices</div><div class="stat-value positive">${data.income.paidInvoices.count} · ${dbMoney(data.income.paidInvoices.amount)}</div></div>
      <div class="stat-card"><div class="stat-label">Overdue</div><div class="stat-value ${data.income.overdueInvoices.count ? 'negative' : ''}">${data.income.overdueInvoices.count} · ${dbMoney(data.income.overdueInvoices.amount)}</div></div>
    </div>
    <div class="card" style="margin-top:10px">
      <div class="card-row"><span class="label">Outstanding (Sent / Part Paid)</span><span class="value">${data.income.outstandingInvoices.count} · ${dbMoney(data.income.outstandingInvoices.amount)}</span></div>
    </div>

    ${data.income.overdueList && data.income.overdueList.length ? `
    <h3 style="margin-top:20px">Overdue Invoices</h3>
    <div id="overdue-list">
      ${data.income.overdueList.map(o => `
        <div class="list-item" data-job-id="${escapeHtml(o.jobId)}">
          <div class="li-main">
            <div class="li-title">${escapeHtml(o.customerName)} — ${escapeHtml(o.invoiceNumber)}</div>
            <div class="li-sub">Due ${formatDate(o.dueDate)}</div>
          </div>
          <div class="li-amount negative">${dbMoney(o.remaining)}</div>
        </div>
      `).join('')}
    </div>
    ` : ''}

    <h3 style="margin-top:20px">Expenses</h3>
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">This Month</div><div class="stat-value">${dbMoney(data.expenses.thisMonth)}</div></div>
      <div class="stat-card"><div class="stat-label">FY to Date</div><div class="stat-value">${dbMoney(data.expenses.fytd)}</div></div>
    </div>

    <h3 style="margin-top:20px">Profit</h3>
    <div class="card">
      <div class="card-row"><span class="label">Revenue (FYTD)</span><span class="value">${dbMoney(data.income.fytd)}</span></div>
      <div class="card-row"><span class="label">minus Expenses (FYTD)</span><span class="value">${dbMoney(data.expenses.fytd)}</span></div>
      <div class="card-row" style="border-top:1px solid var(--border);margin-top:4px;padding-top:8px"><span class="label" style="font-weight:700">Net Profit</span><span class="value ${netClass}" style="font-weight:800">${dbMoney(data.profit.netFYTD)}</span></div>
    </div>

    <h3 style="margin-top:20px">Contractors</h3>
    ${renderContractorSection(data.contractors, window._contractorPeriod || 'month')}

    <h3 style="margin-top:20px">Jobs</h3>
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Active</div><div class="stat-value">${data.jobs.active}</div></div>
      <div class="stat-card"><div class="stat-label">Completed</div><div class="stat-value">${data.jobs.completed}</div></div>
      <div class="stat-card"><div class="stat-label">Avg Job Value</div><div class="stat-value">${dbMoney(data.jobs.averageValue)}</div></div>
      <div class="stat-card"><div class="stat-label">Most Profitable</div><div class="stat-value" style="font-size:1rem">${data.jobs.mostProfitable[0] ? escapeHtml(data.jobs.mostProfitable[0].jobId) : '—'}</div></div>
    </div>
    ${data.jobs.mostProfitable.length ? `
      <div class="card" style="margin-top:10px">
        <h3>Top 5 Most Profitable Jobs</h3>
        ${data.jobs.mostProfitable.map(j => `
          <div class="card-row"><span class="label">${escapeHtml(j.customerName)} (${escapeHtml(j.jobId)})</span><span class="value positive">${dbMoney(j.profit)} (${j.profitPct}%)</span></div>
        `).join('')}
      </div>
    ` : ''}

    <h3 style="margin-top:20px">Trends (Last 6 Months)</h3>
    <div class="card"><canvas id="chart-income-expenses" height="200"></canvas></div>
    <div class="card"><canvas id="chart-profit-trend" height="200"></canvas></div>
    ${data.charts.expenseCategoryBreakdown.length ? `<div class="card"><h3>Expenses by Category (FYTD)</h3><canvas id="chart-expense-categories" height="240"></canvas></div>` : ''}

    ${renderTaxEstimate(data.taxEstimate)}

    <h3 style="margin-top:20px">GST (FY ${escapeHtml(data.gst.periodLabel || '')})</h3>
    <div class="card">
      <div class="card-row"><span class="label">Collected</span><span class="value">${dbMoney(data.gst.gstCollected)}</span></div>
      <div class="card-row"><span class="label">Paid</span><span class="value">${dbMoney(data.gst.gstPaid)}</span></div>
      <div class="card-row" style="border-top:1px solid var(--border);margin-top:4px;padding-top:8px"><span class="label" style="font-weight:700">${data.gst.netPayable >= 0 ? 'Estimated Payable' : 'Refund Owed to You'}</span><span class="value ${gstClass}" style="font-weight:800">${dbMoney(Math.abs(data.gst.netPayable))}</span></div>
    </div>
  `;
}

function wireDashboardPage() {
  const data = window._dashboardData;

  wireDashboardPage_contractorTabs(data);

  document.querySelectorAll('#overdue-list .list-item').forEach(item => {
    item.addEventListener('click', () => showJobDetail(item.dataset.jobId));
  });

  if (!data || typeof Chart === 'undefined') return;

  // destroy any previous chart instances before re-rendering, to avoid canvas reuse errors
  dashboardCharts.forEach(c => c.destroy());
  dashboardCharts = [];

  const isDark = (document.documentElement.getAttribute('data-theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  const textColor = isDark ? '#9aa1ad' : '#5b6270';
  const accent = isDark ? '#f59e0b' : '#b45309';

  const incomeExpensesCanvas = document.getElementById('chart-income-expenses');
  if (incomeExpensesCanvas) {
    dashboardCharts.push(new Chart(incomeExpensesCanvas, {
      type: 'bar',
      data: {
        labels: data.charts.monthlyIncome.map(m => m.label),
        datasets: [
          { label: 'Income', data: data.charts.monthlyIncome.map(m => m.value), backgroundColor: accent },
          { label: 'Expenses', data: data.charts.monthlyExpenses.map(m => m.value), backgroundColor: isDark ? '#f8717166' : '#b91c1c66' }
        ]
      },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: textColor } } },
        scales: {
          x: { ticks: { color: textColor }, grid: { color: gridColor } },
          y: { ticks: { color: textColor }, grid: { color: gridColor } }
        }
      }
    }));
  }

  const profitCanvas = document.getElementById('chart-profit-trend');
  if (profitCanvas) {
    dashboardCharts.push(new Chart(profitCanvas, {
      type: 'line',
      data: {
        labels: data.charts.profitTrend.map(m => m.label),
        datasets: [{ label: 'Net Profit', data: data.charts.profitTrend.map(m => m.value), borderColor: accent, backgroundColor: accent + '33', fill: true, tension: 0.3 }]
      },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: textColor } } },
        scales: {
          x: { ticks: { color: textColor }, grid: { color: gridColor } },
          y: { ticks: { color: textColor }, grid: { color: gridColor } }
        }
      }
    }));
  }

  const categoryCanvas = document.getElementById('chart-expense-categories');
  if (categoryCanvas) {
    const palette = ['#f59e0b', '#0ea5e9', '#8b5cf6', '#15803d', '#b91c1c', '#64748b', '#ec4899', '#14b8a6', '#eab308'];
    dashboardCharts.push(new Chart(categoryCanvas, {
      type: 'doughnut',
      data: {
        labels: data.charts.expenseCategoryBreakdown.map(c => c.label),
        datasets: [{ data: data.charts.expenseCategoryBreakdown.map(c => c.value), backgroundColor: palette }]
      },
      options: {
        responsive: true,
        plugins: { legend: { position: 'bottom', labels: { color: textColor, boxWidth: 12, font: { size: 11 } } } }
      }
    }));
  }
}

function wireDashboardPage_contractorTabs(data) {
  document.querySelectorAll('#contractor-period-tabs button').forEach(btn => {
    btn.addEventListener('click', () => {
      window._contractorPeriod = btn.dataset.period;
      const tmp = document.createElement('div');
      tmp.innerHTML = renderContractorSection(data.contractors, window._contractorPeriod);
      document.getElementById('contractor-card').replaceWith(tmp.querySelector('#contractor-card'));
      document.getElementById('contractor-period-tabs').replaceWith(tmp.querySelector('#contractor-period-tabs'));
      wireDashboardPage_contractorTabs(data);
    });
  });
}
