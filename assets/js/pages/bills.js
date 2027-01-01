// Livinkey Admin - Bills Management
// Full backend integration for bills management

document.addEventListener("DOMContentLoaded", () => {
    // ============================================================
    // FIX: Change page title/sub based on hash
    // ============================================================
    let pageTitle = "Bills";
    let pageSub = "Track rent status and manage collections across all tenants";
    
    if (window.location.hash === '#proofs') {
        pageTitle = "Payment Proofs";
        pageSub = "Verify and manage tenant payment submissions";
    }
    
    renderLayout("bills", pageTitle, pageSub);

    // Support sidebar submenu deep-links (?tab=unpaid|unfinished|paid|...)
    const _billTabQs = new URLSearchParams(window.location.search).get('tab');
    let activeTab = (_billTabQs && ['unpaid','unfinished','partially_paid','paid','delayed','overdue'].includes(_billTabQs))
        ? (_billTabQs === 'partially_paid' ? 'unfinished' : _billTabQs)
        : "unpaid";
    let activeSubTab = "bills"; // "bills" or "proofs"
    let billStats = {};
    let billData = [];
    let unpaidTenants = [];
    let currentBillId = null;
    let proofData = [];
    let selectedProofId = null;
    let proofNeedsDates = true;
    let currentProofFilter = "all";
    let allPgs = [];
    let selectedBillPgId = "all";
    let selectedProofPgId = "all";
    // Bills filters that run in the browser. They all work TOGETHER (search + room + month + tab).
    let billRoomSel = "all";
    let billMonthSel = "all";
    let billSearchPrep = null;
    // Payment-proof filters (same idea)
    let proofRoomSel = "all";
    let proofSearchPrep = null;

    const canAddBills = Permissions.canAdd('bills');
    const canEditBills = Permissions.canEdit('bills');
    const canDeleteBills = Permissions.canDelete('bills');
    const canViewBills = Permissions.canView('bills');

    // ============================================
    // FETCH DATA
    // ============================================
    async function loadPgs() {
        try {
            const res = await API.pgs.getAll();
            if (res.success) {
                allPgs = res.data || [];
                populateBillPgFilter();
                populateProofPgFilter();
            }
        } catch (error) {
            console.error("Error loading PGs:", error);
        }
    }

    function populateBillPgFilter() {
        const select = document.getElementById("billPgFilter");
        if (!select) return;
        const current = select.value || "all";
        select.innerHTML = `<option value="all">All PGs</option>` +
            allPgs.map(p => `<option value="${p.id}">${lkEsc(p.name)}</option>`).join("");
        select.value = current;
    }

    function roomKey(b) { return String(b.room_id || b.room_number); }

    function monthLabel(ym, long) {
        const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
        if (!m) return String(ym || "");
        return new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleString("en-IN", { month: long ? "long" : "short", year: "numeric" });
    }

    function populateBillRoomFilter() {
        const select = document.getElementById("billRoomFilter");
        if (!select) return;
        const rooms = [...new Map(billData.filter(b => b.room_number).map(b => [roomKey(b), b])).values()]
            .sort((a, b) => String(a.pg_name || "").localeCompare(String(b.pg_name || "")) ||
                String(a.room_number).localeCompare(String(b.room_number), undefined, { numeric: true }));
        // Keep the choice only if that room is still in the list (e.g. after changing the PG).
        if (billRoomSel !== "all" && !rooms.some(r => roomKey(r) === billRoomSel)) billRoomSel = "all";
        select.innerHTML = `<option value="all">All Rooms</option>` +
            rooms.map(r => `<option value="${lkEsc(roomKey(r))}">${lkEsc(r.pg_name || 'PG')} — Room ${lkEsc(r.room_number)}</option>`).join("");
        select.value = billRoomSel;
    }

    function populateBillMonthFilter() {
        const select = document.getElementById("billMonthFilter");
        if (!select) return;
        const months = [...new Set(billData.map(b => b.billing_month).filter(Boolean))].sort().reverse();
        if (billMonthSel !== "all" && !months.includes(billMonthSel)) billMonthSel = "all";
        select.innerHTML = `<option value="all">All Months</option>` +
            months.map(m => `<option value="${lkEsc(m)}">${lkEsc(monthLabel(m))}</option>`).join("");
        select.value = billMonthSel;
    }

    // What the search box looks at for one bill
    function billSearchValues(b) {
        return [b.tenant_name, b.tenant_email, b.tenant_phone, b.pg_name, b.room_number,
                b.billing_month, monthLabel(b.billing_month), monthLabel(b.billing_month, true),
                String(b.status || "").replace(/_/g, " "), b.total_amount, b.fine_amount, b.due_amount, b.paid_amount];
    }

    const BILL_TABS = [
        { key: "unpaid", label: "Unpaid", status: "unpaid" },
        { key: "unfinished", label: "Partially Paid", status: "partially_paid" },
        { key: "paid", label: "Paid", status: "paid" },
        { key: "delayed", label: "Delayed", status: "delayed" },
        { key: "overdue", label: "Overdue", status: "overdue" }
    ];
    const billInTab = (b, tabKey) => {
        const t = BILL_TABS.find(x => x.key === tabKey);
        return !t || b.status === t.status;
    };

    // Search + room + month (everything except the status tab). Never changes billData.
    function billBase() {
        return billData.filter(b =>
            (billRoomSel === "all" || roomKey(b) === billRoomSel) &&
            (billMonthSel === "all" || b.billing_month === billMonthSel) &&
            LKSearch.matches(billSearchPrep, billSearchValues(b))
        );
    }

    function billFiltersActive() {
        return !!billSearchPrep || billRoomSel !== "all" || billMonthSel !== "all" || selectedBillPgId !== "all";
    }

    function updateBillFilterUi(shown, tabTotal) {
        const countEl = document.getElementById("billResultCount");
        const tab = BILL_TABS.find(t => t.key === activeTab);
        if (countEl) {
            countEl.textContent = billFiltersActive()
                ? `Showing ${shown} of ${tabTotal} ${(tab ? tab.label : "").toLowerCase()} bill${tabTotal === 1 ? "" : "s"}`
                : `${shown} ${(tab ? tab.label : "").toLowerCase()} bill${shown === 1 ? "" : "s"}`;
        }
        document.getElementById("billClearFilters")?.classList.toggle("d-none", !billFiltersActive());
    }

    function resetBillFilters() {
        billSearchPrep = null; billRoomSel = "all"; billMonthSel = "all";
        const si = document.getElementById("billSearch"); if (si) si.value = "";
        si?.dispatchEvent(new Event("input"));
        const r = document.getElementById("billRoomFilter"); if (r) r.value = "all";
        const m = document.getElementById("billMonthFilter"); if (m) m.value = "all";
        if (selectedBillPgId !== "all") {
            selectedBillPgId = "all";
            const pg = document.getElementById("billPgFilter"); if (pg) pg.value = "all";
            loadData();
        } else {
            renderTabs(); renderTable();
        }
    }

    function populateProofPgFilter() {
        const select = document.getElementById("proofPgFilter");
        if (!select) return;
        const current = select.value || "all";
        select.innerHTML = `<option value="all">All PGs</option>` +
            allPgs.map(p => `<option value="${p.id}">${lkEsc(p.name)}</option>`).join("");
        select.value = current;
    }

    async function loadData() {
        const wrap = document.getElementById("billTableWrap");
        if (wrap) wrap.innerHTML = PAGE_LOADER.spinnerHtml("Loading bills...");
        PAGE_LOADER.hideEmpty("billEmpty");
        try {
            const params = {};
            const statsParams = {};
            if (selectedBillPgId && selectedBillPgId !== "all") {
                params.pg_id = selectedBillPgId;
                statsParams.pg_id = selectedBillPgId;
            }

            const [statsRes, billsRes, unpaidRes] = await Promise.all([
                API.bills.stats(statsParams),
                API.bills.getAll(params),
                API.bills.unpaidTenants()
            ]);
            
            if (statsRes.success) {
                billStats = statsRes.data || {};
            }
            if (billsRes.success) {
                billData = billsRes.data || [];
                window.LK_BILLS = billData;
                populateBillRoomFilter();
                populateBillMonthFilter();
            }
            if (unpaidRes.success) {
                unpaidTenants = unpaidRes.data || [];
                // Client-side PG filter for unpaid tenants list if present
                if (selectedBillPgId && selectedBillPgId !== "all") {
                    unpaidTenants = unpaidTenants.filter(t => String(t.pg_id) === String(selectedBillPgId));
                }
                window.LK_UNPAID_TENANTS = unpaidTenants;
            }
            
            renderStats();
            renderTabs();
            renderTable();
            renderActionButtons();
        } catch (error) {
            const wrap = document.getElementById("billTableWrap");
            if (wrap) wrap.innerHTML = `<div class="text-center py-5 text-danger">Failed to load bills. Please try again.</div>`;
            showToast("Error loading bills data: " + error.message, "danger");
        }
    }

    // ============================================
    // FETCH PROOFS DATA
    // ============================================
    async function loadProofs() {
        PAGE_LOADER.table(document.getElementById("proofsTbody"), 8, "Loading payment proofs...");
        PAGE_LOADER.hideEmpty("proofsEmpty");
        try {
            const params = {};
            const statsParams = {};
            if (currentProofFilter !== "all") params.status = currentProofFilter;
            if (selectedProofPgId && selectedProofPgId !== "all") {
                params.pg_id = selectedProofPgId;
                statsParams.pg_id = selectedProofPgId;
            }

            const [statsRes, proofsRes] = await Promise.all([
                API.bills.paymentProofs.stats(statsParams),
                API.bills.paymentProofs.getAll(params)
            ]);

            if (statsRes.success) {
                renderProofStats(statsRes.data);
            }

            if (proofsRes.success) {
                proofData = proofsRes.data || [];
                populateProofRoomFilter();
                renderProofTable();
            }
        } catch (error) {
            showToast("Error loading payment proofs: " + error.message, "danger");
        }
    }

    // ============================================
    // RENDER BILL STATS
    // ============================================
    function renderStats() {
        const fmt = (n) => (typeof fmtINR === 'function' ? fmtINR(n || 0) : ('₹' + (parseFloat(n) || 0).toFixed(2)));
        const stats = [
            { 
                label: "Unpaid", 
                value: billStats.unpaid || 0, 
                icon: "bi-exclamation-circle", 
                color: "var(--danger)", 
                key: "unpaid" 
            },
            { 
                label: "Partially Paid", 
                value: billStats.partially_paid || 0, 
                icon: "bi-hourglass-split", 
                color: "var(--warning)", 
                key: "unfinished" 
            },
            { 
                label: "Paid", 
                value: billStats.paid || 0, 
                icon: "bi-check-circle", 
                color: "var(--success)", 
                key: "paid" 
            },
            { 
                label: "Delayed", 
                value: billStats.delayed || 0, 
                icon: "bi-alarm", 
                color: "var(--danger)", 
                key: "delayed" 
            },
            { 
                label: "Overdue", 
                value: billStats.overdue || 0, 
                icon: "bi-clock-history", 
                color: "var(--danger)", 
                key: "overdue" 
            },
            {
                label: "Total Paid",
                value: fmt(billStats.total_paid_amount),
                icon: "bi-currency-rupee",
                color: "var(--success)",
                key: "paid",
                isMoney: true
            },
            {
                label: "Total Due",
                value: fmt(billStats.total_due_amount),
                icon: "bi-wallet2",
                color: "var(--warning)",
                key: "unpaid",
                isMoney: true
            }
        ];
        
        document.getElementById("billStats").innerHTML = stats.map(s => `
            <div class="col-6 col-md-4 col-lg">
                <div class="stat-card hover-lift" onclick="switchTab('${s.key}')">
                    <div class="stat-icon" style="background:${s.color}22;color:${s.color};"><i class="bi ${s.icon}"></i></div>
                    <div><div class="stat-value${s.isMoney ? ' fs-6' : ''}">${s.value}</div><div class="stat-label">${lkEsc(s.label)}</div></div>
                </div>
            </div>
        `).join("");
    }

    // ============================================
    // RENDER PROOF STATS
    // ============================================
    function renderProofStats(stats) {
        const fmt = (n) => (typeof fmtINR === 'function' ? fmtINR(n || 0) : ('₹' + (parseFloat(n) || 0).toFixed(2)));
        const statsHtml = [
            { label: "Total", value: stats.total || 0, icon: "bi-files", color: "var(--info)", filter: "all", sub: fmt(stats.total_amount) },
            { label: "Pending", value: stats.pending || 0, icon: "bi-clock-history", color: "var(--warning)", filter: "pending", sub: fmt(stats.pending_amount) },
            { label: "Verified", value: stats.verified || 0, icon: "bi-check-circle", color: "var(--success)", filter: "verified", sub: fmt(stats.verified_amount) },
            { label: "Rejected", value: stats.rejected || 0, icon: "bi-x-circle", color: "var(--danger)", filter: "rejected", sub: fmt(stats.rejected_amount) }
        ];

        const container = document.getElementById("proofStats");
        if (!container) return;
        
        container.innerHTML = statsHtml.map(s => `
            <div class="col-6 col-md-3">
                <div class="stat-card hover-lift ${currentProofFilter === s.filter ? 'active' : ''}" onclick="filterProofsByStatus('${s.filter}')">
                    <div class="stat-icon" style="background:${s.color}22;color:${s.color};"><i class="bi ${s.icon}"></i></div>
                    <div>
                        <div class="stat-value">${s.value}</div>
                        <div class="stat-label">${lkEsc(s.label)}</div>
                        ${s.sub ? `<div class="small text-muted-soft mt-1">${s.sub}</div>` : ''}
                    </div>
                </div>
            </div>
        `).join("");
    }

    window.filterProofsByStatus = function(filter) {
        currentProofFilter = filter;
        loadProofs();
    };

    window.switchTab = function(tab) {
        activeTab = tab;
        renderTabs();
        renderTable();
    };

    // ============================================
    // RENDER TABS
    // ============================================
    function renderTabs() {
        // Counts follow the search / room / month filters, so every number matches what you will see.
        const base = billBase();
        document.getElementById("billTabs").innerHTML = BILL_TABS.map(t => {
            const n = base.filter(b => b.status === t.status).length;
            return `<button class="filter-pill ${activeTab === t.key ? "active" : ""}" onclick="switchTab('${t.key}')">${lkEsc(t.label)}<span class="lk-pill-count">${n}</span></button>`;
        }).join("");
    }

    // ============================================
    // RENDER BILL TABLE
    // ============================================
    function renderTable() {
        const base = billBase();
        const filtered = base.filter(b => billInTab(b, activeTab));
        const tabTotal = billData.filter(b => billInTab(b, activeTab)).length;
        updateBillFilterUi(filtered.length, tabTotal);

        const wrap = document.getElementById("billTableWrap");
        const empty = document.getElementById("billEmpty");
        
        if (filtered.length === 0) {
            wrap.innerHTML = '';
            empty.classList.remove("d-none");
            const msg = document.getElementById("billEmptyMsg");
            if (msg) {
                const tab = BILL_TABS.find(t => t.key === activeTab);
                const others = BILL_TABS.filter(t => t.key !== activeTab)
                    .map(t => ({ t, n: base.filter(b => b.status === t.status).length })).filter(x => x.n > 0);
                if (billFiltersActive()) {
                    msg.innerHTML = `No ${lkEsc((tab?.label || "").toLowerCase())} bills match your search and filters.` +
                        (others.length ? `<br>Matches in other tabs: ${others.map(x => `<a href="#" class="fw-semibold" onclick="switchTab('${x.t.key}');return false;">${lkEsc(x.t.label)} (${x.n})</a>`).join(" · ")}` : "") +
                        `<br><a href="#" onclick="document.getElementById('billClearFilters').click();return false;">Clear all filters</a>`;
                } else {
                    msg.textContent = `There are no ${(tab?.label || "").toLowerCase()} bills right now.`;
                }
            }
            return;
        }
        empty.classList.add("d-none");
        
        wrap.innerHTML = `
        <table class="data-table lk-pro tenants-v2 bills-v2">
            <thead><tr>
                <th>Tenant</th>
                <th>Stay</th>
                <th>Bill Breakdown</th>
                <th>Tenant Outstanding</th>
                <th>Status</th>
                <th class="text-end">Actions</th>
            </tr></thead>
            <tbody>
                ${filtered.map(b => `
                <tr>
                    <td data-label="Tenant">
                        <div class="person">
                            <span class="avatar-circle" aria-hidden="true">${lkEsc(String(b.tenant_name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join(''))}</span>
                            <div class="person-body cell-stack">
                                <span class="cs-main"><span class="name-link" onclick="openBillDetail('${b.id}')">${lkEsc(b.tenant_name || '—')}</span></span>
                                <span class="cs-sub ellip" title="${lkEsc(b.tenant_email || '')}"><i class="bi bi-envelope"></i> ${lkEsc(b.tenant_email || '—')}</span>
                                <span class="cs-sub"><i class="bi bi-telephone"></i> ${lkEsc(b.tenant_phone || '—')}</span>
                            </div>
                        </div>
                    </td>
                    <td data-label="Stay"><div class="cell-stack">
                        <span class="cs-main">${lkEsc(b.pg_name || '—')}</span>
                        <span class="cs-sub"><i class="bi bi-door-closed"></i> Room ${lkEsc(b.room_number || '—')}</span>
                        <span class="cs-sub"><i class="bi bi-calendar3"></i> ${lkEsc(b.billing_month || '—')}</span>
                    </div></td>
                    <td data-label="Bill Breakdown"><dl class="mini-kv mb-0">
                        <dt>Total</dt><dd>${fmtINR(b.total_amount || 0)}</dd>
                        <dt>Paid</dt><dd class="text-success">${fmtINR(b.paid_amount || 0)}</dd>
                        <dt>Due (without fine)</dt><dd>${fmtINR(Math.max((parseFloat(b.total_amount) || 0) - (parseFloat(b.paid_amount) || 0), 0))}</dd>
                        <dt>Fine</dt><dd>${(Math.max((parseFloat(b.due_amount) || 0) - Math.max((parseFloat(b.total_amount) || 0) - (parseFloat(b.paid_amount) || 0), 0), 0)) > 0 ? `<span class="text-danger">${fmtINR(Math.max((parseFloat(b.due_amount) || 0) - Math.max((parseFloat(b.total_amount) || 0) - (parseFloat(b.paid_amount) || 0), 0), 0))}</span>` : '—'}</dd>
                        <dt><strong>Total due</strong></dt><dd><strong class="${(parseFloat(b.due_amount) || 0) > 0 ? 'text-danger' : 'text-success'}">${fmtINR(Math.max(parseFloat(b.due_amount) || 0, 0))}</strong></dd>
                    </dl></td>
                    <td data-label="Total Outstanding"><div class="cell-stack">
                        <span class="cs-main">${fmtINR((b.tenant_outstanding_amount || 0) > 0 ? b.tenant_outstanding_amount : 0)}</span>
                        ${parseFloat(b.tenant_outstanding_fine) > 0 ? `<span class="cs-sub text-danger">incl. ${fmtINR(b.tenant_outstanding_fine)} fine</span>` : ''}
                    </div></td>
                    <td data-label="Status"><div class="cell-stack">
                        <div class="cell-chips">${getStatusBadge(b.status)}</div>
                        <span class="cs-sub">Valid till ${b.valid_until ? formatDate(b.valid_until) : '—'}</span>
                    </div></td>
                    <td class="text-end col-actions" data-label="Actions">
                        <button class="btn-icon me-1" title="View" onclick="openBillDetail('${b.id}')"><i class="bi bi-eye"></i></button>
                        ${canEditBills && b.status !== 'paid' ? `<button class="btn-icon me-1" title="Edit Bill" onclick="openEditBill('${b.id}')"><i class="bi bi-pencil"></i></button>` : ''}
                        ${canEditBills && b.status !== 'paid' ? `<button class="btn-icon me-1" title="Cash Payment" onclick="openCashPayment('${b.id}')"><i class="bi bi-cash"></i></button>` : ''}
                        ${canEditBills && b.status !== 'paid' ? `<button class="btn-icon me-1" title="Adjust Fine" onclick="openFineAdjust('${b.id}')"><i class="bi bi-coin"></i></button>` : ''}
                        ${canEditBills && b.status !== 'paid' ? `<button class="btn-icon me-1" title="Send Message" onclick="openCustomMessage('${b.id}')"><i class="bi bi-chat-dots"></i></button>` : ''}
                        ${canDeleteBills && b.status !== 'paid' && !(parseFloat(b.paid_amount) > 0) ? `<button class="btn-icon" title="Delete Bill" onclick="deleteBill('${b.id}')" style="color:var(--danger);"><i class="bi bi-trash"></i></button>` : ''}
                    </td>
                </tr>
                `).join("")}
            </tbody>
        </table>`;
    }

    // ============================================
    // MODAL DECLARATIONS
    // ============================================
    const detailModal = new bootstrap.Modal(document.getElementById("detailModal"));
    const cashModal = new bootstrap.Modal(document.getElementById("cashPaymentModal"));
    const messageModal = new bootstrap.Modal(document.getElementById("customMessageModal"));
    const createBillModal = new bootstrap.Modal(document.getElementById("createBillModal"));
    const proofPreviewModal = new bootstrap.Modal(document.getElementById("proofPreviewModal"));
    const fineAdjustModal = new bootstrap.Modal(document.getElementById("fineAdjustModal"));

    // ============================================
    // RENDER PROOF TABLE
    // ============================================
    function renderProofTable() {
        const tbody = document.getElementById("proofsTbody");
        const empty = document.getElementById("proofsEmpty");

        if (!tbody) return;

        const rows = proofData.filter(p =>
            (proofRoomSel === "all" || String(p.room_number || "") === proofRoomSel) &&
            LKSearch.matches(proofSearchPrep, [p.tenant_name, p.tenant_email, p.tenant_phone, p.pg_name, p.room_number,
                p.transaction_id, p.amount_paid, p.status])
        );
        const active = !!proofSearchPrep || proofRoomSel !== "all" || selectedProofPgId !== "all" || currentProofFilter !== "all";
        const countEl = document.getElementById("proofCount");
        if (countEl) countEl.textContent = active ? `Showing ${rows.length} of ${proofData.length}` : `${rows.length} proof${rows.length === 1 ? "" : "s"}`;
        document.getElementById("proofClearFilters")?.classList.toggle("d-none", !active);

        if (rows.length === 0) {
            tbody.innerHTML = '';
            empty.classList.remove("d-none");
            const msg = document.getElementById("proofsEmptyMsg");
            if (msg) msg.textContent = active ? "No payment proofs match your search and filters." : "No payment proofs have been submitted yet.";
            return;
        }
        empty.classList.add("d-none");

        tbody.innerHTML = rows.map(p => {
            const statusColors = {
                pending: 'status-pending',
                verified: 'status-success',
                rejected: 'status-failed'
            };
            const statusLabels = {
                pending: '⏳ Pending',
                verified: '✅ Verified',
                rejected: '❌ Rejected'
            };

            const isPending = p.status === 'pending';
            const isVerified = p.status === 'verified';
            
            // Check if bill exists (bill_total will be 0 or null if bill was deleted)
            const billExists = p.bill_total !== null && p.bill_total !== undefined;
            const billTotalDisplay = billExists ? `₹${(p.bill_total || 0).toLocaleString('en-IN')}` : 'Bill deleted';
            const billTotalClass = billExists ? '' : 'text-muted-soft';

            return `
                <tr>
                    <td data-label="Tenant">
                        <div class="person">
                            <span class="avatar-circle" aria-hidden="true">${lkEsc(String(p.tenant_name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join(''))}</span>
                            <div class="person-body cell-stack">
                                <span class="cs-main">${lkEsc(p.tenant_name || '—')}</span>
                                <span class="cs-sub ellip" title="${lkEsc(p.tenant_email || '')}"><i class="bi bi-envelope"></i> ${lkEsc(p.tenant_email || '—')}</span>
                                <span class="cs-sub"><i class="bi bi-telephone"></i> ${lkEsc(p.tenant_phone || '—')}</span>
                            </div>
                        </div>
                    </td>
                    <td data-label="Stay"><div class="cell-stack">
                        <span class="cs-main">${lkEsc(p.pg_name || '—')}</span>
                        <span class="cs-sub"><i class="bi bi-door-closed"></i> Room ${lkEsc(p.room_number || '—')}</span>
                        ${p.billing_month ? `<span class="cs-sub"><i class="bi bi-calendar3"></i> ${lkEsc(p.billing_month)}</span>` : ''}
                    </div></td>
                    <td data-label="Amount">
                        <span class="fw-semibold">₹${(p.amount_paid || 0).toLocaleString('en-IN')}</span>
                        <div class="small ${billTotalClass}">of ${billTotalDisplay}</div>
                    </td>
                    <td data-label="Transaction ID">
                        <code class="small">${lkEsc(p.transaction_id || '—')}</code>
                    </td>
                    <td data-label="Proof">
                        ${p.proof_url ? `<img src="${p.proof_url}" alt="Proof" style="width:50px;height:40px;object-fit:cover;border-radius:4px;cursor:pointer;" onclick="previewProof('${p.id}')">` : '—'}
                    </td>
                    <td data-label="Status"><div class="cell-stack">
                        <div class="cell-chips"><span class="status-badge ${statusColors[p.status] || 'status-pending'}">${statusLabels[p.status] || p.status}</span></div>
                        <span class="cs-sub">${p.created_at ? formatDate(p.created_at) : '—'}</span>
                    </div></td>
                    <td class="text-end col-actions" data-label="Actions">
                        ${isPending && canEditBills ? `
                            <button class="btn-icon me-1" title="Verify" onclick="previewProof('${p.id}')" style="color:var(--success);border-color:var(--success);">
                                <i class="bi bi-check-lg"></i>
                            </button>
                            <button class="btn-icon me-1" title="Reject" onclick="rejectProof('${p.id}')" style="color:var(--danger);border-color:var(--danger);">
                                <i class="bi bi-x-lg"></i>
                            </button>
                        ` : ''}
                        ${!isPending && canEditBills ? `
                            <button class="btn-icon me-1" title="Delete" onclick="deleteProof('${p.id}')" style="color:var(--danger);">
                                <i class="bi bi-trash3"></i>
                            </button>
                        ` : ''}
                        <button class="btn-icon" title="View Proof" onclick="previewProof('${p.id}')">
                            <i class="bi bi-eye"></i>
                        </button>
                    </td>
                </tr>`;
        }).join("");
    }

    // ============================================
    // PROOF PREVIEW
    // ============================================
    window.previewProof = async function(id) {
        try {
            const res = await API.bills.paymentProofs.getById(id);
            if (!res.success || !res.data) {
                showToast("Proof not found.", "danger");
                return;
            }

            const p = res.data;
            selectedProofId = id;

            // Check if bill exists
            const billExists = p.bill_total !== null && p.bill_total !== undefined;
            const billTotalDisplay = billExists ? `₹${(p.bill_total || 0).toLocaleString('en-IN')}` : 'Bill deleted';
            const billTotalClass = billExists ? '' : 'text-muted-soft';

            document.getElementById("proofPreviewTitle").textContent = 
                `Payment Proof - ${p.tenant_name || 'Tenant'}`;
            document.getElementById("proofPreviewImage").src = p.proof_url || '';

            const details = document.getElementById("proofPreviewDetails");
            details.innerHTML = `
                <div class="row g-3">
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">Tenant</div>
                        <div>${lkEsc(p.tenant_name || '—')}</div>
                        <div class="small text-muted-soft">${lkEsc(p.tenant_email || '—')}</div>
                    </div>
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">PG / Room</div>
                        <div>${lkEsc(p.pg_name || '—')} / ${lkEsc(p.room_number || '—')}</div>
                    </div>
                    <div class="col-md-4">
                        <div class="fw-bold small text-muted-soft">Amount Paid</div>
                        <div class="fw-bold">₹${(p.amount_paid || 0).toLocaleString('en-IN')}</div>
                    </div>
                    <div class="col-md-4">
                        <div class="fw-bold small text-muted-soft">Bill Total</div>
                        <div class="${billTotalClass}">${billTotalDisplay}</div>
                    </div>
                    <div class="col-md-4">
                        <div class="fw-bold small text-muted-soft">Status</div>
                        <div><span class="status-badge ${p.status === 'pending' ? 'status-pending' : p.status === 'verified' ? 'status-success' : 'status-failed'}">${p.status || '—'}</span></div>
                    </div>
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">Payment Scope</div>
                        <div>${p.payment_scope === 'room'
                            ? '<span class="badge bg-primary-subtle text-primary-emphasis">Whole room (paid by one roommate)</span>'
                            : p.payment_scope === 'outstanding'
                            ? '<span class="badge bg-warning-subtle text-warning-emphasis">Total Outstanding</span>'
                            : '<span class="badge bg-info-subtle text-info-emphasis">Selected Bill</span>'}</div>
                    </div>
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">Due Before Payment</div>
                        <div class="fw-semibold">₹${(parseFloat(p.due_before_payment) || 0).toLocaleString('en-IN')}</div>
                    </div>
                    ${Array.isArray(p.allocation_preview) && p.allocation_preview.length ? `
                    <div class="col-12">
                        <div class="fw-bold small text-muted-soft mb-2">Payment Allocation Preview</div>
                        <div class="border rounded-3 overflow-hidden">
                            ${p.allocation_preview.map(a => `
                                <div class="d-flex justify-content-between align-items-center px-3 py-2 border-bottom">
                                    <div>
                                        <strong>Bill #${a.bill_id}</strong>${a.tenant_name ? ` <span class="small text-muted-soft">${lkEsc(a.tenant_name)}</span>` : ''}
                                        ${a.is_partial ? '<span class="badge bg-warning-subtle text-warning-emphasis ms-2">Partial</span>' : '<span class="badge bg-success-subtle text-success-emphasis ms-2">Settled</span>'}
                                    </div>
                                    <strong>₹${(parseFloat(a.amount) || 0).toLocaleString('en-IN')}</strong>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                    ` : ''}
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">Transaction ID</div>
                        <div><code>${p.transaction_id || '—'}</code></div>
                    </div>
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">Submitted</div>
                        <div>${p.created_at ? formatDateTime(p.created_at) : '—'}</div>
                    </div>
                    ${p.verified_by_name ? `
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">Verified By</div>
                        <div>${p.verified_by_name}</div>
                    </div>
                    ` : ''}
                    ${p.verified_at ? `
                    <div class="col-md-6">
                        <div class="fw-bold small text-muted-soft">Verified At</div>
                        <div>${formatDateTime(p.verified_at)}</div>
                    </div>
                    ` : ''}
                    ${p.admin_notes ? `
                    <div class="col-12">
                        <div class="fw-bold small text-muted-soft">Admin Notes</div>
                        <div class="border rounded-3 p-2 bg-light">${p.admin_notes}</div>
                    </div>
                    ` : ''}
                    ${!billExists ? `
                    <div class="col-12">
                        <div class="alert alert-warning py-2 small">
                            <i class="bi bi-exclamation-triangle me-1"></i>
                            The bill associated with this payment proof has been deleted.
                            ${p.status === 'pending' ? 'This proof cannot be verified.' : ''}
                        </div>
                    </div>
                    ` : ''}
                </div>
            `;

            const verifyBtn = document.getElementById("proofVerifyBtn");
            const rejectBtn = document.getElementById("proofRejectBtn");
            const deleteBtn = document.getElementById("proofDeleteBtn");
            const notesInput = document.getElementById("proofAdminNotes");
            
            // Show paid_from and paid_till fields for verification
            const dateFieldsContainer = document.getElementById("proofDateFieldsContainer");
            if (dateFieldsContainer) {
                proofNeedsDates = !(p.rent_included !== null && p.rent_included !== undefined && Number(p.rent_included) === 0
                    && (p.payment_scope || 'bill') === 'bill');
                if (p.status === 'pending' && canEditBills && billExists) {
                    dateFieldsContainer.style.display = proofNeedsDates ? 'block' : 'none';
                    // Pre-fill with existing values or default to current month
                    if (!document.getElementById("proofPaidFrom").value) {
                        const today = new Date();
                        const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
                        document.getElementById("proofPaidFrom").value = lkLocalISO(firstDay);
                    }
                    if (!document.getElementById("proofPaidTill").value) {
                        const today = new Date();
                        const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
                        document.getElementById("proofPaidTill").value = lkLocalISO(lastDay);
                    }
                } else {
                    dateFieldsContainer.style.display = 'none';
                }
            }

            // Only allow verification if bill exists
            if (p.status === 'pending' && canEditBills && billExists) {
                verifyBtn.style.display = '';
                rejectBtn.style.display = '';
                deleteBtn.style.display = 'none';
                notesInput.style.display = '';
            } else if (p.status === 'pending' && canEditBills && !billExists) {
                // Bill was deleted - cannot verify, only reject or delete
                verifyBtn.style.display = 'none';
                rejectBtn.style.display = '';
                deleteBtn.style.display = 'none';
                notesInput.style.display = '';
            } else {
                verifyBtn.style.display = 'none';
                rejectBtn.style.display = 'none';
                deleteBtn.style.display = canEditBills ? '' : 'none';
                notesInput.style.display = 'none';
            }

            proofPreviewModal.show();
        } catch (error) {
            showToast("Error loading proof: " + error.message, "danger");
        }
    };

    function renderActionButtons() {
        const createBtn = document.querySelector('.btn-create-bill[data-bs-target="#createBillModal"]');
        if (createBtn) {
            createBtn.style.display = canAddBills ? '' : 'none';
        }
    }

    // ============================================
    // BILL DETAIL
    // ============================================
    window.openBillDetail = async function(id) {
        try {
            const res = await API.bills.getById(id);
            if (!res.success || !res.data) {
                showToast("Bill not found.", "danger");
                return;
            }
            const b = res.data;
            currentBillId = id;
            
            document.getElementById("detailName").textContent = `Bill #${b.id} - ${b.tenant_name || 'Tenant'}`;
            
            const totalAmount = parseFloat(b.total_amount) || 0;
            const paidAmount = parseFloat(b.paid_amount) || 0;
            const fineAmount = parseFloat(b.fine_amount) || 0;
            const cashPaid = parseFloat(b.total_cash_paid) || 0;
            const totalDue = Math.max(totalAmount + fineAmount - paidAmount, 0);
            const previousOutstanding = parseFloat(b.previous_outstanding_amount) || 0;
            const totalOutstanding = parseFloat(b.total_outstanding_amount);
            const tenantOutstanding = Number.isFinite(totalOutstanding)
                ? Math.max(totalOutstanding, 0)
                : previousOutstanding + totalDue;
            const previousBills = Array.isArray(b.previous_outstanding_bills) ? b.previous_outstanding_bills : [];

            // Split what is owed into charges and late fine (payments are counted against charges first).
            const unpaid = Array.isArray(b.outstanding_bills) && b.outstanding_bills.length
                ? b.outstanding_bills : [{ fine_amount: fineAmount, due_amount: totalDue }];
            const lateFineDue = Math.min(tenantOutstanding, unpaid.reduce((sum, x) =>
                sum + Math.min(parseFloat(x.fine_amount) || 0, parseFloat(x.due_amount) || 0), 0));
            const balanceWithoutFine = Math.max(tenantOutstanding - lateFineDue, 0);
            const previousBillsHtml = previousBills.length
                ? `<div class="mt-2">${previousBills.map(pb => `
                    <div class="d-flex justify-content-between align-items-center py-2 border-bottom">
                        <div>
                            <strong>Bill #${pb.id}</strong>
                            <span class="text-muted-soft ms-2">${pb.billing_month || 'Previous bill'}</span>
                        </div>
                        <strong class="text-danger">${fmtINR(parseFloat(pb.due_amount) || 0)}</strong>
                    </div>`).join('')}</div>`
                : `<div class="text-muted-soft small mt-2">No previous unpaid bill.</div>`;
            
            let bodyHtml = `
            <div class="row g-2 small">
                <div class="col-6"><span class="text-muted-soft">PG:</span> <strong>${lkEsc(b.pg_name || '—')}</strong></div>
                <div class="col-6"><span class="text-muted-soft">Room:</span> <strong>${lkEsc(b.room_number || '—')}</strong></div>
                ${b.is_group_bill ? `<div class="col-12"><span class="text-muted-soft">Billing Type:</span> <span class="badge bg-info-subtle text-info-emphasis">Group Bill · ${Number(b.group_member_count || b.group_members?.length || 0)} tenants</span></div>` : ''}
                <div class="col-6"><span class="text-muted-soft">Rent:</span> <strong>${b.rent_included !== undefined && Number(b.rent_included) === 0 ? "Not included" : fmtINR(parseFloat(b.rent_amount) || 0)}</strong>${b.rent_note ? `<span class="d-block text-muted-soft">${lkEsc(b.rent_note)}</span>` : ""}</div>
                <div class="col-6"><span class="text-muted-soft">Electricity:</span> <strong>${fmtINR(parseFloat(b.electricity_amount) || 0)}</strong></div>${b.current_reading !== null && b.current_reading !== undefined ? (b.meter_mode === 'dual' && b.inverter_current_reading !== null && b.inverter_current_reading !== undefined
                    ? `<div class="col-12"><div class="rounded-3 p-2" style="background:var(--lk-green-50);border:1px solid var(--border)">
                        <div><span class="text-muted-soft">Main meter:</span> <strong>${Number(b.previous_reading || 0)} → ${Number(b.current_reading)}</strong> <span class="text-muted-soft">(${Number(b.main_units ?? (b.current_reading - (b.previous_reading || 0)))} units)</span></div>
                        <div><span class="text-muted-soft">Inverter meter:</span> <strong>${Number(b.inverter_previous_reading || 0)} → ${Number(b.inverter_current_reading)}</strong> <span class="text-muted-soft">(${Number(b.inverter_units ?? (b.inverter_current_reading - (b.inverter_previous_reading || 0)))} units)</span></div>
                        <div class="fw-semibold">Total used: ${Number(b.units_consumed || 0)} units</div></div></div>`
                    : `<div class="col-6"><span class="text-muted-soft">Meter:</span> <strong>${Number(b.previous_reading || 0)} → ${Number(b.current_reading)}</strong> <span class="text-muted-soft">(${Number(b.units_consumed || 0)} units)</span></div>`) : ""}
                <div class="col-6"><span class="text-muted-soft">Maintenance:</span> <strong>${fmtINR(parseFloat(b.maintenance_amount) || 0)}</strong></div>
                <div class="col-6"><span class="text-muted-soft">Other Charges:</span> <strong>${fmtINR(parseFloat(b.other_charges) || 0)}</strong></div>
                ${b.other_charges_note ? `<div class="col-12"><span class="text-muted-soft">Other charges note:</span> <span>${b.other_charges_note}</span></div>` : ""}
                <div class="col-6"><span class="text-muted-soft">Fine:</span> <strong class="text-danger">${fmtINR(fineAmount)}</strong></div>
                <div class="col-6"><span class="text-muted-soft">Total:</span> <strong>${fmtINR(totalAmount)}</strong></div>
                <div class="col-12"><hr></div>
                <div class="col-4"><span class="text-muted-soft">Paid (Online):</span> <strong>${fmtINR(parseFloat(b.ledger_online_paid ?? (paidAmount - cashPaid)) || 0)}</strong></div>
                <div class="col-4"><span class="text-muted-soft">Paid (Cash):</span> <strong>${fmtINR(parseFloat(b.ledger_cash_paid ?? cashPaid) || 0)}</strong></div>
                <div class="col-4"><span class="text-muted-soft">Current Due:</span> <strong class="${totalDue > 0 ? 'text-danger' : 'text-success'}">${fmtINR(totalDue)}</strong></div>
                <div class="col-12 mt-2">
                    <div class="p-3 rounded-3 border" style="background:var(--bg);">
                        <div class="fw-semibold mb-2">Tenant Outstanding Balance</div>
                        <div class="row g-2">
                            <div class="col-md-6"><span class="text-muted-soft">Previous Due:</span> <strong class="${previousOutstanding > 0 ? 'text-danger' : 'text-success'}">${fmtINR(previousOutstanding)}</strong></div>
                            <div class="col-md-6"><span class="text-muted-soft">This Bill Due:</span> <strong>${fmtINR(totalDue)}</strong></div>
                        </div>
                        ${previousBills.length ? `<details class="mt-3"><summary class="fw-semibold" style="cursor:pointer;">View previous unpaid bills (${previousBills.length})</summary>${previousBillsHtml}</details>` : previousBillsHtml}
                        <div class="border-top mt-3 pt-2">
                            <div class="d-flex justify-content-between py-1"><span>Balance (without fine)</span><strong>${fmtINR(balanceWithoutFine)}</strong></div>
                            <div class="d-flex justify-content-between py-1"><span>Late fine</span><strong class="${lateFineDue > 0 ? 'text-danger' : ''}">${fmtINR(lateFineDue)}</strong></div>
                            <div class="d-flex justify-content-between border-top pt-2 fs-6"><strong>Total outstanding</strong><strong class="${tenantOutstanding > 0 ? 'text-danger' : 'text-success'}">${fmtINR(tenantOutstanding)}</strong></div>
                        </div>
                    </div>
                </div>
                ${b.admin_note ? `<div class="col-12"><span class="text-muted-soft">Admin Note${b.admin_note_by ? ` (${b.admin_note_by})` : ''}:</span> <div class="mt-1 p-2 border rounded-2 bg-light">${b.admin_note}</div></div>` : ''}
                <div class="col-12"><span class="text-muted-soft">Status:</span> ${getStatusBadge(b.status)}</div>
                <div class="col-12"><span class="text-muted-soft">Valid Until:</span> <strong>${b.valid_until ? formatDateTime(b.valid_until) : '—'}</strong></div>
                <div class="col-12"><span class="text-muted-soft">QR Status:</span> <span class="chip ${b.qr_status === 'active' ? 'chip-green' : 'chip-gray'}">${b.qr_status || 'N/A'}</span></div>
                ${b.billing_month ? `<div class="col-6"><span class="text-muted-soft">Billing Month:</span> <strong>${b.billing_month}</strong></div>` : ''}
                ${(b.electricity_meter_image || b.electricity_meter_image_2) ? `<div class="col-12"><span class="text-muted-soft">Meter Image${(b.electricity_meter_image && b.electricity_meter_image_2) ? 's' : ''}:</span> ${b.electricity_meter_image ? `<a href="${b.electricity_meter_image}" target="_blank" class="text-brand">View 1</a>` : ''}${(b.electricity_meter_image && b.electricity_meter_image_2) ? ' | ' : ''}${b.electricity_meter_image_2 ? `<a href="${b.electricity_meter_image_2}" target="_blank" class="text-brand">View 2</a>` : ''}</div>` : ''}
                ${(b.payment_bank_name || b.payment_account_holder_name || b.payment_account_number || b.payment_ifsc_code || b.payment_upi_id) ? `<div class="col-12 mt-2 p-2 border rounded-2" style="background:var(--bg);"><div class="fw-semibold mb-1">Payment Details</div><div class="row g-1"><div class="col-md-6">Bank: <strong>${b.payment_bank_name || '—'}</strong></div><div class="col-md-6">Holder: <strong>${b.payment_account_holder_name || '—'}</strong></div><div class="col-md-6">Account: <strong>${b.payment_account_number || '—'}</strong></div><div class="col-md-6">IFSC: <strong>${b.payment_ifsc_code || '—'}</strong></div><div class="col-md-6">UPI: <strong>${b.payment_upi_id || '—'}</strong></div></div>${b.payment_details_qr ? `<div class="mt-2">QR: <img src="${b.payment_details_qr}" style="height:90px;width:90px;object-fit:contain;border:1px solid var(--border);border-radius:4px;background:#fff;"></div>` : ''}</div>` : ''}
                ${b.is_group_bill && Array.isArray(b.group_members) ? `<div class="col-12 mt-2 p-2 border rounded-2"><div class="fw-semibold mb-1">Shared With</div>${b.group_members.map(m => `<div class="small py-1">${lkEsc(m.full_name || 'Tenant')}${m.email ? ` <span class="text-muted-soft">· ${m.email}</span>` : ''}</div>`).join('')}</div>` : ''}
                <div class="col-12 d-none" id="billDetailHistory"></div>
                ${b.payment_qr ? `<div class="col-12"><span class="text-muted-soft">Generated Payment QR:</span> <img src="${b.payment_qr}" style="height:60px;width:60px;object-fit:contain;border:1px solid var(--border);border-radius:4px;"></div>` : ''}
                ${b.admin_qr ? `<div class="col-12"><span class="text-muted-soft">Admin QR:</span> <img src="${b.admin_qr}" style="height:60px;width:60px;object-fit:contain;border:1px solid var(--border);border-radius:4px;"></div>` : ''}
            </div>`;
            
            document.getElementById("detailBody").innerHTML = bodyHtml;
            document.getElementById("detailMessageWrap").classList.add("d-none");
            window.LKMeterHistory?.mount(document.getElementById("billDetailHistory"), { tenant_id: b.tenant_id });
            
            let footerButtons = `
                <button class="btn btn-outline-brand" data-bs-dismiss="modal">Close</button>
            `;

            if (canEditBills && b.status !== 'paid') {
                footerButtons += `
                    <button class="btn btn-outline-brand" onclick="openEditBill('${b.id}')"><i class="bi bi-pencil me-1"></i>Edit</button>
                `;
            }
            
            if (canEditBills && totalDue > 0 && b.status !== 'paid') {
                footerButtons += `
                    <button class="btn btn-outline-warning" onclick="openCashPayment('${b.id}')"><i class="bi bi-cash me-1"></i>Cash Payment</button>
                `;
            }
            
            if (canEditBills && b.status !== 'paid') {
                footerButtons += `
                    <button class="btn btn-outline-brand" onclick="openCustomMessage('${b.id}')"><i class="bi bi-chat-dots me-1"></i>Message</button>
                `;
            }

            if (canDeleteBills && b.status !== 'paid' && !(parseFloat(b.paid_amount) > 0)) {
                footerButtons += `
                    <button class="btn btn-outline-danger" onclick="deleteBill('${b.id}')"><i class="bi bi-trash me-1"></i>Delete</button>
                `;
            }

            // Show fine adjustment button if fine exists
            if (canEditBills && b.status !== 'paid' && fineAmount > 0) {
                footerButtons += `
                    <button class="btn btn-outline-danger" onclick="openFineAdjust('${b.id}')"><i class="bi bi-coin me-1"></i>Adjust Fine</button>
                `;
            }
            
            document.getElementById("detailFooter").innerHTML = footerButtons;
            
            // Load fine adjustment history
            await showFineAdjustmentHistory(id);
            
            detailModal.show();
        } catch (error) {
            showToast("Error loading bill: " + error.message, "danger");
        }
    };

    // ============================================
    // CASH PAYMENT
    // ============================================
    function resetCashOtpBoxes() {
        document.querySelectorAll('.cash-otp-box').forEach(b => b.value = '');
    }

    function getCashOtpValue() {
        return Array.from(document.querySelectorAll('.cash-otp-box')).map(b => b.value).join('');
    }

    (function wireCashOtpBoxes() {
        const boxes = Array.from(document.querySelectorAll('.cash-otp-box'));
        boxes.forEach((box, i) => {
            box.addEventListener('input', () => {
                box.value = box.value.replace(/[^0-9]/g, '').slice(0, 1);
                if (box.value && boxes[i + 1]) boxes[i + 1].focus();
            });
            box.addEventListener('keydown', (e) => {
                if (e.key === 'Backspace' && !box.value && boxes[i - 1]) boxes[i - 1].focus();
            });
        });
    })();

    const billIncludesRent = (billId) => {
        const bill = billData.find(b => String(b.id) === String(billId));
        return !bill || bill.rent_included === undefined || Number(bill.rent_included) !== 0;
    };

    function toggleCashDates(hasRent) {
        document.getElementById("cashDateFields")?.classList.toggle("d-none", !hasRent);
        document.getElementById("cashNoRentNote")?.classList.toggle("d-none", hasRent);
        ["cashPaidFrom", "cashPaidTill"].forEach(id => { const el = document.getElementById(id); if (el) el.required = hasRent; });
    }

    window.openCashPayment = function(billId) {
        if (!canEditBills) {
            showToast("You don't have permission to process cash payments.", "warning");
            return;
        }
        document.getElementById("cashBillId").value = billId;
        document.getElementById("cashPaymentForm").reset();
        document.getElementById("cashOtpSection").classList.add("d-none");
        resetCashOtpBoxes();

        // Set default dates
        const today = new Date();
        const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
        const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
        document.getElementById("cashPaidFrom").value = lkLocalISO(firstDay);
        document.getElementById("cashPaidTill").value = lkLocalISO(lastDay);
        toggleCashDates(billIncludesRent(billId));

        const otpBtn = document.getElementById("requestCashOtpBtn");
        const verifyBtn = document.getElementById("verifyCashBtn");
        if (otpBtn) {
            otpBtn.innerHTML = '<i class="bi bi-send me-1"></i>Send code to tenant';
            otpBtn.disabled = false;
            otpBtn.classList.remove('d-none');
        }
        if (verifyBtn) {
            verifyBtn.classList.add('d-none');
        }
        cashModal.show();
    };

    document.getElementById("requestCashOtpBtn")?.addEventListener("click", async function() {
        const billId = document.getElementById("cashBillId").value;
        const amount = parseFloat(document.getElementById("cashAmount").value);
        const paidFrom = document.getElementById("cashPaidFrom").value;
        const paidTill = document.getElementById("cashPaidTill").value;
        const notes = document.getElementById("cashNotes").value;

        if (!amount || amount <= 0) {
            showToast("Please enter a valid amount.", "warning");
            return;
        }
        if (billIncludesRent(billId) && (!paidFrom || !paidTill)) {
            showToast("Please select paid from and paid till dates.", "warning");
            return;
        }

        const btn = this;
        const originalText = btn.innerHTML;
        LOADER.show(btn, 'Requesting OTP...');

        try {
            const res = await API.bills.requestCashOTP(billId, {
                amount: amount,
                paid_from: paidFrom,
                paid_till: paidTill,
                notes: notes
            });

            if (res.success) {
                showToast(res.message || "Code sent to the tenant's phone. Ask them for it once you have the cash.", "success");
                document.getElementById("cashOtpSection").classList.remove("d-none");
                resetCashOtpBoxes();

                btn.classList.add('d-none');
                const verifyBtn = document.getElementById("verifyCashBtn");
                if (verifyBtn) verifyBtn.classList.remove('d-none');

                const firstBox = document.querySelector('.cash-otp-box');
                if (firstBox) firstBox.focus();
            } else {
                showToast(res.message || "Failed to request OTP.", "danger");
            }
        } catch (error) {
            showToast(error.message || "An error occurred.", "danger");
        }
        LOADER.hide(btn);
        btn.innerHTML = originalText;
    });

    document.getElementById("verifyCashBtn")?.addEventListener("click", async function() {
        const billId = document.getElementById("cashBillId").value;
        const otp = getCashOtpValue();
        const amount = parseFloat(document.getElementById("cashAmount").value);
        const paidFrom = document.getElementById("cashPaidFrom").value;
        const paidTill = document.getElementById("cashPaidTill").value;
        const notes = document.getElementById("cashNotes").value;

        if (!otp || otp.length !== 4) {
            showToast("Please enter the 4-digit OTP.", "warning");
            return;
        }

        const btn = this;
        const originalText = btn.innerHTML;
        LOADER.show(btn, 'Verifying...');

        try {
            const res = await API.bills.verifyCash(billId, {
                otp: otp,
                amount: amount,
                paid_from: paidFrom,
                paid_till: paidTill,
                notes: notes
            });

            if (res.success) {
                showToast(res.message || "Cash payment verified successfully.", "success");
                cashModal.hide();
                loadData();
            } else {
                showToast(res.message || "Failed to verify cash payment.", "danger");
                resetCashOtpBoxes();
                const firstBox = document.querySelector('.cash-otp-box');
                if (firstBox) firstBox.focus();
            }
        } catch (error) {
            showToast(error.message || "An error occurred.", "danger");
        }
        LOADER.hide(btn);
        btn.innerHTML = originalText;
    });

    // ============================================
    // VERIFY PROOF
    // ============================================
    window.verifyProof = async function(id, admin_notes = null) {
        if (!canEditBills) {
            showToast("You don't have permission to verify payment proofs.", "warning");
            return;
        }

        // Get paid_from and paid_till from the form
        const paidFrom = document.getElementById("proofPaidFrom")?.value;
        const paidTill = document.getElementById("proofPaidTill")?.value;

        if (proofNeedsDates && (!paidFrom || !paidTill)) {
            showToast("Please select both Payment Start Date and Payment End Date.", "warning");
            return;
        }

        if (id === selectedProofId) {
            const notesInput = document.getElementById("proofAdminNotes");
            admin_notes = notesInput?.value || null;
        }

        if (!confirm("Verify this payment proof? This will update the bill status.")) {
            return;
        }

        const btn = document.querySelector('.btn-verify-proof');
        if (btn) LOADER.show(btn, 'Verifying...');

        try {
            const res = await API.bills.paymentProofs.verify(id, {
                admin_notes: admin_notes,
                ...(proofNeedsDates ? { paid_from: paidFrom, paid_till: paidTill } : {})
            });
            if (res.success) {
                showToast(res.message || "Payment proof verified successfully.", "success");
                proofPreviewModal.hide();
                loadProofs();
                loadData();
            } else {
                showToast(res.message || "Failed to verify payment proof.", "danger");
            }
        } catch (error) {
            showToast("Error verifying proof: " + error.message, "danger");
        }
        if (btn) LOADER.hide(btn);
    };

    // ============================================
    // REJECT PROOF
    // ============================================
    window.rejectProof = async function(id) {
        if (!canEditBills) {
            showToast("You don't have permission to reject payment proofs.", "warning");
            return;
        }

        const notes = prompt("Please provide a reason for rejection (optional):");
        if (notes === null) return;

        if (!confirm("Reject this payment proof?")) {
            return;
        }

        try {
            const res = await API.bills.paymentProofs.reject(id, notes || null);
            if (res.success) {
                showToast(res.message || "Payment proof rejected successfully.", "success");
                proofPreviewModal.hide();
                loadProofs();
            } else {
                showToast(res.message || "Failed to reject payment proof.", "danger");
            }
        } catch (error) {
            showToast("Error rejecting proof: " + error.message, "danger");
        }
    };

    // ============================================
    // DELETE PROOF
    // ============================================
    window.deleteProof = async function(id) {
        if (!canDeleteBills) {
            showToast("You don't have permission to delete payment proofs.", "warning");
            return;
        }

        if (!confirm("Delete this payment proof permanently? This action cannot be undone.")) {
            return;
        }

        try {
            const res = await API.bills.paymentProofs.delete(id);
            if (res.success) {
                showToast(res.message || "Payment proof deleted successfully.", "success");
                proofPreviewModal.hide();
                loadProofs();
            } else {
                showToast(res.message || "Failed to delete payment proof.", "danger");
            }
        } catch (error) {
            showToast("Error deleting proof: " + error.message, "danger");
        }
    };

    // ============================================
    // PROOF PREVIEW MODAL ACTION BUTTONS
    // ============================================
    document.getElementById("proofVerifyBtn")?.addEventListener("click", function() {
        if (selectedProofId) {
            verifyProof(selectedProofId);
        }
    });

    document.getElementById("proofRejectBtn")?.addEventListener("click", function() {
        if (selectedProofId) {
            rejectProof(selectedProofId);
        }
    });

    document.getElementById("proofDeleteBtn")?.addEventListener("click", function() {
        if (selectedProofId) {
            deleteProof(selectedProofId);
        }
    });

    // ============================================
    // CUSTOM MESSAGE
    // ============================================
    let messageFile = null;

    window.openCustomMessage = function(billId) {
        if (!canEditBills) {
            showToast("You don't have permission to send custom messages.", "warning");
            return;
        }
        document.getElementById("messageBillId").value = billId;
        document.getElementById("customMessageForm").reset();
        messageFile = null;
        document.getElementById("messageAttachmentStatus").textContent = "No file attached";
        messageModal.show();
        showMessageRecipients(billId);
    };

    async function showMessageRecipients(billId) {
        const box = document.getElementById("messageRecipients");
        if (!box) return;
        box.classList.add("d-none");
        try {
            const bill = (await API.bills.getById(billId)).data;
            if (document.getElementById("messageBillId").value !== String(billId)) return;
            const members = bill.group_members || [];
            const names = members.length ? members.map(m => m.full_name || m.tenant_name).filter(Boolean) : [bill.tenant_name];
            box.innerHTML = `<i class="bi bi-people me-1"></i><strong>To:</strong> ${lkEsc(names.join(", "))}${members.length > 1 ? " (shared room bill, every roommate receives it)" : ""}`;
            box.classList.remove("d-none");
        } catch (_) { /* the recipient line is informational only */ }
    }

    document.getElementById("messageAttachBtn")?.addEventListener("click", () => {
        document.getElementById("messageAttachInput").click();
    });

    document.getElementById("messageAttachInput")?.addEventListener("change", function() {
        if (this.files.length > 0) {
            messageFile = this.files[0];
            document.getElementById("messageAttachmentStatus").innerHTML = `<i class="bi bi-paperclip me-1"></i> ${lkEsc(messageFile.name)}`;
        }
    });

    document.getElementById("customMessageForm")?.addEventListener("submit", async function(e) {
        e.preventDefault();
        // The Send button sits in the modal footer, outside this <form> (linked by its form= attribute).
        const btn = e.submitter || document.querySelector('[form="customMessageForm"]');
        if (btn.disabled) return;
        const originalText = btn.innerHTML;
        LOADER.show(btn, 'Sending...');

        try {
            const billId = document.getElementById("messageBillId").value;
            const subject = document.getElementById("messageSubject").value;
            const message = document.getElementById("messageText").value;

            if (!subject || !message) {
                showToast("Please enter both subject and message.", "warning");
                LOADER.hide(btn);
                btn.innerHTML = originalText;
                return;
            }

            const channel = document.querySelector('input[name="messageChannel"]:checked')?.value || "both";
            const res = await API.bills.sendCustomMessage(billId, subject, message, messageFile, channel);

            if (res.success) {
                showToast(res.message || "Custom message sent successfully.", res.data?.delivered === false ? "warning" : "success");
                messageModal.hide();
                loadData();
            } else {
                showToast(res.message || "Failed to send message.", "danger");
            }
        } catch (error) {
            showToast(error.message || "An error occurred.", "danger");
        }
        LOADER.hide(btn);
        btn.innerHTML = originalText;
    });


    // ============================================
    // EDIT / DELETE BILL
    // ============================================
    let editMeterImageFiles = [];
    let editBillAttachment = null;
    const editBillModal = document.getElementById("editBillModal")
        ? new bootstrap.Modal(document.getElementById("editBillModal"))
        : null;

    window.openEditBill = async function(billId) {
        if (!canEditBills) {
            showToast("You don't have permission to edit bills.", "warning");
            return;
        }
        try {
            const res = await API.bills.getById(billId);
            if (!res.success || !res.data) {
                showToast("Bill not found.", "danger");
                return;
            }
            const b = res.data;
            if (b.status === 'paid') {
                showToast("Fully paid bills cannot be edited.", "warning");
                return;
            }
            document.getElementById("editBillId").value = b.id;
            document.getElementById("editBillTenantLabel").textContent =
                `${b.tenant_name || 'Tenant'} — ${b.pg_name || ''} Room ${b.room_number || ''}`;
            document.getElementById("editBillRent").value = b.rent_amount || 0;
            document.getElementById("editBillElectricity").value = b.electricity_amount || 0;
            document.getElementById("editBillMaintenance").value = b.maintenance_amount || 0;
            document.getElementById("editBillOther").value = b.other_charges || 0;
            const noteEl = document.getElementById("editBillOtherNote"); if (noteEl) noteEl.value = b.other_charges_note || "";
            editMeterImageFiles = [];
            editBillAttachment = null;
            document.getElementById("editMeterUploadStatus").textContent = "No new image selected";
            document.getElementById("editMeterPreview").innerHTML = "";
            document.getElementById("editMeterPreview").classList.add("d-none");
            document.getElementById("editMeterUploadInput").value = "";
            document.getElementById("editBillAttachmentStatus").textContent = "No new file attached";
            document.getElementById("editBillAttachInput").value = "";
            const c1 = document.getElementById("editClearMeter1");
            const c2 = document.getElementById("editClearMeter2");
            if (c1) c1.checked = false;
            if (c2) c2.checked = false;
            // show existing meter links
            const existing = document.getElementById("editExistingMeters");
            let links = [];
            if (b.electricity_meter_image) links.push(`<a href="${b.electricity_meter_image}" target="_blank" class="text-brand">Meter 1</a>`);
            if (b.electricity_meter_image_2) links.push(`<a href="${b.electricity_meter_image_2}" target="_blank" class="text-brand">Meter 2</a>`);
            existing.innerHTML = links.length
                ? `<span class="text-muted-soft small">Current: ${links.join(' | ')} (upload to replace)</span>`
                : `<span class="text-muted-soft small">No meter images currently attached</span>`;
            calculateEditTotal();
            editBillModal?.show();
        } catch (error) {
            showToast("Error loading bill: " + error.message, "danger");
        }
    };

    function calculateEditTotal() {
        const rent = Number(document.getElementById("editBillRent")?.value || 0);
        const elec = Number(document.getElementById("editBillElectricity")?.value || 0);
        const maint = Number(document.getElementById("editBillMaintenance")?.value || 0);
        const other = Number(document.getElementById("editBillOther")?.value || 0);
        const el = document.getElementById("editBillTotalDisplay");
        if (el) el.textContent = fmtINR(rent + elec + maint + other);
    }

    ["editBillRent", "editBillElectricity", "editBillMaintenance", "editBillOther"].forEach(id => {
        document.getElementById(id)?.addEventListener("input", calculateEditTotal);
    });

    document.getElementById("editMeterUploadBtn")?.addEventListener("click", () => {
        document.getElementById("editMeterUploadInput").click();
    });

    document.getElementById("editMeterUploadInput")?.addEventListener("change", function() {
        if (this.files.length > 0) {
            const selected = Array.from(this.files).slice(0, 2);
            editMeterImageFiles = editMeterImageFiles.concat(selected).slice(0, 2);
            const previewEl = document.getElementById("editMeterPreview");
            previewEl.innerHTML = "";
            previewEl.classList.remove("d-none");
            document.getElementById("editMeterUploadStatus").innerHTML =
                `<i class="bi bi-check-circle-fill text-success me-1"></i> ${editMeterImageFiles.length} new image(s)`;
            editMeterImageFiles.forEach((file, index) => {
                const reader = new FileReader();
                reader.onload = function(e) {
                    const wrap = document.createElement("div");
                    wrap.className = "d-inline-flex align-items-start gap-1";
                    wrap.innerHTML = `
                        <img src="${e.target.result}" alt="Meter ${index + 1}" style="max-width:160px;max-height:120px;border-radius:8px;border:1px solid var(--border);">
                        <button type="button" class="btn btn-sm btn-outline-danger" data-idx="${index}"><i class="bi bi-x"></i></button>`;
                    wrap.querySelector("button").addEventListener("click", function() {
                        editMeterImageFiles.splice(parseInt(this.getAttribute("data-idx"), 10), 1);
                        document.getElementById("editMeterUploadInput").dispatchEvent(new Event("change"));
                        if (editMeterImageFiles.length === 0) {
                            previewEl.innerHTML = "";
                            previewEl.classList.add("d-none");
                            document.getElementById("editMeterUploadStatus").textContent = "No new image selected";
                        }
                    });
                    previewEl.appendChild(wrap);
                };
                reader.readAsDataURL(file);
            });
            this.value = "";
        }
    });

    document.getElementById("editBillAttachBtn")?.addEventListener("click", () => {
        document.getElementById("editBillAttachInput").click();
    });
    document.getElementById("editBillAttachInput")?.addEventListener("change", function() {
        if (this.files.length > 0) {
            editBillAttachment = this.files[0];
            document.getElementById("editBillAttachmentStatus").innerHTML =
                `<i class="bi bi-paperclip me-1"></i> ${lkEsc(editBillAttachment.name)}`;
        }
    });

    document.getElementById("editBillForm")?.addEventListener("submit", async function(e) {
        e.preventDefault();
        const btn = this.querySelector('button[type="submit"]');
        const originalText = btn.innerHTML;
        LOADER.show(btn, 'Saving...');
        try {
            const billId = document.getElementById("editBillId").value;
            const data = {
                rent_amount: Number(document.getElementById("editBillRent").value || 0),
                electricity_amount: Number(document.getElementById("editBillElectricity").value || 0),
                maintenance_amount: Number(document.getElementById("editBillMaintenance").value || 0),
                other_charges: Number(document.getElementById("editBillOther").value || 0),
                other_charges_note: (document.getElementById("editBillOtherNote")?.value || '').trim() || null,
                clear_meter_1: document.getElementById("editClearMeter1")?.checked ? '1' : '0',
                clear_meter_2: document.getElementById("editClearMeter2")?.checked ? '1' : '0'
            };
            if (data.rent_amount < 0) {
                showToast("Rent cannot be negative.", "warning");
                LOADER.hide(btn); btn.innerHTML = originalText; return;
            }
            const files = {};
            if (editMeterImageFiles.length > 0) files.meterImage = editMeterImageFiles;
            if (editBillAttachment) files.paymentQr = editBillAttachment;
            const res = await API.bills.update(billId, data, files);
            if (res.success) {
                showToast(res.message || "Bill updated successfully.", "success");
                editBillModal?.hide();
                loadData();
            } else {
                showToast(res.message || "Failed to update bill.", "danger");
            }
        } catch (error) {
            showToast("Error updating bill: " + error.message, "danger");
        }
        LOADER.hide(btn);
        btn.innerHTML = originalText;
    });

    window.deleteBill = async function(billId) {
        if (!canDeleteBills) {
            showToast("You don't have permission to delete bills.", "warning");
            return;
        }
        if (!confirm("Remove this bill from active records? Paid bills and bills with payments cannot be deleted. This action is logged.")) {
            return;
        }
        try {
            const res = await API.bills.delete(billId);
            if (res.success) {
                showToast(res.message || "Bill deleted successfully.", "success");
                try { detailModal.hide(); } catch (e) {}
                loadData();
            } else {
                showToast(res.message || "Failed to delete bill.", "danger");
            }
        } catch (error) {
            showToast("Error deleting bill: " + error.message, "danger");
        }
    };

    // ============================================
    // CREATE BILL
    // ============================================
    let billAttachment = null;
    let meterImageFiles = []; // up to 2 files
    let billEligibleTenants = [];

    function getBillSelectedTenantIds() {
        return [...document.querySelectorAll('#billTenantList input[name="billTenantChoice"]:checked')]
            .map(el => String(el.value));
    }

    function syncBillTenantSelect() {
        const select = document.getElementById("billTenant");
        const ids = new Set(getBillSelectedTenantIds());
        if (select) {
            select.innerHTML = billEligibleTenants.map(t =>
                `<option value="${t.id}" ${ids.has(String(t.id)) ? "selected" : ""}>${lkEsc(t.full_name || "Tenant")}</option>`
            ).join("");
        }
        const count = document.getElementById("billTenantCount");
        if (count) count.textContent = `${ids.size} selected`;
        updateBillModeNotice?.();
        renderSelectedTenantOutstanding();
    }

    function renderSelectedTenantOutstanding() {
        const panel = document.getElementById("billTenantOutstanding");
        if (!panel) return;
        const ids = new Set(getBillSelectedTenantIds());
        const selected = billEligibleTenants.filter(t => ids.has(String(t.id)));
        const owing = selected.filter(t => (parseFloat(t.outstanding_amount) || 0) > 0);
        if (!owing.length) {
            panel.classList.add("d-none");
            panel.innerHTML = "";
            return;
        }
        panel.classList.remove("d-none");
        panel.innerHTML = `
          <div class="d-flex align-items-start gap-2">
            <i class="bi bi-exclamation-triangle-fill text-warning mt-1"></i>
            <div class="flex-grow-1">
              <div class="fw-semibold">Outstanding balance found for ${owing.length} selected tenant${owing.length === 1 ? "" : "s"}</div>
              <div class="small text-muted-soft">Existing unpaid bills will remain separate. Review the balances below before creating this bill.</div>
              <div class="small mt-2">Outstanding balances are shown per tenant below. Shared group bills may be associated with more than one tenant, so balances are not combined into a potentially misleading total.</div>
              <div class="mt-2 small">${owing.map(t => `<div class="d-flex justify-content-between gap-3 py-1 border-top"><span>${lkEsc(t.full_name || "Tenant")}</span><strong class="text-danger">${fmtINR(t.outstanding_amount || 0)} <span class="text-muted-soft fw-normal">(${fmtINR(Math.max((parseFloat(t.outstanding_amount) || 0) - (parseFloat(t.outstanding_fine_amount) || 0), 0))} + ${fmtINR(t.outstanding_fine_amount || 0)} fine)</span></strong></div>`).join("")}</div>
            </div>
          </div>`;
    }

    function renderBillTenantList() {
        const pgId = String(document.getElementById("billCreatePg")?.value || "");
        const roomId = String(document.getElementById("billCreateRoom")?.value || "");
        const term = String(document.getElementById("billTenantSearch")?.value || "").trim().toLowerCase();
        const list = document.getElementById("billTenantList");
        if (!list) return;

        const eligible = billEligibleTenants.filter(t => {
            if (pgId && String(t.pg_id) !== pgId) return false;
            if (roomId && roomId !== "all" && String(t.room_id) !== roomId) return false;
            if (!term) return true;
            return [t.full_name, t.email, t.phone, t.pg_name, t.room_number]
                .some(v => String(v || "").toLowerCase().includes(term));
        });

        if (!eligible.length) {
            list.innerHTML = `<div class="text-muted-soft small p-2">No active tenants match the selected PG/room.</div>`;
            syncBillTenantSelect();
            return;
        }

        const selected = new Set(getBillSelectedTenantIds());
        // Billing is room-based: every active tenant in the selected room is
        // automatically included. The backend enforces the same rule.
        if (roomId && roomId !== "all") {
            eligible.forEach(t => selected.add(String(t.id)));
        }
        list.innerHTML = eligible.map(t => {
            const last = t.last_billing_month ? `Last billed ${t.last_billing_month}` : "Never billed";
            const outstanding = parseFloat(t.outstanding_amount) || 0;
            const outstandingFine = parseFloat(t.outstanding_fine_amount) || 0;
            return `
              <label class="d-flex align-items-center gap-2 p-2 rounded-2 bill-tenant-option" style="cursor:pointer;">
                <input class="form-check-input mt-0" type="checkbox" name="billTenantChoice"
                       value="${t.id}" ${selected.has(String(t.id)) ? "checked" : ""}>
                <span class="flex-grow-1">
                  <span class="fw-semibold">${lkEsc(t.full_name || "Tenant")}</span>
                  <span class="text-muted-soft small d-block">${lkEsc(t.pg_name || "PG")} · Room ${lkEsc(t.room_number || "—")} · ${last}</span>
                  ${outstanding > 0 ? `<span class="small d-block text-danger mt-1"><i class="bi bi-exclamation-circle me-1"></i>Outstanding ${fmtINR(outstanding)} · Without fine ${fmtINR(Math.max(outstanding - outstandingFine, 0))} · Fine ${fmtINR(outstandingFine)}</span>` : `<span class="small d-block text-success mt-1"><i class="bi bi-check-circle me-1"></i>No outstanding bill</span>`}
                </span>
              </label>`;
        }).join("");

        list.querySelectorAll('input[name="billTenantChoice"]').forEach(cb => {
            cb.addEventListener("change", syncBillTenantSelect);
        });
        syncBillTenantSelect();
    }

    function populateBillCreatePgs() {
        const select = document.getElementById("billCreatePg");
        if (!select) return;
        // IMPORTANT: the PG selector must show ALL active/available PGs.
        // Eligibility is applied only after the admin selects a PG, when
        // rooms and tenants are populated. A PG must not disappear merely
        // because it currently has no eligible/unpaid tenants.
        const pgs = (allPgs || [])
            .filter(p => p && (p.is_active === undefined || p.is_active === null || Number(p.is_active) !== 0))
            .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));

        select.innerHTML = `<option value="">Select PG...</option>` +
            pgs.map(p => `<option value="${p.id}">${lkEsc(p.name)}</option>`).join("");
    }

    function populateBillCreateRooms() {
        const pgId = String(document.getElementById("billCreatePg")?.value || "");
        const roomSelect = document.getElementById("billCreateRoom");
        if (!roomSelect) return;

        const rooms = [...new Map(
            billEligibleTenants
                .filter(t => pgId && String(t.pg_id) === pgId && t.room_id)
                .map(t => [String(t.room_id), t])
        ).values()].sort((a, b) => String(a.room_number || "").localeCompare(String(b.room_number || ""), undefined, {numeric:true}));

        roomSelect.disabled = !pgId;
        roomSelect.innerHTML = pgId
            ? `<option value="">Select room...</option>` +
              rooms.map(r => `<option value="${r.room_id}">Room ${lkEsc(r.room_number || "—")}</option>`).join("")
            : `<option value="">Select a PG first...</option>`;

        roomSelect.value = "";
    }

    document.getElementById("createBillModal")?.addEventListener("show.bs.modal", async function(e) {
        if (!canAddBills) {
            e.preventDefault();
            showToast("You don't have permission to create bills.", "warning");
            return;
        }

        try {
            const res = await API.bills.unpaidTenants();
            billEligibleTenants = (res.success && Array.isArray(res.data)) ? res.data : [];

            populateBillCreatePgs();
            const pgSelect = document.getElementById("billCreatePg");
            const roomSelect = document.getElementById("billCreateRoom");
            if (pgSelect) pgSelect.value = "";
            if (roomSelect) {
                roomSelect.disabled = true;
                roomSelect.innerHTML = `<option value="">Select a PG first...</option>`;
            }
            document.querySelector('input[name="billCreationMode"][value="split"]').checked = true;
            document.getElementById("billCreationModeWrap")?.classList.add("d-none");
            document.getElementById("groupBillNotice")?.classList.add("d-none");
            document.getElementById("billTenantSearch").value = "";
            document.getElementById("billTenantList").innerHTML =
                `<div class="text-muted-soft small p-2">Select a PG first.</div>`;
            syncBillTenantSelect();
        } catch (error) {
            showToast("Error loading unpaid tenants.", "danger");
        }

        billAttachment = null;
        meterImageFiles = [];
        rentStatus = {}; rentChoice = {}; rentStatusKey = ""; rentStatusLoaded = false;
        const monthInput = document.getElementById("billBillingMonth");
        if (monthInput) {
            const n = new Date();
            monthInput.value = `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}`;
        }
        document.getElementById("billPaymentDetailsSource").value = "pg";
        document.getElementById("manualPaymentDetailsWrap").classList.add("d-none");
        document.getElementById("billPaymentBankName").value = "";
        document.getElementById("billPaymentHolderName").value = "";
        document.getElementById("billPaymentAccountNumber").value = "";
        document.getElementById("billPaymentIfsc").value = "";
        document.getElementById("billPaymentUpi").value = "";
        document.getElementById("billAttachmentStatus").textContent = "No file attached";
        document.getElementById("meterUploadStatus").textContent = "No image uploaded";
        const previewEl = document.getElementById("meterPreview");
        previewEl.innerHTML = "";
        previewEl.classList.add("d-none");
        document.getElementById("meterUploadInput").value = "";
        calculateRoomRent();
    });

    document.getElementById("billCreatePg")?.addEventListener("change", function() {
        populateBillCreateRooms();
        // Selecting a PG resets the tenant selection to only this PG.
        document.querySelectorAll('#billTenantList input[name="billTenantChoice"]').forEach(cb => cb.checked = false);
        syncBillTenantSelect();
        renderBillTenantList();
        calculateRoomRent();
        updateBillingTypeVisibility();
        loadRentStatus();
    });

    document.getElementById("billCreateRoom")?.addEventListener("change", function() {
        // Room selection is a filter; Select All controls the actual tenant selection.
        document.querySelectorAll('#billTenantList input[name="billTenantChoice"]').forEach(cb => cb.checked = false);
        syncBillTenantSelect();
        renderBillTenantList();
        calculateRoomRent();
        loadRentStatus();
    });

    function updateBillingTypeVisibility() {
        const wrap = document.getElementById("billCreationModeWrap");
        const notice = document.getElementById("groupBillNotice");
        const tenants = getSelectedRoomTenants();
        const isSharedRoom = tenants.length > 1;

        if (wrap) wrap.classList.toggle("d-none", !isSharedRoom);
        if (!isSharedRoom) {
            const splitRadio = document.querySelector('input[name="billCreationMode"][value="split"]');
            if (splitRadio) splitRadio.checked = true;
            if (notice) notice.classList.add("d-none");
        }

        const helper = document.getElementById("billSplitHelper");
        if (helper) helper.classList.toggle("d-none", !isSharedRoom);
    }

    document.querySelectorAll('input[name="billCreationMode"]').forEach(radio => {
        radio.addEventListener("change", function() {
            updateBillingTypeVisibility();
            calculateRoomRent();
        });
    });

    function updateBillModeNotice() {
        updateBillingTypeVisibility();
    }

    document.getElementById("billTenantSearch")?.addEventListener("input", renderBillTenantList);

    document.getElementById("billSelectAllTenants")?.addEventListener("click", function() {
        document.querySelectorAll('#billTenantList input[name="billTenantChoice"]').forEach(cb => cb.checked = true);
        syncBillTenantSelect();
    });

    document.getElementById("billClearTenants")?.addEventListener("click", function() {
        document.querySelectorAll('#billTenantList input[name="billTenantChoice"]').forEach(cb => cb.checked = false);
        syncBillTenantSelect();
    });

    document.getElementById("billPaymentDetailsSource")?.addEventListener("change", function() {
        document.getElementById("manualPaymentDetailsWrap")?.classList.toggle("d-none", this.value !== "manual");
    });

    function getSelectedRoomTenants() {
        const pgId = String(document.getElementById("billCreatePg")?.value || "");
        const roomId = String(document.getElementById("billCreateRoom")?.value || "");
        return billEligibleTenants.filter(t =>
            pgId && roomId && String(t.pg_id) === pgId && String(t.room_id) === roomId
        );
    }

    function getBillMode() {
        const tenants = getSelectedRoomTenants();
        if (tenants.length <= 1) return "individual";
        return document.querySelector('input[name="billCreationMode"]:checked')?.value === "full" ? "full" : "split";
    }

    // ---------- Rent on / off, per tenant ----------
    // rentStatus: tenantId -> { state: paid|billed|due, note, partial_till } for the chosen room + month.
    let rentStatus = {};
    let rentChoice = {};          // tenantId -> true (charge rent) / false; only what the admin changed
    let rentStatusKey = "";
    let rentStatusLoaded = false;

    const statusOf = (id) => rentStatus[String(id)] || { state: "due" };
    const chargesRent = (id) => (rentChoice[String(id)] !== undefined ? rentChoice[String(id)] : statusOf(id).state === "due");

    /** Each tenant's share of the room rent, split the same way as the server (last one takes the paise). */
    function rentShares(tenants) {
        const roomRent = Number(tenants[0]?.room_rent || 0);
        const n = tenants.length || 1;
        const base = Math.floor(Math.round(roomRent * 100) / n) / 100;
        return tenants.map((t, i) => (i === n - 1 ? Math.round((roomRent - base * (n - 1)) * 100) / 100 : base));
    }

    function chargedRent(tenants) {
        const shares = rentShares(tenants);
        return Math.round(tenants.reduce((sum, t, i) => sum + (chargesRent(t.id) ? shares[i] : 0), 0) * 100) / 100;
    }

    async function loadRentStatus() {
        const roomId = String(document.getElementById("billCreateRoom")?.value || "");
        const month = document.getElementById("billBillingMonth")?.value || "";
        const key = roomId && month ? `${roomId}|${month}` : "";
        if (key === rentStatusKey) return;
        rentStatusKey = key;
        rentStatus = {}; rentChoice = {}; rentStatusLoaded = false;
        calculateRoomRent();
        if (!key) return;
        try {
            const res = await API.bills.rentStatus(roomId, month);
            if (key !== rentStatusKey) return; // the admin already picked something else
            (res.data || []).forEach(s => { rentStatus[String(s.tenant_id)] = s; });
            rentStatusLoaded = true;
        } catch (error) {
            if (key !== rentStatusKey) return;
            rentStatusKey = ""; // allow another try
            showToast("Could not check who has already paid rent. The server will still leave paid rent out.", "warning");
        }
        calculateRoomRent();
    }

    function renderRentPeople(tenants) {
        const box = document.getElementById("billRentPeople");
        const master = document.getElementById("billIncludeRent");
        const help = document.getElementById("billRentHelp");
        if (!box || !master) return;
        const on = tenants.filter(t => chargesRent(t.id)).length;
        master.disabled = !tenants.length;
        master.checked = !tenants.length || on > 0;
        master.indeterminate = on > 0 && on < tenants.length;

        const paid = tenants.filter(t => statusOf(t.id).state !== "due");
        if (help) {
            help.textContent = !tenants.length ? "The selected room's rent (set in the tenant form or PG Management)."
                : on === 0 ? (paid.length ? "Rent is left out. This bill carries only the charges below." : "Rent is left out of this bill.")
                : on < tenants.length ? "Rent is charged only to the ticked tenants."
                : `Room rent ${fmtINR(Number(tenants[0].room_rent || 0))} is included.`;
        }

        const show = tenants.length > 1 || paid.length > 0 || tenants.some(t => statusOf(t.id).partial_till);
        box.classList.toggle("d-none", !show);
        const shares = rentShares(tenants);
        box.innerHTML = !show ? "" : tenants.map((t, i) => {
            const s = statusOf(t.id);
            const label = s.state !== "due" ? s.note
                : s.partial_till ? `Paid only up to ${formatDate(s.partial_till)}` : "Rent due";
            return `<label class="brp-row">
                <input class="form-check-input mt-0" type="checkbox" data-rent-tenant="${t.id}" ${chargesRent(t.id) ? "checked" : ""}>
                <span class="brp-name"><strong>${lkEsc(t.full_name || "Tenant")}</strong>
                    <span class="d-block small text-muted-soft">Rent share ${fmtINR(shares[i])}</span></span>
                <span class="brp-state ${s.state !== "due" ? "is-paid" : ""}">${lkEsc(label || "")}</span>
            </label>`;
        }).join("");
    }

    /** Charging somebody who already paid must be a deliberate choice. */
    function setRentChoice(tenants, include) {
        const again = include ? tenants.filter(t => statusOf(t.id).state !== "due" && !chargesRent(t.id)) : [];
        if (again.length && !confirm(`${again.map(t => `${t.full_name}: ${statusOf(t.id).note}`).join("\n")}\n\nCharge rent again?`)) {
            tenants = tenants.filter(t => !again.includes(t));
        }
        tenants.forEach(t => { rentChoice[String(t.id)] = include; });
        calculateRoomRent();
    }

    document.getElementById("billIncludeRent")?.addEventListener("change", function () {
        const tenants = getSelectedRoomTenants();
        // Ticking the main box charges everyone who still owes rent; paid tenants are ticked one by one.
        const due = tenants.filter(t => statusOf(t.id).state === "due");
        setRentChoice(this.checked ? (due.length ? due : tenants) : tenants, this.checked);
    });
    document.getElementById("billRentPeople")?.addEventListener("change", (ev) => {
        const id = ev.target?.getAttribute?.("data-rent-tenant");
        if (!id) return;
        setRentChoice(getSelectedRoomTenants().filter(t => String(t.id) === id), ev.target.checked);
    });
    document.getElementById("billBillingMonth")?.addEventListener("change", loadRentStatus);

    function calculateRoomRent() {
        const tenants = getSelectedRoomTenants();
        const mode = getBillMode();
        const rentEl = document.getElementById("billRent");
        const notice = document.getElementById("groupBillNotice");

        updateBillingTypeVisibility();

        renderRentPeople(tenants);

        if (!tenants.length) {
            rentEl.value = "";
            if (notice) notice.classList.add("d-none");
            calculateTotal();
            return;
        }

        // Rent belongs to the ROOM: charged once on a full bill, divided equally on a split bill.
        const roomRent = Number(tenants[0].room_rent || 0);
        const rentOnBill = chargedRent(tenants);
        rentEl.value = rentOnBill.toFixed(2);
        rentEl.readOnly = true;
        rentEl.title = "Taken from the room's rent";

        const electricity = Number(document.getElementById("billElectricity")?.value || 0);
        const maintenance = Number(document.getElementById("billMaintenance")?.value || 0);
        const other = Number(document.getElementById("billOther")?.value || 0);
        const roomTotal = rentOnBill + electricity + maintenance + other;
        const sharedExtras = (electricity + maintenance + other) / tenants.length;

        if (notice && tenants.length > 1) {
            notice.classList.remove("d-none");
            if (mode === "full") {
                notice.textContent = `Full room bill: ${fmtINR(roomTotal)} (rent ${fmtINR(rentOnBill)} charged once for the room, plus charges). Any one tenant's verified payment settles the shared bill for all ${tenants.length} tenants.`;
            } else {
                const shares = rentShares(tenants);
                const lines = tenants.map((t, i) => {
                    const own = (chargesRent(t.id) ? shares[i] : 0) + sharedExtras;
                    return `${t.full_name}: ${own > 0 ? fmtINR(own) : "no bill"}`;
                });
                notice.textContent = `Split room bill. Charges are divided equally and rent goes only to ticked tenants: ${lines.join(' | ')}.`;
            }
        } else if (notice) {
            notice.classList.add("d-none");
        }

        const elecLabel = document.getElementById("billElectricityLabel");
        const maintLabel = document.getElementById("billMaintenanceLabel");
        const otherLabel = document.getElementById("billOtherLabel");
        const suffix = tenants.length > 1 ? " (room total)" : "";
        if (elecLabel) elecLabel.textContent = `Electricity bill (INR)${suffix}`;
        if (maintLabel) maintLabel.textContent = `Maintenance fee (INR)${suffix}`;
        if (otherLabel) otherLabel.textContent = `Other charges (INR)${suffix}`;

        calculateTotal();
    }

    function calculateTotal() {
        const tenants = getSelectedRoomTenants();
        const mode = getBillMode();
        const rent = Number(document.getElementById("billRent")?.value || 0);
        const elec = Number(document.getElementById("billElectricity")?.value || 0);
        const maint = Number(document.getElementById("billMaintenance")?.value || 0);
        const other = Number(document.getElementById("billOther")?.value || 0);

        // The form fields are room-level amounts for a shared room. In Split
        // mode the preview must match the actual per-tenant bill, not only split rent.
        let total = rent + elec + maint + other;
        // Split mode: the preview shows the room total (see the per-tenant lines in the notice above).
        document.getElementById("billTotalDisplay").textContent = fmtINR(total);
    }

    document.getElementById("billElectricity")?.addEventListener("input", calculateRoomRent);
    document.getElementById("billMaintenance")?.addEventListener("input", calculateRoomRent);
    document.getElementById("billOther")?.addEventListener("input", calculateRoomRent);

    document.getElementById("billAttachBtn")?.addEventListener("click", () => {
        document.getElementById("billAttachInput").click();
    });

    document.getElementById("billAttachInput")?.addEventListener("change", function() {
        if (this.files.length > 0) {
            billAttachment = this.files[0];
            document.getElementById("billAttachmentStatus").innerHTML = `<i class="bi bi-paperclip me-1"></i> ${lkEsc(billAttachment.name)}`;
        }
    });

    document.getElementById("meterUploadBtn")?.addEventListener("click", () => {
        document.getElementById("meterUploadInput").click();
    });

    function renderMeterPreviews() {
        const previewEl = document.getElementById("meterPreview");
        previewEl.innerHTML = "";
        if (meterImageFiles.length === 0) {
            previewEl.classList.add("d-none");
            document.getElementById("meterUploadStatus").textContent = "No image uploaded";
            return;
        }
        previewEl.classList.remove("d-none");
        const names = meterImageFiles.map(f => f.name).join(", ");
        document.getElementById("meterUploadStatus").innerHTML =
            `<i class="bi bi-check-circle-fill text-success me-1"></i> ${meterImageFiles.length} image${meterImageFiles.length > 1 ? "s" : ""}: ${names}`;

        meterImageFiles.forEach((file, index) => {
            const reader = new FileReader();
            reader.onload = function(e) {
                const wrap = document.createElement("div");
                wrap.className = "d-inline-flex align-items-start gap-1";
                wrap.innerHTML = `
                    <img src="${e.target.result}" alt="Meter image ${index + 1}" style="max-width:200px;max-height:150px;border-radius:8px;border:1px solid var(--border);">
                    <button type="button" class="btn btn-sm btn-outline-danger" data-meter-index="${index}" title="Remove"><i class="bi bi-x"></i></button>
                `;
                wrap.querySelector("button").addEventListener("click", function() {
                    const idx = parseInt(this.getAttribute("data-meter-index"), 10);
                    meterImageFiles.splice(idx, 1);
                    renderMeterPreviews();
                });
                previewEl.appendChild(wrap);
            };
            reader.readAsDataURL(file);
        });
    }

    document.getElementById("meterUploadInput")?.addEventListener("change", function() {
        if (this.files.length > 0) {
            const selected = Array.from(this.files).slice(0, 2);
            // Merge with existing, cap at 2
            const combined = meterImageFiles.concat(selected).slice(0, 2);
            meterImageFiles = combined;
            if (this.files.length > 2 || meterImageFiles.length === 2 && selected.length > 0) {
                // soft notice if user tried more than 2
            }
            renderMeterPreviews();
            this.value = ""; // allow re-selecting same file later
        }
    });

    document.getElementById("createBillForm")?.addEventListener("submit", async function(e) {
        e.preventDefault();
        const btn = this.querySelector('button[type="submit"]');
        const originalText = btn.innerHTML;
        LOADER.show(btn, 'Sending bill...');
        
        try {
            const selectedPgId = String(document.getElementById("billCreatePg")?.value || "");
            const selectedRoomId = String(document.getElementById("billCreateRoom")?.value || "");
            const tenantSelect = document.getElementById("billTenant");
            const tenantIds = [...(tenantSelect?.selectedOptions || [])].map(o => o.value).filter(Boolean);
            const rent = Number(document.getElementById("billRent").value || 0);
            const electricity = Number(document.getElementById("billElectricity").value || 0);
            const maintenance = Number(document.getElementById("billMaintenance").value || 0);
            const other = Number(document.getElementById("billOther").value || 0);
            
            if (!selectedPgId) {
                showToast("Please select a PG first.", "warning");
                LOADER.hide(btn);
                btn.innerHTML = originalText;
                return;
            }
            if (!selectedRoomId) {
                showToast("Please select a room for the selected PG.", "warning");
                LOADER.hide(btn);
                btn.innerHTML = originalText;
                return;
            }
            if (!tenantIds.length) {
                showToast("Select a room with active tenants.", "warning");
                LOADER.hide(btn);
                btn.innerHTML = originalText;
                return;
            }
            
            const billingMonth = document.getElementById("billBillingMonth")?.value || '';
            const roomTenants = getSelectedRoomTenants();
            const billMode = roomTenants.length > 1 ? (document.querySelector('input[name="billCreationMode"]:checked')?.value || "split") : "split";
            if (!roomTenants.length || tenantIds.length !== roomTenants.length) {
                showToast("All active tenants in the selected room must be included.", "warning");
                LOADER.hide(btn); btn.innerHTML = originalText; return;
            }
            if (billingMonth && rent + electricity + maintenance + other <= 0) {
                showToast("There is nothing to bill. Include rent or enter a charge.", "warning");
                LOADER.hide(btn);
                btn.innerHTML = originalText;
                return;
            }
            if (!billingMonth) {
                showToast("Please select a billing month.", "warning");
                LOADER.hide(btn);
                btn.innerHTML = originalText;
                return;
            }
            const paymentDetailsSource = document.getElementById("billPaymentDetailsSource")?.value || "pg";
            const paymentBankName = document.getElementById("billPaymentBankName")?.value.trim() || "";
            const paymentHolderName = document.getElementById("billPaymentHolderName")?.value.trim() || "";
            const paymentAccountNumber = document.getElementById("billPaymentAccountNumber")?.value.trim() || "";
            const paymentIfsc = document.getElementById("billPaymentIfsc")?.value.trim().toUpperCase() || "";
            const paymentUpi = document.getElementById("billPaymentUpi")?.value.trim() || "";
            if (paymentDetailsSource === "manual" && (!paymentBankName || !paymentHolderName || !paymentAccountNumber || !paymentIfsc)) {
                showToast("Complete Bank Name, Account Holder Name, Account Number and IFSC are required for manual payment details.", "warning");
                LOADER.hide(btn); btn.innerHTML = originalText; return;
            }
            if (billMode === "full" && tenantIds.length > 1) {
                const confirmed = confirm(`Create ONE shared group bill for ${tenantIds.length} selected tenants?\n\nAny one of these tenants can pay it, and that payment will settle the bill for the entire group.`);
                if (!confirmed) { LOADER.hide(btn); btn.innerHTML = originalText; return; }
            }

            const data = {
                tenant_ids: JSON.stringify(tenantIds),
                pg_id: selectedPgId,
                room_id: selectedRoomId,
                rent_amount: rent,
                electricity_amount: electricity,
                maintenance_amount: maintenance,
                other_charges: other,
                other_charges_note: (document.getElementById('billOtherNote')?.value || '').trim() || null,
                billing_month: billingMonth,
                payment_details_source: paymentDetailsSource,
                payment_bank_name: paymentBankName,
                payment_account_holder_name: paymentHolderName,
                payment_account_number: paymentAccountNumber,
                payment_ifsc_code: paymentIfsc,
                payment_upi_id: paymentUpi,
                bill_mode: billMode === "full" ? "group" : "split",
                // Only send a choice once the paid status is known; otherwise the server decides.
                ...(rentStatusLoaded ? {
                    rent_excluded_tenant_ids: JSON.stringify(roomTenants.filter(t => !chargesRent(t.id)).map(t => t.id)),
                    rent_override_tenant_ids: JSON.stringify(roomTenants.filter(t => statusOf(t.id).state !== "due" && chargesRent(t.id)).map(t => t.id))
                } : {}),
                ...(window.LKElec ? window.LKElec.payload() : {})
            };
            
            const files = {};
            if (meterImageFiles.length > 0) files.meterImage = meterImageFiles;
            if (billAttachment) files.paymentQr = billAttachment;
            
            const res = await API.bills.create(data, files);
            if (res.success) {
                showToast(res.message || "Bill sent successfully.", "success");
                createBillModal.hide();
                loadData();
            } else {
                showToast(res.message || "Failed to send bill.", "danger");
            }
        } catch (error) {
            showToast("Error creating bill: " + error.message, "danger");
        }
        LOADER.hide(btn);
        btn.innerHTML = originalText;
    });

    // ============================================
    // FINE ADJUSTMENT - NEW FEATURE
    // ============================================

    /**
     * Open fine adjustment modal for a bill
     */
    window.openFineAdjust = async function(billId) {
        if (!canEditBills) {
            showToast("You don't have permission to adjust fines.", "warning");
            return;
        }

        try {
            const res = await API.bills.getById(billId);
            if (!res.success || !res.data) {
                showToast("Bill not found.", "danger");
                return;
            }

            const bill = res.data;
            const currentFine = parseFloat(bill.fine_amount) || 0;

            if (currentFine <= 0) {
                showToast("This bill has no fine to adjust.", "warning");
                return;
            }

            document.getElementById("fineAdjustBillId").value = bill.id;
            document.getElementById("fineCurrentAmount").textContent = `₹${currentFine.toFixed(2)}`;
            document.getElementById("fineNewAmount").value = currentFine;
            document.getElementById("fineNewAmount").max = currentFine;
            document.getElementById("fineReason").value = "";
            document.getElementById("fineAdjustError").classList.add("d-none");

            fineAdjustModal.show();
        } catch (error) {
            showToast("Error loading bill: " + error.message, "danger");
        }
    };

    // Validate fine amount on input
    document.getElementById("fineNewAmount")?.addEventListener("input", function() {
        const max = parseFloat(this.max) || 0;
        const val = parseFloat(this.value) || 0;
        const errorEl = document.getElementById("fineAdjustError");
        
        if (val < 0) {
            this.value = 0;
        }
        if (val > max) {
            this.value = max;
            errorEl.textContent = `Fine amount cannot exceed current fine (₹${max.toFixed(2)})`;
            errorEl.classList.remove("d-none");
        } else {
            errorEl.classList.add("d-none");
        }
    });

    // Submit fine adjustment
    document.getElementById("fineAdjustForm")?.addEventListener("submit", async function(e) {
        e.preventDefault();
        const btn = this.querySelector('button[type="submit"]');
        const errorEl = document.getElementById("fineAdjustError");
        errorEl.classList.add("d-none");

        const billId = document.getElementById("fineAdjustBillId").value;
        const newFine = parseFloat(document.getElementById("fineNewAmount").value) || 0;
        const currentFine = parseFloat(document.getElementById("fineCurrentAmount").textContent.replace(/[₹,]/g, '')) || 0;
        const reason = document.getElementById("fineReason").value.trim();

        if (!reason) {
            errorEl.textContent = "Please provide a reason for this adjustment.";
            errorEl.classList.remove("d-none");
            return;
        }

        if (newFine > currentFine) {
            errorEl.textContent = `New fine amount cannot exceed current fine (₹${currentFine.toFixed(2)})`;
            errorEl.classList.remove("d-none");
            return;
        }

        if (newFine === currentFine) {
            errorEl.textContent = "New fine amount is same as current. No adjustment needed.";
            errorEl.classList.remove("d-none");
            return;
        }

        if (!confirm(`Adjust fine from ₹${currentFine.toFixed(2)} to ₹${newFine.toFixed(2)}? This action will be logged and the tenant will be notified.`)) {
            return;
        }

        LOADER.show(btn, 'Adjusting...');

        try {
            const res = await API.bills.fineAdjustment.adjust(billId, {
                new_fine_amount: newFine,
                reason: reason
            });

            if (res.success) {
                showToast(res.message || "Fine adjusted successfully.", "success");
                fineAdjustModal.hide();
                loadData();
                // Refresh detail view if open
                if (currentBillId) {
                    openBillDetail(currentBillId);
                }
            } else {
                showToast(res.message || "Failed to adjust fine.", "danger");
            }
        } catch (error) {
            showToast("Error adjusting fine: " + error.message, "danger");
        }

        LOADER.hide(btn);
    });

    /**
     * Show fine adjustment history in bill detail
     */
    async function showFineAdjustmentHistory(billId) {
        try {
            const res = await API.bills.fineAdjustment.getHistory(billId);
            const container = document.getElementById("fineAdjustHistoryContainer");
            
            if (!container) return;
            
            if (!res.success || !res.data || res.data.length === 0) {
                container.innerHTML = `<div class="text-muted-soft small">No fine adjustments recorded.</div>`;
                return;
            }

            container.innerHTML = `
                <div class="table-responsive">
                    <table class="table table-sm mb-0">
                        <thead>
                            <tr>
                                <th>Date</th>
                                <th>Admin</th>
                                <th>Old Fine</th>
                                <th>New Fine</th>
                                <th>Reason</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${res.data.map(a => `
                                <tr>
                                    <td>${formatDateTime(a.adjusted_at)}</td>
                                    <td>${a.admin_name || 'Unknown'}</td>
                                    <td>${fmtINR(a.old_fine_amount)}</td>
                                    <td>${fmtINR(a.new_fine_amount)}</td>
                                    <td class="small">${a.reason || '—'}</td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        } catch (error) {
            const container = document.getElementById("fineAdjustHistoryContainer");
            if (container) {
                container.innerHTML = `<div class="text-muted-soft small">Error loading history.</div>`;
            }
        }
    }

    // ============================================
    // TAB SWITCHING
    // ============================================
    function switchMainTab(tab, updateHash = true) {
        activeSubTab = tab;
        document.querySelectorAll('.main-tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });
        
        const billsContent = document.getElementById('billsTabContent');
        const proofsContent = document.getElementById('proofsTabContent');
        if (billsContent) billsContent.style.display = tab === 'bills' ? 'block' : 'none';
        if (proofsContent) proofsContent.style.display = tab === 'proofs' ? 'block' : 'none';
        
        const pageTitleEl = document.querySelector('.page-title');
        const pageSubEl = document.querySelector('.page-sub');
        
        if (tab === 'proofs') {
            if (pageTitleEl) pageTitleEl.textContent = 'Payment Proofs';
            if (pageSubEl) pageSubEl.textContent = 'Verify and manage tenant payment submissions';
            if (updateHash && window.location.hash !== '#proofs') {
                history.replaceState(null, '', 'bills.html#proofs');
            }
            loadProofs();
        } else {
            if (pageTitleEl) pageTitleEl.textContent = 'Bills';
            if (pageSubEl) pageSubEl.textContent = 'Track rent status and manage collections across all tenants';
            if (updateHash && window.location.hash === '#proofs') {
                history.replaceState(null, '', 'bills.html');
            }
        }

        // Keep sidebar active state in sync
        document.querySelectorAll('.side-nav a, .side-nav .nav-link, .sidebar a').forEach(a => {
            const href = a.getAttribute('href') || '';
            a.classList.remove('active');
            if (tab === 'proofs' && href.includes('#proofs')) {
                a.classList.add('active');
            } else if (tab === 'bills' && (href === 'bills.html' || href.endsWith('/bills.html'))) {
                a.classList.add('active');
            }
        });
    }

    document.querySelectorAll('.main-tab-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            switchMainTab(this.dataset.tab, true);
        });
    });

    // Handle menu navigation Bills <-> Payment Proofs without full reload
    window.addEventListener('hashchange', function() {
        if (window.location.hash === '#proofs') {
            switchMainTab('proofs', false);
        } else {
            switchMainTab('bills', false);
        }
    });

    // Intercept sidebar clicks when already on bills.html so hash changes apply
    document.addEventListener('click', function(e) {
        const link = e.target.closest('a');
        if (!link) return;
        const href = link.getAttribute('href') || '';
        const isBillsPage = window.location.pathname.endsWith('bills.html') || window.location.pathname.endsWith('/bills');
        if (!isBillsPage) return;

        if (href === 'bills.html#proofs' || href.endsWith('bills.html#proofs')) {
            e.preventDefault();
            if (window.location.hash !== '#proofs') {
                history.pushState(null, '', 'bills.html#proofs');
            }
            switchMainTab('proofs', false);
            return;
        }
        if (href === 'bills.html' || href.endsWith('/bills.html')) {
            e.preventDefault();
            if (window.location.hash) {
                history.pushState(null, '', 'bills.html');
            }
            switchMainTab('bills', false);
            return;
        }
    });

    // ============================================
    // SEARCH
    // ============================================
    LKSearch.bind(document.getElementById("billSearch"), (_raw, prep) => {
        billSearchPrep = prep;
        renderTabs();
        renderTable();
    });

    document.getElementById("billClearFilters")?.addEventListener("click", resetBillFilters);

    function populateProofRoomFilter() {
        const select = document.getElementById("proofRoomFilter");
        if (!select) return;
        const rooms = [...new Set(proofData.map(p => p.room_number).filter(Boolean).map(String))]
            .sort((a,b) => a.localeCompare(b, undefined, { numeric: true }));
        if (proofRoomSel !== "all" && !rooms.includes(proofRoomSel)) proofRoomSel = "all";
        select.innerHTML = `<option value="all">All Rooms</option>` +
            rooms.map(r => `<option value="${lkEsc(r)}">Room ${lkEsc(r)}</option>`).join("");
        select.value = proofRoomSel;
    }

    // ============================================
    // PROOF SEARCH
    // ============================================
    LKSearch.bind(document.getElementById("proofSearch"), (_raw, prep) => {
        proofSearchPrep = prep;
        renderProofTable();
    });

    document.getElementById("proofClearFilters")?.addEventListener("click", () => {
        proofSearchPrep = null; proofRoomSel = "all";
        const si = document.getElementById("proofSearch"); if (si) { si.value = ""; si.dispatchEvent(new Event("input")); }
        const rf = document.getElementById("proofRoomFilter"); if (rf) rf.value = "all";
        const needsReload = selectedProofPgId !== "all" || currentProofFilter !== "all";
        selectedProofPgId = "all"; currentProofFilter = "all";
        const pg = document.getElementById("proofPgFilter"); if (pg) pg.value = "all";
        if (needsReload) loadProofs(); else renderProofTable();
    });

    // ============================================
    // PG FILTER LISTENERS
    // ============================================
    document.getElementById("billPgFilter")?.addEventListener("change", function() {
        selectedBillPgId = this.value || "all";
        loadData();
    });

    document.getElementById("billRoomFilter")?.addEventListener("change", function() {
        billRoomSel = this.value || "all";
        renderTabs();
        renderTable();
    });

    document.getElementById("billMonthFilter")?.addEventListener("change", function() {
        billMonthSel = this.value || "all";
        renderTabs();
        renderTable();
    });

    document.getElementById("proofRoomFilter")?.addEventListener("change", function() {
        proofRoomSel = this.value || "all";
        renderProofTable();
    });

    document.getElementById("proofPgFilter")?.addEventListener("change", function() {
        selectedProofPgId = this.value || "all";
        loadProofs();
    });

    // ============================================
    // HASH CHECK FOR PROOFS TAB
    // ============================================
    if (window.location.hash === '#proofs') {
        setTimeout(() => {
            switchMainTab('proofs', false);
        }, 100);
    }

    // ============================================
    // INIT - Load bills tab by default
    // ============================================
    LKUI.onRefresh(async () => { await Promise.all([loadData(), activeSubTab === 'proofs' ? loadProofs() : Promise.resolve()]); });
    (async function init() {
        const qs = new URLSearchParams(window.location.search);
        const q = qs.get('q');
        if (q) { const el = document.getElementById('billSearch'); if (el) el.value = q; }
        await loadPgs();
        await loadData();
        if (q) { billSearchPrep = LKSearch.prepare(q); document.getElementById('billSearch')?.dispatchEvent(new Event('input')); renderTabs(); renderTable(); }
        if (qs.get('new') === '1' && canAddBills) { bootstrap.Modal.getOrCreateInstance(document.getElementById('createBillModal')).show(); history.replaceState(null, '', 'bills.html'); }
        if (window.location.hash !== '#proofs') {
            switchMainTab('bills', false);
        }
    })();
});