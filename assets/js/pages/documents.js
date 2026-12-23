document.addEventListener("DOMContentLoaded", () => {
    renderLayout("documents", "Documents", "Manage all tenant documents in one place");

    // ============================================
    // PERMISSION CHECKS
    // ============================================
    const canDeleteDocs = Permissions.canDelete('documents');
    const canViewDocs = Permissions.canView('documents');
    const canAddDocs = Permissions.canAdd('documents');

    // label = ONE document ("Visa"); plural = several ("Visas"). Use typeLabel(key, count) so
    // "1 Visa" / "2 Visas" are always right.
    const DOC_TYPES = {
        passport_photo: { label: "Passport Size Photo", plural: "Passport Size Photos", icon: "bi-person", color: "#3E7CB1" },
        signature: { label: "Signature", plural: "Signatures", icon: "bi-pen", color: "#7C5CFC" },
        tenant_aadhaar_front: { label: "Tenant Aadhaar (Front)", plural: "Tenant Aadhaar (Front)", icon: "bi-card-text", color: "#4F8F2E" },
        tenant_aadhaar_back: { label: "Tenant Aadhaar (Back)", plural: "Tenant Aadhaar (Back)", icon: "bi-card-text", color: "#5A9A33" },
        parent_aadhaar_front: { label: "Parent Aadhaar (Front)", plural: "Parent Aadhaar (Front)", icon: "bi-card-text", color: "#6FA030" },
        parent_aadhaar_back: { label: "Parent Aadhaar (Back)", plural: "Parent Aadhaar (Back)", icon: "bi-card-text", color: "#7BAA3C" },
        // Older single-sided uploads (made before front/back existed) – tile is shown only when some exist
        tenant_aadhaar: { label: "Tenant Aadhaar", plural: "Tenant Aadhaar", icon: "bi-card-text", color: "#4F8F2E", legacy: true },
        parent_aadhaar: { label: "Parent Aadhaar", plural: "Parent Aadhaar", icon: "bi-card-text", color: "#6FA030", legacy: true },
        passport: { label: "Passport", plural: "Passports", icon: "bi-passport", color: "#E2A238" },
        visa: { label: "Visa", plural: "Visas", icon: "bi-stamp", color: "#D9483F" },
        arrival_stamp: { label: "Arrival Stamp", plural: "Arrival Stamps", icon: "bi-stamp", color: "#4B7B8A" },
        c_form: { label: "C-Form", plural: "C-Forms", icon: "bi-file-earmark-text", color: "#92C24A" },
        efrro: { label: "E-FRRO", plural: "E-FRROs", icon: "bi-file-earmark-check", color: "#7C8A76" },
        agreement: { label: "Agreement", plural: "Agreements", icon: "bi-file-earmark-text", color: "#6B4E71" },
        university_id: { label: "University ID", plural: "University IDs", icon: "bi-mortarboard", color: "#8B6FA3" },
        // Vehicle
        vehicle_photo: { label: "Vehicle Photo", plural: "Vehicle Photos", icon: "bi-car-front", color: "#0D9488" },
        vehicle_rc: { label: "RC Photo", plural: "RC Photos", icon: "bi-card-heading", color: "#0891B2" },
        driver_license: { label: "Driver License", plural: "Driver Licenses", icon: "bi-person-vcard", color: "#2563EB" }
    };
    const typeLabel = (key, n = 1) => {
        if (key === "vehicle_all") return Number(n) === 1 ? "Vehicle document" : "Vehicle documents";
        const t = DOC_TYPES[key];
        if (!t) return key || "Document";
        return Number(n) === 1 ? t.label : t.plural;
    };

    const VEHICLE_DOC_KEYS = ["vehicle_photo", "vehicle_rc", "driver_license"];

    let currentFilter = "all";
    let currentPgFilter = "all";
    // active | inactive | archived | checked_out | all
    let currentStatusFilter = "active";
    let currentVehicleFilter = "all"; // all | vehicle | non_vehicle
    let currentReview = new URLSearchParams(location.search).get("review") || "all"; // all | pending | approved | rejected
    const canReview = Permissions.canEdit('documents');
    const REVIEW = {
        pending: { label: "Needs review", cls: "chip-amber", icon: "bi-hourglass-split" },
        approved: { label: "Approved", cls: "chip-green", icon: "bi-check-circle" },
        rejected: { label: "Rejected", cls: "chip-red", icon: "bi-x-circle" }
    };
    const isNew = (d) => d.review_status === "pending" && !d.admin_seen_at;
    let selectedDocs = new Set();
    let allDocs = [];
    let docSearchPrep = null;
    let pgList = [];
    let statusStats = { active: 0, inactive: 0, archived: 0, checked_out: 0, all: 0 };
    
    // Store documents by ID for quick lookup
    let docsById = {};

    // ============================================
    // FETCH DOCUMENTS
    // ============================================
    async function loadDocuments() {
        PAGE_LOADER.grid(document.getElementById("documentsGrid"), "Loading documents...");
        PAGE_LOADER.hideEmpty("documentsEmpty");
        PAGE_LOADER.element(document.getElementById("docStats"), "Loading stats...");
        try {
            const params = { tenant_status: currentStatusFilter };
            if (currentPgFilter !== "all") params.pg_id = currentPgFilter;

            // Load status counts in parallel (for filter chips)
            const [res, activeRes, inactiveRes, archivedRes, checkedRes, allRes] = await Promise.all([
                API.documents.admin.getAll(params),
                API.documents.admin.getAll({ tenant_status: 'active', ...(currentPgFilter !== 'all' ? { pg_id: currentPgFilter } : {}) }),
                API.documents.admin.getAll({ tenant_status: 'inactive', ...(currentPgFilter !== 'all' ? { pg_id: currentPgFilter } : {}) }),
                API.documents.admin.getAll({ tenant_status: 'archived', ...(currentPgFilter !== 'all' ? { pg_id: currentPgFilter } : {}) }),
                API.documents.admin.getAll({ tenant_status: 'checked_out', ...(currentPgFilter !== 'all' ? { pg_id: currentPgFilter } : {}) }),
                API.documents.admin.getAll({ tenant_status: 'all', ...(currentPgFilter !== 'all' ? { pg_id: currentPgFilter } : {}) })
            ]);

            statusStats = {
                active: (activeRes.success && activeRes.data) ? activeRes.data.length : 0,
                inactive: (inactiveRes.success && inactiveRes.data) ? inactiveRes.data.length : 0,
                archived: (archivedRes.success && archivedRes.data) ? archivedRes.data.length : 0,
                checked_out: (checkedRes.success && checkedRes.data) ? checkedRes.data.length : 0,
                all: (allRes.success && allRes.data) ? allRes.data.length : 0
            };
            renderStatusFilter();

            if (res.success) {
                allDocs = res.data || [];
                docsById = {};
                allDocs.forEach(d => {
                    docsById[d.id] = d;
                });
                renderGrid();
                watchScans();
            } else {
                showToast(res.message || "Failed to load documents", "danger");
            }
        } catch (error) {
            const grid = document.getElementById("documentsGrid");
            if (grid) grid.innerHTML = `<div class="col-12 text-center py-5 text-danger">Failed to load documents. Please try again.</div>`;
            showToast("Error loading documents: " + error.message, "danger");
        }
    }

    function renderStatusFilter() {
        const el = document.getElementById('tenantStatusFilter');
        if (!el) return;
        const opts = [
            { key: 'active', label: 'Active tenants', count: statusStats.active },
            { key: 'all', label: 'All (active + inactive)', count: statusStats.all },
            { key: 'inactive', label: 'Inactive', count: statusStats.inactive },
            { key: 'archived', label: 'Archived', count: statusStats.archived },
            { key: 'checked_out', label: 'Checked out', count: statusStats.checked_out }
        ];
        el.innerHTML = opts.map(o => `
            <button type="button" class="btn btn-sm ${currentStatusFilter === o.key ? 'btn-brand' : 'btn-outline-brand'} me-1 mb-1"
                    data-status="${o.key}">
              ${lkEsc(o.label)} <span class="badge bg-light text-dark ms-1">${o.count}</span>
            </button>
        `).join('');
        el.querySelectorAll('button[data-status]').forEach(btn => {
            btn.addEventListener('click', () => {
                currentStatusFilter = btn.dataset.status;
                selectedDocs.clear();
                updateBulkActions();
                loadDocuments();
            });
        });
    }

    function renderReviewFilter() {
        const el = document.getElementById("reviewFilter");
        if (!el) return;
        const c = { all: allDocs.length, pending: 0, approved: 0, rejected: 0, fresh: 0 };
        allDocs.forEach(d => { c[d.review_status || "approved"]++; if (isNew(d)) c.fresh++; });
        const opts = [
            { key: "all", label: "All", icon: "bi-collection" },
            { key: "pending", label: "Needs review", icon: "bi-hourglass-split" },
            { key: "approved", label: "Approved", icon: "bi-check-circle" }
        ];
        c.dates = allDocs.filter(needsDates).length;
        if (c.dates || currentReview === "dates") opts.push({ key: "dates", label: "e-FRRO dates needed", icon: "bi-calendar-x" });
        el.innerHTML = opts.map(o => `<button type="button" class="pg-pill ${currentReview === o.key ? "active" : ""}" data-review="${o.key}"><i class="bi ${o.icon}"></i> ${o.label} <b>${c[o.key]}</b>${o.key === "pending" && c.fresh ? ` <span class="chip chip-red" style="padding:0 .4rem">${c.fresh} new</span>` : ""}</button>`).join("");
        el.querySelectorAll("[data-review]").forEach(b => b.addEventListener("click", () => { currentReview = b.dataset.review; selectedDocs.clear(); updateBulkActions(); renderGrid(); }));
    }

    function getFilteredDocs() {
        let docs = allDocs.filter(d => d.review_status !== "rejected");
        if (currentReview === "dates") docs = docs.filter(needsDates);
        else if (currentReview !== "all") docs = docs.filter(d => (d.review_status || "approved") === currentReview);
        if (currentFilter === "all") {
            // keep all types
        } else if (currentFilter === "vehicle_all") {
            docs = docs.filter(d => VEHICLE_DOC_KEYS.includes(d.document_type));
        } else {
            docs = docs.filter(d => (d.document_type || "other") === currentFilter);
        }
        if (currentVehicleFilter === "vehicle") {
            docs = docs.filter(d => d.has_vehicle == 1 || d.has_vehicle === true || VEHICLE_DOC_KEYS.includes(d.document_type));
        } else if (currentVehicleFilter === "non_vehicle") {
            docs = docs.filter(d => !VEHICLE_DOC_KEYS.includes(d.document_type));
        }
        if (docSearchPrep) {
            docs = docs.filter(d => LKSearch.matches(docSearchPrep, [d.tenant_name, d.tenant_email, d.tenant_phone,
                d.room_number, d.pg_name, String(d.document_type || '').replace(/_/g, ' '), d.review_status]));
        }
        return docs;
    }

    // ============================================
    // LOAD PG LIST
    // ============================================
    async function loadPGs() {
        try {
            const res = await API.pgs.getAll();
            if (res.success) {
                pgList = res.data || [];
                populatePgFilter();
            }
        } catch (error) {
            console.error("Error loading PGs:", error);
        }
    }

    function populatePgFilter() {
        const select = document.getElementById("pgFilter");
        if (!select) return;
        let options = '<option value="all">All PGs</option>';
        pgList.forEach(pg => {
            const selected = currentPgFilter === String(pg.id) ? "selected" : "";
            options += `<option value="${pg.id}" ${selected}>${lkEsc(pg.name)}</option>`;
        });
        select.innerHTML = options;
    }

    // ============================================
    // RENDER STATS
    // ============================================
    function renderStats() {
        const counts = {};
        allDocs.forEach(d => {
            const type = d.document_type || 'other';
            counts[type] = (counts[type] || 0) + 1;
        });

        // Always show All + Vehicle group + every known document type
        const vehicleCount = VEHICLE_DOC_KEYS.reduce((n, k) => n + (counts[k] || 0), 0);
        const stats = [
            { key: "all", label: "All Documents", icon: "bi-files", color: "#0B0F0A", count: allDocs.length },
            { key: "vehicle_all", label: "Vehicle Docs", icon: "bi-car-front", color: "#0D9488", count: vehicleCount }
        ];

        Object.keys(DOC_TYPES).forEach(key => {
            if (DOC_TYPES[key].legacy && !(counts[key] > 0)) return; // hide old single-sided Aadhaar tiles when empty
            stats.push({
                key: key,
                label: typeLabel(key, counts[key] || 0),
                icon: DOC_TYPES[key].icon,
                color: DOC_TYPES[key].color,
                count: counts[key] || 0
            });
        });

        document.getElementById("docStats").innerHTML = stats.map(s => `
            <div class="col-6 col-md-4 col-lg-2">
                <div class="doc-stat-card ${currentFilter === s.key ? 'active' : ''}" onclick="filterByDocType('${s.key}')">
                    <div class="doc-stat-icon" style="background:${s.color}22;color:${s.color};">
                        <i class="bi ${s.icon}"></i>
                    </div>
                    <div>
                        <div class="doc-stat-value">${s.count}</div>
                        <div class="doc-stat-label">${lkEsc(s.label)}</div>
                    </div>
                </div>
            </div>
        `).join("");
    }

    window.filterByDocType = function(type) {
        currentFilter = type;
        selectedDocs.clear();
        const sel = document.getElementById("selectAllDocs");
        if (sel) sel.checked = false;
        renderGrid();
    };

    function filterByPg(pgId) {
        currentPgFilter = pgId;
        selectedDocs.clear();
        document.getElementById("selectAllDocs").checked = false;
        loadDocuments();
    }

    // ============================================
    // RENDER GRID
    // ============================================
    // Agreements are multi-page PDFs; everything else can be cropped by admins who may edit documents.
    const canCrop = (d) => canReview && d.document_type !== "agreement";
    window.cropDocument = function(id) {
        const d = docsById[id];
        if (!d || !canCrop(d)) return;
        LKDocCrop.open(d.id, `${DOC_TYPES[d.document_type]?.label || d.document_type} - ${d.tenant_name || "Tenant"}`, () => loadDocuments());
    };

    function renderGrid() {
        const grid = document.getElementById("documentsGrid");
        const empty = document.getElementById("documentsEmpty");
        const totalCount = document.getElementById("totalDocsCount");
        const filtered = getFilteredDocs();

        renderStats();
        renderReviewFilter();

        if (filtered.length === 0) {
            grid.innerHTML = '';
            empty.classList.remove("d-none");
            if (totalCount) totalCount.textContent = currentFilter === "all"
                ? "0 documents"
                : `0 ${typeLabel(currentFilter, 0)}`;
            return;
        }
        empty.classList.add("d-none");
        if (totalCount) {
            totalCount.textContent = currentFilter === "all"
                ? `${filtered.length} document${filtered.length === 1 ? "" : "s"}`
                : `${filtered.length} ${typeLabel(currentFilter, filtered.length)}`;
        }

        grid.innerHTML = filtered.map(d => {
            const docLabel = DOC_TYPES[d.document_type]?.label || d.document_type || 'Document';
            const isSelected = selectedDocs.has(d.id);
            const url = (d.document_url || '').toLowerCase();
            const isPdf = url.includes('.pdf') || url.includes('/raw/') || (d.mime_type && String(d.mime_type).toLowerCase().includes('pdf')) ||
                (d.document_type === 'agreement' && !url.match(/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i));
            const thumbHtml = isPdf
                ? `<div style="height:160px;display:flex;align-items:center;justify-content:center;background:#1a1a1a;cursor:pointer;" onclick="previewDocument('${d.id}')"><i class="bi bi-file-earmark-pdf" style="font-size:3rem;color:#e74c3c;"></i></div>`
                : `<img src="${d.document_url || 'https://placehold.co/300x160/E1E8D8/7C8A76?text=' + encodeURIComponent(docLabel)}" alt="${docLabel}" style="height:160px;cursor:pointer;object-fit:cover;width:100%;" onclick="previewDocument('${d.id}')" onerror="this.onerror=null;this.src='https://placehold.co/300x160/E1E8D8/7C8A76?text='+encodeURIComponent('${docLabel.replace(/'/g, "\\'")}');">`;
            return `
            <div class="col-md-4 col-lg-3 doc-card-wrapper ${isSelected ? 'selected' : ''}" data-id="${d.id}">
                <input type="checkbox" class="doc-checkbox" ${isSelected ? 'checked' : ''} onchange="toggleDocSelection('${d.id}')">
                <div class="doc-thumb">
                    ${thumbHtml}
                    <div class="doc-actions">
                        <button class="btn-icon" style="background:var(--surface);" title="Preview" onclick="event.stopPropagation(); previewDocument('${d.id}')"><i class="bi bi-eye"></i></button>
                        <button class="btn-icon" style="background:var(--surface);" title="Download" onclick="event.stopPropagation(); downloadDocument('${d.id}')"><i class="bi bi-download"></i></button>
                        ${canCrop(d) ? `<button class="btn-icon" style="background:var(--surface);" title="Crop" aria-label="Crop" onclick="event.stopPropagation(); cropDocument(${d.id})"><i class="bi bi-crop"></i></button>` : ''}
                        ${canDeleteDocs ? `<button class="btn-icon" style="background:var(--surface);color:var(--danger);" title="Delete" onclick="event.stopPropagation(); deleteDocument('${d.id}')"><i class="bi bi-trash3"></i></button>` : ''}
                    </div>
                    <div class="doc-label">
                        <div class="fw-bold">${docLabel}${VEHICLE_DOC_KEYS.includes(d.document_type) ? ' <span class="badge bg-teal-subtle text-teal" style="font-size:.65rem;background:#0d948833;color:#5eead4;">Vehicle</span>' : ''}</div>
                        <div class="small text-muted-soft">${lkEsc(d.tenant_name || '—')} · Room ${lkEsc(d.room_number || '—')}${d.vehicle_number ? ' · <i class="bi bi-car-front"></i> ' + d.vehicle_number : ''}</div>
                        <div class="small text-muted-soft"><i class="bi bi-building me-1"></i>${lkEsc(d.pg_name || '—')}</div>
                        <div class="mt-1 d-flex flex-wrap gap-1 align-items-center">
                            ${isNew(d) ? '<span class="chip chip-red">NEW</span>' : ''}
                            <span class="chip ${(REVIEW[d.review_status] || REVIEW.approved).cls}"><i class="bi ${(REVIEW[d.review_status] || REVIEW.approved).icon}"></i> ${(REVIEW[d.review_status] || REVIEW.approved).label}</span>
                            ${d.crop_source ? `<span class="chip chip-gray" title="The original upload is kept"><i class="bi bi-crop"></i> ${d.crop_source === 'auto' ? 'Auto-cropped' : 'Cropped'}</span>` : ''}
                        </div>
                        <div class="small text-muted-soft mt-1" title="${lkEsc(LKUI.fmtDateTime(d.created_at))}"><i class="bi bi-cloud-upload me-1"></i>Uploaded ${lkEsc(LKUI.timeAgo(d.created_at))}${d.uploaded_by_type === 'admin' ? ' by admin' : ''}</div>
                        ${efrroLine(d)}
                        ${d.review_status === 'rejected' && d.review_note ? `<div class="small text-danger mt-1"><i class="bi bi-chat-left-text me-1"></i>${lkEsc(d.review_note)}</div>` : ''}
                        ${canReview && d.review_status === 'pending' ? `<div class="d-flex gap-1 mt-2" onclick="event.stopPropagation()">
                            <button class="btn btn-brand btn-sm flex-grow-1" onclick="reviewDoc('${d.id}','approve')"><i class="bi bi-check2"></i> Approve</button>
                            <button class="btn btn-soft-danger btn-sm flex-grow-1" onclick="reviewDoc('${d.id}','reject')"><i class="bi bi-x-lg"></i> Reject</button></div>` : ''}
                    </div>
                </div>
            </div>`;
        }).join("");

        updateBulkActions();
        renderStats();
    }

    // ============================================
    // SELECTION FUNCTIONS
    // ============================================
    window.toggleDocSelection = function(id) {
        if (selectedDocs.has(id)) selectedDocs.delete(id);
        else selectedDocs.add(id);
        updateBulkActions();
        const card = document.querySelector(`.doc-card-wrapper[data-id="${id}"]`);
        if (card) card.classList.toggle('selected', selectedDocs.has(id));
        const checkbox = card?.querySelector('.doc-checkbox');
        if (checkbox) checkbox.checked = selectedDocs.has(id);
        updateSelectAllState();
    };

    function updateBulkActions() {
        const count = selectedDocs.size;
        const bulkActions = document.getElementById("bulkActions");
        const bulkCount = document.getElementById("bulkCount");
        
        ["bulkApproveBtn", "bulkRejectBtn"].forEach(id => { const b = document.getElementById(id); if (b) b.style.display = canReview && count > 0 ? "" : "none"; });
        const bulkDeleteBtn = document.getElementById("bulkDeleteBtn");
        if (bulkDeleteBtn) {
            bulkDeleteBtn.style.display = canDeleteDocs && count > 0 ? '' : 'none';
        }
        
        if (count > 0) {
            bulkActions.classList.add("show");
            bulkCount.textContent = `${count} selected`;
        } else {
            bulkActions.classList.remove("show");
        }
    }

    function updateSelectAllState() {
        const checkboxes = document.querySelectorAll('.doc-checkbox');
        const checked = document.querySelectorAll('.doc-checkbox:checked');
        const selectAll = document.getElementById("selectAllDocs");
        if (checkboxes.length === 0) {
            selectAll.checked = false;
            selectAll.indeterminate = false;
            return;
        }
        if (checked.length === checkboxes.length) {
            selectAll.checked = true;
            selectAll.indeterminate = false;
        } else if (checked.length > 0) {
            selectAll.checked = false;
            selectAll.indeterminate = true;
        } else {
            selectAll.checked = false;
            selectAll.indeterminate = false;
        }
    }

    document.getElementById("selectAllDocs")?.addEventListener("change", function() {
        const checked = this.checked;
        document.querySelectorAll('.doc-checkbox').forEach(cb => {
            cb.checked = checked;
            const card = cb.closest('.doc-card-wrapper');
            if (card) {
                const id = card.dataset.id;
                if (checked) selectedDocs.add(id);
                else selectedDocs.delete(id);
                card.classList.toggle('selected', checked);
            }
        });
        updateBulkActions();
    });

    document.getElementById("bulkClearBtn")?.addEventListener("click", function() {
        selectedDocs.clear();
        document.getElementById("selectAllDocs").checked = false;
        document.querySelectorAll('.doc-checkbox').forEach(cb => {
            cb.checked = false;
            const card = cb.closest('.doc-card-wrapper');
            if (card) card.classList.remove('selected');
        });
        updateBulkActions();
    });

    // ============================================
    // BULK DOWNLOAD
    // ============================================
    document.getElementById("bulkDownloadBtn")?.addEventListener("click", async function() {
        const count = selectedDocs.size;
        if (count === 0) {
            showToast("No documents selected.", "warning");
            return;
        }
        const btn = this;
        LOADER.show(btn, 'Downloading...');
        try {
            const token = Auth.getTokenFromStorage();
            if (!token) {
                showToast("Please login to download documents.", "warning");
                LOADER.hide(btn);
                return;
            }

            const response = await window.__lkFetch(`${API_CONFIG.baseURL}/documents/admin/download`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                credentials: 'include',
                body: JSON.stringify({ documentIds: Array.from(selectedDocs) })
            });

            if (!response.ok) {
                let msg = "Failed to download documents.";
                try {
                    const errJson = await response.json();
                    msg = errJson.message || msg;
                } catch (e) { /* body wasn't JSON, keep default message */ }
                showToast(msg, "danger");
                LOADER.hide(btn);
                return;
            }

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'documents.zip';
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);

            showToast(`${count} documents downloaded.`, "success");
            selectedDocs.clear();
            document.getElementById("selectAllDocs").checked = false;
            document.querySelectorAll('.doc-checkbox').forEach(cb => {
                cb.checked = false;
                const card = cb.closest('.doc-card-wrapper');
                if (card) card.classList.remove('selected');
            });
            updateBulkActions();
        } catch (error) {
            showToast("Error downloading: " + error.message, "danger");
        }
        LOADER.hide(btn);
    });

    // ============================================
    // BULK DELETE
    // ============================================
    document.getElementById("bulkDeleteBtn")?.addEventListener("click", function() {
        if (!canDeleteDocs) {
            showToast("You don't have permission to delete documents.", "warning");
            return;
        }
        
        const count = selectedDocs.size;
        if (count === 0) {
            showToast("No documents selected.", "warning");
            return;
        }
        document.getElementById("confirmTitle").textContent = `Delete ${count} selected documents?`;
        document.getElementById("confirmBody").textContent = `This will permanently remove ${count} documents. This action cannot be undone.`;
        document.getElementById("confirmActionBtn").onclick = async function() {
            const btn = this;
            LOADER.show(btn, 'Deleting...');
            try {
                let deleted = 0;
                for (const id of selectedDocs) {
                    const res = await API.documents.admin.delete(id);
                    if (res.success) deleted++;
                }
                showToast(`${deleted} documents deleted.`, "success");
                selectedDocs.clear();
                document.getElementById("selectAllDocs").checked = false;
                confirmModal.hide();
                loadDocuments();
            } catch (error) {
                showToast("Error deleting: " + error.message, "danger");
            }
            LOADER.hide(btn);
        };
        confirmModal.show();
    });

    // ============================================
    // PREVIEW DOCUMENT - FIXED
    // ============================================
    const previewModal = new bootstrap.Modal(document.getElementById("docPreviewModal"));
    let currentDocId = null;

    window.previewDocument = function(id) {
        // Try to find the document in the lookup map first
        let doc = docsById[id];
        
        // If not found, try to find it in the allDocs array
        if (!doc) {
            doc = allDocs.find(d => d.id === id);
        }
        
        // If still not found, try to fetch it directly from the API
        if (!doc) {
            // Try to fetch the document directly
            API.documents.admin.getAll({ document_type: currentFilter !== "all" ? currentFilter : undefined })
                .then(res => {
                    if (res.success && res.data) {
                        const found = res.data.find(d => d.id === id);
                        if (found) {
                            // Update our local cache
                            allDocs = res.data;
                            docsById = {};
                            allDocs.forEach(d => {
                                docsById[d.id] = d;
                            });
                            showPreviewModal(found);
                            return;
                        }
                    }
                    showToast("Document not found. Please refresh the page.", "warning");
                })
                .catch(() => {
                    showToast("Document not found. Please refresh the page.", "warning");
                });
            return;
        }
        
        showPreviewModal(doc);
    };

    function showPreviewModal(doc) {
        currentDocId = doc.id;
        const cropBtn = document.getElementById("docCropBtn");
        if (cropBtn) cropBtn.style.display = canCrop(doc) ? "" : "none";
        if (isNew(doc)) { doc.admin_seen_at = new Date().toISOString(); API.documents.admin.markSeen([doc.id]).catch(() => {}); setTimeout(renderGrid, 0); }
        const label = DOC_TYPES[doc.document_type]?.label || doc.document_type || 'Document';
        document.getElementById("docPreviewTitle").textContent = `${label} - ${doc.tenant_name || 'Tenant'}`;
        const url = doc.document_url || '';
        const body = document.getElementById("docPreviewBody");
        const img = document.getElementById("docPreviewImg");
        const lower = (url || '').toLowerCase();
        const isPdf = lower.includes('.pdf') || lower.includes('application/pdf') || lower.includes('/raw/') ||
            (doc.mime_type && String(doc.mime_type).toLowerCase().includes('pdf')) ||
            (doc.document_type === 'agreement' && !lower.match(/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i));
        if (body) {
            body.innerHTML = '<div id="docPreviewViewer"></div>';
            const viewer = body.querySelector('#docPreviewViewer');
            if (isPdf || (!lower.match(/\.(jpg|jpeg|png|gif|webp|bmp)(\?|$)/i) && lower.includes('cloudinary') && !lower.includes('/image/'))) {
                // PDFs (agreements...) are streamed through the API – see lkRenderDocPreview in api.js
                window.lkRenderDocPreview(viewer, doc.id, label);
            } else {
                viewer.innerHTML = `<img id="docPreviewImg" src="${url}" alt="${lkEsc(label)}" class="img-fluid" style="max-height:70vh;object-fit:contain;border-radius:8px;">`;
                const im = viewer.querySelector('img');
                // If the direct image link is blocked, fall back to the API stream.
                im.onerror = function () { this.onerror = null; window.lkRenderDocPreview(viewer, doc.id, label); };
            }
        } else if (img) {
            img.src = url;
            img.style.display = '';
            img.onerror = function() { this.src = 'https://placehold.co/600x400/E1E8D8/7C8A76?text=No+Image'; };
        }
        const st = REVIEW[doc.review_status] || REVIEW.approved;
        const panel = document.createElement("div");
        panel.className = "mt-3 p-3 rounded-3 text-start";
        panel.style.cssText = "background:var(--lk-green-50);border:1px solid var(--border)";
        panel.innerHTML = `<div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div><span class="chip ${st.cls}"><i class="bi ${st.icon}"></i> ${st.label}</span>
              <span class="small text-muted-soft ms-2">Uploaded ${lkEsc(LKUI.timeAgo(doc.created_at))}${doc.reviewed_at ? ` · reviewed ${lkEsc(LKUI.timeAgo(doc.reviewed_at))}${doc.reviewed_by_name ? ' by ' + lkEsc(doc.reviewed_by_name) : ''}` : ''}</span></div>
            ${canReview && doc.review_status === 'pending' ? `<div class="d-flex gap-2"><button class="btn btn-brand btn-sm" id="pvApprove"><i class="bi bi-check2"></i> Approve</button><button class="btn btn-soft-danger btn-sm" id="pvReject"><i class="bi bi-x-lg"></i> Reject</button></div>` : ''}</div>
            ${doc.review_note ? `<div class="small mt-2"><b>Note to tenant:</b> ${lkEsc(doc.review_note)}</div>` : ''}
            ${efrroLine(doc, true)}`;
        if (body) body.appendChild(panel);
        panel.querySelectorAll("[data-efrro]").forEach(btn => btn.addEventListener("click", () => previewModal.hide()));
        const a = panel.querySelector("#pvApprove"), r = panel.querySelector("#pvReject");
        if (a) a.onclick = async () => { await window.reviewDoc(doc.id, "approve"); previewModal.hide(); };
        if (r) r.onclick = async () => { if (await window.reviewDoc(doc.id, "reject")) previewModal.hide(); };
        previewModal.show();
    }

    // ============================================
    // e-FRRO VALIDITY (read automatically on approval; typed by an admin only when that fails)
    // ============================================
    const isApprovedEfrro = (d) => d.document_type === "efrro" && d.review_status === "approved";
    function needsDates(d) { return isApprovedEfrro(d) && d.efrro_scan_status === "needs_review"; }
    const dayLabel = (s) => s ? new Date(`${s}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";

    function efrroLine(d, detailed = false) {
        if (!isApprovedEfrro(d)) return "";
        const button = (action, icon, text) => canReview ? `<button type="button" class="btn btn-outline-brand btn-sm" data-efrro="${action}" data-id="${d.id}"><i class="bi ${icon} me-1"></i>${text}</button>` : "";
        let chip = "", note = "", actions = "";
        const s = d.efrro_scan_status;
        if (s === "processing") {
            chip = '<span class="chip chip-amber"><span class="spinner-border spinner-border-sm me-1" style="width:.7rem;height:.7rem;border-width:.12em"></span>Reading dates…</span>';
        } else if (s === "applied" || s === "manual") {
            const t = new Date();
            const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
            const expired = d.efrro_detected_till < today;
            chip = `<span class="chip ${expired ? "chip-red" : "chip-green"}"><i class="bi bi-calendar-check"></i> ${expired ? "Expired" : "Valid till"} ${dayLabel(d.efrro_detected_till)}</span>`;
            note = `${dayLabel(d.efrro_detected_from)} → ${dayLabel(d.efrro_detected_till)} · ${s === "applied" ? "read automatically" : "entered by admin"}`;
            if (detailed) actions = button("enter", "bi-pencil", "Correct dates");
        } else if (s === "needs_review") {
            chip = '<span class="chip chip-amber"><i class="bi bi-calendar-x"></i> Dates needed</span>';
            note = d.efrro_scan_note || "The dates could not be read.";
            actions = button("enter", "bi-pencil-square", "Enter dates") + (detailed ? button("rescan", "bi-arrow-repeat", "Try reading again") : "");
        } else {
            actions = button("rescan", "bi-magic", "Read dates") + (detailed ? button("enter", "bi-pencil", "Enter dates") : "");
        }
        return `<div class="${detailed ? "mt-2" : "mt-1"}" onclick="event.stopPropagation()">
            ${chip}
            ${note && (detailed || s === "needs_review") ? `<div class="small text-muted-soft mt-1">${lkEsc(note)}</div>` : ""}
            ${actions ? `<div class="d-flex flex-wrap gap-1 mt-1">${actions}</div>` : ""}</div>`;
    }

    function applyScan(id, scan) {
        const d = docsById[id];
        if (!d || !scan) return;
        d.efrro_scan_status = scan.status;
        if (scan.from !== undefined) d.efrro_detected_from = scan.from;
        if (scan.till !== undefined) d.efrro_detected_till = scan.till;
        if (scan.note !== undefined) d.efrro_scan_note = scan.note;
    }

    // While a document is still being read in the background, refresh just those fields.
    let scanTimer = null;
    function watchScans(tries = 60) {
        clearTimeout(scanTimer);
        if (tries <= 0 || !allDocs.some(d => d.efrro_scan_status === "processing")) return;
        scanTimer = setTimeout(async () => {
            try {
                const params = { tenant_status: currentStatusFilter };
                if (currentPgFilter !== "all") params.pg_id = currentPgFilter;
                const res = await API.documents.admin.getAll(params);
                let changed = false;
                (res.data || []).forEach(n => {
                    const d = docsById[n.id];
                    if (!d || d.efrro_scan_status === n.efrro_scan_status) return;
                    Object.assign(d, { efrro_scan_status: n.efrro_scan_status, efrro_detected_from: n.efrro_detected_from, efrro_detected_till: n.efrro_detected_till, efrro_scan_note: n.efrro_scan_note });
                    changed = true;
                });
                if (changed) renderGrid();
            } catch (_) { /* try again on the next tick */ }
            watchScans(tries - 1);
        }, 5000);
    }

    let efrroModalEl = null;
    function openEfrroDates(id) {
        const d = docsById[id];
        if (!d) return;
        if (!efrroModalEl) {
            efrroModalEl = document.createElement("div");
            efrroModalEl.className = "modal fade";
            efrroModalEl.tabIndex = -1;
            efrroModalEl.innerHTML = `<div class="modal-dialog modal-dialog-centered"><form class="modal-content" novalidate>
                <div class="modal-header"><h5 class="modal-title">e-FRRO validity</h5><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div>
                <div class="modal-body">
                    <div class="fw-semibold" id="efrroWho"></div>
                    <div class="small text-muted-soft mb-3" id="efrroWhy"></div>
                    <div class="row g-2">
                        <div class="col-6"><label class="form-label small" for="efrroFrom">Valid from</label><input type="date" class="form-control" id="efrroFrom" required></div>
                        <div class="col-6"><label class="form-label small" for="efrroTill">Valid till</label><input type="date" class="form-control" id="efrroTill" required></div>
                    </div>
                    <button type="button" class="btn btn-link btn-sm px-0 mt-2" id="efrroOpenDoc"><i class="bi bi-box-arrow-up-right me-1"></i>Open the document</button>
                </div>
                <div class="modal-footer"><button type="button" class="btn btn-outline-brand" data-bs-dismiss="modal">Cancel</button><button type="submit" class="btn btn-brand">Save dates</button></div>
            </form></div>`;
            document.body.appendChild(efrroModalEl);
            efrroModalEl.querySelector("#efrroOpenDoc").addEventListener("click", () => window.openAuthorizedUrl(`/documents/admin/${encodeURIComponent(efrroModalEl.dataset.id)}/view`));
            efrroModalEl.querySelector("form").addEventListener("submit", async (e) => {
                e.preventDefault();
                const docId = efrroModalEl.dataset.id;
                const from = efrroModalEl.querySelector("#efrroFrom").value;
                const till = efrroModalEl.querySelector("#efrroTill").value;
                if (!from || !till) { showToast("Enter both dates.", "warning"); return; }
                if (till <= from) { showToast("The TILL date must be after the FROM date.", "warning"); return; }
                const btn = e.submitter || efrroModalEl.querySelector('[type="submit"]');
                LOADER.show(btn, "Saving...");
                try {
                    const res = await API.documents.admin.setEfrroDates(docId, from, till);
                    applyScan(docId, res.data);
                    showToast(res.message, "success");
                    bootstrap.Modal.getOrCreateInstance(efrroModalEl).hide();
                    renderGrid();
                } catch (err) { showToast(err.message || "Could not save the dates.", "danger"); }
                LOADER.hide(btn);
            });
        }
        efrroModalEl.dataset.id = id;
        efrroModalEl.querySelector("#efrroWho").textContent = d.tenant_name || "Tenant";
        efrroModalEl.querySelector("#efrroWhy").textContent = d.efrro_scan_status === "needs_review"
            ? `${d.efrro_scan_note || "The dates could not be read."} Check the document and enter them.`
            : "Enter the dates exactly as printed on the document.";
        efrroModalEl.querySelector("#efrroFrom").value = d.efrro_detected_from || "";
        efrroModalEl.querySelector("#efrroTill").value = d.efrro_detected_till || "";
        bootstrap.Modal.getOrCreateInstance(efrroModalEl).show();
    }

    async function rescanEfrro(id, btn) {
        LOADER.show(btn, "Reading...");
        try {
            const res = await API.documents.admin.rescanEfrro(id);
            applyScan(id, res.data);
            showToast(res.message, res.data.status === "needs_review" ? "warning" : "success");
            renderGrid();
            watchScans();
            if (res.data.status === "needs_review") setTimeout(() => openEfrroDates(id), 350);
        } catch (e) {
            LOADER.hide(btn);
            showToast(e.message || "Could not read the document.", "danger");
        }
    }

    document.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-efrro]");
        if (!btn) return;
        e.preventDefault();
        if (btn.dataset.efrro === "rescan") rescanEfrro(btn.dataset.id, btn);
        else setTimeout(() => openEfrroDates(btn.dataset.id), 350); // lets an open preview close first
    }, true);

    // ============================================
    // REVIEW (approve / reject)
    // ============================================
    async function askReason(count) {
        const note = await LKUI.prompt({ title: count > 1 ? `Reject ${count} documents` : "Reject this document", body: "Tell the tenant what is wrong so they can upload a correct one. They will get this as a notification.", placeholder: "e.g. The photo is blurry. Please upload a clear one.", confirmText: "Reject", required: true });
        return note && note.trim() ? note.trim() : null;
    }
    window.reviewDoc = async function (id, action) {
        let note = null;
        if (action === "reject") { note = await askReason(1); if (!note) return false; }
        const d0 = docsById[id];
        if (action === "approve" && d0 && d0.document_type === "efrro") showToast("Approving and reading the e-FRRO dates…", "info");
        try {
            const res = await API.documents.admin.review(id, action, note);
            if (res.data && res.data.removed) { allDocs = allDocs.filter(x => String(x.id) !== String(id)); delete docsById[id]; selectedDocs.delete(Number(id)); selectedDocs.delete(String(id)); }
            const d = docsById[id];
            if (d) { d.review_status = res.data.review_status; d.review_note = res.data.review_note; d.reviewed_at = new Date().toISOString(); d.admin_seen_at = d.admin_seen_at || d.reviewed_at; }
            const scan = res.data && res.data.efrro;
            applyScan(id, scan);
            showToast(res.message, scan && scan.status === "needs_review" ? "warning" : "success");
            renderGrid();
            if (scan && scan.status === "processing") watchScans();
            if (scan && scan.status === "needs_review") setTimeout(() => openEfrroDates(id), 450);
            return true;
        } catch (e) { showToast(e.message || "Could not update the document", "danger"); return false; }
    };
    async function bulkReview(action) {
        const ids = [...selectedDocs].map(Number);
        if (!ids.length) return;
        let note = null;
        if (action === "reject") { note = await askReason(ids.length); if (!note) return; }
        else if (!await LKUI.confirm({ title: `Approve ${ids.length} document${ids.length === 1 ? "" : "s"}?`, body: "The tenants will be notified.", tone: "ok", confirmText: "Approve" })) return;
        try {
            const res = await API.documents.admin.reviewBulk(ids, action, note);
            showToast(res.message, res.success ? "success" : "warning");
            selectedDocs.clear(); loadDocuments();
        } catch (e) { showToast(e.message || "Bulk review failed", "danger"); }
    }
    document.getElementById("bulkApproveBtn")?.addEventListener("click", () => bulkReview("approve"));
    document.getElementById("bulkRejectBtn")?.addEventListener("click", () => bulkReview("reject"));

    // ============================================
    // DOWNLOAD DOCUMENT - FIXED
    // ============================================
    window.downloadDocument = function(id) {
        const token = Auth.getTokenFromStorage();
        if (!token) {
            showToast("Please login to download documents.", "warning");
            return;
        }
        window.openAuthorizedUrl(`/documents/admin/${encodeURIComponent(id)}/download`);
        showToast("Document download started.", "info");
    };

    // ============================================
    // DELETE DOCUMENT - FIXED
    // ============================================
    const confirmModal = new bootstrap.Modal(document.getElementById("confirmModal"));

    window.deleteDocument = function(id) {
        if (!canDeleteDocs) {
            showToast("You don't have permission to delete documents.", "warning");
            return;
        }
        
        // Try to find the document in the lookup map first
        let doc = docsById[id];
        
        // If not found, try to find it in the allDocs array
        if (!doc) {
            doc = allDocs.find(d => d.id === id);
        }
        
        if (!doc) {
            showToast("Document not found. Please refresh the page.", "warning");
            return;
        }
        
        const label = DOC_TYPES[doc.document_type]?.label || doc.document_type || 'Document';
        document.getElementById("confirmTitle").textContent = `Delete ${label}?`;
        document.getElementById("confirmBody").textContent = `This will permanently remove ${label} for ${doc.tenant_name || 'tenant'}.`;
        document.getElementById("confirmActionBtn").onclick = async function() {
            const btn = this;
            LOADER.show(btn, 'Deleting...');
            try {
                const res = await API.documents.admin.delete(id);
                if (res.success) {
                    showToast(`${label} deleted.`, "success");
                    confirmModal.hide();
                    selectedDocs.delete(id);
                    loadDocuments();
                } else {
                    showToast(res.message || "Failed to delete document.", "danger");
                }
            } catch (error) {
                showToast("Error deleting: " + error.message, "danger");
            }
            LOADER.hide(btn);
        };
        confirmModal.show();
    };

    // ============================================
    // PREVIEW MODAL BUTTONS - FIXED
    // ============================================
    document.getElementById("docDownloadBtn")?.addEventListener("click", function() {
        if (currentDocId) {
            downloadDocument(currentDocId);
        } else {
            showToast("No document selected.", "warning");
        }
    });

    document.getElementById("docCropBtn")?.addEventListener("click", function() {
        if (!currentDocId) return;
        const id = currentDocId;
        previewModal.hide();
        cropDocument(id);
    });

    document.getElementById("docDeleteBtn")?.addEventListener("click", function() {
        if (currentDocId) {
            deleteDocument(currentDocId);
        } else {
            showToast("No document selected.", "warning");
        }
    });

    // ============================================
    // SEARCH
    // ============================================
    LKSearch.bind(document.getElementById("docSearch"), (_raw, prep) => {
        docSearchPrep = prep;
        selectedDocs.clear();
        try { updateBulkActions(); } catch (_) {}
        renderGrid();
    });

    // ============================================
    // PG FILTER
    // ============================================
    document.getElementById("pgFilter")?.addEventListener("change", function() {
        filterByPg(this.value);
    });

    // ============================================
    // INIT
    // ============================================
    LKUI.onRefresh(() => loadDocuments());
    loadPGs();
    loadDocuments();
});