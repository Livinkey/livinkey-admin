// Livinkey Admin - Send Notifications
// Full backend integration for admin-to-tenant notifications

document.addEventListener("DOMContentLoaded", () => {
    renderLayout("notifications", "Send Notifications", "Broadcast via push, WhatsApp (primary) and email fallback");

    // Permission check
    const canViewTenants = Permissions.canView('tenants');
    if (!canViewTenants) {
        showToast("You don't have permission to send notifications.", "warning");
        document.getElementById("sendNotifBtn").disabled = true;
        return;
    }

    // State
    let recipientType = 'all';
    let selectedPGs = [];
    let selectedTenants = [];
    let allTenants = [];
    let allPGs = [];
    let historyData = [];
    let tenantSearchResults = [];

    // Stats
    let totalSent = 0;
    let recentSent = 0;

    // ============================================
    // LOAD DATA
    // ============================================
    async function loadData() {
        PAGE_LOADER.element(document.getElementById("historyList"), "Loading notification history...");
        try {
            const [tenantsRes, pgsRes, historyRes] = await Promise.all([
                API.tenants.getAll({ role: 'tenant' }),
                API.pgs.getAll(),
                API.adminNotifications.history()
            ]);

            if (tenantsRes.success) {
                allTenants = tenantsRes.data || [];
                document.getElementById('totalTenants').textContent = allTenants.length;
                // Store for search
                window.LK_ALL_TENANTS = allTenants;
            }

            if (pgsRes.success) {
                allPGs = pgsRes.data || [];
                document.getElementById('totalPGs').textContent = allPGs.length;
                populatePGSelect();
            }

            if (historyRes.success) {
                historyData = historyRes.data || [];
                // Calculate stats
                totalSent = historyData.length;
                const thirtyDaysAgo = new Date();
                thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
                recentSent = historyData.filter(h => new Date(h.sent_at) >= thirtyDaysAgo).length;
                document.getElementById('totalSent').textContent = totalSent;
                document.getElementById('recentSent').textContent = recentSent;
                renderHistory();
            }

            updateSelectedCount();
            updateSelectedItems();
        } catch (error) {
            const hist = document.getElementById("historyList");
            if (hist) hist.innerHTML = `<div class="text-center py-4 text-danger">Failed to load notification history.</div>`;
            showToast("Error loading data: " + error.message, "danger");
        }
    }

    // ============================================
    // RECIPIENT TYPE SELECTION
    // ============================================
    window.selectRecipientType = function(type) {
        recipientType = type;
        
        // Update UI
        document.querySelectorAll('.recipient-card').forEach(card => {
            card.classList.toggle('active', card.dataset.type === type);
            const radio = card.querySelector('input[type="radio"]');
            if (radio) radio.checked = card.dataset.type === type;
        });

        // Update selection area
        const selectionArea = document.getElementById('selectionArea');
        const controls = document.getElementById('selectionControls');
        const label = document.getElementById('selectionLabel');

        if (type === 'all') {
            label.textContent = 'All active tenants will receive this notification';
            controls.classList.add('d-none');
            selectedPGs = [];
            selectedTenants = [];
        } else {
            controls.classList.remove('d-none');
            if (type === 'pg') {
                label.textContent = 'Select PGs to send notifications to all their tenants';
                document.getElementById('tenantSearchArea').classList.add('d-none');
                document.getElementById('pgSelect').classList.remove('d-none');
                // Pre-select all PGs initially
                if (selectedPGs.length === 0) {
                    selectedPGs = allPGs.map(p => p.id);
                    updatePGSelectionUI();
                }
                // Refresh the tenant list for the selected PGs
                renderTenantList();
            } else {
                label.textContent = 'Select individual tenants to notify';
                document.getElementById('tenantSearchArea').classList.remove('d-none');
                document.getElementById('pgSelect').classList.add('d-none');
                // Load tenant list
                renderTenantList();
            }
        }
        
        updateSelectedCount();
        updateSelectedItems();
    };

    // ============================================
    // PG SELECTION
    // ============================================
    function populatePGSelect() {
        const select = document.getElementById('pgSelect');
        if (!select) return;
        
        // Count tenants per PG
        const pgTenantCounts = {};
        allTenants.forEach(t => {
            if (t.pg_id) {
                pgTenantCounts[t.pg_id] = (pgTenantCounts[t.pg_id] || 0) + 1;
            }
        });
        
        select.innerHTML = '<option value="">Select PG...</option>' +
            allPGs.map(p => {
                const count = pgTenantCounts[p.id] || 0;
                return `<option value="${p.id}">${lkEsc(p.name)} (${count} tenants)</option>`;
            }).join('');
    }

    window.updatePGSelection = function() {
        const select = document.getElementById('pgSelect');
        const pgId = parseInt(select.value);
        if (!pgId) return;
        
        // Add to selected PGs if not already
        if (!selectedPGs.includes(pgId)) {
            selectedPGs.push(pgId);
        }
        
        // Get all tenants in this PG and add to selected tenants
        const tenantsInPG = allTenants.filter(t => t.pg_id === pgId);
        tenantsInPG.forEach(t => {
            if (!selectedTenants.includes(t.id)) {
                selectedTenants.push(t.id);
            }
        });
        
        // Reset the select
        select.value = '';
        
        // Update UI
        updateSelectedCount();
        updateSelectedItems();
        renderTenantList();
        
        const pgName = allPGs.find(p => p.id === pgId)?.name || 'PG';
        showToast(`Added ${tenantsInPG.length} tenants from ${pgName}`, "success");
    };

    window.selectAllPGTenants = function() {
        if (recipientType !== 'pg') return;
        
        // Select all PGs
        selectedPGs = allPGs.map(p => p.id);
        
        // Get all tenant IDs from selected PGs
        const tenantIds = allTenants
            .filter(t => selectedPGs.includes(t.pg_id))
            .map(t => t.id);
        
        selectedTenants = [...new Set([...selectedTenants, ...tenantIds])];
        
        updateSelectedCount();
        updateSelectedItems();
        renderTenantList();
        showToast(`Selected all ${selectedTenants.length} tenants from all PGs`, "success");
    };

    function updatePGSelectionUI() {
        // Update the select to show selected PGs
        populatePGSelect();
        updateSelectedCount();
        updateSelectedItems();
        // Update tenant list
        renderTenantList();
    }

    // ============================================
    // TENANT SEARCH & SELECTION
    // ============================================
    window.filterTenants = function() {
        renderTenantList();
    };

    function renderTenantList() {
        const container = document.getElementById('tenantList');
        if (!container) return;
        
        const searchTerm = document.getElementById('tenantSearch')?.value?.toLowerCase() || '';
        
        let filtered = allTenants;
        
        // If in PG mode, only show tenants from selected PGs
        if (recipientType === 'pg') {
            filtered = filtered.filter(t => selectedPGs.includes(t.pg_id));
        }
        
        if (searchTerm) {
            const prep = LKSearch.prepare(searchTerm);
            filtered = filtered.filter(t => LKSearch.matches(prep, [t.full_name, t.room_number, t.pg_name, t.phone, t.email]));
        }
        
        tenantSearchResults = filtered;
        
        if (filtered.length === 0) {
            container.innerHTML = '<div class="text-muted-soft text-center py-2 small">No tenants found</div>';
            return;
        }
        
        container.innerHTML = filtered.map(t => {
            const isSelected = selectedTenants.includes(t.id);
            return `
                <div class="d-flex align-items-center justify-content-between py-1 px-2 ${isSelected ? 'bg-success bg-opacity-10' : ''}" 
                     style="border-bottom:1px solid var(--border);cursor:pointer;" 
                     onclick="toggleTenant(${t.id})">
                    <div>
                        <span class="fw-semibold">${lkEsc(t.full_name || '—')}</span>
                        <span class="text-muted-soft small ms-2">${lkEsc(t.room_number || '—')} · ${lkEsc(t.pg_name || '—')}</span>
                    </div>
                    <div>
                        ${isSelected ? '<i class="bi bi-check-circle-fill text-success"></i>' : '<i class="bi bi-circle text-muted"></i>'}
                    </div>
                </div>
            `;
        }).join('');
    }

    window.toggleTenant = function(tenantId) {
        const index = selectedTenants.indexOf(tenantId);
        if (index > -1) {
            selectedTenants.splice(index, 1);
        } else {
            selectedTenants.push(tenantId);
        }
        updateSelectedCount();
        updateSelectedItems();
        renderTenantList();
    };

    // ============================================
    // UPDATE UI HELPERS
    // ============================================
    function updateSelectedCount() {
        let count = 0;
        if (recipientType === 'all') {
            count = allTenants.length;
        } else if (recipientType === 'pg') {
            count = allTenants.filter(t => selectedPGs.includes(t.pg_id)).length;
        } else {
            count = selectedTenants.length;
        }
        document.getElementById('selectedCount').textContent = `${count} tenant${count !== 1 ? 's' : ''}`;
    }

    function updateSelectedItems() {
        const container = document.getElementById('selectedItems');
        if (!container) return;
        
        let items = [];
        if (recipientType === 'all') {
            items = [{ label: `All ${allTenants.length} tenants`, type: 'all' }];
        } else if (recipientType === 'pg') {
            const pgNames = allPGs.filter(p => selectedPGs.includes(p.id)).map(p => p.name);
            if (pgNames.length === 0) {
                items = [{ label: 'No PGs selected', type: 'empty' }];
            } else if (pgNames.length <= 3) {
                items = pgNames.map(name => ({ label: name, type: 'pg' }));
            } else {
                items = [{ label: `${pgNames.length} PGs selected`, type: 'pg' }];
            }
        } else {
            const selected = allTenants.filter(t => selectedTenants.includes(t.id));
            if (selected.length === 0) {
                items = [{ label: 'No tenants selected', type: 'empty' }];
            } else if (selected.length <= 5) {
                items = selected.map(t => ({ 
                    label: `${t.full_name} (${t.room_number || '—'})`, 
                    type: 'tenant',
                    id: t.id 
                }));
            } else {
                items = [{ label: `${selected.length} tenants selected`, type: 'tenant' }];
            }
        }
        
        container.innerHTML = items.map(item => {
            if (item.type === 'empty') {
                return `<span class="text-muted-soft small">${lkEsc(item.label)}</span>`;
            }
            return `
                <span class="tenant-tag">
                    ${lkEsc(item.label)}
                    ${item.id ? `<span class="remove-tag" onclick="event.stopPropagation(); toggleTenant(${item.id})">&times;</span>` : ''}
                    ${item.type === 'pg' ? `<span class="remove-tag" onclick="event.stopPropagation(); removePG('${item.label}')">&times;</span>` : ''}
                </span>
            `;
        }).join('');
    }

    window.removePG = function(pgName) {
        const pg = allPGs.find(p => p.name === pgName);
        if (pg) {
            const index = selectedPGs.indexOf(pg.id);
            if (index > -1) {
                selectedPGs.splice(index, 1);
                // Remove all tenants from this PG
                const tenantsInPG = allTenants.filter(t => t.pg_id === pg.id);
                tenantsInPG.forEach(t => {
                    const idx = selectedTenants.indexOf(t.id);
                    if (idx > -1) selectedTenants.splice(idx, 1);
                });
                updateSelectedCount();
                updateSelectedItems();
                renderTenantList();
            }
        }
    };

    // ============================================
    // PREVIEW
    // ============================================
    window.updatePreview = function() {
        const title = document.getElementById('notifTitle').value || 'Your notification title';
        const message = document.getElementById('notifMessage').value || 'Your message will appear here...';
        
        document.getElementById('previewTitle').textContent = title;
        document.getElementById('previewBody').textContent = message;
        
        // Character counts
        document.getElementById('titleCount').textContent = `${title.length}/100`;
        document.getElementById('messageCount').textContent = `${message.length}/500`;
    };

    // ============================================
    // SEND NOTIFICATION
    // ============================================
    window.sendNotification = async function() {
        const btn = document.getElementById('sendNotifBtn');
        const title = document.getElementById('notifTitle').value.trim();
        const message = document.getElementById('notifMessage').value.trim();
        const sendPush = document.getElementById('sendPush').checked;
        const sendEmail = document.getElementById('sendEmail').checked;
        
        // Validate
        if (!title) {
            showToast("Please enter a notification title.", "warning");
            document.getElementById('notifTitle').focus();
            return;
        }
        if (!message) {
            showToast("Please enter a notification message.", "warning");
            document.getElementById('notifMessage').focus();
            return;
        }
        
        // Get recipient IDs
        let tenantIds = [];
        if (recipientType === 'all') {
            tenantIds = allTenants.map(t => t.id);
        } else if (recipientType === 'pg') {
            tenantIds = allTenants.filter(t => selectedPGs.includes(t.pg_id)).map(t => t.id);
        } else {
            tenantIds = selectedTenants;
        }
        
        if (tenantIds.length === 0) {
            showToast("No tenants selected to receive this notification.", "warning");
            return;
        }
        
        // Confirm
        const confirmMsg = `Send this notification to ${tenantIds.length} tenant(s)?\n\nTitle: ${title}\nMessage: ${message}\nPush: ${sendPush ? 'Yes' : 'No'}\nEmail: ${sendEmail ? 'Yes' : 'No'}`;
        if (!confirm(confirmMsg)) {
            return;
        }
        
        LOADER.show(btn, 'Sending...');
        // Prevent double-clicks while the (possibly long) broadcast runs.
        if (btn) btn.disabled = true;
        
        try {
            const payload = {
                recipient_type: recipientType,
                title: title,
                message: message,
                link: document.getElementById('notifLink')?.value.trim() || '',
                send_push: sendPush,
                send_email: sendEmail
            };
            
            if (recipientType === 'individual') {
                payload.tenant_ids = tenantIds;
            } else if (recipientType === 'pg') {
                payload.pg_ids = selectedPGs;
            }
            
            const res = await API.adminNotifications.send(payload);
            
            if (res.success) {
                const cid = res.data?.campaign_id;
                const m = res.data?.messaging;
                let detail = `Campaign #${cid || "?"} · ${res.data?.total_tenants || tenantIds.length} tenants`;
                if (m && m.requested) {
                    detail += ` · messaging ok ${m.ok || 0}, failed ${m.failed || 0}, skipped ${m.skipped || 0}`;
                }
                showToast((res.message || "Notification campaign completed") + " — " + detail, "success");
                
                // Reset form
                document.getElementById('notifTitle').value = '';
                document.getElementById('notifMessage').value = '';
                if (document.getElementById('notifLink')) document.getElementById('notifLink').value = '';
                document.getElementById('sendPush').checked = true;
                document.getElementById('sendEmail').checked = false;
                updatePreview();
                
                await loadData();
            } else if (res.code === 'DUPLICATE_BROADCAST' || /identical notification campaign|already exists|duplicate/i.test(res.message || '')) {
                const ex = res.data?.existing_campaign_id;
                showToast(
                    (res.message || "Identical campaign already exists — no second send.") +
                    (ex ? ` Existing campaign #${ex}.` : "") +
                    " Do not resend the same title/message. Inspect that campaign or use an intentional force_new only if required.",
                    "warning"
                );
                await loadData();
            } else {
                showToast(res.message || "Failed to send notification.", "danger");
            }
        } catch (error) {
            const msg = (error && error.message) ? String(error.message) : String(error);
            const code = error && error.data && error.data.code;
            // Server explicitly refused a duplicate broadcast
            if (code === 'DUPLICATE_BROADCAST' || error.status === 409 || /already sent|still sending|duplicate/i.test(msg)) {
                showToast(msg || "This exact notification was already sent recently. Change the title or message to send again.", "warning");
                try { await loadData(); } catch (_) {}
            // Timeouts / network drops often mean the server already delivered many messages.
            } else if (error.status === 0 || /timeout|network|failed to fetch|aborted|502|503|504|took too long/i.test(msg)) {
                showToast(
                    "The request timed out or failed, but messages may already have been sent. " +
                    "Do NOT press Send again with the same title and message — check notification history first. " +
                    "The server blocks identical broadcasts for 1 hour to prevent duplicate WhatsApp messages.",
                    "warning"
                );
                try { await loadData(); } catch (_) {}
            } else {
                showToast("Error sending notification: " + msg, "danger");
            }
        }
        
        LOADER.hide(btn);
        if (btn) btn.disabled = false;
    };

    // ============================================
    // RENDER HISTORY - WITH DELETE BUTTONS
    // ============================================
    function renderHistory() {
        const container = document.getElementById('historyList');
        if (!container) return;
        
        if (historyData.length === 0) {
            container.innerHTML = `
                <div class="text-center text-muted-soft py-4">
                    <i class="bi bi-inbox" style="font-size:2rem;display:block;margin-bottom:0.5rem;"></i>
                    No notifications sent yet
                </div>
            `;
            return;
        }
        
        // Get the current admin's ID for permission checking
        const session = Auth.getSession();
        const currentAdminId = session?.id || null;
        const isSuperAdmin = lkIsSuper(session?.role);
        
        container.innerHTML = historyData.slice(0, 20).map(h => {
            const badgeClass = h.recipient_type === 'all' ? 'all' : h.recipient_type === 'pg' ? 'pg' : 'individual';
            const badgeLabel = h.recipient_type === 'all' ? 'All' : h.recipient_type === 'pg' ? 'PG' : 'Individual';
            const pushIcon = h.send_push ? '<i class="bi bi-bell-fill text-success"></i>' : '<i class="bi bi-bell-slash text-muted"></i>';
            const emailIcon = h.send_email ? '<i class="bi bi-envelope-fill text-success"></i>' : '<i class="bi bi-envelope-slash text-muted"></i>';
            
            // Show delete button only if admin sent this notification OR is super admin
            const canDelete = isSuperAdmin || h.admin_id === currentAdminId;
            
            const campBadge = h.campaign_id
                ? `<span class="h-badge" style="background:var(--primary-bg, #e8f0fe);color:var(--primary, #1a73e8);">Campaign #${h.campaign_id}</span>`
                : '';
            return `
                <div class="history-item" data-id="${h.id}" data-campaign-id="${h.campaign_id || ''}" style="cursor:pointer;" title="Click to view recipients and campaign delivery status">
                    <div class="d-flex justify-content-between align-items-start">
                        <div style="flex:1;min-width:0;">
                            <div class="h-title">${lkEsc(h.title || 'Untitled')}</div>
                            <div class="h-meta">
                                <span class="h-badge ${badgeClass}">${badgeLabel}</span>
                                ${campBadge}
                                ${pushIcon} ${emailIcon}
                                <span class="ms-2">${h.recipient_count || 0} recipients</span>
                            </div>
                        </div>
                        <div class="text-end" style="flex-shrink:0;">
                            <div class="h-meta">${formatDateTime(h.sent_at)}</div>
                            <div class="h-meta">by ${lkEsc(h.admin_name || 'Admin')}</div>
                            ${canDelete ? `
                                <button class="btn btn-sm btn-icon history-delete-btn" 
                                        data-id="${h.id}" 
                                        style="width:28px;height:28px;border-radius:6px;color:var(--danger);border-color:var(--danger);margin-top:4px;"
                                        title="Delete this notification log">
                                    <i class="bi bi-trash3" style="font-size:0.75rem;"></i>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                    <div class="h-meta mt-1 text-truncate" style="max-width:300px;">${lkEsc(h.message || '')}</div>
                </div>
            `;
        }).join('');
        
        document.querySelectorAll('.history-delete-btn').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const id = this.dataset.id;
                deleteNotificationLog(id);
            });
        });

        document.querySelectorAll('.history-item').forEach(item => {
            item.addEventListener('click', function(e) {
                if (e.target.closest('.history-delete-btn')) return;
                openHistoryDetail(this.dataset.id);
            });
        });
    }

    async function openHistoryDetail(id) {
        if (!id) return;
        let modalEl = document.getElementById('notifHistoryDetailModal');
        if (!modalEl) {
            modalEl = document.createElement('div');
            modalEl.id = 'notifHistoryDetailModal';
            modalEl.className = 'modal fade';
            modalEl.tabIndex = -1;
            modalEl.innerHTML = `
              <div class="modal-dialog modal-lg modal-dialog-scrollable">
                <div class="modal-content">
                  <div class="modal-header">
                    <h5 class="modal-title">Notification & campaign status</h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                  </div>
                  <div class="modal-body" id="notifHistoryDetailBody">
                    <div class="text-center text-muted py-4">Loading…</div>
                  </div>
                  <div class="modal-footer flex-wrap gap-2" id="notifHistoryDetailFooter">
                    <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Close</button>
                  </div>
                </div>
              </div>`;
            document.body.appendChild(modalEl);
        }
        const body = document.getElementById('notifHistoryDetailBody');
        const footer = document.getElementById('notifHistoryDetailFooter');
        body.innerHTML = '<div class="text-center text-muted py-4">Loading…</div>';
        footer.innerHTML = '<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Close</button>';
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modal.show();

        try {
            const res = await API.adminNotifications.recipients(id);
            if (!res.success) {
                body.innerHTML = `<div class="text-danger py-3">${lkEsc(res.message || 'Failed to load')}</div>`;
                return;
            }
            const { log, recipients, note, campaign, campaign_summary: summary, campaign_recipients: cRecipients } = res.data || {};
            const badgeLabel = log.recipient_type === 'all' ? 'All' : log.recipient_type === 'pg' ? 'PG' : 'Individual';

            let campaignHtml = '';
            if (campaign && campaign.id) {
                const s = summary || {};
                const failed = Number(s.messaging_failed || 0);
                const ok = Number(s.messaging_ok || 0);
                const unknown = Number(s.messaging_unknown || 0);
                const skipped = Number(s.messaging_skipped || 0);
                const notReq = Number(s.messaging_not_requested || 0);
                campaignHtml = `
                  <div class="border rounded p-3 mb-3" style="background:var(--surface-2, #f8f9fb);">
                    <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
                      <div>
                        <div class="fw-semibold">Campaign #${campaign.id}
                          <span class="badge bg-secondary ms-1">${lkEsc(campaign.status || '')}</span>
                        </div>
                        <div class="small text-muted">Created ${formatDateTime(campaign.created_at)}${campaign.completed_at ? ' · completed ' + formatDateTime(campaign.completed_at) : ''}</div>
                      </div>
                    </div>
                    <div class="row g-2 mt-2 small">
                      <div class="col-6 col-md-3"><span class="text-success fw-semibold">${ok}</span> messaging ok/accepted</div>
                      <div class="col-6 col-md-3"><span class="text-danger fw-semibold">${failed}</span> failed</div>
                      <div class="col-6 col-md-3"><span class="text-warning fw-semibold">${unknown}</span> unknown/pending</div>
                      <div class="col-6 col-md-3"><span class="text-muted fw-semibold">${skipped}</span> skipped · ${notReq} n/a</div>
                    </div>
                    <p class="small text-muted mb-0 mt-2">Statuses are provider acceptance (WhatsApp API), not guaranteed handset delivery. Retry only retries <strong>failed</strong> rows — never accepted ones.</p>
                  </div>`;

                // Footer: Retry failed only when there are failures and messaging was requested
                if (failed > 0 && Number(campaign.send_email) === 1) {
                    footer.innerHTML = `
                      <button type="button" class="btn btn-warning" id="retryFailedCampaignBtn" data-campaign-id="${campaign.id}">
                        <i class="bi bi-arrow-repeat me-1"></i>Retry failed only (${failed})
                      </button>
                      <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Close</button>`;
                    setTimeout(() => {
                        const btn = document.getElementById('retryFailedCampaignBtn');
                        if (!btn) return;
                        btn.addEventListener('click', async () => {
                            if (!confirm(`Retry messaging for ${failed} failed recipient(s) on campaign #${campaign.id}?\\n\\nAccepted/skipped tenants will NOT be messaged again.`)) return;
                            btn.disabled = true;
                            const prev = btn.innerHTML;
                            btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Retrying…';
                            try {
                                const r = await API.adminNotifications.retryFailedCampaign(campaign.id);
                                if (r.success) {
                                    showToast(r.message || 'Retry finished', 'success');
                                    // Refresh detail in place
                                    await openHistoryDetail(id);
                                } else {
                                    showToast(r.message || 'Retry failed', 'danger');
                                    btn.disabled = false;
                                    btn.innerHTML = prev;
                                }
                            } catch (err) {
                                showToast('Retry error: ' + (err.message || err), 'danger');
                                btn.disabled = false;
                                btn.innerHTML = prev;
                            }
                        });
                    }, 0);
                }
            } else {
                campaignHtml = `<div class="alert alert-light border small mb-3">No campaign delivery record linked (older send, or messaging was not requested). Recipient list below is from the history log only.</div>`;
            }

            // Prefer campaign recipient rows when present (have messaging status)
            let tableHtml = '';
            if (cRecipients && cRecipients.length) {
                const statusBadge = (st) => {
                    const s = String(st || '');
                    const cls = /accepted|sent|delivered|ok/.test(s) ? 'success'
                        : s === 'failed' ? 'danger'
                        : s === 'skipped' ? 'secondary'
                        : s === 'not_requested' ? 'light text-dark'
                        : 'warning';
                    return `<span class="badge bg-${cls}">${lkEsc(s || '—')}</span>`;
                };
                tableHtml = `
                  <div class="table-responsive">
                    <table class="table table-sm align-middle">
                      <thead><tr>
                        <th>Tenant</th><th>In-app</th><th>Messaging</th><th>Channel</th><th>Error</th>
                      </tr></thead>
                      <tbody>
                        ${cRecipients.map(r => `
                          <tr>
                            <td>
                              <div class="fw-semibold">${lkEsc(r.full_name || ('#' + r.tenant_id))}</div>
                              <div class="small text-muted">${lkEsc(r.phone || '')} ${lkEsc(r.email || '')}</div>
                            </td>
                            <td>${statusBadge(r.in_app_status)}</td>
                            <td>${statusBadge(r.messaging_status)}</td>
                            <td class="small">${lkEsc(r.messaging_channel || '—')}</td>
                            <td class="small text-danger">${lkEsc(r.error_message || '')}</td>
                          </tr>`).join('')}
                      </tbody>
                    </table>
                  </div>`;
            } else if (recipients && recipients.length) {
                tableHtml = `
                  <div class="table-responsive">
                    <table class="table table-sm align-middle">
                      <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>PG / Room</th></tr></thead>
                      <tbody>
                        ${recipients.map(r => `
                          <tr>
                            <td>${lkEsc(r.full_name || r.name || '')}</td>
                            <td>${lkEsc(r.phone || '')}</td>
                            <td>${lkEsc(r.email || '')}</td>
                            <td class="small">${lkEsc(r.pg_name || '')} ${r.room_number ? '· ' + lkEsc(r.room_number) : ''}</td>
                          </tr>`).join('')}
                      </tbody>
                    </table>
                  </div>`;
            } else {
                tableHtml = `<div class="text-muted py-3">No recipient rows to show.</div>`;
            }

            body.innerHTML = `
                <div class="mb-2">
                  <div class="fw-semibold fs-5">${lkEsc(log.title || '')}</div>
                  <div class="text-muted small mb-2">${formatDateTime(log.sent_at)} · by ${lkEsc(log.admin_name || 'Admin')} · ${badgeLabel} · ${log.recipient_count || 0} recipients</div>
                  <div class="mb-3" style="white-space:pre-wrap;">${lkEsc(log.message || '')}</div>
                </div>
                ${campaignHtml}
                ${note ? `<div class="alert alert-warning small">${lkEsc(note)}</div>` : ''}
                ${tableHtml}`;
        } catch (error) {
            body.innerHTML = `<div class="text-danger py-3">${lkEsc(error.message || 'Failed to load details')}</div>`;
        }
    }


    function escapeHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ============================================================
    // NEW: Delete a single notification log
    // ============================================================
    function deleteNotificationLog(id) {
        if (!id) return;
        
        // Find the history item to show confirmation
        const item = historyData.find(h => h.id === parseInt(id));
        if (!item) {
            showToast("Notification not found.", "warning");
            return;
        }
        
        if (!confirm(`Delete this notification log?\n\nTitle: "${item.title}"\nSent: ${formatDateTime(item.sent_at)}\nThis action cannot be undone.`)) {
            return;
        }
        
        const btn = document.querySelector(`.history-delete-btn[data-id="${id}"]`);
        if (btn) {
            const originalHTML = btn.innerHTML;
            btn.innerHTML = '<span class="spinner-border spinner-border-sm" style="width:14px;height:14px;"></span>';
            btn.disabled = true;
        }
        
        API.adminNotifications.delete(id)
            .then(res => {
                if (res.success) {
                    showToast(res.message || "Notification log deleted.", "success");
                    // Reload data
                    loadData();
                } else {
                    showToast(res.message || "Failed to delete notification.", "danger");
                    if (btn) {
                        btn.innerHTML = originalHTML;
                        btn.disabled = false;
                    }
                }
            })
            .catch(error => {
                showToast("Error deleting notification: " + error.message, "danger");
                if (btn) {
                    btn.innerHTML = originalHTML;
                    btn.disabled = false;
                }
            });
    }

    // ============================================================
    // NEW: Clear all history (with confirmation) - Only for super admins
    // ============================================================
    window.clearAllHistory = function() {
        const session = Auth.getSession();
        if (!lkIsSuper(session?.role)) {
            showToast("Only Super Admins can clear all history.", "warning");
            return;
        }
        
        if (historyData.length === 0) {
            showToast("No history to clear.", "info");
            return;
        }
        
        if (!confirm(`Delete ALL ${historyData.length} notification logs? This action cannot be undone!`)) {
            return;
        }
        
        const ids = historyData.map(h => h.id);
        
        API.adminNotifications.deleteMultiple(ids)
            .then(res => {
                if (res.success) {
                    showToast(res.message || `${res.deleted_count || ids.length} notification logs deleted.`, "success");
                    loadData();
                } else {
                    showToast(res.message || "Failed to delete notifications.", "danger");
                }
            })
            .catch(error => {
                showToast("Error deleting notifications: " + error.message, "danger");
            });
    };

    // ============================================
    // LOAD HISTORY
    // ============================================
    window.loadHistory = function() {
        loadData();
    };

    // ============================================
    // INIT
    // ============================================
    LKUI.onRefresh(() => loadData());
    loadData().then(() => {
        // Arrived from a bulk "Message" action in Tenants
        if (new URLSearchParams(location.search).get('preselect') !== '1') return;
        try {
            const ids = JSON.parse(sessionStorage.getItem('lk_notify_preselect') || '[]').map(Number).filter(Boolean);
            sessionStorage.removeItem('lk_notify_preselect');
            if (!ids.length) return;
            window.selectRecipientType('individual');
            selectedTenants = ids.filter(id => allTenants.some(t => t.id === id));
            updateSelectedCount(); updateSelectedItems(); renderTenantList();
            showToast(`${selectedTenants.length} tenant${selectedTenants.length === 1 ? '' : 's'} pre-selected`, 'info');
            history.replaceState(null, '', 'notifications.html');
        } catch (_) {}
    });

    
    // Initial preview
    updatePreview();
    
    // Set default selection
    selectRecipientType('all');
});