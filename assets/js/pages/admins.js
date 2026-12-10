document.addEventListener("DOMContentLoaded", () => {
    renderLayout("admins", "Admins Management", "Manage admin accounts and their module permissions");

    // FIXED: Removed "admins" from modules - backend does not support it
    // ADDED: "feedbacks" module with full permissions support
    const MODULES = [
        { key: "tenants", label: "Tenants Management" },
        { key: "guests", label: "Guests" },
        { key: "bills", label: "Bills" },
        { key: "pgs", label: "PGs Management" },
        { key: "maintenance", label: "Maintenance" },
        { key: "documents", label: "Documents" },
        { key: "expenses", label: "Expenses" },
        { key: "feedbacks", label: "Feedbacks" },
        { key: "activity_logs", label: "Activity Tracking" },
        { key: "conversations", label: "Conversations (WhatsApp)" },
        { key: "receipts", label: "Receipts" },
        { key: "stories", label: "Stories (tenant app)" },
        { key: "checkouts", label: "Checkouts (approve / reject, deposit returns)" },
        { key: "archive", label: "Tenant archive" },
        { key: "ads", label: "Advertisements" },
        { key: "about_livinkey", label: "About Livinkey / Notices" }
    ];

    let adminData = [];
    let activeAdminId = null;

    // ============================================
    // FETCH ADMINS
    // ============================================
    async function loadAdmins() {
        PAGE_LOADER.table(document.getElementById("adminsTbody"), 9, "Loading admins...");
        PAGE_LOADER.hideEmpty("adminsEmpty");
        try {
            const res = await API.admins.getAll();
            if (res.success) {
                adminData = res.data || [];
                renderTable();
            } else {
                showToast(res.message || "Failed to load admins", "danger");
            }
        } catch (error) {
            const tbody = document.getElementById("adminsTbody");
            if (tbody) tbody.innerHTML = `<tr><td colspan="5" class="text-center py-5 text-danger">Failed to load admins. Please try again.</td></tr>`;
            showToast("Error loading admins: " + error.message, "danger");
        }
    }

    function renderTable(search = "") {
        const prep = LKSearch.prepare(search);
        const filtered = !prep ? adminData : adminData.filter(a =>
            LKSearch.matches(prep, [a.name, a.email, a.phone, a.role, a.is_active === false ? 'disabled' : 'active']));

        const tbody = document.getElementById("adminsTbody");
        if (!tbody) return;

        if (filtered.length === 0) {
            tbody.innerHTML = '';
            document.getElementById("adminsEmpty").classList.remove("d-none");
            return;
        }
        document.getElementById("adminsEmpty").classList.add("d-none");

        const X = LKUI.esc;
        tbody.innerHTML = filtered.map(a => {
            const mods = Object.values(a.permissions || {}).filter(p => p.view).length;
            return `
            <tr data-id="${X(a.id)}">
                <td><span class="name-link" onclick="openAccess('${X(a.id)}')">${X(a.name) || '—'}</span><div class="cell-sub">${X(a.email) || '—'}</div></td>
                <td>${X(a.phone) || '—'}</td>
                <td><span class="chip ${a.is_active === false ? 'chip-red' : 'chip-green'} dot">${a.is_active === false ? 'Disabled' : 'Active'}</span>${a.must_change_password ? '<div class="cell-sub mt-1">Password change pending</div>' : ''}</td>
                <td>${LKUI.seen(a.last_login_at, { never: 'Never signed in' })}${a.last_login_device ? `<div class="cell-sub">${X(a.last_login_device)}${a.last_login_ip ? ' · ' + X(a.last_login_ip) : ''}</div>` : ''}</td>
                <td>${Number(a.login_count || 0)}</td>
                <td><span class="chip chip-gray" title="Modules this admin can view">${mods} module${mods === 1 ? '' : 's'}</span></td>
                <td>${a.created_at ? X(formatDate(a.created_at)) : '—'}</td>
                <td>
                    ${a.id_document ? `<img src="${X(a.id_document)}" alt="ID Document" style="width:40px;height:30px;object-fit:cover;border-radius:4px;cursor:pointer;" onclick="previewDocument('${X(a.id)}')">` : "—"}
                </td>
                <td class="text-end text-nowrap">
                    <button class="btn-icon me-1" title="Permissions" onclick="openAccess('${X(a.id)}')"><i class="bi bi-shield-lock"></i></button>
                    <button class="btn-icon me-1" title="Edit" onclick="editAdmin('${X(a.id)}')"><i class="bi bi-pencil"></i></button>
                    ${String(a.id) !== String((window.LK_ME || {}).id) ? `<button class="btn-icon me-1" title="Reset password (sends new login details)" onclick="resetAdminPassword('${X(a.id)}')"><i class="bi bi-key"></i></button>` : ''}
                    <button class="btn-icon danger" title="Delete" onclick="deleteAdmin('${X(a.id)}')"><i class="bi bi-trash3"></i></button>
                </td>
            </tr>`;
        }).join("");
    }

    LKSearch.bind(document.getElementById("adminSearch"), (value) => renderTable(value));

    // ============================================
    // AADHAR CAMERA CAPTURE (Desktop + Mobile)
    // ============================================
    let cameraStream = null;
    let capturedFile = null;
    let currentFacingMode = 'environment';
    let activeFileInput = null;
    let activePreviewContainer = null;
    let activePreviewImg = null;

    function setupAadharCapture(fileInputId, previewContainerId, previewImgId, removeBtnId, cameraBtnId, fileBtnId) {
        const fileInput = document.getElementById(fileInputId);
        const previewContainer = document.getElementById(previewContainerId);
        const previewImg = document.getElementById(previewImgId);
        const removeBtn = document.getElementById(removeBtnId);
        const cameraBtn = document.getElementById(cameraBtnId);
        const fileBtn = document.getElementById(fileBtnId);

        if (!fileInput) return;

        // Helper to show preview
        function showPreview(file) {
            if (file) {
                const reader = new FileReader();
                reader.onload = function(e) {
                    previewImg.src = e.target.result;
                    previewContainer.classList.remove('d-none');
                };
                reader.readAsDataURL(file);
            }
        }

        // Camera button - opens camera modal with getUserMedia
        cameraBtn?.addEventListener('click', function() {
            // Store references for the camera modal
            activeFileInput = fileInput;
            activePreviewContainer = previewContainer;
            activePreviewImg = previewImg;
            
            // Show camera modal
            const cameraModal = new bootstrap.Modal(document.getElementById('cameraModal'));
            cameraModal.show();
            startCamera();
        });

        // File button - opens file picker
        fileBtn?.addEventListener('click', function() {
            fileInput.click();
        });

        // File input change - show preview
        fileInput.addEventListener('change', function() {
            if (this.files && this.files.length > 0) {
                showPreview(this.files[0]);
            } else {
                previewContainer?.classList.add('d-none');
            }
        });

        // Remove preview
        removeBtn?.addEventListener('click', function() {
            fileInput.value = '';
            previewContainer?.classList.add('d-none');
        });
    }

    // ============================================
    // CAMERA CONTROLS (shared across modals)
    // ============================================
    const cameraModalEl = document.getElementById('cameraModal');
    if (cameraModalEl) {
        const video = document.getElementById('cameraVideo');
        const canvas = document.getElementById('cameraCanvas');
        const placeholder = document.getElementById('cameraPlaceholder');
        const captureBtn = document.getElementById('cameraCaptureBtn');
        const retakeBtn = document.getElementById('cameraRetakeBtn');
        const confirmBtn = document.getElementById('cameraConfirmBtn');
        const switchBtn = document.getElementById('cameraSwitchBtn');
        
        window.startCamera = async function() {
            try {
                // Show placeholder while initializing
                if (placeholder) placeholder.style.display = 'block';
                video.style.display = 'none';
                canvas.style.display = 'none';
                captureBtn.style.display = 'none';
                
                stopCamera();
                cameraStream = await navigator.mediaDevices.getUserMedia({
                    video: { 
                        facingMode: currentFacingMode,
                        width: { ideal: 1280 },
                        height: { ideal: 720 }
                    }
                });
                video.srcObject = cameraStream;
                await video.play();
                
                // Hide placeholder, show video
                if (placeholder) placeholder.style.display = 'none';
                video.style.display = 'block';
                canvas.style.display = 'none';
                captureBtn.style.display = 'inline-flex';
                retakeBtn.classList.add('d-none');
                confirmBtn.classList.add('d-none');
                capturedFile = null;
            } catch (err) {
                console.error('Camera error:', err);
                if (placeholder) {
                    placeholder.innerHTML = `
                        <i class="bi bi-camera-off" style="font-size:3rem;color:var(--danger);"></i>
                        <p class="mt-2">Camera access denied. Please use file upload instead.</p>
                        <button class="btn btn-outline-brand btn-sm mt-2" onclick="bootstrap.Modal.getInstance(document.getElementById('cameraModal')).hide();">
                            Close
                        </button>
                    `;
                }
                showToast('Camera access denied. Please use file upload instead.', 'warning');
            }
        };

        function stopCamera() {
            if (cameraStream) {
                cameraStream.getTracks().forEach(t => t.stop());
                cameraStream = null;
            }
        }

        // Capture photo
        captureBtn?.addEventListener('click', function() {
            if (!cameraStream) return;
            const context = canvas.getContext('2d');
            canvas.width = video.videoWidth || 1280;
            canvas.height = video.videoHeight || 720;
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            
            canvas.toBlob(function(blob) {
                capturedFile = new File([blob], 'aadhar_capture.jpg', { type: 'image/jpeg' });
                video.style.display = 'none';
                canvas.style.display = 'block';
                captureBtn.style.display = 'none';
                retakeBtn.classList.remove('d-none');
                confirmBtn.classList.remove('d-none');
            }, 'image/jpeg', 0.9);
        });

        // Retake
        retakeBtn?.addEventListener('click', function() {
            video.style.display = 'block';
            canvas.style.display = 'none';
            captureBtn.style.display = 'inline-flex';
            retakeBtn.classList.add('d-none');
            confirmBtn.classList.add('d-none');
            capturedFile = null;
        });

        // Switch camera (front/back)
        switchBtn?.addEventListener('click', function() {
            currentFacingMode = currentFacingMode === 'environment' ? 'user' : 'environment';
            startCamera();
        });

        // Confirm and use photo
        confirmBtn?.addEventListener('click', function() {
            if (capturedFile && activeFileInput) {
                const dataTransfer = new DataTransfer();
                dataTransfer.items.add(capturedFile);
                activeFileInput.files = dataTransfer.files;
                
                // Show preview
                if (activePreviewContainer && activePreviewImg) {
                    const reader = new FileReader();
                    reader.onload = function(e) {
                        activePreviewImg.src = e.target.result;
                        activePreviewContainer.classList.remove('d-none');
                    };
                    reader.readAsDataURL(capturedFile);
                }
                
                const modal = bootstrap.Modal.getInstance(cameraModalEl);
                if (modal) modal.hide();
                stopCamera();
            }
        });

        // Cleanup on modal close
        cameraModalEl.addEventListener('hidden.bs.modal', function() {
            stopCamera();
            // Reset UI
            video.style.display = 'none';
            canvas.style.display = 'none';
            captureBtn.style.display = 'none';
            retakeBtn.classList.add('d-none');
            confirmBtn.classList.add('d-none');
            capturedFile = null;
            activeFileInput = null;
            activePreviewContainer = null;
            activePreviewImg = null;
            
            // Reset placeholder
            if (placeholder) {
                placeholder.style.display = 'block';
                placeholder.innerHTML = `
                    <i class="bi bi-camera" style="font-size:3rem;"></i>
                    <p class="mt-2">Initializing camera...</p>
                `;
            }
        });
    }

    // ============================================
    // ADD ADMIN
    // ============================================
    const addModal = new bootstrap.Modal(document.getElementById("addAdminModal"));

    // Setup Aadhar capture for Add Admin modal
    setupAadharCapture('aaAadhar', 'aaPreviewContainer', 'aaPreviewImg', 'aaRemovePreview', 'aaCameraBtn', 'aaFileBtn');

    document.getElementById("addAdminForm")?.addEventListener("submit", async function(e) {
        e.preventDefault();
        const btn = this.querySelector('button[type="submit"]');
        LOADER.show(btn, 'Adding...');

        try {
            const name = document.getElementById("aaName").value.trim();
            const email = document.getElementById("aaEmail").value.trim();
            const phone = document.getElementById("aaPhone").value.trim();
            const file = document.getElementById("aaAadhar").files[0];

            if (!name || !email || !phone) {
                showToast("Please fill in all fields.", "warning");
                LOADER.hide(btn);
                return;
            }

            const data = { name, email, phone };
            const res = await API.admins.create(data, file);

            if (res.success) {
                showToast(res.message || `${name} has been added as an admin.`, "success");
                addModal.hide();
                document.getElementById("addAdminForm").reset();
                // Reset preview
                document.getElementById("aaPreviewContainer")?.classList.add('d-none');
                loadAdmins();
            } else {
                showToast(res.message || "Failed to add admin.", "danger");
            }
        } catch (error) {
            showToast(error.message || "An error occurred.", "danger");
        }
        LOADER.hide(btn);
    });

    // ============================================
    // EDIT ADMIN
    // ============================================
    const editModal = new bootstrap.Modal(document.getElementById("editAdminModal"));

    // Setup Aadhar capture for Edit Admin modal
    setupAadharCapture('eaAadhar', 'eaPreviewContainer', 'eaPreviewImg', 'eaRemovePreview', 'eaCameraBtn', 'eaFileBtn');

    window.editAdmin = async function(id) {
        try {
            const res = await API.admins.getById(id);
            if (!res.success || !res.data) {
                showToast("Admin not found.", "danger");
                return;
            }
            const a = res.data;
            document.getElementById("eaId").value = a.id;
            document.getElementById("eaName").value = a.name || '';
            document.getElementById("eaEmail").value = a.email || '';
            document.getElementById("eaPhone").value = a.phone || '';
            document.getElementById("eaAadhar").value = '';
            // Reset preview
            document.getElementById("eaPreviewContainer")?.classList.add('d-none');
            editModal.show();
        } catch (error) {
            showToast("Error loading admin: " + error.message, "danger");
        }
    };

    document.getElementById("editAdminForm")?.addEventListener("submit", async function(e) {
        e.preventDefault();
        const btn = this.querySelector('button[type="submit"]');
        LOADER.show(btn, 'Saving...');

        try {
            const id = document.getElementById("eaId").value;
            const name = document.getElementById("eaName").value.trim();
            const email = document.getElementById("eaEmail").value.trim();
            const phone = document.getElementById("eaPhone").value.trim();
            const file = document.getElementById("eaAadhar").files[0];

            if (!name || !email || !phone) {
                showToast("Please fill in all fields.", "warning");
                LOADER.hide(btn);
                return;
            }

            const data = { name, email, phone };
            const res = await API.admins.update(id, data, file);

            if (res.success) {
                showToast(res.message || `${name}'s details were updated.`, "success");
                editModal.hide();
                // Reset preview
                document.getElementById("eaPreviewContainer")?.classList.add('d-none');
                loadAdmins();
            } else {
                showToast(res.message || "Failed to update admin.", "danger");
            }
        } catch (error) {
            showToast(error.message || "An error occurred.", "danger");
        }
        LOADER.hide(btn);
    });

    // ============================================
    // DELETE ADMIN - FIXED
    // ============================================
    const confirmModal = new bootstrap.Modal(document.getElementById("confirmModal"));

    // Super admin only (this whole page is). Generates a new temporary password and sends it to that admin.
    window.resetAdminPassword = async function(id) {
        const a = adminData.find(x => String(x.id) === String(id));
        if (!a) { showToast("Admin not found. Please refresh the page and try again.", "danger"); return; }
        const ok = await LKUI.confirm({
            title: `Reset password for ${a.name || 'this admin'}?`,
            body: 'A new temporary password is generated and sent to them by WhatsApp and email. Their current password stops working, they are signed out everywhere, and they must choose a new password at their next sign-in. You will not see the new password.',
            confirmText: 'Reset and send', tone: 'warn', icon: 'bi-key'
        });
        if (!ok) return;
        try {
            const r = await API.admins.resetPassword(id);
            if (!r.success) throw new Error(r.message || "Could not reset the password");
            showToast(r.message || "New password sent", "success");
            await (typeof loadAdmins === 'function' ? loadAdmins() : Promise.resolve());
        } catch (e) { showToast(e.message || "Could not reset the password", "danger"); }
    };

    window.deleteAdmin = function(id) {
        // Convert id to string for safe comparison
        const idStr = String(id);
        
        // Find admin by comparing string IDs
        const a = adminData.find(x => String(x.id) === idStr);
        
        if (!a) {
            showToast("Admin not found. Please refresh the page and try again.", "danger");
            // Refresh admin data to ensure we have the latest list
            loadAdmins();
            return;
        }

        document.getElementById("confirmTitle").textContent = `Delete ${a.name}?`;
        document.getElementById("confirmBody").textContent = "This admin will lose all access to the Livinkey console immediately.";
        document.getElementById("confirmActionBtn").onclick = async function() {
            const btn = this;
            LOADER.show(btn, 'Deleting...');
            try {
                const res = await API.admins.delete(id);
                if (res.success) {
                    showToast(res.message || `${a.name} was removed as an admin.`, "success");
                    confirmModal.hide();
                    loadAdmins();
                } else {
                    showToast(res.message || "Failed to delete admin.", "danger");
                }
            } catch (error) {
                // Handle 404 error specifically
                if (error.status === 404) {
                    showToast("Admin not found. It may have been already deleted. Refreshing list...", "warning");
                    loadAdmins();
                } else {
                    showToast(error.message || "An error occurred.", "danger");
                }
            }
            LOADER.hide(btn);
        };
        confirmModal.show();
    };

    // ============================================
    // DOCUMENT PREVIEW
    // ============================================
    const docPreviewModal = new bootstrap.Modal(document.getElementById("aadharPreviewModal"));

    window.previewDocument = async function(id) {
        try {
            const res = await API.admins.getById(id);
            if (!res.success || !res.data || !res.data.id_document) {
                showToast("No document found.", "warning");
                return;
            }
            document.getElementById("aadharPreviewImg").src = res.data.id_document;
            document.getElementById("downloadAadharBtn").onclick = function() {
                window.open(res.data.id_document, '_blank');
                showToast("Document download started.", "info");
            };
            docPreviewModal.show();
        } catch (error) {
            showToast("Error loading document: " + error.message, "danger");
        }
    };

    // ============================================
    // PERMISSIONS / ACCESS - FIXED
    // ============================================
    const accessModal = new bootstrap.Modal(document.getElementById("accessModal"));

    window.openAccess = async function(id) {
        activeAdminId = id;
        try {
            const res = await API.admins.getById(id);
            if (!res.success || !res.data) {
                showToast("Admin not found.", "danger");
                return;
            }
            const a = res.data;
            document.getElementById("accessAdminName").textContent = a.name || 'Admin';

            const permissions = a.permissions || {};

            document.getElementById("accessTbody").innerHTML = MODULES.map(m => {
                const perm = permissions[m.key] || { view: false, add: false, edit: false, delete: false, message: false, export: false };
                const actions = ["view", "add", "edit", "delete", "message", "export"];
                return `
                <tr>
                    <td class="fw-semibold">${lkEsc(m.label)}</td>
                    ${actions.map(p => {
                        const isActivity = m.key === "activity_logs";
                        const isDisabled =
                            (m.key === "feedbacks" && (p === "add" || p === "edit" || p === "message" || p === "export")) ||
                            (isActivity && (p === "add" || p === "edit" || p === "delete"));
                        return `
                        <td>
                            <input type="checkbox"
                                class="form-check-input access-cb"
                                data-module="${m.key}"
                                data-perm="${p}"
                                ${perm[p] ? "checked" : ""}
                                ${isDisabled ? "disabled" : ""}>
                        </td>`;
                    }).join("")}
                </tr>`;
            }).join("");

            accessModal.show();
        } catch (error) {
            showToast("Error loading permissions: " + error.message, "danger");
        }
    };

    document.getElementById("confirmAccessBtn")?.addEventListener("click", async function() {
        const btn = this;
        LOADER.show(btn, 'Saving...');

        try {
            const permissions = {};
            document.querySelectorAll(".access-cb").forEach(cb => {
                const module = cb.dataset.module;
                const perm = cb.dataset.perm;
                if (!permissions[module]) permissions[module] = {};
                permissions[module][perm] = cb.checked;
            });

            const res = await API.admins.updatePermissions(activeAdminId, permissions);
            if (res.success) {
                showToast(res.message || "Access permissions updated successfully.", "success");
                accessModal.hide();
                loadAdmins();
            } else {
                showToast(res.message || "Failed to update permissions.", "danger");
            }
        } catch (error) {
            showToast(error.message || "An error occurred.", "danger");
        }
        LOADER.hide(btn);
    });

    // ============================================
    // TABLE KIT + REFRESH
    // ============================================
    LKUI.table('#adminsTable', {
        key: 'admins', noun: 'admin', csv: 'admins', skipCols: [7, 8], defaultHidden: [7],
        bulk: { idOf: tr => tr.dataset.id, actions: [
            { label: 'Delete', icon: 'bi-trash3', danger: true, run: async (ids) => {
                const ok = await LKUI.confirm({ title: `Delete ${ids.length} admin${ids.length === 1 ? '' : 's'}?`, body: 'They lose all access to the console immediately. This cannot be undone.', confirmText: 'Delete', requireText: ids.length > 1 ? 'DELETE' : null });
                if (!ok) return false;
                const r = await LKUI.runBatch(ids, id => API.admins.delete(id), { title: 'Deleting admins…' });
                LKUI.toast(r.failed.length ? `Deleted ${r.ok}, ${r.failed.length} failed: ${r.failed[0].error}` : `Deleted ${r.ok} admin${r.ok === 1 ? '' : 's'}`, r.failed.length ? 'warning' : 'success');
                loadAdmins(); return true; } }
        ] }
    });
    LKUI.onRefresh(() => loadAdmins());

    // ============================================
    // INIT
    // ============================================
    loadAdmins();
});