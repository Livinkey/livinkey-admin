// Global HTML escaper – use for every piece of user-provided text placed in innerHTML.
window.lkEsc = window.lkEsc || function (v) {
    return String(v ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
};

// Livinkey Admin - API Service Layer
// Complete backend integration for all admin modules

// ============ CONFIGURATION ============
const API_CONFIG = {
    baseURL: 'https://api.livinkey.com/api',
    useMock: false
};

// Role helper: a developer has every super-admin power.
window.lkIsSuper = window.lkIsSuper || function (role) { return role === 'super_admin' || role === 'developer'; };

// Wake the API up as soon as any admin page opens (login page included).
try { fetch(API_CONFIG.baseURL.replace(/\/api$/, '') + '/health', { mode: 'no-cors', priority: 'low' }).catch(function () {}); } catch (e) {}

// ============ MOCK DATA (Only for testing) ============
const MOCK_RESPONSES = {
    'POST /auth/login': (data) => ({
        success: true,
        message: "OTP sent to your email. Please check and enter the code.",
        demoOTP: "123456"
    }),
    'POST /auth/verify-otp': (data) => {
        if (data.otp === '123456') {
            return {
                success: true,
                message: "OTP verified successfully.",
                token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MSwicm9sZSI6InN1cGVyX2FkbWluIiwiZW1haWwiOiJhZG1pbkBsaXZpbmtleS5jb20iLCJpYXQiOjE3MjM3NjU0MzJ9.mock_signature",
                user: {
                    id: 1,
                    name: "Super Admin",
                    email: data.email || "admin@livinkey.com",
                    role: "super_admin",
                    permissions: {}
                }
            };
        }
        return { success: false, message: "Invalid OTP. Please try again." };
    },
    'POST /auth/resend-otp': (data) => ({
        success: true,
        message: "New OTP sent successfully. Demo OTP: 123456"
    }),
    'POST /auth/forgot-password': (data) => ({
        success: true,
        message: "OTP sent to your email for password reset."
    }),
    'POST /auth/verify-forgot-password-otp': (data) => {
        if (data.otp === '123456') {
            return {
                success: true,
                message: "OTP verified successfully.",
                resetToken: "mock_reset_token_12345"
            };
        }
        return { success: false, message: "Invalid OTP." };
    },
    'POST /auth/reset-password': (data) => ({
        success: true,
        message: "Password reset successfully."
    }),
    'GET /admins/dashboard': () => ({
        success: true,
        data: {
            greeting: "Good Morning",
            name: "Super Admin",
            email: "admin@livinkey.com",
            role: "super_admin",
            role_display: "Super Admin",
            message: "Good Morning, Super Admin! Welcome to Livinkey Admin Dashboard."
        }
    })
};

function getMockResponse(endpoint, method, data) {
    const key = `${method} ${endpoint}`;
    if (MOCK_RESPONSES[key]) {
        return MOCK_RESPONSES[key](data);
    }
    for (const [mockKey, handler] of Object.entries(MOCK_RESPONSES)) {
        const [mockMethod, mockEndpoint] = mockKey.split(' ');
        if (mockMethod === method && endpoint.startsWith(mockEndpoint.replace(/\*$/, ''))) {
            return handler(data);
        }
    }
    return { success: true, data: [], message: "Mock response" };
}

// ============ AUTH PAGE DETECTION ============
function isOnAuthPage() {
    const p = window.location.pathname;
    return p.includes('index.html') ||
           p.includes('otp-verify.html') ||
           p.includes('forgot-password.html') ||
           p === '/' ||
           p === '';
}

// ============ API REQUEST HELPER ============
// Short-lived cache for rarely-changing GETs (PG lists, document types...).
// Any successful write clears it, so screens never show stale data after a change.
const GET_CACHE_TTL = 45000;
const GET_CACHE_PREFIXES = ['/pgs', '/documents/types', '/admin-notifications/pg-list'];
const _getCache = new Map();
const _inflight = new Map();
function _cacheable(endpoint, method) {
    return method === 'GET' && GET_CACHE_PREFIXES.some(p => endpoint.startsWith(p));
}

// PG lists also survive moving between admin pages (same 45s lifetime, cleared by any write).
const _ssKey = (e) => 'lkc:' + String(localStorage.getItem('lk_token') || '').slice(-16) + ':' + e;
// Changes on every write, in any tab, so no tab can reuse data from before it.
function _dataVer() { try { return localStorage.getItem('lk_dataver') || '0'; } catch (_) { return '0'; } }
function _ssGet(e) {
    try { const h = JSON.parse(sessionStorage.getItem(_ssKey(e))); return h && h.ver === _dataVer() && Date.now() - h.at < GET_CACHE_TTL ? h : null; } catch (_) { return null; }
}
// ============ INSTANT PAGES (show the saved copy, then check the server) ============
// When a page opens, lists it has shown before appear at once from this tab's saved copy. The same
// requests are sent to the server in the background and the page repaints if anything changed.
// Safety rules: only while the person has not clicked or typed on this page (so edit forms always get
// fresh data), never after a write (the data version changes), never on a manual reload.
const SWR_TTL = 10 * 60 * 1000;
const SWR_PREFIXES = ['/admins', '/tenants', '/pgs', '/bills', '/documents', '/guests', '/maintenance', '/feedbacks',
    '/checkouts', '/expenses', '/payments/history', '/receipts', '/stories/admin', '/activity-logs',
    '/admin-notifications', '/livinkey-ads', '/livinkey-notices', '/electricity/readings'];
const SWR_NEVER = /(download|\/view|\/link|next-number|settings|preview|prefill|search|\/pdf|system-health|otp|token)/i;
let _userActed = false;
['pointerdown', 'keydown'].forEach(t => window.addEventListener(t, () => { _userActed = true; }, { capture: true, passive: true }));
const _isReload = (() => { try { return performance.getEntriesByType('navigation')[0].type === 'reload'; } catch (_) { return false; } })();
const _fresh = new Map();     // endpoint -> { at, body } just fetched, used by the repaint
let _pending = 0, _changed = false, _failed = false;

const _swrAllowed = (e) => SWR_PREFIXES.some(p => e === p || e.startsWith(p + '/') || e.startsWith(p + '?')) && !SWR_NEVER.test(e);
const _swrKey = (e) => 'lks:' + String(localStorage.getItem('lk_token') || '').slice(-16) + ':' + e;
const _comparable = (s) => s.replace(/"(generated_at|checked_at|server_time|timestamp)":("[^"]*"|\d+),?/g, '');

function _swrRead(e) {
    try { const h = JSON.parse(sessionStorage.getItem(_swrKey(e))); return h && h.ver === _dataVer() && Date.now() - h.at < SWR_TTL ? h : null; } catch (_) { return null; }
}
function _swrSave(e, body, ver) {
    if (body.length > 1500000) return;
    const value = JSON.stringify({ at: Date.now(), ver, body });
    try { sessionStorage.setItem(_swrKey(e), value); }
    catch (_) {   // tab storage full: drop older copies and try once more
        try { Object.keys(sessionStorage).filter(k => k.startsWith('lks:')).forEach(k => sessionStorage.removeItem(k)); sessionStorage.setItem(_swrKey(e), value); } catch (__) {}
    }
}
/** Ask the server, save the answer. Identical requests already running are shared. */
function _network(endpoint, data, isFormData, track) {
    if (_inflight.has(endpoint)) return _inflight.get(endpoint);
    const ver = _dataVer();   // version when this read STARTED
    let request = _apiRequest(endpoint, 'GET', data, isFormData);
    if (track) request = window.__lkTrack(request);
    const p = request.then(res => {
        if (res && res.success) {
            if (_cacheable(endpoint, 'GET')) {
                const entry = { at: Date.now(), ver, value: res };
                _getCache.set(endpoint, entry);
                try { sessionStorage.setItem(_ssKey(endpoint), JSON.stringify(entry)); } catch (_) {}
            }
            if (_swrAllowed(endpoint)) _swrSave(endpoint, JSON.stringify(res), ver);
        }
        return res;
    }).finally(() => { if (_inflight.get(endpoint) === p) _inflight.delete(endpoint); });
    _inflight.set(endpoint, p);
    return p;
}
function _revalidate(endpoint, shown) {
    _pending++;
    const ver = _dataVer();
    _network(endpoint, null, false, false).then(res => {
        if (!res || !res.success || ver !== _dataVer()) return;   // something was saved meanwhile
        const body = JSON.stringify(res);
        _fresh.set(endpoint, { at: Date.now(), body });
        if (_comparable(body) !== _comparable(shown)) _changed = true;
    }).catch(() => { _failed = true; }).finally(() => {
        if (--_pending === 0) setTimeout(_applyFresh, 30);
    });
}
/** Repaint with the new data, without interrupting someone who is in the middle of something. */
function _applyFresh(tries = 0) {
    if (_pending) return;
    if (_failed && typeof window.showToast === 'function') window.showToast('Showing saved data: the server could not be reached.', 'warning');
    _failed = false;
    if (!_changed || !window.LKUI) return;
    const R = window.LKUI.refreshState;
    const busy = !R.fn || R.busy || document.querySelector('.modal.show, .dropdown-menu.show')
        || (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
    if (busy) { if (tries < 120) setTimeout(() => _applyFresh(tries + 1), tries < 10 ? 200 : 1000); return; }
    _changed = false;
    const now = Date.now();
    _fresh.forEach(v => { v.at = now; });
    R.run(false);
}

function _clearCaches() {
    try { localStorage.setItem('lk_dataver', Date.now() + '-' + Math.random()); } catch (_) {}
    _inflight.clear();
    _getCache.clear();
    _fresh.clear();
    try { Object.keys(sessionStorage).filter(k => k.startsWith('lkc:') || k.startsWith('lks:')).forEach(k => sessionStorage.removeItem(k)); } catch (_) {}
}

async function apiRequest(endpoint, method, data = null, isFormData = false) {
    if (method === 'GET') {
        // 1. data fetched a moment ago for the background repaint
        const f = _fresh.get(endpoint);
        if (f && Date.now() - f.at < 1500) return JSON.parse(f.body);
        // 2. slow-changing lists (PGs, document types)
        if (!_getCache.has(endpoint) && _cacheable(endpoint, method)) { const s = _ssGet(endpoint); if (s) _getCache.set(endpoint, s); }
        const hit = _getCache.get(endpoint);
        if (hit && hit.ver === _dataVer() && Date.now() - hit.at < GET_CACHE_TTL && _cacheable(endpoint, method)) return hit.value;
        // 3. page is opening: show the saved copy now, check the server behind it
        if (!_userActed && !_isReload && !isOnAuthPage() && _swrAllowed(endpoint)) {
            const saved = _swrRead(endpoint);
            if (saved) { _revalidate(endpoint, saved.body); return JSON.parse(saved.body); }
        }
        // 4. the server
        return _network(endpoint, data, isFormData, true);
    }
    const res = await window.__lkTrack(_apiRequest(endpoint, method, data, isFormData));
    if (res && res.success) _clearCaches();
    return res;
}

// ============ BUTTON LOADING (global, automatic) ============
// Any button / submit that triggers a request shows a spinner and is disabled until the
// request finishes. This also blocks double-clicks (double payments, double fines, double emails).
// Opt out with data-lk-noload on the button (or a parent).
(function () {
    if (window.__lkBtnBusy) return;
    window.__lkBtnBusy = true;

    const SKIP = '.btn-close,[data-bs-toggle="tab"],[data-bs-toggle="pill"],[data-bs-toggle="collapse"],[data-bs-toggle="dropdown"],[data-bs-dismiss],.nav-link,.page-link,.dropdown-item,.theme-toggle,[data-lk-noload]';
    const SPIN = '<span class="spinner-border spinner-border-sm lk-btn-spin" role="status" aria-hidden="true"></span>';
    const WINDOW_MS = 2500;
    let last = { el: null, at: 0 };

    function pick(t) {
        if (!t || !t.closest) return null;
        const el = t.closest('button,input[type=submit],input[type=button],a.btn,[role=button]');
        if (!el || el.matches(SKIP) || el.closest('[data-lk-noload]')) return null;
        return el;
    }
    document.addEventListener('click', (e) => {
        const el = pick(e.target);
        if (!el) return;
        // Buttons inside confirm / prompt dialogs must not steal the spinner from the
        // button that opened the dialog - they only keep the click "fresh".
        if (el.hasAttribute('data-act')) { last.at = Date.now(); return; }
        last = { el, at: Date.now() };
    }, true);
    document.addEventListener('submit', (e) => {
        const el = e.submitter || (e.target.querySelector && e.target.querySelector('button[type=submit],input[type=submit]'));
        if (el && !el.matches(SKIP)) last = { el, at: Date.now() };
    }, true);
    // A native confirm() blocks the page for as long as the person thinks - keep the click fresh afterwards.
    const nativeConfirm = window.confirm;
    window.confirm = function () { const r = nativeConfirm.apply(this, arguments); last.at = Date.now(); return r; };

    function begin(el) {
        if (!el || !el.isConnected) return null;
        if (el._lkBusy) {                       // another request from the same click joins in
            clearTimeout(el._lkBusy.timer);
            el._lkBusy.n++;
            return el;
        }
        if (el.disabled || el._lkLoading || el.classList.contains('disabled')) return null;
        const hasText = !!(el.textContent || '').trim();
        const original = el.innerHTML;
        const w = el.offsetWidth;
        let loadingHTML;
        if (el.tagName === 'INPUT') {
            el._lkBusy = { n: 1, original: el.value, input: true, minWidth: el.style.minWidth };
            el.value = 'Please wait...';
        } else {
            const clone = el.cloneNode(true);
            clone.querySelectorAll('i.bi,svg').forEach(n => n.remove());
            loadingHTML = SPIN + (hasText ? ' ' + clone.innerHTML : '');
            el._lkBusy = { n: 1, original, minWidth: el.style.minWidth };
            el.style.minWidth = w + 'px';
            el.innerHTML = loadingHTML;
            el._lkBusy.loadingHTML = el.innerHTML;
        }
        el.disabled = true;
        el.classList.add('is-loading');
        el.setAttribute('aria-busy', 'true');
        return el;
    }
    function finish(el) {
        const b = el._lkBusy;
        if (!b) return;
        delete el._lkBusy;
        if (b.input) el.value = b.original;
        else if (el.innerHTML === b.loadingHTML) el.innerHTML = b.original;   // leave it alone if the page already changed it
        el.style.minWidth = b.minWidth || '';
        el.disabled = false;
        el.classList.remove('is-loading');
        el.removeAttribute('aria-busy');
    }
    function end(el) {
        const b = el._lkBusy;
        if (!b) return;
        b.n--;
        if (b.n > 0) return;
        // small grace so a follow-up request from the same click (e.g. save -> reload list) joins instead of flickering
        b.timer = setTimeout(() => finish(el), 150);
    }

    window.__lkTrack = function (promise) {
        if (!last.el || Date.now() - last.at > WINDOW_MS) return promise;
        const el = begin(last.el);
        if (!el) return promise;
        const guard = setTimeout(() => { if (el._lkBusy) { el._lkBusy.n = 1; end(el); } }, 130000);
        const done = () => { clearTimeout(guard); end(el); };
        promise.then(done, done);
        return promise;
    };

    window.__lkFetch = function (url, o) { if (o && o.method && o.method !== 'GET') _clearCaches(); return window.__lkTrack(fetch.apply(window, arguments)); };

    // Cooperative replacement for the old LOADER so explicit and automatic loading never fight.
    window.LOADER = {
        show(button, text = null) {
            if (!button) return;
            if (button._lkBusy) { clearTimeout(button._lkBusy.timer); finish(button); }   // drop automatic state first
            if (button._lkLoading) return;
            button._lkLoading = true;
            button.disabled = true;
            button._originalText = button.innerHTML;
            button.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>${window.lkEsc(text || 'Loading...')}`;
        },
        hide(button) {
            if (!button) return;
            button.disabled = false;
            if (button._lkLoading && button._originalText != null) button.innerHTML = button._originalText;
            button._lkLoading = false;
        }
    };
})();

window.apiRequest = apiRequest;
window.clearApiCache = () => _getCache.clear();

async function _apiRequest(endpoint, method, data = null, isFormData = false) {
    if (API_CONFIG.useMock) {
        await new Promise(resolve => setTimeout(resolve, 500));
        return getMockResponse(endpoint, method, data);
    }

    // FIX: sessionStorage is the ONLY source of truth for the token.
    // No fallback to localStorage.
    let token = localStorage.getItem('lk_token');

    const headers = {};

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    if (!isFormData && data) {
        headers['Content-Type'] = 'application/json';
    }

    const config = {
        method: method,
        headers: headers,
        credentials: 'include'
    };

    if (data) {
        config.body = isFormData ? data : JSON.stringify(data);
    }

    let response;
    try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), isFormData ? 120000 : 30000);
        config.signal = ctl.signal;
        try {
            try { response = await fetch(`${API_CONFIG.baseURL}${endpoint}`, config); }
            catch (firstErr) {
                // A sleeping server can drop the very first request: retry reads once, quietly.
                if (method !== 'GET' || (firstErr && firstErr.name === 'AbortError')) throw firstErr;
                await new Promise(r => setTimeout(r, 800));
                response = await fetch(`${API_CONFIG.baseURL}${endpoint}`, config);
            }
        }
        finally { clearTimeout(timer); }
    } catch (networkError) {
        throw {
            status: 0,
            message: networkError && networkError.name === 'AbortError'
                ? 'The server took too long to respond. Please try again.'
                : 'Cannot reach the server. Check your internet connection and try again.'
        };
    }

    let result;
    try {
        result = await response.json();
    } catch (parseError) {
        result = {};
    }

    if (!response.ok) {
        // Only end the session when the server says the session itself is over.
        // A wrong "current password" (401) or a missing permission (403) must NOT log the admin out.
        const SESSION_END_CODES = ['TOKEN_EXPIRED', 'TOKEN_INVALID', 'ACCOUNT_DISABLED', 'NO_TOKEN'];
        if (response.status === 401 && SESSION_END_CODES.includes(result.code)) {
            Auth.clear();
            Auth.clearLocalStorage();
            if (!isOnAuthPage()) {
                if (typeof window.showToast === 'function') {
                    window.showToast(result.message || 'Your session has ended. Please sign in again.', 'warning');
                }
                setTimeout(() => {
                    window.location.href = 'index.html';
                }, 1200);
            }
        }
        // Maintenance mode: show the maintenance screen (the developer is never blocked).
        if (response.status === 503 && result && result.code === 'MAINTENANCE' && window.LKMaint) {
            window.LKMaint.apply({ server_time: (result.maintenance && result.maintenance.server_time) || Date.now(), active: result.maintenance || null, upcoming: null });
        }
        throw {
            status: response.status,
            message: result.message || 'An error occurred',
            data: result
        };
    }

    // Consistent audit attribution in the admin console: every successful
    // state-changing request tells the current operator who performed it.
    if (!isOnAuthPage() && ['POST','PUT','PATCH','DELETE'].includes(method) && result?.success && !String(endpoint).startsWith('/developer/')) {
        const session = Auth.getSession?.();
        const admin = session?.admin || session?.user || session || {};
        const position = session?.role === 'developer' ? 'Developer' : session?.role === 'super_admin' ? 'Super Admin' : 'Admin';
        if (admin?.name && typeof window.showToast === 'function') {
            window.showToast(`Recorded in audit log · ${admin.name} (${position})`, 'info');
        }
    }

    return result;
}


// ============ SHORT-LIVED DOWNLOAD LINKS ============
// Exchanges the session token for a 5-minute, GET-only token so the real
// session token is never placed in a URL (history, logs, Referer headers).
async function getDownloadToken() {
    const session = localStorage.getItem('lk_token');
    if (!session) throw { status: 401, message: 'Please sign in again to continue.' };
    let res;
    try {
        res = await fetch(`${API_CONFIG.baseURL}/download-token/admin`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${session}` }
        });
    } catch (_) {
        throw { status: 0, message: 'Cannot reach the server. Check your internet connection and try again.' };
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) throw { status: res.status, message: data.message || 'Could not prepare the download. Please try again.' };
    return data.token;
}

window.openAuthorizedUrl = async function (path) {
    // Open the tab immediately (inside the click) so pop-up blockers allow it.
    const win = window.open('', '_blank');
    try {
        const t = await window.__lkTrack(getDownloadToken());
        const url = `${API_CONFIG.baseURL}${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(t)}`;
        if (win) { win.opener = null; win.location.href = url; }
        else { window.location.href = url; }
    } catch (err) {
        if (win) win.close();
        if (typeof window.showToast === 'function') window.showToast(err.message || 'Download failed. Please try again.', 'danger');
    }
};

// ============ DOCUMENT PREVIEW (PDF / image) ============
// Stored documents are streamed through the API (never redirected to the storage host), so PDFs such as
// tenant agreements always open. The file is fetched with the normal session header and shown from a
// local blob: URL, which also keeps the session token out of any URL.
window.lkFetchDocumentBlob = async function (id) {
    const session = localStorage.getItem('lk_token');
    if (!session) throw new Error('Please sign in again to continue.');
    let res;
    try {
        res = await fetch(`${API_CONFIG.baseURL}/documents/admin/${encodeURIComponent(id)}/view`, {
            headers: { 'Authorization': `Bearer ${session}` }
        });
    } catch (_) {
        throw new Error('Cannot reach the server. Check your internet connection and try again.');
    }
    if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.message || 'The document could not be opened.');
    }
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), type: blob.type || '' };
};

window.lkRenderDocPreview = async function (container, docId, label) {
    if (!container) return;
    if (container._lkBlobUrl) { URL.revokeObjectURL(container._lkBlobUrl); container._lkBlobUrl = null; }
    const esc = window.lkEsc;
    container.innerHTML = '<div class="text-center text-muted-soft py-5"><div class="spinner-border spinner-border-sm me-2" role="status"></div>Loading document…</div>';
    try {
        const f = await window.lkFetchDocumentBlob(docId);
        container._lkBlobUrl = f.url;
        if (/pdf/i.test(f.type)) {
            container.innerHTML = `<iframe src="${f.url}" style="width:100%;height:70vh;border:none;border-radius:8px;background:#fff;" title="${esc(label || 'Document')}"></iframe>
                <p class="small mt-2 mb-0 text-muted-soft">Not showing? <a href="${f.url}" target="_blank" rel="noopener">Open in a new tab</a> or use Download.</p>`;
        } else {
            container.innerHTML = `<img src="${f.url}" alt="${esc(label || 'Document')}" style="max-width:100%;max-height:70vh;object-fit:contain;border-radius:8px;">`;
        }
    } catch (err) {
        container.innerHTML = `<div class="text-center py-5"><i class="bi bi-exclamation-triangle" style="font-size:2rem;color:#e0a030;"></i>
            <p class="mt-2 mb-1">${esc(err.message || 'The document could not be opened.')}</p>
            <p class="small text-muted-soft mb-0">You can still try Download, or ask the tenant to upload the file again.</p></div>`;
    }
};

// ============ PERMISSION UTILITIES ============
function getAdminPermissions() {
    const session = Auth.getSession();
    if (!session) return {};
    if (lkIsSuper(session.role)) {
        const allModules = ['tenants', 'guests', 'bills', 'pgs', 'maintenance', 'documents', 'feedbacks', 'activity_logs', 'expenses', 'checkouts', 'archive'];
        const perms = {};
        allModules.forEach(m => {
            perms[m] = { view: true, add: true, edit: true, delete: true };
        });
        return perms;
    }
    return session.permissions || {};
}

function hasPermission(module, action) {
    const session = Auth.getSession();
    if (lkIsSuper(session?.role)) return true;
    const permissions = getAdminPermissions();
    if (!permissions[module]) return false;
    return permissions[module][action] === true;
}

function canView(module) {
    return hasPermission(module, 'view');
}

function canAdd(module) {
    return hasPermission(module, 'add');
}

function canEdit(module) {
    return hasPermission(module, 'edit');
}

function canDelete(module) {
    return hasPermission(module, 'delete');
}

window.Permissions = {
    canView,
    canAdd,
    canEdit,
    canDelete,
    hasPermission,
    getAdminPermissions
};

const lkQS = (params = {}) => { const q = new URLSearchParams(); Object.keys(params).forEach(k => { if (params[k] !== undefined && params[k] !== null && params[k] !== '') q.append(k, params[k]); }); const t = q.toString(); return t ? '?' + t : ''; };

// ============ API ENDPOINTS ============
const API = {
    auth: {
        login: (email, password) => 
            apiRequest('/auth/login', 'POST', { email, password }),
        verifyOTP: (email, otp) => 
            apiRequest('/auth/verify-otp', 'POST', { email, otp }),
        resendOTP: (email) => 
            apiRequest('/auth/resend-otp', 'POST', { email }),
        forgotPassword: (email) => 
            apiRequest('/auth/forgot-password', 'POST', { email }),
        verifyForgotOTP: (email, otp) => 
            apiRequest('/auth/verify-forgot-password-otp', 'POST', { email, otp }),
        resetPassword: (resetToken, password, confirmPassword) => 
            apiRequest('/auth/reset-password', 'POST', { resetToken, password, confirmPassword }),
        changePassword: (current_password, new_password, confirm_password) => 
            apiRequest('/auth/change-password', 'POST', { current_password, new_password, confirm_password }),
        validateToken: () => 
            apiRequest('/auth/validate', 'GET')
    },

    admins: {
        create: (data, file) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => formData.append(k, data[k]));
            if (file) formData.append('id_document', file);
            return apiRequest('/admins', 'POST', formData, true);
        },
        getAll: (search = '') => 
            apiRequest(`/admins?search=${encodeURIComponent(search)}`, 'GET'),
        getById: (id) => 
            apiRequest(`/admins/${id}`, 'GET'),
        resetPassword: (id) => apiRequest(`/admins/${id}/reset-password`, 'POST', {}),
        update: (id, data, file) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => formData.append(k, data[k]));
            if (file) formData.append('id_document', file);
            return apiRequest(`/admins/${id}`, 'PUT', formData, true);
        },
        delete: (id) => 
            apiRequest(`/admins/${id}`, 'DELETE'),
        updatePermissions: (id, permissions) => 
            apiRequest(`/admins/${id}/permissions`, 'PUT', { permissions }),
        dashboard: () => 
            apiRequest('/admins/dashboard', 'GET'),
        overview: () => apiRequest('/admins/overview?sections=activity,admins,conversations', 'GET'),
        systemHealth: () => apiRequest('/admins/system-health', 'GET'),
        loginHistory: (limit = 50) => apiRequest(`/admins/login-history?limit=${limit}`, 'GET')
    },

    tenants: {
        create: (data, files) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => formData.append(k, data[k]));
            if (files?.document) formData.append('document', files.document);
            if (files?.otherDocuments) {
                files.otherDocuments.forEach(f => formData.append('otherDocuments', f));
            }
            return apiRequest('/tenants', 'POST', formData, true);
        },
        getAll: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            return apiRequest(`/tenants?${qs.toString()}`, 'GET');
        },
        getById: (id) => 
            apiRequest(`/tenants/${id}`, 'GET'),
        getFull: (id) => apiRequest(`/tenants/${id}/full`, 'GET'),
        // Rent payments: the ONLY way money is recorded / corrected / voided for a tenant.
        // (Editing a tenant never touches payments.)
        rentPayments: {
            list: (id) => apiRequest(`/tenants/${id}/rent-payments`, 'GET'),
            record: (id, data) => apiRequest(`/tenants/${id}/rent-payments`, 'POST', data),
            correct: (id, paymentId, data) => apiRequest(`/tenants/${id}/rent-payments/${paymentId}`, 'PUT', data),
            void: (id, paymentId, reason) => apiRequest(`/tenants/${id}/rent-payments/${paymentId}`, 'DELETE', { reason })
        },
        block: (id, reason) => apiRequest(`/tenants/${id}/block`, 'POST', { reason }),
        unblock: (id) => apiRequest(`/tenants/${id}/unblock`, 'POST', {}),
        resetPassword: (id) => apiRequest(`/tenants/${id}/reset-password`, 'POST', {}),
        update: (id, data, files) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => formData.append(k, data[k]));
            if (files?.document) formData.append('document', files.document);
            if (files?.otherDocuments) {
                files.otherDocuments.forEach(f => formData.append('otherDocuments', f));
            }
            return apiRequest(`/tenants/${id}`, 'PUT', formData, true);
        },
        delete: (id, reason = null) => 
            apiRequest(`/tenants/${id}`, 'DELETE', reason ? { reason } : {}),
        checkout: (id, checkout_date, reason = null) =>
            apiRequest(`/tenants/${id}/checkout`, 'POST', { checkout_date, reason }),
        archiveList: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            return apiRequest(`/tenants/archive/list?${qs.toString()}`, 'GET');
        },
        archiveStats: () =>
            apiRequest('/tenants/archive/stats', 'GET'),
        restore: (id) =>
            apiRequest(`/tenants/${id}/restore`, 'POST', {}),
        restoreBulk: (ids) =>
            apiRequest('/tenants/archive/restore-bulk', 'POST', { ids }),
        permanentDelete: (id) =>
            apiRequest(`/tenants/${id}/permanent`, 'DELETE'),
        permanentDeleteBulk: (ids) =>
            apiRequest('/tenants/archive/permanent-bulk', 'POST', { ids }),
        stats: () => 
            apiRequest('/tenants/stats', 'GET'),
        guestStats: () => 
            apiRequest('/tenants/stats/guests', 'GET'),
        efrroStats: () => 
            apiRequest('/tenants/stats/efrro', 'GET'),
        efrroExpiring: (range = null) => 
            apiRequest(`/tenants/efrro/expiring${range ? `?daysRange=${range}` : ''}`, 'GET'),
        sendMessage: (id, message, subject) => 
            apiRequest(`/tenants/${id}/send-message`, 'POST', { message, subject }),
        login: (email, password) => 
            apiRequest('/tenants/auth/login', 'POST', { email, password }),
        changePassword: (current_password, new_password, confirm_password) => 
            apiRequest('/tenants/auth/change-password', 'POST', { current_password, new_password, confirm_password }),
        forgotPassword: (email) => 
            apiRequest('/tenants/auth/forgot-password', 'POST', { email }),
        verifyOTP: (email, otp) => 
            apiRequest('/tenants/auth/verify-otp', 'POST', { email, otp }),
        // NOTE: named differently on purpose. `resetPassword(id)` above is the ADMIN action
        // (super admin resets a tenant's password). This one is the tenant self-service flow;
        // sharing the same name silently overrode the admin action and caused
        // "Reset token, new password, and confirm password are required."
        resetPasswordWithToken: (resetToken, new_password, confirm_password) => 
            apiRequest('/tenants/auth/reset-password', 'POST', { resetToken, new_password, confirm_password }),
        home: () => 
            apiRequest('/tenants/home', 'GET'),
        profile: () => 
            apiRequest('/tenants/profile', 'GET')
    },

    guests: {
        register: (data) => 
            apiRequest('/guests/register', 'POST', data),
        login: (email, password) => 
            apiRequest('/guests/login', 'POST', { email, password }),
        forgotPassword: (email) => 
            apiRequest('/guests/forgot-password', 'POST', { email }),
        verifyOTP: (email, otp) => 
            apiRequest('/guests/verify-otp', 'POST', { email, otp }),
        resetPassword: (resetToken, new_password, confirm_password) => 
            apiRequest('/guests/reset-password', 'POST', { resetToken, new_password, confirm_password }),
        profile: () => 
            apiRequest('/guests/profile', 'GET'),
        updateProfile: (data) => 
            apiRequest('/guests/profile', 'PUT', data),
        changePassword: (current_password, new_password, confirm_password) => 
            apiRequest('/guests/change-password', 'POST', { current_password, new_password, confirm_password }),
        dashboard: () => 
            apiRequest('/guests/dashboard', 'GET'),



    notifications: {
            get: (limit = 50, offset = 0) => 
                apiRequest(`/guests/notifications?limit=${limit}&offset=${offset}`, 'GET'),
            unread: (limit = 20) => 
                apiRequest(`/guests/notifications/unread?limit=${limit}`, 'GET'),
            unreadCount: () => 
                apiRequest('/guests/notifications/unread/count', 'GET'),
            markRead: (id) => 
                apiRequest(`/guests/notifications/${id}/read`, 'PUT'),
            markAllRead: () => 
                apiRequest('/guests/notifications/read-all', 'PUT'),
            delete: (id) => 
                apiRequest(`/guests/notifications/${id}`, 'DELETE')
        },
        admin: {
            all: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/guests/admin/all?${qs.toString()}`, 'GET');
            },
            stats: () => 
                apiRequest('/guests/admin/stats', 'GET'),
            update: (id, data) => 
                apiRequest(`/guests/admin/${id}`, 'PUT', data),
            delete: (id) => 
                apiRequest(`/guests/admin/${id}`, 'DELETE'),
            sendMessage: (id, message, subject) => 
                apiRequest(`/guests/admin/${id}/send-message`, 'POST', { message, subject }),
            broadcastMessage: (title, message, link) =>
                apiRequest('/guests/admin/broadcast-message', 'POST', { title, message, link }),
            notificationHistory: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/guests/admin/notification-history?${qs.toString()}`, 'GET');
            }
        }
    },


    activityLogs: {
        recheckInstalls: (tenantId) => apiRequest('/activity-logs/recheck-installs', 'POST', tenantId ? { tenant_id: tenantId } : {}),
        users: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => { if (params[k] !== undefined && params[k] !== null && params[k] !== '') qs.append(k, params[k]); });
            return apiRequest(`/activity-logs/users?${qs.toString()}`, 'GET');
        },
        list: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => { if (params[k] !== undefined && params[k] !== null && params[k] !== '') qs.append(k, params[k]); });
            return apiRequest(`/activity-logs?${qs.toString()}`, 'GET');
        },
        stats: () => apiRequest('/activity-logs/stats', 'GET'),
        // payload: { scope:'app'|'admin'|'logins', ids?:[], filters?:{}, older_than_days?, confirm?:true }
        remove: (payload) => apiRequest('/activity-logs/delete', 'POST', payload),
        sendMessage: (id, title, message, subject = '') =>
            apiRequest(`/activity-logs/${id}/message`, 'POST', { title, message, subject }),
        export: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => { if (params[k] !== undefined && params[k] !== null && params[k] !== '') qs.append(k, params[k]); });
            return window.openAuthorizedUrl(`/activity-logs/export${qs.toString() ? '?' + qs.toString() : ''}`);
        }
    },

    bills: {
        create: (data, files) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => { if (data[k] !== undefined && data[k] !== null) formData.append(k, data[k]); });
            if (files?.meterImage) {
                // Support single File or array of Files (up to 2)
                const meterFiles = Array.isArray(files.meterImage) ? files.meterImage : [files.meterImage];
                meterFiles.slice(0, 2).forEach(f => formData.append('meterImage', f));
            }
            if (files?.paymentQr) formData.append('paymentQr', files.paymentQr);
            if (files?.adminQr) formData.append('adminQr', files.adminQr);
            return apiRequest('/bills', 'POST', formData, true);
        },
        update: (id, data, files) => {
            const formData = new FormData();
            Object.keys(data || {}).forEach(k => {
                if (data[k] !== undefined && data[k] !== null) formData.append(k, data[k]);
            });
            if (files?.meterImage) {
                const meterFiles = Array.isArray(files.meterImage) ? files.meterImage : [files.meterImage];
                meterFiles.slice(0, 2).forEach(f => formData.append('meterImage', f));
            }
            if (files?.paymentQr) formData.append('paymentQr', files.paymentQr);
            return apiRequest(`/bills/${id}`, 'PUT', formData, true);
        },
        delete: (id) => apiRequest(`/bills/${id}`, 'DELETE'),
        getAll: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            return apiRequest(`/bills?${qs.toString()}`, 'GET');
        },
        getById: (id) => 
            apiRequest(`/bills/${id}`, 'GET'),
        getByTenant: (tenantId) => 
            apiRequest(`/bills/tenant/${tenantId}`, 'GET'),
        stats: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params || {}).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            const q = qs.toString();
            return apiRequest(`/bills/stats${q ? '?' + q : ''}`, 'GET');
        },
        unpaidTenants: () => 
            apiRequest('/bills/unpaid-tenants', 'GET'),
        rentStatus: (roomId, month) =>
            apiRequest(`/bills/rent-status?room_id=${encodeURIComponent(roomId)}&billing_month=${encodeURIComponent(month)}`, 'GET'),
        processDelayed: () => 
            apiRequest('/bills/process-delayed', 'POST'),
        addPayment: (id, data, file) => {
            if (file) {
                const formData = new FormData();
                Object.keys(data).forEach(k => formData.append(k, data[k]));
                formData.append('payment_proof', file);
                return apiRequest(`/bills/${id}/payment`, 'POST', formData, true);
            }
            return apiRequest(`/bills/${id}/payment`, 'POST', data);
        },
        sendCustomMessage: (id, subject, message, file, channel = 'both') => {
            const formData = new FormData();
            formData.append('channel', channel);
            formData.append('subject', subject);
            formData.append('message', message);
            if (file) formData.append('adminQr', file);
            return apiRequest(`/bills/${id}/send-message`, 'POST', formData, true);
        },
        cashPayments: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            return apiRequest(`/bills/cash-payments?${qs.toString()}`, 'GET');
        },
        requestCashOTP: (id, data) => 
            apiRequest(`/bills/${id}/cash-payment/request-otp`, 'POST', data),
        verifyCash: (id, data) => 
            apiRequest(`/bills/${id}/cash-payment/verify`, 'POST', data),

        paymentProofs: {
            stats: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params || {}).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                const q = qs.toString();
                return apiRequest(`/bills/payment-proofs/stats${q ? '?' + q : ''}`, 'GET');
            },
            getAll: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/bills/payment-proofs?${qs.toString()}`, 'GET');
            },
            getById: (id) => 
                apiRequest(`/bills/payment-proofs/${id}`, 'GET'),
            verify: (id, data) => {
                return apiRequest(`/bills/payment-proofs/${id}/verify`, 'PUT', data);
            },
            reject: (id, admin_notes = null) => 
                apiRequest(`/bills/payment-proofs/${id}/reject`, 'PUT', { admin_notes }),
            delete: (id) => 
                apiRequest(`/bills/payment-proofs/${id}`, 'DELETE')
        },

        fineAdjustment: {
            adjust: (billId, data) => 
                apiRequest(`/bills/${billId}/fine-adjust`, 'PUT', data),
            getHistory: (billId) => 
                apiRequest(`/bills/${billId}/fine-adjustments`, 'GET'),
            getAll: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/bills/fine-adjustments/all?${qs.toString()}`, 'GET');
            }
        }
    },

    pgs: {
        /** default owner / manager signature of a PG (printed on its tenant agreement PDFs) */
        getSignature: (id) => apiRequest(`/pgs/${id}/signature`, 'GET'),
        saveSignature: (id, dataUrl) => apiRequest(`/pgs/${id}/signature`, 'PUT', { signature_data_url: dataUrl || null }),
        updateRoomCapacity: (roomId, capacity) => apiRequest(`/pgs/rooms/${roomId}/capacity`, 'PUT', { capacity }),
        create: (data, files) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => {
                if (typeof data[k] === 'object') {
                    formData.append(k, JSON.stringify(data[k]));
                } else {
                    formData.append(k, data[k]);
                }
            });
            if (files?.images) {
                files.images.forEach(f => formData.append('images', f));
            }
            if (files?.paymentQr) formData.append('paymentQr', files.paymentQr);
            return apiRequest('/pgs', 'POST', formData, true);
        },
        getAll: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            return apiRequest(`/pgs?${qs.toString()}`, 'GET');
        },
        getById: (id) => 
            apiRequest(`/pgs/${id}`, 'GET'),
        update: (id, data, files) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => {
                if (typeof data[k] === 'object') {
                    formData.append(k, JSON.stringify(data[k]));
                } else {
                    formData.append(k, data[k]);
                }
            });
            if (files?.images) {
                files.images.forEach(f => formData.append('images', f));
            }
            if (files?.paymentQr) formData.append('paymentQr', files.paymentQr);
            return apiRequest(`/pgs/${id}`, 'PUT', formData, true);
        },
        delete: (id) => 
            apiRequest(`/pgs/${id}`, 'DELETE'),
        toggleStatus: (id, is_active) => 
            apiRequest(`/pgs/${id}/status`, 'PATCH', { is_active }),
        stats: () => 
            apiRequest('/pgs/stats', 'GET')
    },

    livinkeyAds: {
        getAll: () => apiRequest('/livinkey-ads', 'GET'),
        create: (data, files) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => formData.append(k, data[k]));
            (files || []).slice(0, 5).forEach(f => formData.append('images', f));
            return apiRequest('/livinkey-ads', 'POST', formData, true);
        },
        update: (id, data, files) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => formData.append(k, data[k]));
            (files || []).slice(0, 5).forEach(f => formData.append('images', f));
            return apiRequest(`/livinkey-ads/${id}`, 'PUT', formData, true);
        },
        delete: id => apiRequest(`/livinkey-ads/${id}`, 'DELETE'),
        reorder: ids => apiRequest('/livinkey-ads/reorder', 'POST', { ids })
    },

    livinkeyNotices: {
        getAll: () => apiRequest('/livinkey-notices', 'GET'),
        upload: (files) => {
            const formData = new FormData();
            files.slice(0, 5).forEach(file => formData.append('notices', file));
            return apiRequest('/livinkey-notices', 'POST', formData, true);
        },
        replace: (id, file) => {
            const formData = new FormData();
            formData.append('notice', file);
            return apiRequest(`/livinkey-notices/${id}`, 'PUT', formData, true);
        },
        delete: (id) => apiRequest(`/livinkey-notices/${id}`, 'DELETE')
    },

    documents: {
        upload: (document_type, file) => {
            const formData = new FormData();
            formData.append('document_type', document_type);
            formData.append('document', file);
            return apiRequest('/documents/upload', 'POST', formData, true);
        },
        getMyDocuments: () => 
            apiRequest('/documents/my-documents', 'GET'),
        getTypes: () => 
            apiRequest('/documents/types', 'GET'),
        admin: {
            getAll: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/documents/admin/all?${qs.toString()}`, 'GET');
            },
            getByTenant: (tenantId) => 
                apiRequest(`/documents/admin/tenant/${tenantId}`, 'GET'),
            getVehicle: (tenantId) => 
                apiRequest(`/documents/admin/tenant/${tenantId}/vehicle`, 'GET'),
            delete: (documentId) => 
                apiRequest(`/documents/admin/${documentId}`, 'DELETE'),
            deleteAll: (tenantId) => 
                apiRequest(`/documents/admin/tenant/${tenantId}/all`, 'DELETE'),
            download: (documentIds) => 
                apiRequest('/documents/admin/download', 'POST', { documentIds }),
            downloadSingle: (documentId) => 
                apiRequest(`/documents/admin/${documentId}/download`, 'GET'),
            statusSummary: () => apiRequest('/documents/admin/status-summary', 'GET'),
            getCrop: (id) => apiRequest(`/documents/admin/${id}/crop`, 'GET'),
            crop: (id, corners, rotate) => apiRequest(`/documents/admin/${id}/crop`, 'POST', { corners, rotate }),
            restoreCrop: (id) => apiRequest(`/documents/admin/${id}/crop`, 'DELETE'),
            review: (id, action, note) => apiRequest(`/documents/admin/${id}/review`, 'POST', { action, note }),
            reviewBulk: (ids, action, note) => apiRequest('/documents/admin/review/bulk', 'POST', { ids, action, note }),
            reviewSummary: (pgId) => apiRequest('/documents/admin/review-summary' + lkQS({ pg_id: pgId }), 'GET'),
            markSeen: (ids) => apiRequest('/documents/admin/mark-seen', 'POST', { ids }),
            setEfrroDates: (id, from, till) => apiRequest(`/documents/admin/${id}/efrro-dates`, 'PUT', { from, till }),
            rescanEfrro: (id) => apiRequest(`/documents/admin/${id}/efrro-rescan`, 'POST', {})
        }
    },

    maintenance: {
        create: (data, file) => {
            const formData = new FormData();
            Object.keys(data).forEach(k => formData.append(k, data[k]));
            if (file) formData.append('image', file);
            return apiRequest('/maintenance/request', 'POST', formData, true);
        },
        getMyRequests: (status = null) => 
            apiRequest(`/maintenance/my-requests${status ? `?status=${status}` : ''}`, 'GET'),
        getMyStats: () => 
            apiRequest('/maintenance/my-stats', 'GET'),
        admin: {
            getAll: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/maintenance/admin/all?${qs.toString()}`, 'GET');
            },
            // Accepts a pg_id (old style) or a filter object {pg_id, month, issue_type, ...}
            stats: (params = null) => {
                const o = (params && typeof params === 'object') ? params : (params ? { pg_id: params } : {});
                const qs = new URLSearchParams();
                Object.keys(o).forEach(k => { if (o[k] !== undefined && o[k] !== null && o[k] !== '') qs.append(k, o[k]); });
                const q = qs.toString();
                return apiRequest(`/maintenance/admin/stats${q ? `?${q}` : ''}`, 'GET');
            },
            getById: (id) => 
                apiRequest(`/maintenance/admin/${id}`, 'GET'),
            start: (id) => 
                apiRequest(`/maintenance/admin/${id}/start`, 'PUT'),
            complete: (id) => 
                apiRequest(`/maintenance/admin/${id}/complete`, 'PUT'),
            delete: (id) => 
                apiRequest(`/maintenance/admin/${id}`, 'DELETE')
        }
    },

    feedbacks: {
        submit: (data) => 
            apiRequest('/feedbacks/submit', 'POST', data),
        getMyFeedback: () => 
            apiRequest('/feedbacks/my-feedback', 'GET'),
        status: () => 
            apiRequest('/feedbacks/status', 'GET'),
        publicReviews: () => 
            apiRequest('/feedbacks/public/pg-reviews', 'GET'),
        guest: {
            submit: (data) => 
                apiRequest('/feedbacks/guest/submit', 'POST', data),
            getMyFeedback: () => 
                apiRequest('/feedbacks/guest/my-feedback', 'GET'),
            status: () => 
                apiRequest('/feedbacks/guest/status', 'GET'),
        },
        public: {
            submit: (data) => 
                apiRequest('/feedbacks/public/submit', 'POST', data),
            status: (email, phone) => 
                apiRequest(`/feedbacks/public/status?email=${encodeURIComponent(email)}&phone=${encodeURIComponent(phone)}`, 'GET'),
        },
        admin: {
            stats: () => 
                apiRequest('/feedbacks/admin/stats', 'GET'),
            all: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/feedbacks/admin/all?${qs.toString()}`, 'GET');
            },
            delete: (id) => 
                apiRequest(`/feedbacks/admin/${id}`, 'DELETE')
        }
    },

    notifications: {
        get: (limit = 50, offset = 0) => 
            apiRequest(`/notifications?limit=${limit}&offset=${offset}`, 'GET'),
        unread: (limit = 20) => 
            apiRequest(`/notifications/unread?limit=${limit}`, 'GET'),
        unreadCount: () => 
            apiRequest('/notifications/unread/count', 'GET'),
        markRead: (id) => 
            apiRequest(`/notifications/${id}/read`, 'PUT'),
        markAllRead: () => 
            apiRequest('/notifications/read-all', 'PUT'),
        delete: (id) => 
            apiRequest(`/notifications/${id}`, 'DELETE')
    },

    adminNotifications: {
        send: (data) => 
            apiRequest('/admin-notifications/send', 'POST', data),
        campaign: (id) =>
            apiRequest(`/admin-notifications/campaigns/${id}`, 'GET'),
        retryFailedCampaign: (id) =>
            apiRequest(`/admin-notifications/campaigns/${id}/retry-failed`, 'POST'),
        history: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            return apiRequest(`/admin-notifications/history?${qs.toString()}`, 'GET');
        },
        recipients: (id) =>
            apiRequest(`/admin-notifications/history/${id}/recipients`, 'GET'),
        // ============================================================
        // NEW: Delete a notification log by ID
        // ============================================================
        delete: (id) => 
            apiRequest(`/admin-notifications/${id}`, 'DELETE'),
        // ============================================================
        // NEW: Delete multiple notification logs
        // ============================================================
        deleteMultiple: (ids) => 
            apiRequest('/admin-notifications', 'DELETE', { ids }),
        pgList: () => 
            apiRequest('/admin-notifications/pg-list', 'GET'),
        tenantsByPG: (pgId) => 
            apiRequest(`/admin-notifications/tenants-by-pg/${pgId}`, 'GET'),
        allTenants: (params = {}) => {
            const qs = new URLSearchParams();
            Object.keys(params).forEach(k => {
                if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                    qs.append(k, params[k]);
                }
            });
            return apiRequest(`/admin-notifications/all-tenants?${qs.toString()}`, 'GET');
        }
    },

    tenantNotifications: {
        get: (limit = 50, offset = 0) => 
            apiRequest(`/tenant-notifications?limit=${limit}&offset=${offset}`, 'GET'),
        unread: (limit = 20) => 
            apiRequest(`/tenant-notifications/unread?limit=${limit}`, 'GET'),
        unreadCount: () => 
            apiRequest('/tenant-notifications/unread/count', 'GET'),
        markRead: (id) => 
            apiRequest(`/tenant-notifications/${id}/read`, 'PUT'),
        markAllRead: () => 
            apiRequest('/tenant-notifications/read-all', 'PUT'),
        delete: (id) => 
            apiRequest(`/tenant-notifications/${id}`, 'DELETE')
    },

    payments: {
        historyBulk: (ids) => apiRequest(`/payments/history?ids=${ids.join(',')}`, 'GET'),
        generateLink: (billId) => 
            apiRequest(`/payments/generate/${billId}`, 'POST'),
        status: (transactionId) => 
            apiRequest(`/payments/status/${transactionId}`, 'GET'),
        history: (tenantId) => 
            apiRequest(`/payments/history/${tenantId}`, 'GET'),
        webhook: (gateway, data) => 
            apiRequest(`/payments/webhook/${gateway}`, 'POST', data),
        // Opens the receipt using a short-lived download token (never the session token).
        openReceipt: (type, paymentId) => window.openAuthorizedUrl(`/payments/receipt/${type}/${paymentId}`),
        openReceiptDownload: (type, paymentId) => window.openAuthorizedUrl(`/payments/receipt/${type}/${paymentId}/download`),
        tenant: {
            bill: () => 
                apiRequest('/tenant-payments/bill', 'GET'),
            proof: (bill_id, transaction_id, amount_paid, file, options = {}) => {
                const formData = new FormData();
                if (bill_id != null) formData.append('bill_id', bill_id);
                formData.append('transaction_id', transaction_id);
                formData.append('amount_paid', amount_paid);
                formData.append('payment_screenshot', file);
                // Multi-bill payment scopes: 'bill' (default) | 'outstanding'
                if (options.payment_scope) {
                    formData.append('payment_scope', options.payment_scope);
                }
                if (options.payment_target_bill_id != null) {
                    formData.append('payment_target_bill_id', options.payment_target_bill_id);
                }
                if (options.paid_from) formData.append('paid_from', options.paid_from);
                if (options.paid_till) formData.append('paid_till', options.paid_till);
                return apiRequest('/tenant-payments/proof', 'POST', formData, true);
            },
            history: () => 
                apiRequest('/tenant-payments/history', 'GET'),
            receipt: (type, paymentId) => 
                apiRequest(`/tenant-payments/receipt/${type}/${paymentId}`, 'GET'),
            downloadReceipt: (type, paymentId) => 
                apiRequest(`/tenant-payments/receipt/${type}/${paymentId}/download`, 'GET')
        }
    },

    public: {
        welcome: () => 
            apiRequest('/public/welcome', 'GET'),
        siteConfig: () => apiRequest('/public/site-config', 'GET'),
        pgs: {
            all: (params = {}) => {
                const qs = new URLSearchParams();
                Object.keys(params).forEach(k => {
                    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
                        qs.append(k, params[k]);
                    }
                });
                return apiRequest(`/public/pgs?${qs.toString()}`, 'GET');
            },
            getById: (id) => 
                apiRequest(`/public/pgs/${id}`, 'GET'),
            stats: () => 
                apiRequest('/public/pgs/stats', 'GET')
        }
    },

    // ---- Offers (per PG) ----
    offers: {
        listForPg: (pgId) => apiRequest(`/pgs/${pgId}/offers`, 'GET'),
        listAll: () => apiRequest('/pgs/offers/all', 'GET'),
        create: (pgId, d) => apiRequest(`/pgs/${pgId}/offers`, 'POST', d),
        update: (pgId, id, d) => apiRequest(`/pgs/${pgId}/offers/${id}`, 'PUT', d),
        toggle: (pgId, id, active) => apiRequest(`/pgs/${pgId}/offers/${id}/toggle`, 'PATCH', { is_active: active }),
        remove: (pgId, id) => apiRequest(`/pgs/${pgId}/offers/${id}`, 'DELETE')
    },

    // Manual room counts shown on the website / guest app
    roomDisplay: {
        get: (pgId) => apiRequest(`/pgs/${pgId}/room-display`, 'GET'),
        save: (pgId, d) => apiRequest(`/pgs/${pgId}/room-display`, 'PUT', d)
    },

    // ---- Expenses ----
    checkouts: {
        list: (params = {}) => apiRequest(`/checkouts${lkQS(params)}`, 'GET'),
        stats: () => apiRequest('/checkouts/stats', 'GET'),
        get: (id) => apiRequest(`/checkouts/${id}`, 'GET'),
        approve: (id, payload = {}) => apiRequest(`/checkouts/${id}/approve`, 'POST', payload),
        reject: (id, reason) => apiRequest(`/checkouts/${id}/reject`, 'POST', { reason }),
        refund: (id, payload = {}) => apiRequest(`/checkouts/${id}/refund`, 'POST', payload),
        remove: (payload) => apiRequest('/checkouts/delete', 'POST', payload)
    },

    expenses: {
        meta: () => apiRequest('/expenses/meta', 'GET'),
        list: (p) => apiRequest('/expenses' + lkQS(p), 'GET'),
        stats: (p) => apiRequest('/expenses/stats' + lkQS(p), 'GET'),
        create: (fd) => apiRequest('/expenses', 'POST', fd, true),
        update: (id, fd) => apiRequest(`/expenses/${id}`, 'PUT', fd, true),
        remove: (id) => apiRequest(`/expenses/${id}`, 'DELETE')
    },

    // ---- Electricity formula ----
    electricity: {
        readings: (p) => apiRequest('/electricity/readings' + lkQS(p), 'GET'),
        deleteReadings: (body) => apiRequest('/electricity/readings/delete', 'POST', body),
        settings: () => apiRequest('/electricity/settings', 'GET'),
        save: (pgId, d) => apiRequest(`/electricity/settings/${pgId}`, 'PUT', d),
        copy: (pgId, ids) => apiRequest(`/electricity/settings/${pgId}/copy`, 'POST', { target_pg_ids: ids }),
        history: (p) => apiRequest('/electricity/history' + lkQS(p), 'GET'),
        calculate: (d) => apiRequest('/electricity/calculate', 'POST', d),
        lastReading: (p) => apiRequest('/electricity/last-reading' + lkQS(p), 'GET')
    },

    // ---- PG-wise dashboard ----
    analytics: (p) => apiRequest('/admins/analytics' + lkQS(p), 'GET'),

    // Manual website stats (properties + happy tenants boost)
    siteSettings: {
        getManualStats: () =>
            apiRequest('/site-settings/manual-stats', 'GET'),
        updateManualStats: (data) =>
            apiRequest('/site-settings/manual-stats', 'PUT', data),
        getWebsite: () => apiRequest('/site-settings/website', 'GET'),
        updateWebsite: (data) => apiRequest('/site-settings/website', 'PUT', data)
    },

    // Super Admin only: cleaning limit + which WhatsApp/SMS/e-mail alerts this admin receives
    appSettings: {
        get: () => apiRequest('/app-settings', 'GET'),
        updateMaintenance: (cleaning_limit) => apiRequest('/app-settings/maintenance', 'PUT', { cleaning_limit }),
        updateMessageTypes: (patch) => apiRequest('/app-settings/message-types', 'PUT', patch)
    }
};

// ============ EXPOSE GLOBALLY ============
window.API = API;
window.API_CONFIG = API_CONFIG;

// ============ RECEIPTS & STORIES ============
// Authenticated binary download (PDF preview / save) without putting the session token in a URL.
window.lkFetchBlob = async function (path, options = {}) {
    const res = await fetch(`${API_CONFIG.baseURL}${path}`, Object.assign({ headers: { 'Authorization': `Bearer ${localStorage.getItem('lk_token') || ''}`, ...(options.headers || {}) }, credentials: 'include' }, options, { headers: { 'Authorization': `Bearer ${localStorage.getItem('lk_token') || ''}`, ...(options.headers || {}) } }));
    if (!res.ok) { let m = 'Could not load the file.'; try { m = (await res.json()).message || m; } catch (e) {} throw { status: res.status, message: m }; }
    return res.blob();
};

API.receipts = {
    list: (params = {}) => apiRequest('/receipts' + lkQS(params), 'GET'),
    get: (id) => apiRequest(`/receipts/${id}`, 'GET'),
    create: (data) => apiRequest('/receipts', 'POST', data),
    update: (id, data) => apiRequest(`/receipts/${id}`, 'PUT', data),
    remove: (id) => apiRequest(`/receipts/${id}`, 'DELETE'),
    nextNumber: () => apiRequest('/receipts/next-number', 'GET'),
    settings: () => apiRequest('/receipts/settings', 'GET'),
    saveSettings: (data) => apiRequest('/receipts/settings', 'PUT', data),
    searchTenants: (q) => apiRequest('/receipts/tenants' + lkQS({ q }), 'GET'),
    tenantSources: (id) => apiRequest(`/receipts/tenants/${id}/sources`, 'GET'),
    prefillTenant: (id) => apiRequest(`/receipts/prefill/tenant/${id}`, 'GET'),
    prefillBill: (id) => apiRequest(`/receipts/prefill/bill/${id}`, 'GET'),
    prefillPayment: (id) => apiRequest(`/receipts/prefill/payment/${id}`, 'GET'),
    link: (id) => apiRequest(`/receipts/${id}/link`, 'GET'),
    send: (id, data) => apiRequest(`/receipts/${id}/send`, 'POST', data),
    pdfBlob: (id, download) => window.lkFetchBlob(`/receipts/${id}/pdf${download ? '?download=1' : ''}`),
    previewBlob: (data) => window.lkFetchBlob('/receipts/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
};

API.stories = {
    list: () => apiRequest('/stories/admin', 'GET'),
    create: (fields, file) => {
        const fd = new FormData();
        Object.keys(fields).forEach(k => { if (fields[k] !== undefined && fields[k] !== null) fd.append(k, fields[k]); });
        if (file) fd.append('media', file);
        return apiRequest('/stories/admin', 'POST', fd, true);
    },
    viewers: (id) => apiRequest(`/stories/admin/${id}/viewers`, 'GET'),
    remove: (id) => apiRequest(`/stories/admin/${id}`, 'DELETE')
};

window.showToast = showToast;
window.fmtINR = fmtINR;
window.formatDate = formatDate;
window.formatDateTime = formatDateTime;

// ============ FORMATTING UTILITY ============
function fmtINR(n) {
    return '₹' + Number(n).toLocaleString('en-IN');
}

// Dates are shown everywhere as dd/mm/yyyy (date-times add 12h time).
function _lkParse(date) {
    if (!date) return null;
    if (date instanceof Date) return isNaN(date.getTime()) ? null : date;
    const str = String(date).trim();
    // Plain DATE values: build in local time so there is no timezone day-shift.
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    // "YYYY-MM-DDT00:00:00.000Z" coming from a MySQL DATE column
    m = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.000)?Z$/.exec(str);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const d = new Date(str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str);
    return isNaN(d.getTime()) ? null : d;
}

function formatDate(date) {
    const d = _lkParse(date);
    if (!d) return date ? String(date) : '—';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
}

function formatDateTime(date) {
    const d = _lkParse(date);
    if (!d) return date ? String(date) : '—';
    let h = d.getHours();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${formatDate(d)}, ${String(h).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${ap}`;
}

window.lkParseDate = _lkParse;
// Local YYYY-MM-DD (toISOString() shifts the day for timezones ahead of UTC, e.g. IST)
window.lkLocalISO = function (d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

// ============ TOAST UTILITY ============
function showToast(message, type = 'success') {
    if (window.LKUI) return window.LKUI.toast(message, type);
    console[type === 'danger' ? 'error' : 'log'](message);
}

// ============ AUTH HELPER ============
const Auth = {
    // FIX: sessionStorage is the ONLY source of truth.
    // No fallback to localStorage.
    getToken: () => {
        const token = localStorage.getItem('lk_token');
        // A temporary "change your password" token is only usable while that step is open.
        try {
            const body = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
            if (body.must_change_password && !sessionStorage.getItem('lk_change_password_pending')) {
                localStorage.removeItem('lk_token');
                return null;
            }
        } catch (_) { /* no token, or not readable: the server decides */ }
        return token;
    },
    
    setToken: (token) => {
        localStorage.setItem('lk_token', token);
        // Do NOT write to localStorage
    },
    
    getTokenFromStorage: () => {
        // FIX: Only sessionStorage - no fallback
        return localStorage.getItem('lk_token');
    },
    
    getSession: () => {
        try {
            const session = localStorage.getItem('lk_session');
            return session ? JSON.parse(session) : null;
        } catch {
            return null;
        }
    },
    
    setSession: (user) => {
        const userData = {
            ...user,
            permissions: user?.permissions || {}
        };
        localStorage.setItem('lk_session', JSON.stringify(userData));
        // Do NOT write to localStorage
    },
    
    // FIX: Clear sessionStorage only (the real session)
    clear: () => {
        localStorage.removeItem('lk_token');
        localStorage.removeItem('lk_session');
        localStorage.removeItem('lk_shell');
        try { Object.keys(sessionStorage).filter(k => k.startsWith('lkc:') || k.startsWith('lks:')).forEach(k => sessionStorage.removeItem(k)); } catch (_) {}
        sessionStorage.removeItem('lk_login_pending');
        sessionStorage.removeItem('lk_reset_pending');
        sessionStorage.removeItem('lk_change_password_pending');
    },
    
    // Removes the saved sign-in (only for a real session end or a manual log out).
    clearLocalStorage: () => {
        localStorage.removeItem('lk_token');
        localStorage.removeItem('lk_session');
    },

    clearAll: () => {
        Auth.clear();
        Auth.clearLocalStorage();
    },

    isAuthenticated: () => !!Auth.getToken(),

    // Re-creates the saved sign-in from the secure cookie (e.g. after Safari has
    // wiped website storage because the panel was not opened for a while).
    restore: async () => {
        try {
            const res = await fetch(`${API_CONFIG.baseURL}/auth/restore`, { credentials: 'include' });
            const data = await res.json();
            if (!res.ok || !data.token) return false;
            Auth.setToken(data.token);
            Auth.setSession(data.user);
            return true;
        } catch (_) {
            return false;
        }
    },

    
    // FIX: Verify session with the backend
    verifySession: async () => {
        const token = Auth.getToken();
        if (!token) return false;
        
        try {
            await API.auth.validateToken();
        } catch (error) {
            // Only the server can end a session (expired, password reset, account disabled):
            // apiRequest has already cleared it in that case. Offline, a sleeping server or
            // maintenance must never log the admin out.
        }
        return !!Auth.getToken();
    },

    // Manual log out: the only way, besides expiry, that the sign-in is removed.
    logout: async () => {
        Auth.clearAll();
        try {
            await fetch(`${API_CONFIG.baseURL}/auth/logout`, { method: 'POST', credentials: 'include', keepalive: true });
        } catch (_) { /* offline: the local sign-in is already gone */ }
        window.location.href = 'index.html';
    },
    
    pending: (key) => {
        try {
            return JSON.parse(sessionStorage.getItem(key));
        } catch {
            return null;
        }
    },
    
    setPending: (key, val) => {
        sessionStorage.setItem(key, JSON.stringify(val));
    },
    
    clearPending: (key) => {
        sessionStorage.removeItem(key);
    }
};

window.Auth = Auth;


// ============ CONVERSATIONS (WhatsApp Inbox) ============
API.getConversations = async function(params = {}) {
    const q = new URLSearchParams(params).toString();
    return apiRequest(`/conversations${q ? '?' + q : ''}`, 'GET');
};

API.getConversation = async function(id) {
    return apiRequest(`/conversations/${id}`, 'GET');
};

API.replyToConversation = async function(id, message) {
    return apiRequest(`/conversations/${id}/reply`, 'POST', { message });
};

API.archiveConversation = async function(id, archived = true) {
    return apiRequest(`/conversations/${id}/archive`, 'PATCH', { archived });
};

// Attachment sent by a contact: fetched with the admin's token and returned as a blob URL
API.getConversationMediaUrl = async function(conversationId, messageId) {
    const res = await fetch(`${API_CONFIG.baseURL}/conversations/${conversationId}/messages/${messageId}/media`, {
        headers: { 'Authorization': `Bearer ${Auth.getToken()}` }
    });
    if (!res.ok) throw new Error('Attachment unavailable');
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), type: blob.type };
};

// ============ MAINTENANCE · forward details to any phone ============
API.forwardMaintenance = async function(id, payload) {
    return apiRequest(`/maintenance/admin/${id}/forward`, 'POST', payload);
};
API.getMaintenanceForwards = async function(id) {
    return apiRequest(`/maintenance/admin/${id}/forwards`, 'GET');
};
API.getForwardRecipients = async function() {
    return apiRequest('/maintenance/admin/forward-recipients', 'GET');
};

API.getConversationUnreadCount = async function() {
    return apiRequest('/conversations/unread-count', 'GET');
};


// ============ MAINTENANCE BANNER / SCREEN ============
// Shows (a) a countdown banner before a scheduled maintenance, (b) the blocking maintenance screen while a
// "block" maintenance is running (not for the developer, who sees an orange reminder bar instead).
(function () {
    if (window.LKMaint) return;
    let state = { active: null, upcoming: null };
    let offset = 0;               // server clock - browser clock
    let bar = null, overlay = null, tick = null, wasBlocked = false;
    let screen = null, sceneLoading = null, preview = null;
    const DEV_DOOR = 'lk_maint_signin';   // the developer asked for the sign-in form behind the screen
    const signInOpen = () => { try { return sessionStorage.getItem(DEV_DOOR) === '1'; } catch (e) { return false; } };
    const openSignIn = () => { try { sessionStorage.setItem(DEV_DOOR, '1'); } catch (e) { /* private mode */ } signInDismissed = true; render(); };
    let signInDismissed = false;

    // The animated screen lives in its own file and is only downloaded when it is needed.
    const loadScene = () => {
        if (window.LKMaintScreen) return Promise.resolve();
        if (!sceneLoading) sceneLoading = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'assets/js/maint-scene.js?v=20261231p';
            s.onload = resolve;
            s.onerror = () => { sceneLoading = null; s.remove(); reject(new Error('scene')); };
            document.head.appendChild(s);
        });
        return sceneLoading;
    };
    const lockPage = (on, keep) => {
        Array.from(document.body.children).forEach((c) => {
            if (c === keep || c.tagName === 'SCRIPT') return;
            if (on && !c.inert) { c.inert = true; c.dataset.lkInert = '1'; }
            else if (!on && c.dataset.lkInert) { c.inert = false; delete c.dataset.lkInert; }
        });
        document.body.style.overflow = on ? 'hidden' : '';
    };

    const css = document.createElement('style');
    css.textContent = `
      .lk-mbar{position:fixed;top:0;left:0;right:0;z-index:2600;display:flex;align-items:center;justify-content:center;gap:.75rem;flex-wrap:wrap;padding:.45rem 1rem;font:600 .82rem/1.3 system-ui,sans-serif;color:#fff;text-align:center}
      .lk-mbar.info{background:#1d4ed8}.lk-mbar.warn{background:#b45309}.lk-mbar.dev{background:#c2410c}
      .lk-mbar .cd{font-variant-numeric:tabular-nums;background:rgba(0,0,0,.22);border-radius:6px;padding:.1rem .5rem}
      .lk-mbar a{color:#fff;text-decoration:underline}
      body.lk-has-mbar{padding-top:var(--lk-mbar-h,40px)}
      body.lk-has-mbar .sidebar{top:var(--lk-mbar-h,40px)}
      body.lk-has-mbar .topbar{top:var(--lk-mbar-h,40px)}
      .lk-mscreen{position:fixed;inset:0;z-index:5000;display:flex;align-items:center;justify-content:center;padding:1.5rem;background:#10241f;color:#fff;text-align:center;font-family:system-ui,sans-serif}`;
    document.head.appendChild(css);

    const now = () => Date.now() + offset;
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (ms) => {
        const s = Math.max(0, Math.floor(ms / 1000));
        const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
        return (d ? d + 'd ' : '') + pad(h) + ':' + pad(m) + ':' + pad(x);
    };
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const role = () => { try { return (Auth.getSession() || {}).role; } catch (e) { return null; } };

    function setBar(kind, html) {
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'lk-mbar';
            document.body.prepend(bar);
        }
        bar.className = 'lk-mbar ' + kind;
        bar.innerHTML = html;
        document.documentElement.style.setProperty('--lk-mbar-h', bar.offsetHeight + 'px');
        document.body.classList.add('lk-has-mbar');
    }
    function clearBar() {
        if (bar) { bar.remove(); bar = null; }
        document.body.classList.remove('lk-has-mbar');
    }
    function clearOverlay() {
        if (screen) { screen.destroy(); screen = null; }
        if (overlay) { overlay.remove(); overlay = null; lockPage(false); }
    }
    // Blocking screen. A plain placeholder covers the page at once; the animation replaces it when loaded.
    function showOverlay() {
        if (screen) { screen.update(state.active); return; }
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.className = 'lk-mscreen';
            document.body.appendChild(overlay);
            lockPage(true, overlay);
        }
        const a = state.active;
        overlay.innerHTML = '<div><h1>' + esc(a.title || 'Maintenance in progress') + '</h1><p>' + esc(a.message || 'Please check back soon.') + '</p></div>';
        loadScene().then(() => {
            if (screen || !overlay || !state.active) return;
            const onAuthPage = typeof isOnAuthPage === 'function' && isOnAuthPage();
            screen = window.LKMaintScreen.create({ now, onRetry: () => poll(true), onSignIn: onAuthPage ? openSignIn : null });
            screen.update(state.active);
            overlay.remove();
            overlay = screen.el;
            lockPage(true, overlay);
        }).catch(() => {});
    }
    // "Preview screen" in the developer console: exactly what blocked users see, with a close button.
    function showPreview(data) {
        return loadScene().then(() => {
            if (preview) return;
            const close = () => { if (!preview) return; const p = preview; preview = null; lockPage(false); p.destroy(); document.removeEventListener('keydown', esckey); };
            const esckey = (e) => { if (e.key === 'Escape') close(); };
            preview = window.LKMaintScreen.create({ now, onClose: close });
            preview.update(data);
            lockPage(true, preview.el);
            document.addEventListener('keydown', esckey);
        });
    }

    function render() {
        if (!document.body) return;
        const a = state.active, u = state.upcoming;
        const blocking = a && a.blocking;
        const onAuth = typeof isOnAuthPage === 'function' && isOnAuthPage();
        if (blocking && role() !== 'developer' && !(onAuth && (signInDismissed || signInOpen()))) {
            wasBlocked = true;
            clearBar();
            showOverlay();
            return;
        }
        clearOverlay();
        if (blocking && onAuth && role() !== 'developer') {   // login page: only the developer can get in
            setBar('warn', '🛠 ' + esc(a.title) + ' – the system is under maintenance. Only the developer can sign in right now.' + (a.ends_at ? ' <span class="cd" data-end="' + a.ends_at + '">' + fmt(a.ends_at - now()) + '</span> left' : ''));
        } else if (blocking) {          // developer
            setBar('dev', '🛠 Maintenance mode is ON for users – you can still use everything. ' + (a.ends_at ? '<span class="cd" data-end="' + a.ends_at + '">' + fmt(a.ends_at - now()) + '</span> left' : '(no end time)') + ' <a href="developer.html#maintenance">Manage</a>');
        } else if (a) {          // banner-only maintenance
            setBar('info', '🛈 ' + esc(a.title) + (a.message ? ' – ' + esc(a.message) : '') + (a.ends_at ? ' · <span class="cd" data-end="' + a.ends_at + '">' + fmt(a.ends_at - now()) + '</span>' : ''));
        } else if (u) {
            setBar('warn', '⚠ Scheduled maintenance: <b>' + esc(u.title) + '</b> – starts in <span class="cd" data-start="' + u.starts_at + '">' + fmt(u.starts_at - now()) + '</span>' + (u.mode === 'block' ? ' · the system will be unavailable' : ''));
        } else {
            signInDismissed = false;
            try { sessionStorage.removeItem(DEV_DOOR); } catch (e) { /* private mode */ }
            clearBar();
            if (wasBlocked) { wasBlocked = false; window.location.reload(); }
        }
    }

    function loop() {
        document.querySelectorAll('.lk-mbar .cd[data-end]').forEach((el) => { el.textContent = fmt(Number(el.dataset.end) - now()); });
        document.querySelectorAll('.lk-mbar .cd[data-start]').forEach((el) => { el.textContent = fmt(Number(el.dataset.start) - now()); });
        // a boundary was crossed -> ask the server what is true now
        const a = state.active, u = state.upcoming;
        if ((a && a.ends_at && now() >= a.ends_at) || (u && now() >= u.starts_at)) poll(true);
    }

    let polling = false;
    async function poll(force) {
        if (polling) return; polling = true;
        try {
            const r = await fetch(API_CONFIG.baseURL + '/public/maintenance?audience=admin', { cache: 'no-store' });
            const j = await r.json();
            if (j && j.data) apply(j.data);
        } catch (e) { /* offline: keep what we know */ }
        polling = false;
    }

    function apply(d) {
        state = { active: d.active || null, upcoming: d.upcoming || null };
        if (d.server_time) offset = d.server_time - Date.now();
        render();
    }

    function start() {
        poll();
        tick = setInterval(loop, 1000);
        setInterval(poll, 60000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
    }
    window.LKMaint = { apply, poll, preview: showPreview };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

// Fetch the next admin page as soon as the pointer or finger touches its link.
(function () {
    const done = new Set();
    const warm = (ev) => {
        const a = ev.target.closest && ev.target.closest('a[href$=".html"]');
        if (!a || a.origin !== location.origin || done.has(a.href)) return;
        done.add(a.href);
        const l = document.createElement('link');
        l.rel = 'prefetch'; l.href = a.href;
        document.head.appendChild(l);
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('touchstart', warm, { passive: true });
})();
