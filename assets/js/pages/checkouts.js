/**
 * Checkouts module.
 *
 * One ledger for every departure: request -> decision -> leaving date -> checkout -> deposit return.
 * Tenants request in the app (>= 1 month ahead); admins with the "checkouts" permission approve or reject
 * here; only the tenant completes the checkout in the app; the security deposit is returned (by any payment method) and
 * recorded here.
 */
document.addEventListener('DOMContentLoaded', () => {
    if (typeof renderLayout === 'function') renderLayout('checkouts', 'Checkouts', 'Tenant departures & deposit returns');
    const page = document.getElementById('pageContent');
    if (page) page.style.display = '';

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

    const canView = Permissions.canView('checkouts');
    const canDecide = Permissions.canEdit('checkouts');
    const canRestore = Permissions.canEdit('archive');
    const canPurge = Permissions.canDelete('archive');
    const canDelete = Permissions.canDelete('checkouts');
    const COLS = canDelete ? 9 : 8;
    const selected = new Set();

    if (!canView) {
        $('coBody').innerHTML = `<tr><td colspan="${COLS}" class="text-center text-danger py-4">You do not have permission to view checkouts.</td></tr>`;
        return;
    }

    let rows = [];
    let stats = null;
    const byId = (id) => rows.find(r => String(r.id) === String(id));

    // ------------------------------------------------------------ formatting
    const fmtD = (d) => (d ? formatDate(d) : '—');
    const fmtDT = (d) => (d ? formatDateTime(d) : '—');
    const money = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const todayISO = () => lkLocalISO(new Date());

    const STATUS = {
        pending: ['Awaiting decision', 'chip-amber'],
        approved: ['Approved', 'chip-blue'],
        completed: ['Checked out', 'chip-green'],
        rejected: ['Rejected', 'chip-red'],
        cancelled: ['Withdrawn', 'chip-gray']
    };
    const statusChip = (r) => {
        const [label, cls] = STATUS[r.status] || [r.status, 'chip-gray'];
        return `<span class="chip ${cls}">${esc(label)}</span>${r.source === 'admin' ? '<span class="co-src" title="Checked out by an admin on the tenant\'s behalf">Admin</span>' : ''}`;
    };

    /** "in 12 days" / "today" / "3 days overdue" for a departure that is still ahead (approved). */
    function countdown(r) {
        if (r.status !== 'approved') return '';
        const n = Number(r.days_to_leave);
        if (n > 1) return `<span class="co-when text-muted-soft">in ${n} days</span>`;
        if (n === 1) return '<span class="co-when" style="color:var(--lk-green-darker)">tomorrow</span>';
        if (n === 0) return '<span class="co-when" style="color:var(--lk-green-darker)">today</span>';
        return `<span class="co-when" style="color:var(--warning)">${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} overdue</span>`;
    }

    function depositCell(r) {
        const fee = Number(r.security_fee || 0);
        const viaRoommate = paidViaRoommate(r);
        if (viaRoommate || (fee <= 0 && r.security_returned_to && ['pending', 'approved'].includes(r.status))) {
            return `<div><span class="chip chip-green">Returned</span></div><div class="small text-muted-soft mt-1">with the room${r.security_returned_to ? ` · paid to ${esc(r.security_returned_to)}` : ''}</div>`;
        }
        if (fee <= 0) return '<span class="text-muted-soft">—</span>';
        const shared = r.security_shared_with ? `<div class="small text-muted-soft">room's, shared with ${esc(r.security_shared_with)}</div>` : '';
        if (r.status === 'completed') {
            if (r.refund_status === 'refunded') {
                return `<div><span class="chip chip-green">Returned</span></div><div class="small text-muted-soft mt-1">${money(r.refund_amount)} returned${Number(r.deduction_amount) > 0 ? ` · ${money(r.deduction_amount)} deducted` : ''}</div>`;
            }
            return `<div><span class="chip chip-amber">To return</span></div><div class="small text-muted-soft mt-1">${money(fee)} · any method</div>${shared}`;
        }
        if (r.status === 'pending' || r.status === 'approved') {
            const dues = Number(r.outstanding_dues || 0);
            return `<div>${money(fee)} <span class="small text-muted-soft">held</span></div>${shared}${dues > 0 ? `<div class="small" style="color:var(--danger)">Dues ${money(dues)}</div>` : ''}`;
        }
        return '<span class="text-muted-soft">—</span>';
    }

    /** Settled by the payment recorded on a roommate's record (nothing was paid on this one). */
    const paidViaRoommate = (r) => r.status === 'completed' && r.refund_status === 'refunded' && !!r.deposit_id
        && !(Number(r.refund_amount) > 0) && !(Number(r.deduction_amount) > 0);

    // ------------------------------------------------------------ filters
    const params = new URLSearchParams(window.location.search);
    const yearSel = $('fYear');
    const thisYear = new Date().getFullYear();
    for (let y = thisYear + 1; y >= thisYear - 8; y--) yearSel.insertAdjacentHTML('beforeend', `<option value="${y}">${y}</option>`);
    if (params.get('status')) $('fStatus').value = params.get('status');
    if (params.get('refund')) $('fRefund').value = params.get('refund');
    if (params.get('q')) $('fSearch').value = params.get('q');

    API.pgs.getAll().then(res => {
        (res.data || []).forEach(p => $('fPg').insertAdjacentHTML('beforeend', `<option value="${esc(p.id)}">${esc(p.name)}</option>`));
    }).catch(() => {});

    const currentParams = () => ({
        search: $('fSearch').value.trim() || undefined,
        status: $('fStatus').value || undefined,
        pg_id: $('fPg').value || undefined,
        refund_status: $('fRefund').value || undefined,
        year: $('fYear').value || undefined,
        month: $('fMonth').value || undefined
    });

    function syncNodes() {
        const st = $('fStatus').value, rf = $('fRefund').value;
        document.querySelectorAll('[data-flt]').forEach(el => {
            const p = new URLSearchParams(el.dataset.flt);
            const on = (p.get('status') || '') === st && (p.get('refund') || '') === rf;
            el.classList.toggle('active', on);
        });
    }

    function applyNodeFilter(flt) {
        const p = new URLSearchParams(flt);
        $('fStatus').value = p.get('status') || '';
        $('fRefund').value = p.get('refund') || '';
        loadList();
    }
    document.querySelectorAll('[data-flt]').forEach(el => {
        el.addEventListener('click', () => applyNodeFilter(el.dataset.flt));
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); applyNodeFilter(el.dataset.flt); } });
    });

    const searchBinding = LKSearch.bind($('fSearch'), () => loadList(), { delay: 350 });
    ['fStatus', 'fPg', 'fRefund', 'fYear', 'fMonth'].forEach(id => $(id).addEventListener('change', () => loadList()));
    $('btnClear').addEventListener('click', () => {
        $('fSearch').value = ''; searchBinding?.sync();
        ['fStatus', 'fPg', 'fRefund', 'fYear', 'fMonth'].forEach(id => { $(id).value = ''; });
        loadList();
    });

    // ------------------------------------------------------------ stats / map
    async function loadStats() {
        try {
            const res = await API.checkouts.stats();
            if (!res.success) return;
            stats = res.data;
            const s = stats;
            $('nPending').textContent = s.pending;
            $('nodeRefund').classList.toggle('attn', s.refunds_pending > 0);
            $('coFlow').children[0].classList.toggle('attn', s.pending > 0);
            $('nApproved').textContent = s.approved;
            $('nApprovedSub').innerHTML = `${s.departing_30d} leaving in the next 30 days${s.overdue_departures ? ` · <b style="color:var(--warning)">${s.overdue_departures} past date</b>` : ''}`;
            $('nCompleted').textContent = s.completed;
            $('nCompletedSub').textContent = `${s.completed_this_month} this month`;
            $('nRefund').textContent = s.refunds_pending;
            $('nRefundSub').textContent = s.refunds_pending > 0
                ? `${money(s.refunds_pending_amount)} to return`
                : `${money(s.refunded_total)} returned so far`;
            $('nRejected').textContent = s.rejected;
            $('nCancelled').textContent = s.cancelled;
            $('nTotal').textContent = s.total;
            renderTrend(s.monthly || []);
            renderUpcoming(s.upcoming || []);
        } catch (e) { console.warn(e); }
    }

    function renderTrend(months) {
        const el = $('coBars');
        if (!months.length) { el.innerHTML = '<div class="text-muted small">No data yet.</div>'; return; }
        const max = Math.max(1, ...months.flatMap(m => [m.requested, m.left_count]));
        const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        el.innerHTML = months.map(m => {
            const [y, mo] = m.month.split('-').map(Number);
            const h = (n) => Math.max(n > 0 ? 4 : 2, Math.round((n / max) * 88));
            return `<div class="co-barcol" title="${MN[mo - 1]} ${y}: ${m.requested} request${m.requested === 1 ? '' : 's'}, ${m.left_count} left">
                <div class="co-barpair"><div class="co-bar req" style="height:${h(m.requested)}px"></div><div class="co-bar left" style="height:${h(m.left_count)}px"></div></div>
                <div class="co-barlbl">${MN[mo - 1]}</div></div>`;
        }).join('');
    }

    function renderUpcoming(list) {
        const el = $('coUpcoming');
        if (!list.length) { el.innerHTML = '<li class="text-muted-soft" style="cursor:default">No approved departures coming up.</li>'; return; }
        el.innerHTML = list.map(r => `<li data-id="${esc(r.id)}">
            <span><span class="fw-semibold">${esc(r.tenant_name || '—')}</span><br><span class="small text-muted-soft">${esc(r.pg_name || '')}${r.room_number ? ' · Room ' + esc(r.room_number) : ''}</span></span>
            <span class="text-end"><span class="fw-semibold">${fmtD(r.approved_leaving_date)}</span><br>${countdown(r)}</span></li>`).join('');
        el.querySelectorAll('li[data-id]').forEach(li => li.addEventListener('click', () => openDetail(li.dataset.id)));
    }

    // ------------------------------------------------------------ list
    async function loadList() {
        const body = $('coBody');
        selected.clear();
        syncSelection();
        body.innerHTML = `<tr><td colspan="${COLS}" class="text-center text-muted py-4">Loading…</td></tr>`;
        syncNodes();
        const p = currentParams();
        try {
            const res = await API.checkouts.list(p);
            rows = (res.success && res.data) ? res.data : [];
            syncSelection();
            if (!rows.length) {
                const filtered = Object.values(p).some(v => v !== undefined);
                body.innerHTML = `<tr><td colspan="${COLS}" class="text-center text-muted py-5">${filtered
                    ? 'No checkout records match your filters. <a href="#" id="coEmptyClear">Clear filters</a>'
                    : 'No checkouts yet. When a tenant requests to leave from the app, it appears here.'}</td></tr>`;
                $('coEmptyClear')?.addEventListener('click', (e) => { e.preventDefault(); $('btnClear').click(); });
                return;
            }
            body.innerHTML = rows.map(rowHtml).join('');
            body.querySelectorAll('tr.co-row').forEach(tr => tr.addEventListener('click', (e) => {
                if (e.target.closest('button, a, input')) return;
                openDetail(tr.dataset.id);
            }));
            body.querySelectorAll('.co-check').forEach(box => box.addEventListener('change', () => {
                if (box.checked) selected.add(box.value); else selected.delete(box.value);
                syncSelection();
            }));
            body.querySelectorAll('tr.co-row td.co-sel').forEach(td => td.addEventListener('click', (e) => e.stopPropagation()));
            body.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', (e) => {
                e.stopPropagation();
                runAction(btn.dataset.act, btn.dataset.id);
            }));
        } catch (e) {
            body.innerHTML = `<tr><td colspan="${COLS}" class="text-center text-danger py-4">${esc(e.message || 'Failed to load checkouts')}</td></tr>`;
        }
    }

    function rowActions(r) {
        const b = (act, icon, title, cls = '') => `<button class="btn-icon ${cls} me-1" title="${esc(title)}" aria-label="${esc(title)}" data-act="${act}" data-id="${esc(r.id)}"><i class="bi ${icon}"></i></button>`;
        let h = b('view', 'bi-eye', 'View journey');
        if (canDecide && r.status === 'pending') h += b('approve', 'bi-check2-circle', 'Approve') + b('reject', 'bi-x-circle', 'Reject', 'danger');
        if (canDecide && r.status === 'approved') h += b('withdraw', 'bi-slash-circle', 'Withdraw approval', 'danger');
        if (canDecide && needsRefund(r)) h += b('refund', 'bi-cash-coin', 'Mark security returned');
        if (canDelete) h += b('delete', 'bi-trash3', 'Delete record permanently', 'danger');
        return h;
    }
    const needsRefund = (r) => r.status === 'completed' && r.refund_status !== 'refunded' && Number(r.security_fee) > 0;

    function rowHtml(r) {
        const leave = r.actual_leaving_date || r.approved_leaving_date || r.requested_leaving_date;
        const asked = r.requested_leaving_date && r.approved_leaving_date && r.requested_leaving_date !== r.approved_leaving_date
            ? `<div class="small text-muted-soft">asked ${fmtD(r.requested_leaving_date)}</div>` : '';
        return `<tr class="co-row" data-id="${esc(r.id)}" style="cursor:pointer;" title="Click to view the full journey">
            ${canDelete ? `<td class="co-sel"><input type="checkbox" class="form-check-input co-check" value="${esc(r.id)}" aria-label="Select ${esc(r.tenant_name || 'record')}"></td>` : ''}
            <td><div class="fw-semibold">${esc(r.tenant_name || '—')}</div>
                <div class="small text-muted-soft">${esc(r.tenant_phone || r.tenant_email || '')}</div></td>
            <td><div>${esc(r.pg_name || '—')}</div><div class="small text-muted-soft">Room ${esc(r.room_number || '—')}</div></td>
            <td>${fmtD(r.arrival_date)}</td>
            <td>${r.source === 'admin' ? '<span class="text-muted-soft">—</span>' : fmtD(r.requested_at)}</td>
            <td><div class="fw-semibold">${fmtD(leave)}</div>${asked}${countdown(r)}</td>
            <td>${statusChip(r)}</td>
            <td>${depositCell(r)}</td>
            <td class="text-end text-nowrap">${rowActions(r)}</td>
        </tr>`;
    }

    // ------------------------------------------------------------ journey (detail)
    const detailModal = new bootstrap.Modal($('coDetail'));
    let detailId = null;

    function journeySteps(r) {
        const S = [];
        const add = (state, title, html) => S.push({ state, title, html });
        add(r.arrival_date ? 'done' : 'todo', 'Arrived', r.arrival_date ? `<b>${fmtD(r.arrival_date)}</b>` : 'Arrival date not recorded');

        if (r.source === 'admin') {
            add('done', 'Checked out by an admin', `On the tenant's behalf${r.decided_by_name ? ` by <b>${esc(r.decided_by_name)}</b>` : ''}${r.tenant_reason ? `<br>Reason: ${esc(r.tenant_reason)}` : ''}`);
        } else {
            add('done', 'Checkout requested',
                `<b>${fmtDT(r.requested_at)}</b> · wants to leave on <b>${fmtD(r.requested_leaving_date)}</b>${r.notice_days != null ? ` (${r.notice_days} days' notice)` : ''}${r.tenant_reason ? `<br>Reason: “${esc(r.tenant_reason)}”` : ''}`);
        }

        if (r.source !== 'admin') {
            if (r.status === 'pending') add('now', 'Decision', 'Waiting for an admin to approve or reject.');
            else if (r.status === 'rejected') add('bad', 'Rejected', `${r.decided_by_name ? `By <b>${esc(r.decided_by_name)}</b> · ` : ''}${fmtDT(r.decided_at)}<br>Reason: ${esc(r.decision_note || '—')}`);
            else if (r.status === 'cancelled') add('skip', 'Withdrawn', `${fmtDT(r.cancelled_at)}${r.decision_note ? `<br>${esc(r.decision_note)}` : ' · the tenant withdrew the request'}`);
            else add('done', 'Approved', `${r.decided_by_name ? `By <b>${esc(r.decided_by_name)}</b> · ` : ''}${fmtDT(r.decided_at)}<br>Leaving date <b>${fmtD(r.approved_leaving_date)}</b>${r.decision_note ? `<br>Note: ${esc(r.decision_note)}` : ''}`);
        }

        if (r.status === 'approved') {
            add('now', 'Leaving date', `<b>${fmtD(r.approved_leaving_date)}</b> ${countdown(r)}<br>The tenant checks out in the app on or after this date, once dues are clear.`);
            add('todo', 'Checked out', 'Done by the tenant in the app.');
            add('todo', 'Room security returned', r.security_returned_to ? `Already returned (paid to ${esc(r.security_returned_to)}).` : Number(r.security_fee) > 0 ? `${money(r.security_fee)} returned after checkout, once for the whole room.` : 'No security on record.');
        } else if (r.status === 'completed') {
            add('done', 'Checked out', `<b>${fmtDT(r.completed_at)}</b>${r.actual_leaving_date ? ` · left on <b>${fmtD(r.actual_leaving_date)}</b>` : ''}`);
            const fee = Number(r.security_fee || 0);
            if (paidViaRoommate(r)) add('done', 'Room security returned', `Returned with the room${r.security_returned_to ? `, paid to <b>${esc(r.security_returned_to)}</b>` : ''}${r.refunded_at ? ` · ${fmtDT(r.refunded_at)}` : ''}. Nothing more is due.`);
            else if (fee <= 0) add('skip', 'Room security', 'No security on record.');
            else if (r.refund_status === 'refunded') {
                add('done', 'Room security returned',
                    `<b>${money(r.refund_amount)}</b> returned · ${fmtDT(r.refunded_at)}${r.refunded_by_name ? ` · by ${esc(r.refunded_by_name)}` : ''}${Number(r.deduction_amount) > 0 ? `<br>Deducted ${money(r.deduction_amount)}: ${esc(r.deduction_note || '')}` : ''}`);
            } else add('now', 'Room security', `<b>${money(fee)}</b> is still to be returned (cash, UPI, bank transfer or any other method).`);
        }
        return S;
    }

    const DOT = { done: '<i class="bi bi-check-lg"></i>', now: '', bad: '<i class="bi bi-x-lg"></i>', skip: '', todo: '' };

    async function openDetail(id) {
        detailId = id;
        let r = byId(id);
        $('coDetailTitle').textContent = r ? `Checkout · ${r.tenant_name || ''}` : 'Checkout';
        $('coDetailBody').innerHTML = '<div class="text-center text-muted py-4">Loading…</div>';
        $('coDetailFoot').innerHTML = '';
        detailModal.show();
        try {
            const res = await API.checkouts.get(id);
            if (!res.success) throw new Error(res.message || 'Could not load this record');
            r = res.data;
        } catch (e) {
            $('coDetailBody').innerHTML = `<div class="text-danger">${esc(e.message)}</div>`;
            return;
        }
        $('coDetailTitle').textContent = `Checkout · ${r.tenant_name || ''}`;
        const dues = r.outstanding_dues != null ? Number(r.outstanding_dues) : null;
        const fee = Number(r.security_fee || 0);

        let html = `
          <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
            <div>
              <div class="fs-5 fw-bold">${esc(r.tenant_name || '—')}</div>
              <div class="small text-muted-soft">${esc(r.tenant_email || '')}${r.tenant_phone ? ' · ' + esc(r.tenant_phone) : ''}</div>
            </div>
            <div>${statusChip(r)}</div>
          </div>
          <div class="co-kv mb-3">
            <div><div class="k">PG</div><div class="v">${esc(r.pg_name || '—')}</div></div>
            <div><div class="k">Room</div><div class="v">${esc(r.room_number || '—')}</div></div>
            <div><div class="k">Room security</div><div class="v">${paidViaRoommate(r) || (fee <= 0 && r.security_returned_to) ? 'Returned' : fee > 0 ? money(fee) : '—'}</div></div>
            ${r.security_shared_with ? `<div><div class="k">Shared with</div><div class="v">${esc(r.security_shared_with)}</div></div>` : ''}
            ${dues != null ? `<div><div class="k">Outstanding dues</div><div class="v" style="color:${dues > 0 ? 'var(--danger)' : 'inherit'}">${dues > 0 ? money(dues) : 'None'}</div></div>` : ''}
          </div>`;

        if (dues != null && dues > 0) {
            html += `<div class="alert alert-warning py-2 small"><i class="bi bi-exclamation-triangle me-1"></i>This tenant has ${money(dues)} unpaid across ${r.unpaid_bills} bill${r.unpaid_bills === 1 ? '' : 's'}. They cannot check out in the app until it is cleared.</div>`;
        }

        html += `<h6 class="mb-3">Journey</h6><ol class="co-journey">${journeySteps(r).map(s =>
            `<li class="co-j ${s.state}"><span class="dot">${DOT[s.state] || ''}</span><div class="t">${esc(s.title)}</div><div class="d">${s.html}</div></li>`).join('')}</ol>`;

        if (needsRefund(r) && canDecide) {
            html += `<div class="co-cash mt-3"><div class="small text-muted-soft">Room security to return (any method)</div><div class="amt">${money(fee)}</div><div class="small text-muted-soft">less any deduction you record when marking it returned.</div></div>`;
        }
        if (r.status === 'completed') html += `<div id="coDocs" class="mt-4"><h6 class="mb-2">Documents on file</h6><div class="small text-muted-soft">Loading…</div></div>`;
        $('coDetailBody').innerHTML = html;

        // footer actions
        const foot = [];
        const fb = (act, cls, icon, label) => `<button class="btn ${cls} btn-sm" data-dact="${act}"><i class="bi ${icon} me-1"></i>${label}</button>`;
        const left = [], right = [];
        if (canDecide && r.status === 'pending') { right.push(fb('approve', 'btn-brand', 'bi-check2-circle', 'Approve')); right.push(fb('reject', 'btn-soft-danger', 'bi-x-circle', 'Reject')); }
        if (canDecide && r.status === 'approved') right.push(fb('withdraw', 'btn-soft-danger', 'bi-slash-circle', 'Withdraw approval'));
        if (canDecide && needsRefund(r)) right.push(fb('refund', 'btn-brand', 'bi-cash-coin', 'Mark security returned'));
        if (r.status === 'completed' && canRestore) left.push(fb('restore', 'btn-outline-brand', 'bi-arrow-counterclockwise', 'Restore tenant'));
        if (r.status === 'completed' && canPurge) left.push(fb('purge', 'btn-outline-danger', 'bi-trash3', 'Delete tenant data'));
        $('coDetailFoot').innerHTML = `<div class="d-flex gap-2 flex-wrap">${left.join('')}</div><div class="d-flex gap-2 flex-wrap">${right.join('')}</div>`;
        $('coDetailFoot').querySelectorAll('[data-dact]').forEach(btn => btn.addEventListener('click', () => runAction(btn.dataset.dact, r.id, r)));

        if (r.status === 'completed') loadDocs(r);
    }

    async function loadDocs(r) {
        const box = $('coDocs');
        if (!box) return;
        try {
            const res = await API.documents.admin.getByTenant(r.tenant_id);
            let docs = [];
            if (res && res.success) {
                if (Array.isArray(res.data)) docs = res.data;
                else if (res.data?.uploaded_documents) docs = res.data.uploaded_documents;
                else if (res.data?.documents) docs = res.data.documents;
            }
            box.innerHTML = `<h6 class="mb-2">Documents on file (${docs.length})</h6>` + (docs.length
                ? `<div class="table-responsive"><table class="table table-sm align-middle mb-0"><tbody>${docs.map(d => `
                    <tr><td>${esc(d.document_type || 'document')}</td><td class="small text-muted-soft">${fmtD(d.created_at || d.upload_date)}</td>
                    <td class="text-end"><button class="btn-icon" title="Download" data-doc="${esc(d.id)}"><i class="bi bi-download"></i></button></td></tr>`).join('')}</tbody></table></div>`
                : '<div class="small text-muted-soft">No documents on file.</div>');
            box.querySelectorAll('[data-doc]').forEach(b => b.addEventListener('click', () => window.openAuthorizedUrl(`/documents/admin/${encodeURIComponent(b.dataset.doc)}/download`)));
        } catch (_) {
            box.innerHTML = '<h6 class="mb-2">Documents on file</h6><div class="small text-muted-soft">Documents are not available for this record (the tenant may have been deleted).</div>';
        }
    }

    // ------------------------------------------------------------ actions
    const actionModal = new bootstrap.Modal($('coAction'));
    const confirmModal = new bootstrap.Modal($('confirmModal'));

    async function afterChange(msg) {
        showToast(msg, 'success');
        await Promise.all([loadStats(), loadList()]);
    }

    /** Detail modal and action modal can't be open together, so close the first, then open the second. */
    function openAfterDetailClosed(open) {
        const el = $('coDetail');
        if (el.classList.contains('show')) {
            el.addEventListener('hidden.bs.modal', function once() { el.removeEventListener('hidden.bs.modal', once); open(); });
            detailModal.hide();
        } else open();
    }

    async function runAction(act, id, known) {
        if (act === 'view') return openDetail(id);
        if (act === 'delete') return removeRecords({ ids: [Number(id)] }, byId(id) ? [byId(id)] : []);
        let r = known || byId(id);
        if (!r) {
            try { const res = await API.checkouts.get(id); r = res.data; } catch (e) { showToast(e.message || 'Could not load this record', 'danger'); return; }
        }
        if (['approve', 'reject', 'withdraw', 'refund'].includes(act) && !canDecide) { showToast('You do not have permission to decide on checkouts.', 'warning'); return; }

        if (act === 'approve') return openAfterDetailClosed(() => approveDialog(r));
        if (act === 'reject') return openAfterDetailClosed(() => rejectDialog(r, false));
        if (act === 'withdraw') return openAfterDetailClosed(() => rejectDialog(r, true));
        if (act === 'refund') return openAfterDetailClosed(() => refundDialog(r));
        if (act === 'restore') return openAfterDetailClosed(() => restoreDialog(r));
        if (act === 'purge') return openAfterDetailClosed(() => purgeDialog(r));
    }

    function showActionModal({ title, body, okText, okClass = 'btn-brand', onOk }) {
        $('coActionTitle').textContent = title;
        $('coActionBody').innerHTML = body;
        const ok = $('coActionOk');
        ok.textContent = okText;
        ok.className = `btn ${okClass}`;
        ok.disabled = false;
        ok.onclick = async () => {
            LOADER.show(ok, 'Please wait…');
            try {
                const done = await onOk();
                if (done !== false) actionModal.hide();
            } catch (e) {
                showToast(e.message || 'Something went wrong', 'danger');
            }
            LOADER.hide(ok);
        };
        actionModal.show();
    }

    const unwrap = (res) => { if (!res || !res.success) throw new Error((res && res.message) || 'Request failed'); return res; };

    async function approveDialog(r) {
        let dues = null;
        try { const d = await API.checkouts.get(r.id); if (d.success) dues = Number(d.data.outstanding_dues || 0); } catch (_) {}
        const min = todayISO();
        showActionModal({
            title: `Approve checkout · ${r.tenant_name}`,
            okText: 'Approve checkout',
            body: `
              <p class="small text-muted-soft mb-3">${esc(r.tenant_name)} asked to leave on <b>${fmtD(r.requested_leaving_date)}</b> (${esc(r.pg_name || '')}${r.room_number ? ', room ' + esc(r.room_number) : ''}).</p>
              ${dues > 0 ? `<div class="alert alert-warning py-2 small"><i class="bi bi-exclamation-triangle me-1"></i>Outstanding dues of <b>${money(dues)}</b>. Approving is still fine; the tenant just cannot check out in the app until it is paid.</div>` : ''}
              <label class="form-label small">Approved leaving date</label>
              <input type="date" class="form-control mb-1" id="apDate" min="${min}" value="${esc(r.requested_leaving_date)}">
              <div class="form-text mb-3">Change it only if you agree a different day. The tenant can check out from this date.</div>
              <label class="form-label small">Note for the tenant <span class="text-muted-soft">(optional)</span></label>
              <textarea class="form-control" id="apNote" rows="2" maxlength="500" placeholder="e.g. Please return the room key at the office."></textarea>
              <div class="small text-muted-soft mt-3">The tenant is notified. They complete the checkout themselves in the app, and ${r.security_returned_to ? "the room's security has already been returned." : `the room's ${money(r.security_fee)} security is returned afterwards, once for the whole room, by any convenient method.`}</div>`,
            onOk: async () => {
                const date = $('apDate').value;
                if (!date) throw new Error('Choose the leaving date.');
                unwrap(await API.checkouts.approve(r.id, { leaving_date: date, note: $('apNote').value.trim() || undefined }));
                await afterChange('Checkout approved. The tenant has been notified.');
            }
        });
    }

    function rejectDialog(r, withdrawing) {
        showActionModal({
            title: withdrawing ? `Withdraw approval · ${r.tenant_name}` : `Reject checkout · ${r.tenant_name}`,
            okText: withdrawing ? 'Withdraw approval' : 'Reject request',
            okClass: 'btn-danger',
            body: `
              <p class="small text-muted-soft mb-3">${withdrawing
                ? 'The tenant will be told the approval is withdrawn and can send a new request.'
                : 'The tenant will see your reason in the app and can send a new request.'}</p>
              <label class="form-label small">Reason <span class="text-danger">*</span></label>
              <textarea class="form-control" id="rjReason" rows="3" maxlength="500" placeholder="Tell the tenant why"></textarea>
              <div class="invalid-feedback" id="rjErr">Please give a reason (at least 3 characters).</div>`,
            onOk: async () => {
                const reason = $('rjReason').value.trim();
                if (reason.length < 3) { $('rjReason').classList.add('is-invalid'); $('rjErr').style.display = 'block'; return false; }
                unwrap(await API.checkouts.reject(r.id, reason));
                await afterChange(withdrawing ? 'Approval withdrawn. The tenant has been notified.' : 'Request rejected. The tenant has been notified.');
            }
        });
    }

    function refundDialog(r) {
        const fee = Number(r.security_fee || 0);
        showActionModal({
            title: `Room security · ${r.tenant_name}`,
            okText: 'Mark as returned',
            body: `
              ${r.security_shared_with ? `<div class="alert alert-warning py-2 small"><i class="bi bi-people me-1"></i>This is the whole room's security, shared with <b>${esc(r.security_shared_with)}</b>. Marking it returned closes it for all of them.</div>` : ''}
              <div class="co-cash mb-3"><div class="small text-muted-soft">Room security held</div><div class="amt">${money(fee)}</div></div>
              <label class="form-label small">Deduction <span class="text-muted-soft">(damages, unpaid charges, checkout fee…)</span></label>
              <input type="number" class="form-control mb-2" id="rfDed" min="0" max="${fee}" step="0.01" value="0">
              <div id="rfNoteWrap" style="display:none;">
                <label class="form-label small">What is the deduction for? <span class="text-danger">*</span></label>
                <input type="text" class="form-control mb-2" id="rfNote" maxlength="255" placeholder="e.g. Checkout fee ₹500">
              </div>
              <div class="co-cash"><div class="small text-muted-soft">Amount to return (any method)</div><div class="amt" id="rfOut">${money(fee)}</div></div>
              <div class="small text-muted-soft mt-3">Only mark this once the cash has actually been handed to the tenant. It cannot be undone.</div>`,
            onOk: async () => {
                const ded = Number($('rfDed').value || 0);
                if (!(ded >= 0) || ded > fee) throw new Error(`Deduction must be between ₹0 and ${money(fee)}.`);
                const note = $('rfNote').value.trim();
                if (ded > 0 && note.length < 3) throw new Error('Please say what the deduction is for.');
                unwrap(await API.checkouts.refund(r.id, { deduction_amount: ded, deduction_note: note || undefined }));
                await afterChange('Room security marked as returned.');
            }
        });
        const upd = () => {
            const ded = Math.min(Math.max(Number($('rfDed').value || 0), 0), fee);
            $('rfOut').textContent = money(fee - ded);
            $('rfNoteWrap').style.display = ded > 0 ? '' : 'none';
        };
        $('rfDed').addEventListener('input', upd);
    }

    function restoreDialog(r) {
        $('confirmTitle').textContent = `Restore ${r.tenant_name}?`;
        $('confirmBody').textContent = 'They return to the active tenant list and this checkout record is closed as reversed. A deposit that was already handed back stays on record. The restore fails if their email or phone is now used by someone else.';
        const btn = $('confirmActionBtn');
        btn.textContent = 'Restore tenant';
        btn.className = 'btn btn-brand px-4';
        btn.onclick = async () => {
            LOADER.show(btn, 'Restoring…');
            try {
                unwrap(await API.tenants.restore(r.tenant_id));
                confirmModal.hide();
                await afterChange('Tenant restored.');
            } catch (e) { showToast(e.message || 'Restore failed', 'danger'); }
            LOADER.hide(btn);
        };
        confirmModal.show();
    }

    function purgeDialog(r) {
        $('confirmTitle').textContent = `Delete ${r.tenant_name}'s data permanently?`;
        $('confirmBody').textContent = 'This removes the tenant profile, details and uploaded documents forever. This checkout record and deposit details stay in the ledger. This cannot be undone.';
        const btn = $('confirmActionBtn');
        btn.textContent = 'Delete permanently';
        btn.className = 'btn btn-soft-danger px-4';
        btn.onclick = async () => {
            LOADER.show(btn, 'Deleting…');
            try {
                unwrap(await API.tenants.permanentDelete(r.tenant_id));
                confirmModal.hide();
                await afterChange('Tenant data deleted. The checkout record is kept.');
            } catch (e) { showToast(e.message || 'Delete failed', 'danger'); }
            LOADER.hide(btn);
        };
        confirmModal.show();
    }

    // ------------------------------------------------------------ permanent delete
    const isProtected = (r) => r.status === 'pending' || r.status === 'approved' || (needsRefund(r) && r.refund_status === 'pending');

    function syncSelection() {
        if (!canDelete) return;
        const n = selected.size;
        $('coBulkCount').textContent = n;
        $('coBulk').classList.toggle('show', n > 0);
        const all = $('coSelAll');
        all.checked = n > 0 && n === rows.length;
        all.indeterminate = n > 0 && n < rows.length;
        const filtered = Object.values(currentParams()).some(v => v !== undefined);
        $('btnDeleteAll').innerHTML = `<i class="bi bi-trash3 me-1"></i> ${filtered ? 'Delete all matching' : 'Delete all'}`;
        $('btnDeleteAll').disabled = !rows.length;
    }

    /** Asks for confirmation (type DELETE), then deletes. `shown` = the loaded rows the request covers. */
    async function removeRecords(target, shown) {
        const risky = shown.filter(isProtected).length;
        const what = target.all
            ? (Object.values(target.filters).some(v => v !== undefined) ? 'every record matching your filters' : 'every checkout record')
            : `${target.ids.length} checkout record${target.ids.length === 1 ? '' : 's'}`;
        let includeProtected = false;
        const onToggle = (e) => { if (e.target.id === 'coIncludeProtected') includeProtected = e.target.checked; };
        document.addEventListener('change', onToggle);
        const ok = await LKUI.confirm({
            title: 'Delete permanently?',
            html: true,
            body: `This removes <b>${what}</b> from the ledger, including deposit history. Tenants, bills and documents are not touched. It cannot be undone.`
                + (risky ? `<span class="d-block alert alert-warning small text-start mt-3 mb-0">${risky} of these ${risky === 1 ? 'is an open request or has a deposit' : 'are open requests or have deposits'} still to return. They are kept unless you tick the box.
                    <label class="d-block mt-2"><input type="checkbox" class="form-check-input me-1" id="coIncludeProtected"> Delete those too</label></span>` : ''),
            requireText: 'DELETE',
            confirmText: 'Delete permanently'
        });
        document.removeEventListener('change', onToggle);
        if (!ok) return;
        try {
            const res = unwrap(await API.checkouts.remove({ ...target, include_protected: includeProtected, confirm: 'DELETE' }));
            showToast(res.message, res.data.deleted ? 'success' : 'warning');
            await Promise.all([loadStats(), loadList()]);
        } catch (e) { showToast(e.message || 'Delete failed', 'danger'); }
    }

    if (canDelete) {
        $('coSelHead').classList.remove('d-none');
        $('btnDeleteAll').classList.remove('d-none');
        $('coSelAll').addEventListener('change', (e) => {
            selected.clear();
            document.querySelectorAll('#coBody .co-check').forEach(box => { box.checked = e.target.checked; if (box.checked) selected.add(box.value); });
            syncSelection();
        });
        $('coBulkClear').addEventListener('click', () => { $('coSelAll').checked = false; $('coSelAll').dispatchEvent(new Event('change')); });
        $('coBulkDelete').addEventListener('click', () => removeRecords({ ids: [...selected].map(Number) }, rows.filter(r => selected.has(String(r.id)))));
        $('btnDeleteAll').addEventListener('click', () => removeRecords({ all: true, filters: currentParams() }, rows));
    }

    // ------------------------------------------------------------ export
    $('btnExport').addEventListener('click', () => {
        if (!rows.length) { showToast('Nothing to export for the current filters.', 'warning'); return; }
        const head = ['Tenant', 'Phone', 'Email', 'PG', 'Room', 'Arrival date', 'Requested on', 'Requested leaving date', 'Approved leaving date',
            'Actual leaving date', 'Status', 'Initiated by', 'Decided by', 'Decision note', 'Room security', 'Security status', 'Deduction', 'Amount returned'];
        const lines = rows.map(r => [r.tenant_name, r.tenant_phone, r.tenant_email, r.pg_name, r.room_number, r.arrival_date,
            r.source === 'admin' ? '' : lkLocalISO(new Date(r.requested_at)), r.requested_leaving_date, r.approved_leaving_date, r.actual_leaving_date,
            (STATUS[r.status] || [r.status])[0], r.source, r.decided_by_name, r.decision_note, paidViaRoommate(r) ? 0 : r.security_fee,
            paidViaRoommate(r) ? 'Returned with room' : r.refund_status === 'refunded' ? 'Returned' : (r.status === 'completed' && Number(r.security_fee) > 0 ? 'To return' : ''),
            r.deduction_amount, r.refund_amount]);
        LKUI.downloadCSV([head, ...lines], `checkouts-${todayISO()}.csv`);
    });

    LKUI.onRefresh(() => Promise.all([loadStats(), loadList()]));
    loadStats();
    loadList();
});
