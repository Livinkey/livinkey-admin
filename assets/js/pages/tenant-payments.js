// FILE: assets/js/pages/tenant-payments.js
// Rent payments of a tenant: the ONLY place where money is recorded, corrected or voided.
//
//   TenantPayments.open(tenantId)            -> "Rent payments" manager modal (history, record, correct, void)
//   TenantPayments.mountEditPanel(host, id)  -> read-only summary + optional "record a new payment" inside Edit Tenant
//   TenantPayments.collectNewPayment(host)   -> null (nothing to record) | payment object | throws Error(message)
//
// Saving the Edit Tenant form never creates or changes a payment unless the admin ticks
// "Also record a new rent payment now". Everything else goes through the explicit actions below.
(function () {
    'use strict';

    const X = (v) => (window.LKUI && LKUI.esc ? LKUI.esc(v) : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
    const money = (n) => fmtINR(Number(n || 0));
    const dmy = (s) => (s ? formatDate(s) : '—');
    const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const newRequestId = () => String((window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 12))).replace(/[^A-Za-z0-9_-]/g, '');
    const canEdit = () => (window.LK_TENANT_PERMS ? !!window.LK_TENANT_PERMS.canEdit : Permissions.canEdit('tenants'));
    const canVoid = () => canEdit() && (window.LK_IS_SUPER_ADMIN || Permissions.canDelete('bills'));

    // Same day next month, minus one day (1 Nov -> 30 Nov, 5 Dec -> 4 Jan, 31 Jan -> 27 Feb).
    function suggestTill(from) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from || '');
        if (!m) return '';
        const y = +m[1], mo = +m[2], d = +m[3];
        const lastNext = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
        const next = new Date(Date.UTC(y, mo, Math.min(d, lastNext)));
        next.setUTCDate(next.getUTCDate() - 1);
        return next.toISOString().slice(0, 10);
    }

    const errText = (e) => (e && (e.message || (e.data && e.data.message))) || 'Something went wrong. Please try again.';

    function coverageChip(w) {
        if (!w || !w.paid_till) return '<span class="chip chip-gray"><i class="bi bi-dash-circle"></i> No payment recorded</span>';
        const c = w.coverage || {};
        if (c.state === 'covered') return `<span class="chip chip-green"><i class="bi bi-check-circle"></i> ${c.days === 0 ? 'Covered — ends today' : `Covered · ${c.days} day${c.days === 1 ? '' : 's'} left`}</span>`;
        return `<span class="chip chip-red"><i class="bi bi-exclamation-circle"></i> Expired ${c.days} day${c.days === 1 ? '' : 's'} ago</span>`;
    }

    // ------------------------------------------------------------------ Manager modal
    let modal = null;
    let el = null;
    let st = null; // { tenantId, data, view, form, busy, changed }

    function ensureModal() {
        el = document.getElementById('tenantPaymentsModal');
        if (!el) return false;
        if (!modal) {
            modal = new bootstrap.Modal(el);
            el.addEventListener('hidden.bs.modal', () => {
                if (st && st.changed && typeof window.lkReloadTenants === 'function') window.lkReloadTenants();
                st = null;
            });
        }
        return true;
    }

    async function open(tenantId) {
        if (!ensureModal()) return;
        st = { tenantId, data: null, view: 'list', form: null, busy: false, changed: false };
        document.getElementById('tpTitle').textContent = 'Rent payments';
        document.getElementById('tpSub').textContent = '';
        document.getElementById('tpBody').innerHTML = '<div class="text-center py-5 text-muted-soft">Loading…</div>';
        document.getElementById('tpFooter').innerHTML = '<button class="btn btn-brand" data-bs-dismiss="modal">Close</button>';
        modal.show();
        try {
            await reload();
        } catch (e) {
            document.getElementById('tpBody').innerHTML = `<div class="text-center py-5 text-danger">${X(errText(e))}</div>`;
        }
    }

    async function reload() {
        const r = await API.tenants.rentPayments.list(st.tenantId);
        st.data = r.data;
        render();
    }

    function render() {
        if (!st || !st.data) return;
        const { tenant, window: w, payments, warnings } = st.data;
        document.getElementById('tpTitle').textContent = tenant.full_name || 'Rent payments';
        document.getElementById('tpSub').textContent = 'Rent payments · every change is recorded in the audit trail';
        if (st.view === 'form') return renderForm();

        const editable = canEdit() && tenant.is_active;
        let h = '';
        h += `<div class="section-card mb-3"><div class="row g-3 align-items-center">
            <div class="col-6 col-lg-3"><div class="small text-muted-soft">Paid from</div><div class="fw-semibold">${dmy(w.paid_from)}</div></div>
            <div class="col-6 col-lg-3"><div class="small text-muted-soft">Paid till</div><div class="fw-semibold">${dmy(w.paid_till)}</div></div>
            <div class="col-6 col-lg-3"><div class="small text-muted-soft">Room rent (monthly)</div><div class="fw-semibold">${money(tenant.rent)}</div></div>
            <div class="col-6 col-lg-3">${coverageChip(w)}</div>
        </div>
        ${w.source === 'stored_only' ? '<div class="small mt-2 text-warning-emphasis"><i class="bi bi-info-circle me-1"></i>This paid-till date was set earlier and is not backed by a payment record below. Record the payment to make the history complete.</div>' : ''}
        <div class="small text-muted-soft mt-2"><i class="bi bi-shield-check me-1"></i>The paid period is worked out from the payments below. Editing a tenant never changes a payment.</div></div>`;

        const room = st.data.room;
        if (room) {
            h += `<div class="alert alert-light border small mb-3"><div class="fw-semibold mb-1"><i class="bi bi-people me-1"></i>Shared room${room.room_number ? ` ${X(room.room_number)}` : ''} · ${room.occupants.length} tenants</div>
                ${room.occupants.map((o) => `<div class="d-flex justify-content-between gap-3"><span>${X(o.full_name)}</span><span class="text-muted-soft">Share ${money(o.share || o.rent)} · ${o.paid_till ? `paid till ${dmy(o.paid_till)}` : 'no payment yet'}</span></div>`).join('')}</div>`;
        }
        (st.data.open_bills || []).forEach((b) => {
            h += `<div class="alert alert-warning py-2 small mb-2"><i class="bi bi-receipt me-1"></i><strong>Unpaid ${b.shared ? 'shared room ' : ''}bill:</strong> ${money(b.due)} due for ${dmy(b.period_from)} → ${dmy(b.period_till)}. Collect it from the Bills module.</div>`;
        });

        (warnings || []).forEach((x) => {
            h += `<div class="alert alert-warning py-2 small mb-2"><i class="bi bi-exclamation-triangle me-1"></i><strong>Possible duplicate:</strong> ${X(x.message)} ${canVoid() ? 'Use “Void” on the wrong one.' : ''}</div>`;
        });

        h += `<div class="d-flex align-items-center justify-content-between mb-2"><h6 class="mb-0"><i class="bi bi-cash-coin me-2"></i>Payment history</h6>
            ${editable ? '<button class="btn btn-brand btn-sm" id="tpRecordBtn"><i class="bi bi-plus-lg me-1"></i>Record payment</button>' : ''}</div>`;

        if (!payments.length) {
            h += '<div class="text-muted-soft py-3">No payments recorded yet.</div>';
        } else {
            h += `<div class="table-responsive"><table class="data-table mb-0"><thead><tr>
                <th>Period covered</th><th>Amount</th><th>Received on</th><th>Type</th><th>Status</th><th class="text-end"></th></tr></thead><tbody>`;
            payments.forEach((p) => {
                const voided = p.status === 'voided';
                const sty = voided ? ' style="opacity:.6;text-decoration:line-through"' : '';
                const acts = [];
                if (p.can_manage && editable) acts.push(`<button type="button" class="btn-icon" title="Correct" data-tp-correct="${X(p.payment_id)}"><i class="bi bi-pencil"></i></button>`);
                if (p.can_manage && canVoid()) acts.push(`<button type="button" class="btn-icon" title="Void" data-tp-void="${X(p.payment_id)}"><i class="bi bi-x-octagon"></i></button>`);
                h += `<tr>
                    <td${sty}>${p.paid_from ? `${dmy(p.paid_from)} → ${dmy(p.paid_till)}` : '—'}</td>
                    <td${sty}>${money(p.amount)}</td>
                    <td>${p.payment_date ? X(formatDate(p.payment_date)) : '—'}</td>
                    <td><div>${X(p.label)}</div>${p.shared ? `<div class="small"><span class="chip chip-gray"><i class="bi bi-people"></i> Shared room</span></div><div class="small text-muted-soft">${X(p.shared_with)}${p.paid_by ? ` · paid by ${X(p.paid_by)}` : ''}</div>` : ''}${p.recorded_by ? `<div class="small text-muted-soft">by ${X(p.recorded_by)}</div>` : ''}${p.notes ? `<div class="small text-muted-soft">${X(p.notes)}</div>` : ''}</td>
                    <td>${voided ? `<span class="chip chip-gray">Voided</span><div class="small text-muted-soft">${X(p.void_reason || '')}</div>` : '<span class="chip chip-green">Verified</span>'}</td>
                    <td class="text-end text-nowrap">${acts.join(' ')}</td></tr>`;
            });
            h += '</tbody></table></div>';
            h += '<div class="small text-muted-soft mt-2">Payments verified by the tenant’s OTP or through payment proofs are managed in the Bills module and cannot be changed here.</div>';
        }
        if (!tenant.is_active) h += '<div class="alert alert-secondary py-2 small mt-3 mb-0">This tenant is archived / checked out, so payments are read-only.</div>';

        document.getElementById('tpBody').innerHTML = h;
        document.getElementById('tpFooter').innerHTML = '<button class="btn btn-brand" data-bs-dismiss="modal">Close</button>';

        const rec = document.getElementById('tpRecordBtn');
        if (rec) rec.onclick = () => startForm('record');
        document.querySelectorAll('[data-tp-correct]').forEach((b) => (b.onclick = () => startForm('correct', payments.find((p) => String(p.payment_id) === b.dataset.tpCorrect))));
        document.querySelectorAll('[data-tp-void]').forEach((b) => (b.onclick = () => doVoid(payments.find((p) => String(p.payment_id) === b.dataset.tpVoid))));
    }

    // ------------------------------------------------------------------ Record / correct form
    function startForm(mode, payment) {
        const s = st.data.suggested || {};
        st.view = 'form';
        st.form = mode === 'record'
            ? { mode, scope: 'self', requestId: newRequestId(), amount: s.amount || st.data.tenant.rent || '', paid_from: s.paid_from || '', paid_till: s.paid_till || '', received_on: todayISO(), notes: '', notify: true, tillTouched: false }
            : { mode, payment, amount: payment.amount, paid_from: payment.paid_from || '', paid_till: payment.paid_till || '', received_on: '', notes: payment.notes || '', reason: '', tillTouched: true };
        render();
    }

    function renderForm() {
        const f = st.form;
        const isRecord = f.mode === 'record';
        const payment = f.payment;
        document.getElementById('tpBody').innerHTML = `
            <div class="mb-3">
                <h6 class="mb-1"><i class="bi ${isRecord ? 'bi-plus-circle' : 'bi-pencil-square'} me-2"></i>${isRecord ? 'Record a new rent payment' : 'Correct this payment'}</h6>
                <div class="small text-muted-soft">${isRecord
                    ? 'Adds a NEW payment. Existing payments are not changed. The tenant’s paid period moves forward automatically.'
                    : 'Fixes a payment you recorded by mistake (wrong amount or dates). The old values are kept in the audit trail together with your reason.'}</div>
            </div>
            ${isRecord ? scopePicker() : payment && payment.shared ? `<div class="alert alert-info py-2 small"><i class="bi bi-people me-1"></i>Shared room payment. This correction applies to ${X(payment.shared_with)}.</div>` : ''}
            <div class="row g-3">
                <div class="col-md-4" id="tpAmountCol"><label class="form-label">Amount received (₹) <span class="text-danger">*</span></label>
                    <input type="number" min="1" step="0.01" class="form-control" id="tpAmount" value="${X(f.amount)}"></div>
                <div class="col-md-4"><label class="form-label">Paid from <span class="text-danger">*</span></label>
                    <input type="date" class="form-control" id="tpFrom" value="${X(f.paid_from)}"></div>
                <div class="col-md-4"><label class="form-label">Paid till <span class="text-danger">*</span></label>
                    <input type="date" class="form-control" id="tpTill" value="${X(f.paid_till)}"></div>
                <div class="col-md-4"><label class="form-label">Received on${isRecord ? '' : ' (leave empty to keep)'}</label>
                    <input type="date" class="form-control" id="tpReceived" max="${todayISO()}" value="${X(f.received_on)}">
                    <div class="form-text">The day the money reached you (used in revenue reports).</div></div>
                <div class="col-md-8"><label class="form-label">Note (optional)</label>
                    <input type="text" maxlength="500" class="form-control" id="tpNotes" placeholder="e.g. paid by UPI, ref 1234" value="${X(f.notes)}"></div>
                ${isRecord ? `<div class="col-12"><div class="form-check"><input class="form-check-input" type="checkbox" id="tpNotify" ${f.notify ? 'checked' : ''}><label class="form-check-label" for="tpNotify">Notify the tenant in the app that this payment was received</label></div></div>`
                : `<div class="col-12"><label class="form-label">Reason for the correction <span class="text-danger">*</span></label>
                    <textarea class="form-control" id="tpReason" rows="2" maxlength="400" placeholder="Why is this being changed? (kept in the audit trail)">${X(f.reason)}</textarea></div>`}
            </div>
            <div class="text-danger small mt-3 d-none" id="tpError"></div>`;
        document.getElementById('tpFooter').innerHTML = `<button class="btn btn-outline-brand" id="tpBack">Back</button>
            <button class="btn btn-brand" id="tpSave"><i class="bi bi-check2 me-1"></i>${isRecord ? 'Record payment' : 'Save correction'}</button>`;

        const from = document.getElementById('tpFrom'), till = document.getElementById('tpTill');
        till.addEventListener('input', () => { f.tillTouched = true; });
        from.addEventListener('change', () => { if (!f.tillTouched) till.value = suggestTill(from.value); });
        document.getElementById('tpBack').onclick = () => { st.view = 'list'; st.form = null; render(); };
        document.getElementById('tpSave').onclick = () => submitForm();
        wireScope();
    }

    // Shared room: who is this money for?
    function scopePicker() {
        const room = st.data.room;
        if (!room) return '';
        const me = st.data.tenant;
        const option = (value, title, desc) => `<div class="col-md-4"><label class="border rounded-3 p-3 h-100 d-flex gap-2 align-items-start" style="cursor:pointer">
            <input class="form-check-input flex-shrink-0 mt-1" type="radio" name="tpScope" value="${value}" ${value === 'self' ? 'checked' : ''}>
            <span><span class="fw-semibold d-block">${title}</span><span class="small text-muted-soft">${desc}</span></span></label></div>`;
        return `<div class="mb-3"><div class="form-label">Who is this payment for? <span class="small text-muted-soft">(shared room, ${room.occupants.length} tenants)</span></div>
            <div class="row g-2">
                ${option('self', 'This tenant only', `${X(me.full_name)} paid their own rent.`)}
                ${option('split', 'Split by roommate', 'A separate payment for each roommate who paid.')}
                ${option('room', 'Whole room', 'One shared payment, room rent counted once. Covers everyone.')}
            </div>
            <div class="mt-2 d-none" id="tpShares">
                ${room.occupants.map((o) => `<div class="d-flex flex-wrap align-items-center gap-2 border-bottom py-2">
                    <label class="form-check flex-grow-1 mb-0"><input class="form-check-input" type="checkbox" data-share="${X(o.id)}" checked> <span class="fw-semibold">${X(o.full_name)}</span>
                        <span class="small text-muted-soft d-block">${o.paid_till ? `Paid till ${dmy(o.paid_till)}` : 'No payment yet'}</span></label>
                    <input type="number" min="1" step="0.01" class="form-control" style="max-width:160px" data-share-amount="${X(o.id)}" value="${X(o.share || o.rent || '')}" aria-label="Amount for ${X(o.full_name)}">
                </div>`).join('')}
                <div class="text-end fw-semibold pt-2" id="tpSharesTotal"></div>
            </div></div>`;
    }

    function readShares() {
        return [...document.querySelectorAll('[data-share]')].filter((c) => c.checked)
            .map((c) => ({ tenant_id: Number(c.dataset.share), amount: Number(document.querySelector(`[data-share-amount="${c.dataset.share}"]`).value) }));
    }

    function wireScope() {
        const f = st.form;
        const room = st.data.room;
        if (f.mode !== 'record' || !room) return;
        const total = () => { document.getElementById('tpSharesTotal').textContent = `Total received: ${money(readShares().reduce((s, x) => s + (x.amount || 0), 0))}`; };
        document.getElementById('tpShares').addEventListener('input', total);
        total();
        document.querySelectorAll('input[name="tpScope"]').forEach((radio) => radio.addEventListener('change', () => {
            f.scope = radio.value;
            const s = (f.scope === 'room' ? room.suggested : st.data.suggested) || {};
            document.getElementById('tpShares').classList.toggle('d-none', f.scope !== 'split');
            document.getElementById('tpAmountCol').classList.toggle('d-none', f.scope === 'split');
            document.getElementById('tpAmount').value = s.amount || '';
            document.getElementById('tpFrom').value = s.paid_from || '';
            document.getElementById('tpTill').value = s.paid_till || '';
            f.tillTouched = false;
        }));
    }

    function readForm() {
        const f = st.form;
        const body = {
            amount: document.getElementById('tpAmount').value,
            paid_from: document.getElementById('tpFrom').value,
            paid_till: document.getElementById('tpTill').value,
            received_on: document.getElementById('tpReceived').value || undefined,
            notes: document.getElementById('tpNotes').value
        };
        if (f.mode === 'record') {
            body.request_id = f.requestId;
            body.notify_tenant = document.getElementById('tpNotify').checked;
            body.scope = f.scope;
            if (f.scope === 'split') body.shares = readShares();
        }
        else body.reason = document.getElementById('tpReason').value.trim();
        return body;
    }

    function formError(msg) { const e = document.getElementById('tpError'); e.textContent = msg; e.classList.remove('d-none'); }

    async function submitForm(allowOverlap) {
        if (st.busy) return;
        const f = st.form;
        const body = readForm();
        document.getElementById('tpError').classList.add('d-none');
        if (body.scope === 'split') {
            if (!body.shares.length) return formError('Select at least one roommate.');
            if (body.shares.some((s) => !(s.amount > 0))) return formError('Enter an amount for every selected roommate.');
        } else if (!(Number(body.amount) > 0)) return formError('Enter the amount received.');
        if (!body.paid_from || !body.paid_till) return formError('Enter both the Paid from and Paid till dates.');
        if (body.paid_till < body.paid_from) return formError('Paid till must be on or after Paid from.');
        if (f.mode === 'correct' && body.reason.length < 3) return formError('Please enter the reason for the correction.');
        if (allowOverlap) body.allow_overlap = true;

        const btn = document.getElementById('tpSave');
        st.busy = true; btn.disabled = true;
        try {
            const r = f.mode === 'record'
                ? await API.tenants.rentPayments.record(st.tenantId, body)
                : await API.tenants.rentPayments.correct(st.tenantId, f.payment.payment_id, body);
            st.changed = true; st.data = r.data; st.view = 'list'; st.form = null;
            showToast(r.message || 'Saved.', 'success');
            render();
        } catch (e) {
            const code = e && e.data && e.data.code;
            if (code === 'PERIOD_OVERLAP') {
                st.busy = false; btn.disabled = false;
                const ok = await LKUI.confirm({ title: 'This period overlaps another payment', body: errText(e), tone: 'warn', confirmText: 'Record anyway', cancelText: 'Go back' });
                if (ok) return submitForm(true);
                return;
            }
            formError(errText(e));
        } finally {
            st.busy = false;
            const b = document.getElementById('tpSave'); if (b) b.disabled = false;
        }
    }

    async function doVoid(p) {
        if (!p || !st) return;
        const reason = await LKUI.prompt({
            title: 'Void this payment?', icon: 'bi-x-octagon', tone: 'danger', multiline: true, required: true, confirmText: 'Void payment',
            body: `${money(p.amount)} for ${dmy(p.paid_from)} → ${dmy(p.paid_till)} will be reversed: removed from revenue, from the tenant’s history and from the paid period. The record stays in the audit trail.${p.shared ? ` This is a shared room payment, so it is reversed for ${p.shared_with}.` : ''}`,
            label: 'Reason (required)', placeholder: 'e.g. Entered for the wrong tenant / money was not received'
        });
        if (!reason) return;
        try {
            const r = await API.tenants.rentPayments.void(st.tenantId, p.payment_id, reason);
            st.changed = true; st.data = r.data;
            showToast('Payment voided.', 'success');
            render();
        } catch (e) { showToast(errText(e), 'danger'); }
    }

    // ------------------------------------------------------------------ Edit Tenant panel
    async function mountEditPanel(host, tenantId) {
        if (!host) return;
        host.innerHTML = '<div class="text-muted-soft small">Loading payment summary…</div>';
        host._tp = { requestId: newRequestId(), data: null };
        try {
            const r = await API.tenants.rentPayments.list(tenantId);
            const d = r.data; host._tp.data = d;
            const last = (d.payments || []).filter((p) => p.status === 'verified').slice(0, 3);
            const s = d.suggested || {};
            host.innerHTML = `
                <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
                    <strong><i class="bi bi-cash-coin me-1"></i>Rent payments</strong>
                    ${coverageChip(d.window)}
                    <span class="small text-muted-soft">${d.window.paid_till ? `Paid ${dmy(d.window.paid_from)} → ${dmy(d.window.paid_till)}` : ''}</span>
                </div>
                ${last.length ? `<ul class="small text-muted-soft mb-2 ps-3">${last.map((p) => `<li>${money(p.amount)} · ${dmy(p.paid_from)} → ${dmy(p.paid_till)}</li>`).join('')}</ul>` : '<div class="small text-muted-soft mb-2">No payments recorded yet.</div>'}
                <div class="small mb-2"><i class="bi bi-shield-check me-1"></i>Saving this form <strong>does not create or change any payment</strong>. To correct or void a past payment, use <em>Rent payments</em> in the tenant’s action menu.</div>
                ${d.room ? '<div class="small text-muted-soft mb-2"><i class="bi bi-people me-1"></i>Shared room: the option below records for this tenant only. For roommates or the whole room, use <em>Rent payments</em>.</div>' : ''}
                ${d.tenant.is_active ? `<div class="form-check mb-2"><input class="form-check-input" type="checkbox" id="epRecord"><label class="form-check-label" for="epRecord">Also record a <strong>new</strong> rent payment now</label></div>
                <div class="row g-2 d-none" id="epFields">
                    <div class="col-md-3"><label class="form-label small">Amount (₹)</label><input type="number" min="1" step="0.01" class="form-control" id="epAmount" value="${X(s.amount || d.tenant.rent || '')}"></div>
                    <div class="col-md-3"><label class="form-label small">Paid from</label><input type="date" class="form-control" id="epFrom" value="${X(s.paid_from || '')}"></div>
                    <div class="col-md-3"><label class="form-label small">Paid till</label><input type="date" class="form-control" id="epTill" value="${X(s.paid_till || '')}"></div>
                    <div class="col-md-3"><label class="form-label small">Received on</label><input type="date" class="form-control" id="epReceived" max="${todayISO()}" value="${todayISO()}"></div>
                    <div class="col-12"><input type="text" maxlength="500" class="form-control" id="epNotes" placeholder="Note (optional), e.g. paid by UPI"></div>
                </div>` : ''}`;
            const chk = host.querySelector('#epRecord');
            if (chk) {
                const fields = host.querySelector('#epFields');
                chk.addEventListener('change', () => fields.classList.toggle('d-none', !chk.checked));
                const from = host.querySelector('#epFrom'), till = host.querySelector('#epTill');
                let touched = false;
                till.addEventListener('input', () => { touched = true; });
                from.addEventListener('change', () => { if (!touched) till.value = suggestTill(from.value); });
            }
        } catch (e) {
            host.innerHTML = `<div class="small text-danger">Could not load payments: ${X(errText(e))}</div>`;
        }
    }

    // Returns null when the admin did not ask to record anything; throws a readable Error when the inputs are wrong.
    function collectNewPayment(host) {
        const chk = host && host.querySelector('#epRecord');
        if (!chk || !chk.checked) return null;
        const amount = Number(host.querySelector('#epAmount').value);
        const from = host.querySelector('#epFrom').value;
        const till = host.querySelector('#epTill').value;
        if (!(amount > 0)) throw new Error('Enter the amount for the new payment, or untick “Also record a new rent payment”.');
        if (!from || !till) throw new Error('Enter Paid from and Paid till for the new payment.');
        if (till < from) throw new Error('For the new payment, Paid till must be on or after Paid from.');
        return {
            amount, paid_from: from, paid_till: till,
            received_on: host.querySelector('#epReceived').value || undefined,
            notes: host.querySelector('#epNotes').value || undefined,
            request_id: host._tp.requestId,
            notify_tenant: true
        };
    }

    window.TenantPayments = { open, mountEditPanel, collectNewPayment };
})();
