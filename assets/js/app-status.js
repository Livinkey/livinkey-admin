// One wording, colour and explanation for each mobile-app status, used by every admin screen.
// The statuses themselves are decided by the server (backend/src/services/app.status.service.js).
window.LKApp = (() => {
    const STATUS = {
        active:     { label: 'Active',             chip: 'chip-green', badge: 'bg-success-subtle text-success',     icon: 'bi-check-circle',  hint: 'Signed in and used in the last 30 days' },
        logged_out: { label: 'Signed out',         chip: 'chip-amber', badge: 'bg-warning-subtle text-warning',     icon: 'bi-box-arrow-right', hint: 'Has the app but is not signed in on any phone' },
        inactive:   { label: 'Inactive 30+ days',  chip: 'chip-amber', badge: 'bg-warning-subtle text-warning',     icon: 'bi-hourglass-split', hint: 'Nothing heard from the app for more than 30 days. It may have been deleted' },
        removed:    { label: 'Likely uninstalled', chip: 'chip-red',   badge: 'bg-danger-subtle text-danger',       icon: 'bi-phone-slash',   hint: 'The phone stopped accepting notifications. Usually an uninstall, sometimes a reset or restored phone' },
        not_seen:   { label: 'Not seen yet',       chip: 'chip-gray',  badge: 'bg-secondary-subtle text-secondary', icon: 'bi-phone',         hint: 'Never signed in from the app. It may be downloaded but not signed in' }
    };
    const PHONE = { ios: { label: 'iPhone', icon: 'bi-apple' }, android: { label: 'Android', icon: 'bi-android2' } };
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
    const meta = (status) => STATUS[status] || STATUS.not_seen;
    const phone = (p) => PHONE[p] || { label: 'Phone type not reported', icon: 'bi-phone' };
    const chip = (status) => { const m = meta(status); return `<span class="chip ${m.chip}" title="${esc(m.hint)}"><i class="bi ${m.icon}"></i> ${m.label}</span>`; };
    const badge = (status) => { const m = meta(status); return `<span class="badge ${m.badge}" title="${esc(m.hint)}"><i class="bi ${m.icon} me-1"></i>${m.label}</span>`; };
    const phoneChip = (p) => `<span class="chip chip-gray"><i class="bi ${phone(p).icon}"></i> ${phone(p).label}</span>`;
    const version = (v) => v ? `v${esc(v)}` : '<span class="text-muted" title="Sent by newer app builds only">version not reported</span>';
    const phones = (u) => String((u && u.platforms) || (u && u.platform) || '').split(',').filter(Boolean);
    return { STATUS, meta, phone, chip, badge, phoneChip, version, phones };
})();
