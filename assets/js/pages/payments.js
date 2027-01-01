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
    let isLoadingAll = false;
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
    async function loadTenants(pgId = null) {
        try {
            const params = { role: 'tenant' };
            if (pgId && pgId !== "all") {
                params.pg_id = pgId;
            }
            const res = await API.tenants.getAll(params);
            if (res.success) {
                tenants = res.data || [];
                populateTenantDropdown();
                populatePaymentRoomFilter();
                // Load all tenants by default
                await loadAllTenantsPaymentHistory(pgId, tenants);
            }
        } catch (error) {
            console.error("Error loading tenants:", error);
        }
    }

    function populateTenantDropdown() {
        const select = document.getElementById("paymentTenantFilter");
        if (!select) return;
        select.innerHTML = `<option value="">All Tenants</option>` +
            tenants.map(t => `<option value="${t.id}">${lkEsc(t.full_name)} — ${lkEsc(t.pg_name || 'N/A')} Room ${lkEsc(t.room_number || 'N/A')}</option>`).join("");
    }

    function populatePaymentRoomFilter() {
        const select = document.getElementById("paymentRoomFilter");
        if (!select) return;
        const current = select.value || "";
        const rooms = [...new Set(tenants.map(t => t.room_number).filter(Boolean))]
            .sort((a,b) => String(a).localeCompare(String(b)));
        select.innerHTML = `<option value="">All Rooms</option>` +
            rooms.map(r => `<option value="${String(r)}">Room ${String(r)}</option>`).join("");
        select.value = current;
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
    // LOAD ALL TENANTS PAYMENT HISTORY
    // ============================================
    async function loadAllTenantsPaymentHistory(pgId = null, known = null) {
        if (isLoadingAll) return;
        isLoadingAll = true;
        
        try {
            let allTenants = known;
            if (!allTenants) {
                const params = { role: 'tenant' };
                if (pgId && pgId !== "all") {
                    params.pg_id = pgId;
                }
                const tenantsRes = await API.tenants.getAll(params);
                if (!tenantsRes.success) {
                    showToast("Failed to load tenants", "danger");
                    isLoadingAll = false;
                    return;
                }
                allTenants = tenantsRes.data || [];
            }
            let allTxns = [];
            
            // Show loading state
            PAGE_LOADER.element(document.getElementById("paymentHistoryWrap"), "Loading all transactions...");
            
            const results = await fetchHistories(allTenants);
            
            results.forEach(({ tenant, res }) => {
                if (res && res.success && res.data) {
                    // Legacy INITIAL-RENT ledger rows (cash method, no cash_payments row)
                    // should display as verified Cash Payment, not pending Online Payment.
                    const online = (res.data.online_payments || []).map(p => {
                        const isInitialRentCash =
                            String(p.payment_method || '').toLowerCase() === 'cash' &&
                            String(p.transaction_id || '').startsWith('INITIAL-RENT-');
                        if (isInitialRentCash) {
                            return {
                                ...p,
                                status: 'verified',
                                _type: 'cash',
                                _display_type: 'Cash Payment',
                                _gateway: 'cash',
                                tenant_name: tenant.full_name,
                                tenant_id: tenant.id,
                                pg_name: tenant.pg_name || 'N/A',
                                pg_id: tenant.pg_id,
                                room_number: tenant.room_number || 'N/A'
                            };
                        }
                        return {
                            ...p,
                            _type: 'online',
                            _display_type: 'Online Payment',
                            _gateway: p.payment_method || 'online',
                            tenant_name: tenant.full_name,
                            tenant_id: tenant.id,
                            pg_name: tenant.pg_name || 'N/A',
                            pg_id: tenant.pg_id,
                            room_number: tenant.room_number || 'N/A'
                        };
                    });
                    const cash = (res.data.cash_payments || []).map(p => ({
                        ...p,
                        _type: 'cash',
                        _display_type: 'Cash Payment',
                        _gateway: 'cash',
                        tenant_name: tenant.full_name,
                        tenant_id: tenant.id,
                        pg_name: tenant.pg_name || 'N/A',
                        pg_id: tenant.pg_id,
                        room_number: tenant.room_number || 'N/A'
                    }));
                    const proof = (res.data.payment_proofs || []).map(p => ({
                        ...p,
                        _type: 'proof',
                        _display_type: 'Payment Proof',
                        _gateway: 'proof',
                        tenant_name: tenant.full_name,
                        tenant_id: tenant.id,
                        pg_name: tenant.pg_name || 'N/A',
                        pg_id: tenant.pg_id,
                        room_number: tenant.room_number || 'N/A'
                    }));
                    allTxns = [...allTxns, ...online, ...cash, ...proof];
                }
            });
            
            // Cash payments may also have a CASH-<cash_payment_id> ledger row.
            // The cash record is the canonical payment lifecycle record, so hide
            // that accounting mirror from the Payments Management list.
            const allCashIds = new Set(allTxns.filter(t => t._type === 'cash').map(t => String(t.id)));
            allTxns = allTxns.filter(t => !(
                t._type === 'online' &&
                t.transaction_id &&
                String(t.transaction_id).startsWith('CASH-') &&
                allCashIds.has(String(t.transaction_id).slice(5))
            ));

            // A verified payment proof also creates a bill_payments ledger row.
            // The proof is the lifecycle record (pending -> verified), so don't show
            // the ledger row as a second payment in Payments Management.
            const proofKeys = new Set(
                allTxns
                    .filter(t => t._type === 'proof' && t.transaction_id)
                    .map(t => String(t.transaction_id))
            );
            allTxns = allTxns.filter(t => !(
                t._type === 'online' &&
                t.transaction_id &&
                proofKeys.has(String(t.transaction_id))
            ));

            // The same group-shared proof/cash/bill-payment row is returned for
            // every tenant in the group. Keep exactly one UI record per DB row.
            const seenPaymentRows = new Set();
            allTxns = allTxns.filter(t => {
                const key = `${t._type}:${t.id}`;
                if (seenPaymentRows.has(key)) return false;
                seenPaymentRows.add(key);
                return true;
            });

            allTxns.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
            allTransactions = allTxns;
            
            // Apply any active filters
            applyFilters();
            
        } catch (error) {
            console.error("Error loading all payments:", error);
            showToast("Error loading all payment history", "danger");
        } finally {
            isLoadingAll = false;
        }
    }

    // ============================================
    // LOAD PAYMENT HISTORY - SINGLE TENANT
    // ============================================
    async function loadPaymentHistory(tenantId = null) {
        try {
            const id = tenantId || selectedTenantId;
            if (!id) {
                // If no tenant selected, load all with current PG filter
                await loadAllTenantsPaymentHistory(selectedPgId);
                return;
            }

            // Show loading state
            PAGE_LOADER.element(document.getElementById("paymentHistoryWrap"), "Loading transactions...");

            const res = await API.payments.history(id);
            if (res.success && res.data) {
                // Get tenant name for display
                const tenant = tenants.find(t => t.id === id);
                const tenantName = tenant ? tenant.full_name : 'N/A';
                const pgName = tenant ? tenant.pg_name : 'N/A';
                const pgId = tenant ? tenant.pg_id : null;
                
                // Legacy INITIAL-RENT ledger rows should show as verified Cash Payment.
                const onlinePayments = (res.data.online_payments || []).map(p => {
                    const isInitialRentCash =
                        String(p.payment_method || '').toLowerCase() === 'cash' &&
                        String(p.transaction_id || '').startsWith('INITIAL-RENT-');
                    if (isInitialRentCash) {
                        return {
                            ...p,
                            status: 'verified',
                            _type: 'cash',
                            _display_type: 'Cash Payment',
                            _gateway: 'cash',
                            tenant_name: tenantName,
                            tenant_id: id,
                            pg_name: pgName,
                            pg_id: pgId,
                            room_number: tenant ? tenant.room_number : 'N/A'
                        };
                    }
                    return {
                        ...p,
                        _type: 'online',
                        _display_type: 'Online Payment',
                        _gateway: p.payment_method || 'online',
                        tenant_name: tenantName,
                        tenant_id: id,
                        pg_name: pgName,
                        pg_id: pgId,
                        room_number: tenant ? tenant.room_number : 'N/A'
                    };
                });
                const cashPayments = (res.data.cash_payments || []).map(p => ({
                    ...p,
                    _type: 'cash',
                    _display_type: 'Cash Payment',
                    _gateway: 'cash',
                    tenant_name: tenantName,
                    tenant_id: id,
                    pg_name: pgName,
                    pg_id: pgId,
                    room_number: tenant ? tenant.room_number : 'N/A'
                }));
                const paymentProofs = (res.data.payment_proofs || []).map(p => ({
                    ...p,
                    _type: 'proof',
                    _display_type: 'Payment Proof',
                    _gateway: 'proof',
                    tenant_name: tenantName,
                    tenant_id: id,
                    pg_name: pgName,
                    pg_id: pgId,
                    room_number: tenant ? tenant.room_number : 'N/A'
                }));
                
                let combined = [...onlinePayments, ...cashPayments, ...paymentProofs];
                const proofKeys = new Set(
                    paymentProofs
                        .filter(t => t.transaction_id)
                        .map(t => String(t.transaction_id))
                );
                combined = combined.filter(t => !(
                    t._type === 'online' &&
                    t.transaction_id &&
                    proofKeys.has(String(t.transaction_id))
                ));

                const cashIds = new Set(combined.filter(t => t._type === 'cash').map(t => String(t.id)));
                combined = combined.filter(t => !(
                    t._type === 'online' &&
                    t.transaction_id &&
                    String(t.transaction_id).startsWith('CASH-') &&
                    cashIds.has(String(t.transaction_id).slice(5))
                ));
                const seenPaymentRows = new Set();
                combined = combined.filter(t => {
                    const key = `${t._type}:${t.id}`;
                    if (seenPaymentRows.has(key)) return false;
                    seenPaymentRows.add(key);
                    return true;
                });

                allTransactions = combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
                
                // Apply any active filters
                applyFilters();
            } else {
                showToast(res.message || "Failed to load payment history.", "danger");
            }
        } catch (error) {
            console.error("Load payment history error:", error);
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

        // Tenant identity is essential on the Payments page.
        // Always show it, even when the current filter contains only one tenant.
        const showTenantColumn = true;

        // Check if we're showing multiple PGs
        const showPgColumn = transactions.some(t => {
            const pgIds = new Set(transactions.map(t => t.pg_id));
            return pgIds.size > 1;
        });

        container.innerHTML = `
        <table class="data-table">
            <thead><tr>
                ${showPgColumn ? '<th>PG</th>' : ''}
                ${showTenantColumn ? '<th>Tenant</th>' : ''}
                <th>Room</th>
                <th>Bill ID</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Gateway/Method</th>
                <th>Transaction ID</th>
                <th>Status</th>
                <th>Date</th>
                <th class="text-end">Actions</th>
            </tr></thead>
            <tbody>
                ${transactions.map(t => `
                <tr>
                    ${showPgColumn ? `<td><strong>${lkEsc(t.pg_name || 'N/A')}</strong></td>` : ''}
                    ${showTenantColumn ? `<td><strong>${lkEsc(t.tenant_name || 'N/A')}</strong><div class="small text-muted-soft">ID: ${t.tenant_id || 'N/A'}</div></td>` : ''}
                    <td>${t.room_number ? `Room ${t.room_number}` : 'N/A'}</td>
                    <td>#${t.bill_id || 'N/A'}</td>
                    <td><span class="chip ${t._type === 'online' ? 'chip-blue' : t._type === 'cash' ? 'chip-amber' : 'chip-gray'}">${t._display_type || 'N/A'}</span></td>
                    <td>${fmtINR(t.amount || t.amount_paid || 0)}</td>
                    <td><span class="chip chip-gray">${t.payment_method || t._gateway || 'N/A'}</span></td>
                    <td><code class="small">${t.transaction_id || t._type || 'N/A'}</code></td>
                    <td>${getPaymentStatusBadge(t.status, t._type)}</td>
                    <td>${formatDateTime(t.created_at)}</td>
                    <td class="text-end">
                        <button class="btn-icon" title="View Receipt" onclick="viewReceipt('${t.id}', '${t._type}')"><i class="bi bi-receipt"></i></button>
                    </td>
                </tr>
                `).join("")}
            </tbody>
        </table>`;
    }

    function isSuccessStatus(status, type) {
        const s = status || 'pending';
        if (type === 'proof' || type === 'cash') {
            return s === 'verified' || s === 'success' || s === 'completed' || s === 'paid';
        }
        return s === 'verified' || s === 'success' || s === 'completed' || s === 'paid';
    }

    function isPendingStatus(status) {
        const s = status || 'pending';
        return s === 'pending' || s === 'processing';
    }

    function isFailedStatus(status) {
        const s = status || 'pending';
        return s === 'failed' || s === 'rejected' || s === 'cancelled';
    }

    function getTxnAmount(t) {
        const raw = t.amount ?? t.amount_paid ?? 0;
        const n = parseFloat(raw);
        return Number.isFinite(n) ? n : 0;
    }

    function updateStats(transactions) {
        const total = transactions.length;
        let success = 0;
        let pending = 0;
        let failed = 0;
        let amountPaid = 0;
        let amountPending = 0;
        let amountFailed = 0;
        
        transactions.forEach(t => {
            const status = t.status || 'pending';
            const amt = getTxnAmount(t);
            if (isSuccessStatus(status, t._type)) {
                success++;
                amountPaid += amt;
            } else if (isPendingStatus(status)) {
                pending++;
                amountPending += amt;
            } else if (isFailedStatus(status)) {
                failed++;
                amountFailed += amt;
            }
        });
        
        document.getElementById("statTotal").textContent = total;
        document.getElementById("statSuccess").textContent = success;
        document.getElementById("statPending").textContent = pending;
        document.getElementById("statFailed").textContent = failed;

        const paidEl = document.getElementById("statAmountPaid");
        const pendEl = document.getElementById("statAmountPending");
        const failEl = document.getElementById("statAmountFailed");
        if (paidEl) paidEl.textContent = typeof fmtINR === 'function' ? fmtINR(amountPaid) : ('₹' + amountPaid.toFixed(2));
        if (pendEl) pendEl.textContent = typeof fmtINR === 'function' ? fmtINR(amountPending) : ('₹' + amountPending.toFixed(2));
        if (failEl) failEl.textContent = typeof fmtINR === 'function' ? fmtINR(amountFailed) : ('₹' + amountFailed.toFixed(2));
    }

    function getPaymentStatusBadge(status, type) {
        let displayStatus = status || 'pending';
        let colorClass = 'status-pending';
        
        if (type === 'proof') {
            if (status === 'verified') { colorClass = 'status-success'; displayStatus = 'Verified'; }
            else if (status === 'rejected') { colorClass = 'status-failed'; displayStatus = 'Rejected'; }
            else { colorClass = 'status-pending'; displayStatus = 'Pending'; }
        } else if (type === 'cash') {
            if (status === 'verified') { colorClass = 'status-success'; displayStatus = 'Verified'; }
            else if (status === 'cancelled') { colorClass = 'status-failed'; displayStatus = 'Voided'; }
            else { colorClass = 'status-pending'; displayStatus = 'Pending'; }
        } else {
            if (status === 'success' || status === 'paid') { colorClass = 'status-success'; displayStatus = 'Success'; }
            else if (status === 'processing') { colorClass = 'status-processing'; displayStatus = 'Processing'; }
            else if (status === 'failed' || status === 'cancelled') { colorClass = 'status-failed'; displayStatus = 'Failed'; }
            else if (status === 'refunded') { colorClass = 'status-refunded'; displayStatus = 'Refunded'; }
            else { colorClass = 'status-pending'; displayStatus = 'Pending'; }
        }
        
        return `<span class="status-badge ${colorClass}">${displayStatus}</span>`;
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
                const currentTenant = document.getElementById("paymentTenantFilter").value;
                if (currentTenant) {
                    loadPaymentHistory(currentTenant);
                } else {
                    loadAllTenantsPaymentHistory(selectedPgId);
                }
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
        // Reset tenant filter when PG changes
        document.getElementById("paymentTenantFilter").value = "";
        selectedTenantId = null;
        
        // Load tenants based on selected PG
        loadTenants(selectedPgId);
    });

    document.getElementById("paymentTenantFilter")?.addEventListener("change", function() {
        selectedTenantId = this.value;
        if (!this.value) {
            // Load all tenants with current PG filter
            loadAllTenantsPaymentHistory(selectedPgId);
        } else {
            // Load specific tenant
            loadPaymentHistory(this.value);
        }
    });

    document.getElementById("paymentStatusFilter")?.addEventListener("change", function() {
        applyFilters();
    });

    document.getElementById("paymentGatewayFilter")?.addEventListener("change", function() {
        applyFilters();
    });

    document.getElementById("paymentRoomFilter")?.addEventListener("change", function() {
        applyFilters();
    });

    function applyFilters() {
        const statusFilter = document.getElementById("paymentStatusFilter").value;
        const gatewayFilter = document.getElementById("paymentGatewayFilter").value;
        const roomFilter = document.getElementById("paymentRoomFilter")?.value || "";
        
        let filtered = [...allTransactions];
        
        if (roomFilter) {
            filtered = filtered.filter(t => String(t.room_number || "") === String(roomFilter));
        }

        if (statusFilter) {
            filtered = filtered.filter(t => {
                const status = t.status || 'pending';
                return status === statusFilter;
            });
        }
        
        if (gatewayFilter) {
            filtered = filtered.filter(t => {
                const gateway = t._gateway || t.payment_method || 'unknown';
                if (gatewayFilter === 'online') {
                    return gateway === 'online' || gateway === 'qr_code';
                } else if (gatewayFilter === 'cash') {
                    return gateway === 'cash';
                } else if (gatewayFilter === 'proof') {
                    return gateway === 'proof';
                } else if (gatewayFilter === 'qr_code') {
                    return gateway === 'qr_code';
                }
                return gateway === gatewayFilter;
            });
        }
        
        renderPaymentHistory(filtered);
        updateStats(filtered);
    }

    // ============================================
    // REFRESH
    // ============================================
    document.getElementById("refreshPaymentsBtn")?.addEventListener("click", function() {
        const currentTenant = document.getElementById("paymentTenantFilter").value;
        if (currentTenant) {
            loadPaymentHistory(currentTenant);
        } else {
            loadAllTenantsPaymentHistory(selectedPgId);
        }
    });

    // ============================================
    // PG FILTER CLEAR
    // ============================================
    document.getElementById("paymentPgFilterClear")?.addEventListener("click", function() {
        const select = document.getElementById("paymentPgFilter");
        if (select) {
            select.value = "all";
            selectedPgId = "all";
            // Reset tenant filter
            document.getElementById("paymentTenantFilter").value = "";
            selectedTenantId = null;
            loadTenants("all");
        }
    });

    // ============================================
    // INIT
    // ============================================
    async function init() {
        await Promise.all([loadPgs(), loadTenants("all")]);
    }

    // Refreshing keeps the chosen PG and tenant.
    async function reload() {
        const pg = selectedPgId || "all", tenant = selectedTenantId;
        await Promise.all([loadPgs(), loadTenants(pg)]);
        const pgSelect = document.getElementById("paymentPgFilter");
        if (pgSelect) pgSelect.value = pg;
        const tenantSelect = document.getElementById("paymentTenantFilter");
        if (tenant && tenantSelect) { tenantSelect.value = tenant; await loadPaymentHistory(tenant); }
    }
    
    LKUI.onRefresh(() => reload());
    init();
});