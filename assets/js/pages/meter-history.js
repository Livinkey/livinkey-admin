// Latest meter readings (up to 4) with previous + current values and photos.
// Used in the "create bill" form and in the bill details window.
(function () {
    'use strict';
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
    const month = (m) => {
        const d = /^\d{4}-\d{2}$/.test(m || '') ? new Date(m + '-01T00:00:00') : null;
        return d ? d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : (m || 'Bill');
    };

    const line = (label, prev, cur) => `
        <div class="d-flex justify-content-between gap-2">
            <span class="text-muted-soft">${label}</span>
            <span class="fw-semibold text-end">${num(prev)} → ${num(cur)}</span>
        </div>`;

    function card(r, i) {
        const dual = r.inverter_current_reading !== null;
        const photos = (r.images || []).filter(u => /^https?:\/\//i.test(u)).map((u, n) => `
            <a href="${esc(u)}" target="_blank" rel="noopener" class="lk-mh-photo">
                <img src="${esc(u)}" alt="Meter photo ${n + 1}, ${esc(month(r.billing_month))}" loading="lazy">
            </a>`).join('');
        return `
        <div class="col-12 col-sm-6">
            <div class="border rounded-3 p-2 h-100 small">
                <div class="d-flex justify-content-between align-items-center mb-1">
                    <strong>${esc(month(r.billing_month))}</strong>
                    ${i === 0 ? '<span class="chip chip-green">Latest</span>' : ''}
                </div>
                ${r.current_reading === null ? '<div class="text-muted-soft">Photo only, no numbers entered</div>' : line(dual ? 'Main' : 'Reading', r.previous_reading, r.current_reading)}
                ${dual ? line('Inverter', r.inverter_previous_reading, r.inverter_current_reading) : ''}
                ${r.units === null ? '' : `<div class="d-flex justify-content-between"><span class="text-muted-soft">Units</span><span>${num(r.units)}</span></div>`}
                ${photos ? `<div class="d-flex gap-2 mt-2">${photos}</div>` : '<div class="text-muted-soft mt-1">No photo</div>'}
            </div>
        </div>`;
    }

    const asText = (rows) => 'Meter readings\n' + rows.filter(r => r.current_reading !== null).map(r => {
        const dual = r.inverter_current_reading !== null;
        return `${month(r.billing_month)}: ${dual ? 'Main ' : ''}${num(r.previous_reading)} → ${num(r.current_reading)}`
            + (dual ? `, Inverter ${num(r.inverter_previous_reading)} → ${num(r.inverter_current_reading)}` : '')
            + (r.units === null ? '' : ` (${num(r.units)} units)`);
    }).join('\n');

    const tokens = new WeakMap();

    async function mount(el, params) {
        if (!el) return;
        const token = {};
        tokens.set(el, token);
        el.classList.add('d-none');
        el.innerHTML = '';
        if (!params || !(params.room_id || params.tenant_id)) return;
        let rows = [], error = '';
        try { rows = (await API.electricity.history(params)).data || []; }
        catch (e) { error = e.message || 'Could not load previous readings.'; }
        if (tokens.get(el) !== token) return; // another room was chosen meanwhile
        if (!rows.length && !error) return;
        el.classList.remove('d-none');
        if (error) { el.innerHTML = `<div class="small text-danger">${esc(error)}</div>`; return; }
        el.innerHTML = `
            <details class="border rounded-3 p-2" open>
                <summary class="fw-semibold" style="cursor:pointer;">Previous meter readings (${rows.length})</summary>
                <div class="row g-2 mt-1">${rows.map(card).join('')}</div>
                ${rows.some(r => r.current_reading !== null) ? '<button type="button" class="btn btn-sm btn-outline-brand mt-2 lk-mh-copy"><i class="bi bi-clipboard me-1"></i>Copy readings</button>' : ''}
            </details>`;
        const copy = el.querySelector('.lk-mh-copy');
        if (copy) copy.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(asText(rows)); copy.textContent = 'Copied'; }
            catch (_) { copy.textContent = 'Copy failed'; }
        });
    }

    window.LKMeterHistory = { mount };

    document.addEventListener('DOMContentLoaded', () => {
        const box = document.getElementById('billMeterHistory');
        const room = document.getElementById('billCreateRoom');
        if (!box || !room) return;
        const refresh = () => mount(box, room.value ? { room_id: room.value } : null);
        ['billCreatePg', 'billCreateRoom'].forEach(id => document.getElementById(id)?.addEventListener('change', refresh));
        document.getElementById('createBillModal')?.addEventListener('shown.bs.modal', refresh);
    });
})();
