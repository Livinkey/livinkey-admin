/* ==========================================================================
   Livinkey Admin service worker: the app's own files open from the device.
   - Saved copy first, fresh copy fetched in the background (used next time).
   - A manual reload always asks the server first.
   - API calls go to another domain and are never touched here.
   To switch it off: replace this file with
   self.addEventListener('install',()=>self.skipWaiting());
   self.addEventListener('activate',()=>self.registration.unregister());
   ========================================================================== */
const CACHE = 'lk-admin-v1';
const PRECACHE = [
    'index.html',
    'about-livinkey.html',
    'activity.html',
    'admins.html',
    'ads.html',
    'archive.html',
    'audit.html',
    'bills.html',
    'checkouts.html',
    'conversations.html',
    'dashboard.html',
    'developer.html',
    'documents.html',
    'expenses.html',
    'feedbacks.html',
    'forgot-password.html',
    'guests.html',
    'maintenance.html',
    'meter-readings.html',
    'notifications.html',
    'otp-verify.html',
    'payments.html',
    'pgs.html',
    'receipts.html',
    'settings.html',
    'stories.html',
    'tenants.html',
    'website-stats.html',
    'website.html',
    'assets/css/style.css?v=20261231p',
    'assets/img/black_logo.png',
    'assets/img/white_logo.png',
    'assets/js/api.js?v=20261231p',
    'assets/js/app-status.js?v=20261231p',
    'assets/js/auth.js?v=20261231p',
    'assets/js/charts.js?v=20261231p',
    'assets/js/doc-crop.js?v=20261231p',
    'assets/js/doc-extract.js?v=20261231p',
    'assets/js/layout.js?v=20261231p',
    'assets/js/pages/about-livinkey.js?v=20261231p',
    'assets/js/pages/activity.js?v=20261231p',
    'assets/js/pages/admins.js?v=20261231p',
    'assets/js/pages/ads.js?v=20261231p',
    'assets/js/pages/archive.js?v=20261231p',
    'assets/js/pages/audit.js?v=20261231p',
    'assets/js/pages/bills-electricity.js?v=20261231p',
    'assets/js/pages/bills.js?v=20261231p',
    'assets/js/pages/checkouts.js?v=20261231p',
    'assets/js/pages/conversations.js?v=20261231p',
    'assets/js/pages/dashboard.js?v=20261231p',
    'assets/js/pages/developer.js?v=20261231p',
    'assets/js/pages/documents.js?v=20261231p',
    'assets/js/pages/expenses.js?v=20261231p',
    'assets/js/pages/feedbacks.js?v=20261231p',
    'assets/js/pages/guests.js?v=20261231p',
    'assets/js/pages/maintenance.js?v=20261231p',
    'assets/js/pages/meter-history.js?v=20261231p',
    'assets/js/pages/meter-readings.js?v=20261231p',
    'assets/js/pages/notifications.js?v=20261231p',
    'assets/js/pages/payments.js?v=20270101a',
    'assets/js/pages/pgs.js?v=20261231p',
    'assets/js/pages/receipts.js?v=20261231p',
    'assets/js/pages/settings.js?v=20261231p',
    'assets/js/pages/stories.js?v=20261231p',
    'assets/js/pages/tenant-payments.js?v=20261231p',
    'assets/js/pages/tenants.js?v=20261231p',
    'assets/js/pages/website-stats.js?v=20261231p',
    'assets/js/pages/website.js?v=20261231p',
    'assets/js/pg-extras.js?v=20261231p',
    'assets/js/shell.js?v=20261231p',
    'assets/js/sig-editor.js?v=20261231p',
    'assets/js/ui.js?v=20261231p',
    'assets/vendor/bootstrap/bootstrap.bundle.min.js?v=5.3.3',
    'assets/vendor/bootstrap/bootstrap.min.css?v=5.3.3',
    'assets/vendor/fonts/files/inter-latin-400-normal.woff2',
    'assets/vendor/fonts/files/inter-latin-500-normal.woff2',
    'assets/vendor/fonts/files/inter-latin-600-normal.woff2',
    'assets/vendor/fonts/files/inter-latin-700-normal.woff2',
    'assets/vendor/fonts/files/inter-latin-ext-400-normal.woff2',
    'assets/vendor/fonts/files/inter-latin-ext-500-normal.woff2',
    'assets/vendor/fonts/files/inter-latin-ext-600-normal.woff2',
    'assets/vendor/fonts/files/inter-latin-ext-700-normal.woff2',
    'assets/vendor/fonts/files/sora-latin-600-normal.woff2',
    'assets/vendor/fonts/files/sora-latin-700-normal.woff2',
    'assets/vendor/fonts/files/sora-latin-800-normal.woff2',
    'assets/vendor/fonts/files/sora-latin-ext-600-normal.woff2',
    'assets/vendor/fonts/files/sora-latin-ext-700-normal.woff2',
    'assets/vendor/fonts/files/sora-latin-ext-800-normal.woff2',
    'assets/vendor/fonts/fonts.css?v=20261231p',
    'assets/vendor/icons/bootstrap-icons.css?v=1.11.3',
    'assets/vendor/icons/fonts/bootstrap-icons.woff2?dd67030699838ea613ee6dbda90effa6'
];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE).then(cache => Promise.allSettled(PRECACHE.map(async url => {
        const res = await fetch(url, { cache: 'no-cache' });
        if (res.ok && !res.redirected) await cache.put(url, res);
    }))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.startsWith('lk-admin-') && k !== CACHE).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    const url = new URL(req.url);
    if (req.method !== 'GET' || url.origin !== self.location.origin || req.headers.has('range')) return;

    const isPage = req.mode === 'navigate';
    let key = req.url;
    if (isPage) {   // tenants.html?filter=unpaid and tenants.html are the same file
        const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
        key = url.origin + path;
    }

    const opened = caches.open(CACHE);
    const network = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async res => {
        if (res.ok && !res.redirected) await (await opened).put(key, res.clone());
        return res;
    });
    event.waitUntil(network.catch(() => {}));

    const reload = req.cache === 'reload' || (isPage && req.cache === 'no-cache');
    event.respondWith((async () => {
        const saved = await (await opened).match(key);
        if (saved && !reload) return saved;
        try {
            const res = await network;
            // a redirected response cannot answer a navigation
            return isPage && res.redirected ? Response.redirect(res.url) : res;
        } catch (e) {
            if (saved) return saved;
            throw e;
        }
    })());
});
