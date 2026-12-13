/**
 * lineitems.js
 * Shared line-item editor used by the New Invoice/Quote screen and by the
 * invoice + quote cards on a job. Each line is:
 *   Type (Labour / Materials / Custom) · Date from [· Date to] · Hours (labour)
 *   · Description · Amount (typed in by hand)
 * There is no quantity / unit price any more - you enter the amount invoiced.
 */

const LI_TYPES = ['Labour', 'Materials', 'Custom'];

/** Convert a saved sheet row into the editor's shape. */
function liFromSheet(row) {
  const amount = (parseFloat(row['Quantity']) || 0) * (parseFloat(row['Unit Price']) || 0);
  return {
    itemType: LI_TYPES.includes(row['Item Type']) ? row['Item Type'] : 'Custom',
    dateFrom: row['Date From'] ? formatDateForInput(row['Date From']) : '',
    dateTo: row['Date To'] ? formatDateForInput(row['Date To']) : '',
    hours: row['Hours'] !== undefined && row['Hours'] !== '' ? row['Hours'] : '',
    description: row['Description'] || '',
    amount: amount ? Math.round(amount * 100) / 100 : '',
    sourceType: row['Source Type'] || '',
    sourceId: row['Source ID'] || ''
  };
}

function lineItemCardHtml(li) {
  li = li || {};
  const type = LI_TYPES.includes(li.itemType) ? li.itemType : 'Labour';
  return `
    <div class="li-card" data-source-type="${escapeHtml(li.sourceType || '')}" data-source-id="${escapeHtml(li.sourceId || '')}">
      <div class="li-card-top">
        <select class="li-type">${LI_TYPES.map(t => `<option value="${t}" ${t === type ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <button type="button" class="li-remove" aria-label="Remove line">×</button>
      </div>
      <div class="field-row">
        <div class="field"><label>Date <span class="li-opt">(from)</span></label><input class="li-from" type="date" value="${escapeHtml(li.dateFrom || '')}" /></div>
        <div class="field"><label>To <span class="li-opt">(optional)</span></label><input class="li-to" type="date" value="${escapeHtml(li.dateTo || '')}" /></div>
      </div>
      <div class="field-row">
        <div class="field li-hours-wrap"><label>Total hours</label><input class="li-hours" type="number" step="0.01" inputmode="decimal" value="${escapeHtml(li.hours === undefined ? '' : li.hours)}" placeholder="e.g. 30" /></div>
        <div class="field"><label>Amount ($)</label><input class="li-amount" type="number" step="0.01" inputmode="decimal" value="${escapeHtml(li.amount === undefined ? '' : li.amount)}" placeholder="0.00" /></div>
      </div>
      <div class="field"><label class="li-desc-label">Description</label><input class="li-desc" value="${escapeHtml(li.description || '')}" autocomplete="off" /></div>
    </div>`;
}

function liSyncCard(card) {
  const type = card.querySelector('.li-type').value;
  card.querySelector('.li-hours-wrap').style.display = type === 'Labour' ? '' : 'none';
  const desc = card.querySelector('.li-desc');
  const label = card.querySelector('.li-desc-label');
  if (type === 'Custom') {
    label.textContent = 'Description';
    desc.placeholder = 'e.g. Call-out fee';
  } else {
    label.textContent = 'Notes (optional)';
    desc.placeholder = type === 'Labour' ? 'e.g. Framing, site 2' : 'e.g. Timber, screws, adhesive';
  }
}

/** Append a new line card to the container with the given id. */
function addLineItemRow(containerId, li, onChange) {
  const host = document.getElementById(containerId);
  const wrap = document.createElement('div');
  wrap.innerHTML = lineItemCardHtml(li).trim();
  const card = wrap.firstChild;
  host.appendChild(card);
  liSyncCard(card);
  card.querySelector('.li-type').addEventListener('change', () => { liSyncCard(card); if (onChange) onChange(); });
  card.querySelector('.li-remove').addEventListener('click', () => { card.remove(); if (onChange) onChange(); });
  card.querySelectorAll('input').forEach(i => i.addEventListener('input', () => onChange && onChange()));
  return card;
}

/** Read every card in the container into the payload shape. Empty lines are skipped. */
function readLineItemRows(containerId) {
  return Array.from(document.querySelectorAll(`#${containerId} .li-card`)).map(card => {
    const type = card.querySelector('.li-type').value;
    return {
      itemType: type,
      dateFrom: card.querySelector('.li-from').value,
      dateTo: card.querySelector('.li-to').value,
      hours: type === 'Labour' ? card.querySelector('.li-hours').value : '',
      description: card.querySelector('.li-desc').value.trim(),
      amount: card.querySelector('.li-amount').value,
      sourceType: card.dataset.sourceType || '',
      sourceId: card.dataset.sourceId || ''
    };
  }).filter(li => li.description !== '' || (parseFloat(li.amount) || 0) !== 0);
}

/** Sum of the typed amounts in the container. */
function sumLineItemAmounts(containerId) {
  return Array.from(document.querySelectorAll(`#${containerId} .li-amount`))
    .reduce((s, el) => s + (parseFloat(el.value) || 0), 0);
}
