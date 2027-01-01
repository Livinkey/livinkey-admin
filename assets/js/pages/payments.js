// Livinkey Admin - Payments Management
// Full backend integration for payment links and transactions

document.addEventListener("DOMContentLoaded", () => {
    renderLayout("payments", "Payments", "Manage payment links and transaction history");

    const canEditBills = Permissions.canEdit('bills');
    const canViewBills = Permissions.canView('bills');

    let tenants = [];
    let selectedTenantId = null;
    let selectedPgId = "all";
    let allTransactions = [];
    let allPgs = [];

    // ============================================
    // LOAD PGS FOR DROPDOWN
    // ============================================
    async function loadPgs() {
        try {
            const res = await API.pgs.getAll();
            if (res.success) {
                allPgs = res.data || [];
                populatePgFilter();
            }
        } catch (error) {
            console.error("Error loading PGs:", error);
        }
    }

    function populatePgFilter() {
        const select = document.getElementById("paymentPgFilter");
        if (!select) return;
        select.innerHTML = `<option value="all">All PGs</option>` +
            allPgs.map(p => `<option value="${p.id}">${lkEsc(p.name)}</option>`).join("");
    }

    // ============================================
    // LOAD TENANTS FOR DROPDOWN
    // ============================================
    let tenantSequence = 0;

    async function loadTenants(pgId = null) {
        const sequence = ++tenantSequence;
        try {
            const params = { role: 'tenant' };
            if (pgId && pgId !== "all") {
                params.pg_id = pgId;
            }
            const res = await API.tenants.getAll(params);
            if (sequence !== tenantSequence) return;
            if (res.success) {
                tenants = res.data || [];
                populatePaymentRoomFilter();
                populateTenantDropdown();
                await loadPaymentHistory();
            } else {
                showToast("Failed to load tenants", "danger");
            }
        } catch (error) {
            console.error("Error loading tenants:", error);
        }
    }

    // Room numbers repeat between PGs, so a room is identified by PG + number.
    const roomKey = (x) => `${x.pg_id}|${x.room_number}`;

    function populateTenantDropdown() {
        const select = document.getElementById("paymentTenantFilter");
        if (!select) return;
        const room = document.getElementById("paymentRoomFilter")?.value || "";
        const list = room ? tenants.filter(t => roomKey(t) === room) : tenants;
        if (!list.some(t => String(t.id) === String(selectedTenantId))) selectedTenantId = null;
        select.innerHTML = `<option value="">All Tenants</option>` +
            list.map(t => `<option value="${t.id}">${lkEsc(t.full_name)} — ${lkEsc(t.pg_name || 'N/A')} Room ${lkEsc(t.room_number || 'N/A')}</option>`).join("");
        select.value = selectedTenantId || "";
    }

    function populatePaymentRoomFilter() {
        const select = document.getElementById("paymentRoomFilter");
        if (!select) return;
        const current = select.value || "";
        const rooms = new Map();
        tenants.filter(t => t.room_number).forEach(t => {
            rooms.set(roomKey(t), selectedPgId === "all" ? `${t.pg_name || 'N/A'} · Room ${t.room_number}` : `Room ${t.room_number}`);
        });
        const sorted = [...rooms].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }));
        select.innerHTML = `<option value="">All Rooms</option>` +
            sorted.map(([key, label]) => `<option value="${lkEsc(key)}">${lkEsc(label)}</option>`).join("");
        select.value = rooms.has(current) ? current : "";
    }

    // Payment history of many tenants in a few requests (500 tenants each).
    // An API that has not been updated yet answers 404: then ask tenant by tenant, 6 at a time.
    async function fetchHistories(list) {
        if (!list.length) return [];
        try {
            const chunks = [];
            for (let i = 0; i < list.length; i += 500) chunks.push(list.slice(i, i + 500));
            const answers = await Promise.all(chunks.map(c => API.payments.historyBulk(c.map(t => t.id))));
            const data = Object.assign({}, ...answers.map(a => a.data));
            return list.map(tenant => ({ tenant, res: { success: true, data: data[tenant.id] || {} } }));
        } catch (error) {
            if (!error || error.status !== 404) throw error;
            const out = new Array(list.length);
            let next = 0;
            await Promise.all(Array.from({ length: Math.min(6, list.length) }, async () => {
                while (next < list.length) {
                    const i = next++;
                    out[i] = await API.payments.history(list[i].id)
                        .then(res => ({ tenant: list[i], res }))
                        .catch(err => ({ tenant: list[i], res: null, err }));
                }
            }));
            return out;
        }
    }

    // ============================================
    // BUILD ROWS (same rules for one tenant or all of them)
    // ============================================
    // Each row gets:  _type   = which table it came from (used for the receipt link)
    //                 _method = online | qr_code | cash | proof
    //                 _status = success | pending | failed | rejected | voided
    function toRow(p, type, tenant) {
        const method = String(p.payment_method || '').toLowerCase();
        const raw = String(p.status || '').toLowerCase();

        let _method = type;
        if (type === 'online' || type === 'gateway') {
            if (method === 'cash') _method = 'cash';
            else if (method === 'payment_proof') _method = 'proof';
            else if (method === 'qr_code') _method = 'qr_code';
            else _method = 'online';
        }

        let _status = 'pending';
        if (type === 'online') _status = 'success';            // ledger rows are money received (they have no status column)
        else if (type === 'gateway') _status = 'failed';
        else if (['verified', 'success', 'completed', 'paid'].includes(raw)) _status = 'success';
        else if (raw === 'rejected') _status = 'rejected';
        else if (raw === 'cancelled') _status = 'voided';
        else if (raw === 'failed') _status = 'failed';

        return {
            ...p,
            _type: type,
            _method,
            _status,
            _display_type: _method === 'cash' ? 'Cash Payment' : _method === 'proof' ? 'Payment Proof' : 'Online Payment',
            _own: Number(p.tenant_id) === Number(tenant.id),   // the tenant who actually made it
            tenant_name: tenant.full_name,
            tenant_email: tenant.email,
            tenant_phone: tenant.phone,
            tenant_id: tenant.id,
            pg_name: tenant.pg_name || 'N/A',
            pg_id: tenant.pg_id,
            room_number: tenant.room_number || 'N/A'
        };
    }

    function buildRows(results) {
        let rows = [];
        results.forEach(({ tenant, res }) => {
            if (!res || !res.success || !res.data) return;
            const d = res.data;
            rows = rows.concat(
                (d.online_payments || []).map(p => toRow(p, 'online', tenant)),
                (d.cash_payments || []).map(p => toRow(p, 'cash', tenant)),
                (d.payment_proofs || []).map(p => toRow(p, 'proof', tenant)),
                (d.transactions || [])
                    .filter(p => p.status === 'failed' || p.status === 'cancelled')
                    .map(p => toRow(p, 'gateway', tenant))
            );
        });

        // A cash payment also has a CASH-<id> ledger row: the cash record is the real one.
        const cashIds = new Set(rows.filter(t => t._type === 'cash').map(t => String(t.id)));
        // A pending/verified proof also creates a ledger row: the proof is the real one.
        // (A rejected proof must not hide a payment that really was received.)
        const proofKeys = new Set(rows
            .filter(t => t._type === 'proof' && t._status !== 'rejected' && t.transaction_id)
            .map(t => String(t.transaction_id)));

        rows = rows.filter(t => {
            if (t._type !== 'online' || !t.transaction_id) return true;
            const ref = String(t.transaction_id);
            if (ref.startsWith('CASH-') && cashIds.has(ref.slice(5))) return false;
            return !proofKeys.has(ref);
        });

        // Group-shared rows come back once per roommate: keep one, preferably under whoever paid.
        const unique = new Map();
        rows.forEach(t => {
            const key = `${t._type}:${t.id}`;
            if (!unique.has(key) || (t._own && !unique.get(key)._own)) unique.set(key, t);
        });

        return [...unique.values()].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    // ============================================
    // LOAD PAYMENT HISTORY (all tenants, or the selected one)
    // ============================================
    let loadSequence = 0;

    async function loadPaymentHistory() {
        // A newer request (filter changed while loading) always wins.
        const sequence = ++loadSequence;
        try {
            const list = selectedTenantId
                ? tenants.filter(t => String(t.id) === String(selectedTenantId))
                : tenants;

            PAGE_LOADER.element(document.getElementById("paymentHistoryWrap"), "Loading transactions...");
            document.getElementById("paymentEmpty").classList.add("d-none");

            const results = await fetchHistories(list);
            if (sequence !== loadSequence) return;

            const failedLoads = results.filter(r => !r.res || !r.res.success).length;
            if (failedLoads) showToast(`Could not load ${failedLoads} tenant(s); totals are incomplete.`, "warning");

            allTransactions = buildRows(results);
            applyFilters();
        } catch (error) {
            if (sequence !== loadSequence) return;
            console.error("Load payment history error:", error);
            allTransactions = [];
            applyFilters();
            showToast("Error loading payment history: " + error.message, "danger");
        }
    }

    function renderPaymentHistory(transactions) {
        const container = document.getElementById("paymentHistoryWrap");
        const empty = document.getElementById("paymentEmpty");
        
        if (!transactions || transactions.length === 0) {
            container.innerHTML = '';
            empty.classList.remove("d-none");
            return;
        }
        empty.classList.add("d-none");

        container.innerHTML = `
        <table class="data-table lk-pro tenants-v2 bills-v2">
            <thead><tr>
                <th>Tenant</th>
                <th>Stay</th>
                <th>Payment</th>
                <th>Reference</th>
                <th>Status</th>
                <th class="text-end">Actions</th>
            </tr></thead>
            <tbody>
                ${transactions.map(t => `
                <tr>
                    <td data-label="Tenant">
                        <div class="person">
                            <span class="avatar-circle" aria-hidden="true">${lkEsc(String(t.tenant_name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase()).join(''))}</span>
                            <div class="person-body cell-stack">
                                <span class="cs-main">${lkEsc(t.tenant_name || '—')}</span>
                                <span class="cs-sub ellip" title="${lkEsc(t.tenant_email || '')}"><i class="bi bi-envelope"></i> ${lkEsc(t.tenant_email || '—')}</span>
                                <span class="cs-sub"><i class="bi bi-telephone"></i> ${lkEsc(t.tenant_phone || '—')}</span>
                            </div>
                        </div>
                    </td>
                    <td data-label="Stay"><div class="cell-stack">
                        <span class="cs-main">${lkEsc(t.pg_name || '—')}</span>
                        <span class="cs-sub"><i class="bi bi-door-closed"></i> Room ${lkEsc(t.room_number || '—')}</span>
                        ${t.billing_month ? `<span class="cs-sub"><i class="bi bi-calendar3"></i> ${lkEsc(t.billing_month)}</span>` : ''}
                    </div></td>
                    <td data-label="Payment"><div class="cell-stack">
                        <span class="cs-main">${fmtINR(t.amount || t.amount_paid || 0)}</span>
                        <div class="cell-chips"><span class="chip ${t._method === 'cash' ? 'chip-amber' : t._method === 'proof' ? 'chip-gray' : 'chip-blue'}">${t._display_type}</span></div>
                        <span class="cs-sub">${lkEsc(t.payment_method || t._method)}</span>
                    </div></td>
                    <td data-label="Reference"><div class="cell-stack">
                        <span class="cs-main">Bill #${lkEsc(t.bill_id || 'N/A')}</span>
                        <span class="cs-sub"><code>${lkEsc(t.transaction_id || 'N/A')}</code></span>
                    </div></td>
                    <td data-label="Status"><div class="cell-stack">
                        <div class="cell-chips">${getPaymentStatusBadge(t._status)}</div>
                        <span class="cs-sub">${formatDateTime(t.created_at)}</span>
                    </div></td>
                    <td class="text-end col-actions" data-label="Actions">
                        ${t._status === 'success' ? `<button class="btn-icon" title="View Receipt" onclick="viewReceipt('${t.id}', '${t._type}')"><i class="bi bi-receipt"></i></button>` : '—'}
                    </td>
                </tr>
                `).join("")}
            </tbody>
        </table>`;
    }

    const STATUS_BADGES = {
        success: ['status-success', 'Success'],
        pending: ['status-pending', 'Pending'],
        failed: ['status-failed', 'Failed'],
        rejected: ['status-failed', 'Rejected'],
        voided: ['status-failed', 'Voided']
    };

    // "Failed" covers every payment that did not count: gateway failures, rejected proofs, voided cash.
    const statusGroup = (status) => (status === 'rejected' || status === 'voided') ? 'failed' : status;

    function getTxnAmount(t) {
        const raw = t.amount ?? t.amount_paid ?? 0;
        const n = parseFloat(raw);
        return Number.isFinite(n) ? n : 0;
    }

    function updateStats(transactions) {
        const count = { success: 0, pending: 0, failed: 0 };
        const amount = { success: 0, pending: 0, failed: 0 };

        transactions.forEach(t => {
            const group = statusGroup(t._status);
            count[group]++;
            amount[group] += getTxnAmount(t);
        });

        document.getElementById("statTotal").textContent = transactions.length;
        document.getElementById("statSuccess").textContent = count.success;
        document.getElementById("statPending").textContent = count.pending;
        document.getElementById("statFailed").textContent = count.failed;

        document.getElementById("statAmountPaid").textContent = fmtINR(amount.success);
        document.getElementById("statAmountPending").textContent = fmtINR(amount.pending);
        document.getElementById("statAmountFailed").textContent = fmtINR(amount.failed);
    }

    function getPaymentStatusBadge(status) {
        const [colorClass, label] = STATUS_BADGES[status] || STATUS_BADGES.pending;
        return `<span class="status-badge ${colorClass}">${label}</span>`;
    }

    // ============================================
    // VIEW RECEIPT
    // ============================================
    window.viewReceipt = function(id, type) {
        const token = Auth.getTokenFromStorage();
        if (!token) {
            showToast("Please login to view receipts.", "warning");
            return;
        }
        window.openAuthorizedUrl(`/payments/receipt/${type}/${id}`);
    };

    // ============================================
    // GENERATE PAYMENT LINK FOR TENANT
    // ============================================
    document.getElementById("generatePaymentLinkBtn")?.addEventListener("click", async function() {
        const tenantId = document.getElementById("paymentTenantFilter").value;
        if (!tenantId) {
            showToast("Please select a tenant first.", "warning");
            return;
        }

        try {
            const billsRes = await API.bills.getByTenant(tenantId);
            if (!billsRes.success || !billsRes.data || billsRes.data.length === 0) {
                showToast("No bills found for this tenant.", "warning");
                return;
            }

            const unpaidBill = billsRes.data.find(b => b.status === 'unpaid' || b.status === 'partially_paid' || b.status === 'delayed');
            if (!unpaidBill) {
                showToast("No unpaid bills found for this tenant.", "warning");
                return;
            }

            const btn = this;
            const originalText = btn.innerHTML;
            LOADER.show(btn, 'Generating...');

            const res = await API.payments.generateLink(unpaidBill.id);
            if (res.success) {
                showToast(res.message || "Payment link generated and sent to tenant.", "success");
                if (res.data?.payment_options?.qr_code) {
                    showQRCode(res.data.payment_options.qr_code, res.data.payment_options.total_due);
                }
                // Refresh the current view
                loadPaymentHistory();
            } else {
                showToast(res.message || "Failed to generate payment link.", "danger");
            }
            LOADER.hide(btn);
            btn.innerHTML = originalText;
        } catch (error) {
            showToast("Error: " + error.message, "danger");
            LOADER.hide(btn);
        }
    });

    function showQRCode(qrUrl, amount) {
        const modal = new bootstrap.Modal(document.getElementById("qrCodeModal"));
        document.getElementById("qrCodeImage").src = qrUrl;
        document.getElementById("qrCodeAmount").textContent = fmtINR(amount);
        modal.show();
    }

    // ============================================
    // FILTERS
    // ============================================
    document.getElementById("paymentPgFilter")?.addEventListener("change", function() {
        selectedPgId = this.value;
        // Reset tenant and room filters when PG changes
        selectedTenantId = null;
        document.getElementById("paymentRoomFilter").value = "";

        // Load tenants based on selected PG
        loadTenants(selectedPgId);
    });

    document.getElementById("paymentTenantFilter")?.addEventListener("change", function() {
        selectedTenantId = this.value || null;
        loadPaymentHistory();
    });

    document.getElementById("paymentStatusFilter")?.addEventListener("change", function() {
        applyFilters();
    });

    document.getElementById("paymentGatewayFilter")?.addEventListener("change", function() {
        applyFilters();
    });

    document.getElementById("paymentRoomFilter")?.addEventListener("change", function() {
        const previous = selectedTenantId;
        populateTenantDropdown();
        // The chosen tenant is not in this room: load everyone again
        if (previous !== selectedTenantId) loadPaymentHistory();
        else applyFilters();
    });

    function applyFilters() {
        const statusFilter = document.getElementById("paymentStatusFilter").value;
        const gatewayFilter = document.getElementById("paymentGatewayFilter").value;
        const roomFilter = document.getElementById("paymentRoomFilter")?.value || "";
        
        let filtered = [...allTransactions];
        
        if (roomFilter) {
            filtered = filtered.filter(t => roomKey(t) === roomFilter);
        }

        if (statusFilter) {
            // "failed" includes rejected and voided; those two can also be picked on their own
            filtered = filtered.filter(t => t._status === statusFilter || statusGroup(t._status) === statusFilter);
        }

        if (gatewayFilter) {
            // "Online" includes QR code payments
            filtered = filtered.filter(t => t._method === gatewayFilter ||
                (gatewayFilter === 'online' && t._method === 'qr_code'));
        }

        renderPaymentHistory(filtered);
        updateStats(filtered);
    }

    // ============================================
    // REFRESH
    // ============================================
    document.getElementById("refreshPaymentsBtn")?.addEventListener("click", function() {
        loadPaymentHistory();
    });

    // ============================================
    // PG FILTER CLEAR
    // ============================================
    document.getElementById("paymentPgFilterClear")?.addEventListener("click", function() {
        const select = document.getElementById("paymentPgFilter");
        if (select) {
            select.value = "all";
            selectedPgId = "all";
            // Reset tenant and room filters
            selectedTenantId = null;
            document.getElementById("paymentRoomFilter").value = "";
            loadTenants("all");
        }
    });

    // ============================================
    // INIT
    // ============================================
    async function init() {
        await Promise.all([loadPgs(), loadTenants("all")]);
    }

    // Refreshing keeps the chosen PG, room and tenant.
    async function reload() {
        await loadPgs();
        const pgSelect = document.getElementById("paymentPgFilter");
        if (pgSelect) pgSelect.value = selectedPgId;
        await loadTenants(selectedPgId);
    }

    LKUI.onRefresh(() => reload());
    init();
});