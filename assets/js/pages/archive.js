document.addEventListener('DOMContentLoaded', () => {
    if (typeof renderLayout === 'function') {
        renderLayout('archive', 'Tenant Archive', 'Archived tenant and guest accounts');
    }
    const page = document.getElementById('pageContent');
    if (page) page.style.display = '';

    const canView = typeof Permissions !== 'undefined' && (Permissions.canView('archive') || Permissions.canView('tenants'));
    const canEdit = typeof Permissions !== 'undefined' && (Permissions.canEdit('archive') || Permissions.canEdit('tenants'));
    const canDelete = typeof Permissions !== 'undefined' && (Permissions.canDelete('archive') || Permissions.canDelete('tenants'));

    if (!canView) {
        document.getElementById('archiveTableBody').innerHTML =
            '<tr><td colspan="7" class="text-center text-danger py-4">You do not have permission to view the archive.</td></tr>';
        return;
    }
    // Checked-out tenants are handled in the Checkouts module; point people there.
    if (Permissions.canView('checkouts')) document.getElementById('checkoutsHint').style.display = '';

    let rows = [];          // everything matching the filters (tenants and guests)
    let roleTab = '';       // '' = all | 'tenant' | 'guest'
    const isGuest = (t) => t.role === 'guest';
    const typeChip = (t) => isGuest(t)
        ? '<span class="chip chip-blue"><i class="bi bi-person"></i> Guest</span>'
        : '<span class="chip chip-green"><i class="bi bi-person-badge"></i> Tenant</span>';
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    /** "2 tenants and 1 guest" for the chosen ids. */
    function describe(ids) {
        const chosen = rows.filter(r => ids.includes(String(r.id)));
        const g = chosen.filter(isGuest).length, t = chosen.length - g;
        return [t ? plural(t, 'tenant') : '', g ? plural(g, 'guest') : ''].filter(Boolean).join(' and ') || plural(ids.length, 'account');
    }
    const confirmModal = new bootstrap.Modal(document.getElementById('confirmModal'));

    // Year options
    const yearSel = document.getElementById('filterYear');
    const thisYear = new Date().getFullYear();
    for (let y = thisYear; y >= thisYear - 10; y--) {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = y;
        yearSel.appendChild(opt);
    }

    function fmtDate(d) {
        if (!d) return '—';
        return formatDate(d);
    }

    function selectedIds() {
        return Array.from(document.querySelectorAll('.row-check:checked')).map(el => el.value);
    }

    function updateBulkButtons() {
        const ids = selectedIds();
        document.getElementById('btnRestoreSelected').disabled = !canEdit || !ids.length;
        document.getElementById('btnPermDeleteSelected').disabled = !canDelete || !ids.length;
    }

    async function loadStats() {
        try {
            const res = await API.tenants.archiveStats();
            const a = res.success && res.data && res.data.archive;
            if (a) {
                const set = (id, v) => { document.getElementById(id).textContent = v; };
                set('statArchived', a.total);
                set('statTenants', a.tenants);
                set('statGuests', a.guests);
                set('statArchivedSub', `${a.tenants_this_month + a.guests_this_month} archived this month`);
                set('statTenantsSub', `${a.tenants_this_month} this month`);
                set('statGuestsSub', `${a.guests_this_month} this month`);
            }
        } catch (e) {
            console.warn(e);
        }
    }

    async function loadList() {
        const tbody = document.getElementById('archiveTableBody');
        tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">Loading…</td></tr>';
        const params = {
            search: document.getElementById('filterSearch').value.trim() || undefined,
            gender: document.getElementById('filterGender').value || undefined,
            residency: document.getElementById('filterResidency').value || undefined,
            year: document.getElementById('filterYear').value || undefined,
            month: document.getElementById('filterMonth').value || undefined
        };
        try {
            // Checked-out tenants are not listed here: they belong to the Checkouts module.
            const res = await API.tenants.archiveList({ ...params, status: 'archived' });
            rows = (res.success && res.data) ? res.data : [];
            renderRows(Object.values(params).some(v => v !== undefined));
        } catch (e) {
            tbody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">${escapeHtml(e.message || 'Failed to load')}</td></tr>`;
        }
    }

    function renderRows(filtered) {
        const tbody = document.getElementById('archiveTableBody');
        const counts = { '': rows.length, tenant: rows.filter(r => !isGuest(r)).length, guest: rows.filter(isGuest).length };
        document.querySelectorAll('#archiveTabs [data-count]').forEach(el => { el.textContent = counts[el.dataset.count]; });
        document.getElementById('thStay').textContent = roleTab === 'guest' ? 'Nationality' : 'PG / Room';
        document.getElementById('thDate').textContent = roleTab === 'guest' ? 'Joined' : roleTab === 'tenant' ? 'Arrived' : 'Arrived / Joined';
        document.getElementById('selectAll').checked = false;

        const shown = roleTab ? rows.filter(r => r.role === roleTab) : rows;
        const noun = roleTab === 'guest' ? 'guests' : roleTab === 'tenant' ? 'tenants' : 'accounts';
        if (!shown.length) {
            tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">${filtered
                ? `No archived ${noun} match your search and filters. <a href="#" id="archiveEmptyClear">Clear filters</a>`
                : `No archived ${noun}.`}</td></tr>`;
            document.getElementById('archiveEmptyClear')?.addEventListener('click', (e) => { e.preventDefault(); clearArchiveFilters(); });
            updateBulkButtons();
            return;
        }
            tbody.innerHTML = shown.map(t => {
                const endDate = fmtDate(t.archived_at);
                const stay = isGuest(t)
                    ? (roleTab === 'guest'
                        ? `<div>${escapeHtml(t.nationality || '—')}</div>`
                        : `<div class="text-muted">Guest account</div><div class="small text-muted">No room assigned</div>`)
                    : `<div>${escapeHtml(t.pg_name || '—')}</div><div class="small text-muted">Room ${escapeHtml(t.room_number || '—')}</div>`;
                return `<tr class="archive-row" data-id="${t.id}" style="cursor:pointer;" title="Click to view full details">
                    <td><input type="checkbox" class="row-check" value="${t.id}"></td>
                    <td>
                        <div class="d-flex flex-wrap align-items-center gap-2"><span class="fw-semibold">${escapeHtml(t.full_name || '—')}</span>${typeChip(t)}</div>
                        <div class="small text-muted">${escapeHtml(t.email || '')}</div>
                        <div class="small text-muted">${escapeHtml((t.country_code || '') + ' ' + (t.phone || ''))}</div>
                    </td>
                    <td>${stay}</td>
                    <td>${fmtDate(isGuest(t) ? t.created_at : t.arrival_date)}</td>
                    <td>${endDate}${t.archived_by_name ? `<div class="small text-muted">by ${escapeHtml(t.archived_by_name)}</div>` : ''}</td>
                    <td class="small">${escapeHtml(t.archive_reason || '—')}</td>
                    <td class="text-end text-nowrap">
                        <button class="btn-icon me-1" title="View details" data-action="view" data-id="${t.id}"><i class="bi bi-eye"></i></button>
                        ${canEdit ? `<button class="btn-icon me-1" title="Restore" data-action="restore" data-id="${t.id}"><i class="bi bi-arrow-counterclockwise"></i></button>` : ''}
                        ${canDelete ? `<button class="btn-icon" title="Permanent delete" data-action="perm" data-id="${t.id}"><i class="bi bi-trash3"></i></button>` : ''}
                    </td>
                </tr>`;
            }).join('');
            tbody.querySelectorAll('.row-check').forEach(el => el.addEventListener('change', updateBulkButtons));
            tbody.querySelectorAll('[data-action]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = btn.getAttribute('data-id');
                    const action = btn.getAttribute('data-action');
                    if (action === 'view') openArchiveDetail(id);
                    else if (action === 'restore') confirmRestore([id]);
                    else confirmPermDelete([id]);
                });
            });
            tbody.querySelectorAll('tr.archive-row').forEach(tr => {
                tr.addEventListener('click', (e) => {
                    if (e.target.closest('input, button, a')) return;
                    openArchiveDetail(tr.dataset.id);
                });
            });
            updateBulkButtons();
    }

    function escapeHtml(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[c]);
    }

    async function openArchiveDetail(id) {
        let modalEl = document.getElementById('archiveDetailModal');
        if (!modalEl) {
            modalEl = document.createElement('div');
            modalEl.id = 'archiveDetailModal';
            modalEl.className = 'modal fade';
            modalEl.tabIndex = -1;
            modalEl.innerHTML = `
              <div class="modal-dialog modal-xl modal-dialog-scrollable">
                <div class="modal-content">
                  <div class="modal-header">
                    <h5 class="modal-title">Archived account</h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                  </div>
                  <div class="modal-body" id="archiveDetailBody">
                    <div class="text-center text-muted py-4">Loading…</div>
                  </div>
                </div>
              </div>`;
            document.body.appendChild(modalEl);
        }
        const body = document.getElementById('archiveDetailBody');
        body.innerHTML = '<div class="text-center text-muted py-4">Loading…</div>';
        bootstrap.Modal.getOrCreateInstance(modalEl).show();

        try {
            const [tenantRes, docsRes] = await Promise.all([
                API.tenants.getById(id),
                API.documents.admin.getByTenant(id).catch(() => ({ success: false, data: [] }))
            ]);
            if (!tenantRes.success || !tenantRes.data) {
                body.innerHTML = `<div class="text-danger">${escapeHtml(tenantRes.message || 'Failed to load tenant')}</div>`;
                return;
            }
            // The list row holds the real contact details and the archive information; the profile record
            // stores placeholder e-mail / phone values while an account is archived.
            const row = rows.find(r => String(r.id) === String(id)) || {};
            const t = { ...tenantRes.data };
            ['email', 'phone', 'status', 'archived_at', 'archive_reason', 'created_at', 'residency'].forEach(k => { if (row[k] != null) t[k] = row[k]; });
            const guest = t.role === 'guest';
            let docs = [];
            if (docsRes.success) {
                if (Array.isArray(docsRes.data)) docs = docsRes.data;
                else if (docsRes.data?.uploaded_documents) docs = docsRes.data.uploaded_documents;
                else if (docsRes.data?.documents) docs = docsRes.data.documents;
            }

            const field = (label, val) =>
                `<div class="col-md-4 mb-2"><div class="small text-muted">${lkEsc(label)}</div><div class="fw-semibold">${escapeHtml(val == null || val === '' ? '—' : String(val))}</div></div>`;

            let html = `
              <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
                <div>
                  <div class="fs-5 fw-bold">${escapeHtml(t.full_name || '—')}</div>
                  <div class="text-muted small">${escapeHtml(t.email || '')} · ${escapeHtml((t.country_code || '') + ' ' + (t.phone || ''))}</div>
                </div>
                <div class="d-flex gap-2">
                  ${typeChip(t)}
                  <span class="chip chip-gray">${t.status === 'checked_out' ? 'Checked out' : 'Archived'}</span>
                </div>
              </div>
              <div class="row g-2 mb-3">
                ${guest ? '' : field('PG', t.pg_name) + field('Room', t.room_number)}
                ${field('Gender', t.gender)}
                ${field('Nationality', t.nationality)}
                ${field('Residency', t.residency)}
                ${guest ? field('Joined', fmtDate(t.created_at)) : [
                    field('Rent', t.rent != null ? '₹' + t.rent : null),
                    field('Security fee', t.security_fee != null ? '₹' + t.security_fee : null),
                    field('Arrival date', fmtDate(t.arrival_date)),
                    field('Paid from', fmtDate(t.paid_from)),
                    field('Paid till', fmtDate(t.paid_till)),
                    field('Period of stay', t.period_of_stay)
                ].join('')}
                ${field('Archived on', fmtDate(t.archived_at))}
                ${field('Archive reason', t.archive_reason)}
              </div>
              ${guest && !docs.length ? '' : `<h6 class="mb-2">Documents (${docs.length})</h6>`}`;

            if (guest && !docs.length) {
                // guests do not upload documents
            } else if (!docs.length) {
                html += `<div class="text-muted small">No documents on file.</div>`;
            } else {
                html += `<div class="table-responsive"><table class="table table-sm align-middle">
                  <thead><tr><th>Type</th><th>Uploaded</th><th class="text-end">Actions</th></tr></thead>
                  <tbody>${docs.map(d => `
                    <tr data-doc-id="${d.id}">
                      <td>${escapeHtml(d.document_type || 'document')}</td>
                      <td class="small">${fmtDate(d.created_at || d.upload_date)}</td>
                      <td class="text-end text-nowrap">
                        <button class="btn-icon me-1" title="Download" data-doc-action="dl" data-doc-id="${d.id}"><i class="bi bi-download"></i></button>
                        ${canDelete ? `<button class="btn-icon" title="Delete" data-doc-action="del" data-doc-id="${d.id}"><i class="bi bi-trash3"></i></button>` : ''}
                      </td>
                    </tr>`).join('')}</tbody></table></div>`;
            }
            body.innerHTML = html;

            body.querySelectorAll('[data-doc-action]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const docId = btn.getAttribute('data-doc-id');
                    const action = btn.getAttribute('data-doc-action');
                    if (action === 'dl') {
                        const token = (typeof Auth !== 'undefined' && Auth.getToken) ? Auth.getToken() : localStorage.getItem('token');
                        if (!token) { showToast('Please login to download', 'warning'); return; }
                        window.openAuthorizedUrl(`/documents/admin/${encodeURIComponent(docId)}/download`);
                    } else if (action === 'del') {
                        if (!confirm('Delete this document permanently?')) return;
                        try {
                            const res = await API.documents.admin.delete(docId);
                            if (res.success) {
                                showToast('Document deleted', 'success');
                                openArchiveDetail(id);
                            } else showToast(res.message || 'Delete failed', 'danger');
                        } catch (err) {
                            showToast(err.message || 'Delete failed', 'danger');
                        }
                    }
                });
            });
        } catch (e) {
            body.innerHTML = `<div class="text-danger">${escapeHtml(e.message || 'Failed to load')}</div>`;
        }
    }

    function confirmRestore(ids) {
        const one = ids.length === 1 && rows.find(r => String(r.id) === String(ids[0]));
        document.getElementById('confirmTitle').textContent = one
            ? `Restore ${isGuest(one) ? 'guest' : 'tenant'} ${one.full_name || ''}?`
            : `Restore ${describe(ids.map(String))}?`;
        document.getElementById('confirmBody').textContent =
            'Tenants return to Tenants Management and guests to the Guests list. Email and phone must not be in use by another active account.';
        const btn = document.getElementById('confirmActionBtn');
        btn.textContent = 'Restore';
        btn.className = 'btn btn-brand px-4';
        btn.onclick = async function () {
            LOADER.show(btn, 'Restoring...');
            try {
                if (ids.length === 1) {
                    const res = await API.tenants.restore(ids[0]);
                    if (!res.success) throw new Error(res.message || 'Restore failed');
                } else {
                    const res = await API.tenants.restoreBulk(ids);
                    if (!res.success) throw new Error(res.message || 'Restore failed');
                    const failed = (res.results || []).filter(r => !r.success);
                    if (failed.length) {
                        showToast(`${failed.length} could not be restored (possible email/phone conflict).`, 'warning');
                    }
                }
                showToast('Restore completed.', 'success');
                confirmModal.hide();
                loadStats();
                loadList();
            } catch (e) {
                showToast(e.message || 'Restore failed', 'danger');
            }
            LOADER.hide(btn);
        };
        confirmModal.show();
    }

    function confirmPermDelete(ids) {
        const one = ids.length === 1 && rows.find(r => String(r.id) === String(ids[0]));
        document.getElementById('confirmTitle').textContent = one
            ? `Permanently delete ${isGuest(one) ? 'guest' : 'tenant'} ${one.full_name || ''}?`
            : `Permanently delete ${describe(ids.map(String))}?`;
        document.getElementById('confirmBody').textContent =
            'This removes the account, its details and any uploaded documents forever. This cannot be undone.';
        const btn = document.getElementById('confirmActionBtn');
        btn.textContent = 'Delete permanently';
        btn.className = 'btn btn-soft-danger px-4';
        btn.onclick = async function () {
            LOADER.show(btn, 'Deleting...');
            try {
                if (ids.length === 1) {
                    const res = await API.tenants.permanentDelete(ids[0]);
                    if (!res.success) throw new Error(res.message || 'Delete failed');
                } else {
                    const res = await API.tenants.permanentDeleteBulk(ids);
                    if (!res.success) throw new Error(res.message || 'Delete failed');
                    const failed = (res.results || []).filter(r => !r.success);
                    if (failed.length) showToast(`${failed.length} could not be deleted.`, 'warning');
                }
                showToast('Permanent delete completed.', 'success');
                confirmModal.hide();
                loadStats();
                loadList();
            } catch (e) {
                showToast(e.message || 'Delete failed', 'danger');
            }
            LOADER.hide(btn);
        };
        confirmModal.show();
    }

    document.getElementById('selectAll').addEventListener('change', (e) => {
        document.querySelectorAll('.row-check').forEach(c => { c.checked = e.target.checked; });
        updateBulkButtons();
    });
    document.querySelectorAll('#archiveTabs [data-role]').forEach(tab => tab.addEventListener('click', () => {
        roleTab = tab.dataset.role;
        document.querySelectorAll('#archiveTabs [data-role]').forEach(t => t.classList.toggle('active', t === tab));
        renderRows(['filterSearch', 'filterGender', 'filterResidency', 'filterYear', 'filterMonth'].some(id => document.getElementById(id).value.trim()));
    }));
    // Filters apply instantly (no Apply button): search is debounced, dropdowns apply on change.
    const archiveSearch = LKSearch.bind(document.getElementById('filterSearch'), () => loadList(), { delay: 350 });
    ['filterGender', 'filterResidency', 'filterYear', 'filterMonth'].forEach(id =>
        document.getElementById(id)?.addEventListener('change', () => loadList()));
    function clearArchiveFilters() {
        document.getElementById('filterSearch').value = '';
        archiveSearch?.sync();
        ['filterGender', 'filterResidency', 'filterYear', 'filterMonth'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
        loadList();
    }
    document.getElementById('btnClearFilters')?.addEventListener('click', clearArchiveFilters);
    document.getElementById('btnRestoreSelected').addEventListener('click', () => {
        const ids = selectedIds();
        if (ids.length) confirmRestore(ids);
    });
    document.getElementById('btnPermDeleteSelected').addEventListener('click', () => {
        const ids = selectedIds();
        if (ids.length) confirmPermDelete(ids);
    });

    LKUI.onRefresh(() => Promise.all([loadStats(), loadList()]));
    loadStats();
    loadList();
});
