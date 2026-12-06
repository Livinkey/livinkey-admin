// Receipts: list, editor with live PDF preview, fetch from tenant / bill / payment, send, settings.
document.addEventListener('DOMContentLoaded', () => {
    renderLayout('receipts', 'Receipts', 'Create, save and send professional receipts');
    const E = LKUI.esc, $ = (id) => document.getElementById(id);
    const can = (a) => Permissions.hasPermission('receipts', a);
    if (!can('view')) {
        $('mainContent').innerHTML = '<div class="empty-state"><i class="bi bi-shield-lock"></i><p class="fw-semibold mb-1">No access</p><p class="mb-0">You do not have permission to view receipts.</p></div>';
        return;
    }
    $('rcNewBtn').hidden = !can('add'); $('rcEmptyNew').hidden = !can('add'); $('rcSettingsBtn').hidden = !can('edit');

    const money = (n) => { const v = Number(n) || 0; return v.toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
    const r2 = (n) => Math.round(n * 100) / 100;
    const DEFAULT_LINES = ['Booking Amount', 'Room Rent', 'Security Amount', 'Electricity Bill', 'Damage Charges', 'Guest Room Charge', 'Check-Out Charges', 'Others'];
    const modal = (id) => bootstrap.Modal.getOrCreateInstance($(id));
    const isBooking = (it) => it && (it.key === 'booking' || /^booking\s*amount/i.test(String(it.label || '')));
    const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const fail = (e, fallback) => LKUI.toast((e && e.message) || fallback, 'danger');
    const download = (blob, name) => { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); };

    // ------------------------------------------------------------------ list
    let page = 1, rows = [], totalRows = 0;
    const F = { q: '', status: '', from: '', to: '' };

    async function load() {
        try {
            const res = await API.receipts.list({ page, limit: 20, q: F.q, status: F.status, from: F.from, to: F.to });
            rows = res.data || []; totalRows = res.total_rows || 0;
            const t = res.totals || {};
            $('rcStats').innerHTML = [
                ['Receipts', totalRows, 'bi-receipt', ''],
                ['Total billed', '₹' + money(t.total), 'bi-cash-stack', ''],
                ['Received', '₹' + money(t.received), 'bi-check2-circle', 'text-success'],
                ['Balance due', '₹' + money(t.balance), 'bi-hourglass-split', Number(t.balance) > 0 ? 'text-danger' : '']
            ].map(([l, v, i, c]) => `<div class="col-6 col-lg-3"><div class="stat-card"><div class="d-flex align-items-center gap-2 text-muted-soft small"><i class="bi ${i}"></i>${l}</div><div class="fs-4 fw-bold ${c}">${v}</div></div></div>`).join('');
            render();
        } catch (e) { $('rcTbody').innerHTML = `<tr><td colspan="6" class="text-center py-5 text-danger">${E(e.message || 'Could not load receipts.')}</td></tr>`; }
    }

    function render() {
        $('rcEmpty').classList.toggle('d-none', rows.length > 0);
        document.querySelector('#receiptsTable').classList.toggle('d-none', rows.length === 0);
        $('rcTbody').innerHTML = rows.map(r => {
            const due = Number(r.balance) > 0;
            const acts = [
                { key: 'preview', icon: 'bi-eye', label: 'Open PDF', tone: 'view', primary: true },
                can('message') ? { key: 'send', icon: 'bi-send', label: 'Send', tone: 'send', primary: true } : null,
                can('edit') ? { key: 'edit', icon: 'bi-pencil', label: 'Edit', tone: 'edit', primary: true } : null,
                { key: 'download', icon: 'bi-download', label: 'Download PDF', tone: 'doc' },
                { key: 'copy', icon: 'bi-link-45deg', label: 'Copy link', tone: 'neutral' },
                can('delete') ? { divider: true } : null,
                can('delete') ? { key: 'delete', icon: 'bi-trash', label: 'Delete', tone: 'danger' } : null
            ];
            return `<tr data-id="${r.id}">
              <td data-label="Receipt"><div class="cell-stack"><span class="cs-main">#${E(r.receipt_no)}</span><span class="cs-sub">${E(formatDate(r.receipt_date))}</span><span class="cs-sub">${E(r.title)}</span></div></td>
              <td data-label="Tenant"><div class="cell-stack"><span class="cs-main">${E(r.name)}</span><span class="cs-sub">${E([r.pg_name, r.room_no ? 'Room ' + r.room_no : ''].filter(Boolean).join(' · ') || '—')}</span><span class="cs-sub">${E(r.mobile || '')}</span></div></td>
              <td data-label="Amounts" class="rc-amounts"><dl class="mini-kv mb-0"><dt>Total</dt><dd>₹${money(r.total)}</dd><dt>Received</dt><dd>₹${money(r.received_total)}</dd><dt>Balance</dt><dd class="${due ? 'text-danger' : 'text-success'}">₹${money(r.balance)}</dd></dl></td>
              <td data-label="Status" class="rc-status"><span class="chip ${due ? 'chip-red' : 'chip-green'}">${due ? 'Balance due' : 'Settled'}</span></td>
              <td data-label="Sent"><div class="cell-stack"><span class="cs-main">${r.send_count ? r.send_count + '×' : '—'}</span><span class="cs-sub">${r.last_sent_at ? LKUI.seen(r.last_sent_at) : 'Not sent yet'}</span></div></td>
              <td class="text-end col-actions" data-label="Actions" data-lk-acts="1">${LKUI.actions(acts)}</td></tr>`;
        }).join('');
        const pages = Math.max(1, Math.ceil(totalRows / 20));
        $('rcPager').innerHTML = `<span>${totalRows} receipt${totalRows === 1 ? '' : 's'}</span><div class="btn-group"><button class="btn btn-outline-brand btn-sm" id="rcPrev" ${page <= 1 ? 'disabled' : ''}><i class="bi bi-chevron-left"></i></button><span class="btn btn-sm disabled">${page} / ${pages}</span><button class="btn btn-outline-brand btn-sm" id="rcNext" ${page >= pages ? 'disabled' : ''}><i class="bi bi-chevron-right"></i></button></div>`;
        $('rcPrev').onclick = () => { page--; load(); }; $('rcNext').onclick = () => { page++; load(); };
    }

    const deb = LKUI.debounce(() => { page = 1; load(); }, 350);
    $('rcSearch').addEventListener('input', (e) => { F.q = e.target.value.trim(); deb(); });
    $('rcStatus').addEventListener('change', (e) => { F.status = e.target.value; page = 1; load(); });
    $('rcFrom').addEventListener('change', (e) => { F.from = e.target.value; page = 1; load(); });
    $('rcTo').addEventListener('change', (e) => { F.to = e.target.value; page = 1; load(); });
    $('rcClear').addEventListener('click', () => { F.q = F.status = F.from = F.to = ''; ['rcSearch', 'rcStatus', 'rcFrom', 'rcTo'].forEach(i => $(i).value = ''); page = 1; load(); });

    $('rcTbody').addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const tr = b.closest('tr'); const id = Number(tr.dataset.id); const r = rows.find(x => x.id === id); if (!r) return;
        const act = b.dataset.act;
        try {
            if (act === 'preview') { const w = window.open('', '_blank'); const blob = await API.receipts.pdfBlob(id); const u = URL.createObjectURL(blob); if (w) w.location = u; else location.href = u; }
            else if (act === 'download') download(await API.receipts.pdfBlob(id, true), `Receipt-${r.receipt_no}.pdf`);
            else if (act === 'edit') openEditor(r);
            else if (act === 'send') openSend(r);
            else if (act === 'copy') { const l = await API.receipts.link(id); await navigator.clipboard.writeText(l.data.url); LKUI.toast('Link copied. It works without a login for 30 days.', 'success'); }
            else if (act === 'delete') {
                if (await LKUI.confirm({ title: 'Delete this receipt?', body: `Receipt #${r.receipt_no} for ${r.name} will be removed.`, confirmText: 'Delete', tone: 'danger' })) { await API.receipts.remove(id); LKUI.toast('Receipt deleted', 'success'); load(); }
            }
        } catch (err) { fail(err, 'That did not work. Please try again.'); }
    });

    // ------------------------------------------------------------------ editor
    let cur = null;           // receipt being edited ({id,...}) or null for new
    let ctx = { source: 'manual', tenant_id: null, bill_id: null, payment_ref: null };
    let pvUrl = null, pvTimer = null, pvSeq = 0, tenantSrc = null;

    function itemRow(it = {}) {
        const d = document.createElement('div'); d.className = 'rc-item';
        if (it.key) d.dataset.key = it.key;
        d.innerHTML = `<input class="form-control form-control-sm" data-f="label" placeholder="Particular" maxlength="120" value="${E(it.label || '')}"><input type="number" step="0.01" min="0" class="form-control form-control-sm" data-f="amount" placeholder="Amount" value="${it.amount === null || it.amount === undefined ? '' : E(it.amount)}"><button type="button" class="btn-icon" title="Remove line" aria-label="Remove line"><i class="bi bi-x-lg"></i></button>`;
        d.querySelector('button').onclick = () => { d.remove(); changed(); };
        return d;
    }
    function setItems(items) { $('rcItems').innerHTML = ''; (items && items.length ? items : DEFAULT_LINES.map((l, i) => ({ key: i === 0 ? 'booking' : undefined, label: l, amount: null }))).forEach(i => $('rcItems').appendChild(itemRow(i))); }
    function readItems() {
        return [...$('rcItems').querySelectorAll('.rc-item')].map(d => ({
            key: d.dataset.key || undefined, label: d.querySelector('[data-f=label]').value.trim(),
            amount: d.querySelector('[data-f=amount]').value === '' ? null : Number(d.querySelector('[data-f=amount]').value)
        })).filter(i => i.label || i.amount !== null);
    }
    function calc(p) {
        const items = p.items, earlier = !!p.booking_received_earlier;
        const booking = r2(items.filter(isBooking).reduce((s, i) => s + (i.amount || 0), 0));
        const total = r2(items.reduce((s, i) => s + ((earlier && isBooking(i)) ? 0 : (i.amount || 0)), 0));
        const extra = r2(Number(p.received) || 0), received = r2(extra + (earlier ? booking : 0));
        return { booking, total, extra, received, balance: r2(total - received) };
    }
    function collect() {
        return {
            ...ctx, receipt_no: $('rcNo').value.trim(), receipt_date: $('rcDate').value, title: $('rcTitle').value.trim(),
            name: $('rcName').value.trim(), mobile: $('rcMobile').value.trim(), pg_name: $('rcPg').value.trim(), room_no: $('rcRoom').value.trim(), email: $('rcEmail').value.trim(),
            booking_from: $('rcFromDate').value, booking_upto: $('rcUptoDate').value, items: readItems(),
            booking_received_earlier: $('rcEarlier').checked, received: $('rcReceived').value === '' ? 0 : Number($('rcReceived').value),
            payment_mode: $('rcMode2').value, notes: $('rcNotes').value.trim()
        };
    }
    function summary() {
        const p = collect(), c = calc(p), hasBooking = c.booking > 0;
        $('rcEarlierWrap').classList.toggle('d-none', !hasBooking);
        $('rcEarlierHelp').textContent = !hasBooking ? '' : p.booking_received_earlier
            ? `Booking ₹${money(c.booking)} is not added to the Total. It is counted as already received.`
            : `Booking ₹${money(c.booking)} is added to the Total like any other line.`;
        $('rcSummary').innerHTML = `<span>Total</span><span>₹${money(c.total)}</span><span>Received</span><span>₹${money(c.received)}</span><span>Balance</span><span class="rc-sum-bal ${c.balance > 0 ? 'text-danger' : 'text-success'}">₹${money(c.balance)}</span>${p.booking_received_earlier && hasBooking ? `<span class="muted">Received includes ₹${money(c.booking)} booking amount paid earlier${c.extra ? ` + ₹${money(c.extra)} now` : ''}.</span>` : ''}`;
    }
    function changed() { summary(); clearTimeout(pvTimer); pvTimer = setTimeout(refreshPreview, 800); }

    async function refreshPreview() {
        if (!window.matchMedia('(min-width:992px)').matches) return;
        const seq = ++pvSeq, p = collect();
        try {
            const blob = await API.receipts.previewBlob({ ...p, name: p.name || 'Tenant name' });
            if (seq !== pvSeq) return;
            if (pvUrl) URL.revokeObjectURL(pvUrl);
            pvUrl = URL.createObjectURL(blob);
            $('rcPreview').src = pvUrl + '#toolbar=0&navpanes=0&view=FitH'; $('rcPreview').hidden = false; $('rcPvEmpty').hidden = true;
        } catch (e) { $('rcPvEmpty').hidden = false; $('rcPvEmpty').textContent = e.message || 'Preview unavailable'; $('rcPreview').hidden = true; }
    }

    function fill(d) {
        $('rcTitle').value = d.title || 'Rent Receipt'; $('rcName').value = d.name || ''; $('rcMobile').value = d.mobile || ''; $('rcPg').value = d.pg_name || ''; $('rcRoom').value = d.room_no || '';
        $('rcEmail').value = d.email || ''; $('rcFromDate').value = d.booking_from || ''; $('rcUptoDate').value = d.booking_upto || ''; if (d.receipt_date) $('rcDate').value = d.receipt_date;
        setItems(d.items); $('rcEarlier').checked = !!d.booking_received_earlier; $('rcReceived').value = d.received ? d.received : ''; $('rcMode2').value = d.payment_mode || ''; $('rcNotes').value = d.notes || '';
        ctx = { source: d.source || 'manual', tenant_id: d.tenant_id || null, bill_id: d.bill_id || null, payment_ref: d.payment_ref || null };
        changed();
    }

    async function openEditor(r = null, opts = {}) {
        cur = r; ctx = { source: 'manual', tenant_id: null, bill_id: null, payment_ref: null }; tenantSrc = null;
        $('rcModalTitle').textContent = r ? `Edit receipt #${r.receipt_no}` : 'New receipt';
        $('rcSourceBox').classList.toggle('d-none', !!r);
        $('rcModeManual').checked = true; $('rcFetchBox').classList.add('d-none'); $('rcPicked').textContent = 'No tenant chosen yet.'; $('rcSourcePick').classList.add('d-none'); $('rcTenantSearch').value = '';
        $('rcPreview').hidden = true; $('rcPvEmpty').hidden = false; $('rcPvEmpty').textContent = 'Preview loading…';
        $('rcSave').hidden = r ? !can('edit') : !can('add'); $('rcSaveSend').hidden = $('rcSave').hidden || !can('message');
        if (r) { $('rcNo').value = r.receipt_no; $('rcDate').value = r.receipt_date; fill(r); }
        else {
            $('rcDate').value = todayIso(); $('rcNo').value = ''; fill({ items: null });
            API.receipts.nextNumber().then(x => { if (!$('rcNo').value) { $('rcNo').value = x.data.receipt_no; changed(); } }).catch(() => {});
        }
        modal('rcModal').show();
        if (opts.tenantId) { $('rcModeFetch').checked = true; $('rcFetchBox').classList.remove('d-none'); await pickTenant(opts.tenantId, null, true); }
    }
    $('rcNewBtn').onclick = () => openEditor(); $('rcEmptyNew').onclick = () => openEditor();

    ['rcNo', 'rcDate', 'rcTitle', 'rcName', 'rcMobile', 'rcPg', 'rcRoom', 'rcEmail', 'rcFromDate', 'rcUptoDate', 'rcEarlier', 'rcReceived', 'rcMode2', 'rcNotes'].forEach(id => $(id).addEventListener('input', changed));
    $('rcItems').addEventListener('input', changed);
    $('rcAddItem').onclick = () => { const row = itemRow({}); $('rcItems').appendChild(row); row.querySelector('input').focus(); };
    document.querySelectorAll('input[name=rcMode]').forEach(r => r.addEventListener('change', () => $('rcFetchBox').classList.toggle('d-none', $('rcModeManual').checked)));
    $('rcModal').addEventListener('hidden.bs.modal', () => { if (pvUrl) { URL.revokeObjectURL(pvUrl); pvUrl = null; } $('rcPreview').removeAttribute('src'); });

    // fetch from the system
    const tSearch = LKUI.debounce(async () => {
        const q = $('rcTenantSearch').value.trim(), box = $('rcTenantResults');
        if (q.length < 2) { box.classList.add('d-none'); return; }
        try {
            const res = await API.receipts.searchTenants(q);
            box.innerHTML = (res.data || []).map(t => `<div class="rc-hit" data-id="${t.id}"><div><div class="fw-semibold">${E(t.full_name)}</div><div class="small text-muted-soft">${E([t.pg_name, t.room_number ? 'Room ' + t.room_number : '', t.phone].filter(Boolean).join(' · '))}</div></div></div>`).join('') || '<div class="p-2 small text-muted-soft">No tenants found.</div>';
            box.classList.remove('d-none');
        } catch (e) { box.classList.add('d-none'); }
    }, 300);
    $('rcTenantSearch').addEventListener('input', tSearch);
    $('rcTenantResults').addEventListener('click', (e) => { const h = e.target.closest('.rc-hit'); if (h) pickTenant(Number(h.dataset.id), h.querySelector('.fw-semibold').textContent); });
    document.addEventListener('click', (e) => { if (!e.target.closest('#rcTenantSearch, #rcTenantResults')) $('rcTenantResults').classList.add('d-none'); });

    async function pickTenant(id, name, autoFill) {
        $('rcTenantResults').classList.add('d-none');
        try {
            const [src] = await Promise.all([API.receipts.tenantSources(id)]);
            tenantSrc = { id, ...src.data };
            $('rcPicked').innerHTML = `<i class="bi bi-person-check text-success me-1"></i>${E(name || 'Tenant')} selected. Choose what to use:`;
            $('rcSourcePick').classList.remove('d-none');
            $('rcBillSel').innerHTML = '<option value="">Use a bill…</option>' + (tenantSrc.bills || []).map(b => `<option value="${b.id}">${E(b.billing_month || (b.period_from || '').slice(0, 10))} · ₹${money(b.total_amount)} · ${E(b.status || '')}</option>`).join('');
            $('rcPaySel').innerHTML = '<option value="">Use a payment…</option>' + (tenantSrc.payments || []).map(p => `<option value="${p.id}">${E(formatDate(p.payment_date))} · ₹${money(p.amount)} · ${E(String(p.payment_method || '').replace(/_/g, ' '))}</option>`).join('');
            if (autoFill) await applyPrefill(() => API.receipts.prefillTenant(id));
        } catch (e) { fail(e, 'Could not load that tenant.'); }
    }
    async function applyPrefill(fn) { try { const res = await fn(); fill(res.data); LKUI.toast('Details filled in. Check them and adjust if needed.', 'success'); } catch (e) { fail(e, 'Could not fetch the details.'); } }
    $('rcUseTenant').onclick = () => applyPrefill(() => API.receipts.prefillTenant(tenantSrc.id));
    $('rcBillSel').onchange = (e) => { if (e.target.value) { applyPrefill(() => API.receipts.prefillBill(e.target.value)); $('rcPaySel').value = ''; } };
    $('rcPaySel').onchange = (e) => { if (e.target.value) { applyPrefill(() => API.receipts.prefillPayment(e.target.value)); $('rcBillSel').value = ''; } };

    // save / download
    function validate(p) {
        if (!p.name) return 'Enter the tenant name.';
        if (!p.items.some(i => i.amount !== null)) return 'Add at least one amount.';
        if (p.booking_from && p.booking_upto && p.booking_upto < p.booking_from) return 'Booking upto cannot be before booking from.';
        return null;
    }
    async function save(then) {
        const p = collect(), bad = validate(p); if (bad) { LKUI.toast(bad, 'warning'); return null; }
        const btn = $('rcSave'); btn.disabled = $('rcSaveSend').disabled = true;
        try {
            const res = cur ? await API.receipts.update(cur.id, p) : await API.receipts.create(p);
            cur = res.data; $('rcModalTitle').textContent = `Edit receipt #${cur.receipt_no}`; $('rcNo').value = cur.receipt_no;
            LKUI.toast(`Receipt #${cur.receipt_no} saved`, 'success'); load();
            return cur;
        } catch (e) { fail(e, 'Could not save the receipt.'); return null; }
        finally { btn.disabled = $('rcSaveSend').disabled = false; }
    }
    $('rcSave').onclick = () => save();
    $('rcSaveSend').onclick = async () => { const r = await save(); if (r) { modal('rcModal').hide(); setTimeout(() => openSend(r), 350); } };
    $('rcDownload').onclick = async () => { const p = collect(), bad = validate(p); if (bad) return LKUI.toast(bad, 'warning'); try { download(await API.receipts.previewBlob(p), `Receipt-${p.receipt_no || 'draft'}.pdf`); } catch (e) { fail(e, 'Could not create the PDF.'); } };
    $('rcOpenPv').onclick = async () => { const p = collect(), bad = validate(p); if (bad) return LKUI.toast(bad, 'warning'); const w = window.open('', '_blank'); try { const u = URL.createObjectURL(await API.receipts.previewBlob(p)); if (w) w.location = u; else location.href = u; } catch (e) { if (w) w.close(); fail(e, 'Could not create the PDF.'); } };

    // ------------------------------------------------------------------ send
    let sending = null;
    function openSend(r) {
        sending = r;
        $('rcSendFor').innerHTML = `Receipt <strong>#${E(r.receipt_no)}</strong> for <strong>${E(r.name)}</strong> · ₹${money(r.total)}`;
        $('rcSendPhone').value = r.mobile || ''; $('rcSendEmail').value = r.email || '';
        $('rcSendMsg').value = `Hello ${String(r.name).split(/\s+/)[0]}, here is your Livinkey ${String(r.title || 'receipt').toLowerCase()} no. ${r.receipt_no}.`;
        $('rcWaShare').classList.add('disabled');
        modal('rcSendModal').show();
        API.receipts.link(r.id).then(l => { sending.url = l.data.url; refreshWa(); }).catch(() => {});
    }
    function refreshWa() {
        const digits = ($('rcSendPhone').value || '').replace(/[^\d]/g, '');
        const num = digits.length === 10 ? '91' + digits : digits;
        const text = encodeURIComponent(`${$('rcSendMsg').value}\n${sending && sending.url ? sending.url : ''}`);
        $('rcWaShare').href = `https://wa.me/${num}?text=${text}`; $('rcWaShare').classList.toggle('disabled', !(sending && sending.url));
    }
    ['rcSendPhone', 'rcSendMsg'].forEach(i => $(i).addEventListener('input', refreshWa));
    $('rcCopyLink').onclick = async () => { try { const u = (sending.url) || (await API.receipts.link(sending.id)).data.url; await navigator.clipboard.writeText(u); LKUI.toast('Link copied. It works without a login for 30 days.', 'success'); } catch (e) { fail(e, 'Could not copy the link.'); } };
    $('rcSendGo').onclick = async () => {
        const btn = $('rcSendGo'); btn.disabled = true;
        try {
            const res = await API.receipts.send(sending.id, { phone: $('rcSendPhone').value.trim(), country_code: '+91', email: $('rcSendEmail').value.trim(), message: $('rcSendMsg').value.trim() });
            const via = { whatsapp: 'WhatsApp', sms: 'SMS', email: 'e-mail' }[res.data.channel] || res.data.channel;
            LKUI.toast(`Receipt sent by ${via}${res.data.fallback_used ? ' (after the first route failed)' : ''}.`, 'success');
            modal('rcSendModal').hide(); load();
        } catch (e) { fail(e, 'Could not send the receipt.'); }
        finally { btn.disabled = false; }
    };

    // ------------------------------------------------------------------ settings
    const pad = $('stPad'), pctx = pad.getContext('2d'); let drawing = false, padDirty = false, sigCleared = false;
    const padClear = () => { pctx.fillStyle = '#fff'; pctx.fillRect(0, 0, pad.width, pad.height); padDirty = false; };
    const pos = (e) => { const r = pad.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; return [(t.clientX - r.left) * pad.width / r.width, (t.clientY - r.top) * pad.height / r.height]; };
    const start = (e) => { drawing = true; const [x, y] = pos(e); pctx.beginPath(); pctx.moveTo(x, y); e.preventDefault(); };
    const move = (e) => { if (!drawing) return; const [x, y] = pos(e); pctx.lineWidth = 2.6; pctx.lineCap = 'round'; pctx.strokeStyle = '#111'; pctx.lineTo(x, y); pctx.stroke(); padDirty = true; e.preventDefault(); };
    const end = () => { drawing = false; };
    pad.addEventListener('mousedown', start); pad.addEventListener('mousemove', move); window.addEventListener('mouseup', end);
    pad.addEventListener('touchstart', start, { passive: false }); pad.addEventListener('touchmove', move, { passive: false }); pad.addEventListener('touchend', end);
    $('stPadClear').onclick = padClear;
    $('stRemoveSig').onclick = () => { padClear(); sigCleared = true; LKUI.toast('The saved signature will be removed when you save.', 'info'); };
    $('stFile').onchange = (e) => {
        const f = e.target.files[0]; if (!f) return;
        const img = new Image(); img.onload = () => { padClear(); const s = Math.min(pad.width / img.width, pad.height / img.height); pctx.drawImage(img, (pad.width - img.width * s) / 2, (pad.height - img.height * s) / 2, img.width * s, img.height * s); padDirty = true; URL.revokeObjectURL(img.src); };
        img.onerror = () => LKUI.toast('That image could not be read.', 'warning'); img.src = URL.createObjectURL(f); e.target.value = '';
    };
    $('rcSettingsBtn').onclick = async () => {
        try {
            const res = await API.receipts.settings(), s = res.data;
            $('stAddress').value = s.address || ''; $('stContact').value = s.contact_line || ''; $('stTerms').value = (s.terms || []).join('\n'); $('stLabel').value = s.signatory_label || ''; $('stNext').value = s.next_number || '';
            padClear(); sigCleared = false;
            if (s.signature_data_url) { const img = new Image(); img.onload = () => { const k = Math.min(pad.width / img.width, pad.height / img.height); pctx.drawImage(img, (pad.width - img.width * k) / 2, (pad.height - img.height * k) / 2, img.width * k, img.height * k); }; img.src = s.signature_data_url; }
            modal('rcSetModal').show();
        } catch (e) { fail(e, 'Could not load the settings.'); }
    };
    $('stSave').onclick = async () => {
        const body = { address: $('stAddress').value, contact_line: $('stContact').value, terms: $('stTerms').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 3), signatory_label: $('stLabel').value, next_number: $('stNext').value || null };
        if (padDirty) body.signature_data_url = pad.toDataURL('image/jpeg', 0.85); else if (sigCleared) body.signature_data_url = null;
        try { await API.receipts.saveSettings(body); LKUI.toast('Receipt settings saved', 'success'); modal('rcSetModal').hide(); } catch (e) { fail(e, 'Could not save the settings.'); }
    };

    load();
    const qp = new URLSearchParams(location.search);
    if (qp.get('tenant') && can('add')) { history.replaceState(null, '', 'receipts.html'); openEditor(null, { tenantId: Number(qp.get('tenant')) }); }
});
