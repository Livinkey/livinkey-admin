/* ==========================================================================
   Paints the sidebar and top bar BEFORE the first frame, from the copy saved
   by layout.js, so the menu never disappears while a page is opening.
   Loaded synchronously right after #topbarMount. layout.js then re-renders the
   same markup and attaches the behaviour.
   ========================================================================== */
(function () {
    'use strict';
    try {
        var token = localStorage.getItem('lk_token');
        if (!token) return;
        if (localStorage.getItem('lk_sidebar_collapsed') === '1' && window.matchMedia('(min-width: 992px)').matches) {
            document.body.classList.add('sidebar-collapsed');
        }
        var shell = JSON.parse(localStorage.getItem('lk_shell') || 'null');
        // Only for the same sign-in and the same permissions.
        if (!shell || shell.u !== token.slice(-16) + '|' + (localStorage.getItem('lk_session') || '').length) return;

        var side = document.getElementById('sidebarMount');
        var top = document.getElementById('topbarMount');
        var page = location.pathname.split('/').pop() || 'index.html';
        if (top && shell.top && shell.top[page]) top.innerHTML = shell.top[page];
        if (!side || !shell.side) return;
        side.innerHTML = shell.side;

        // Move the highlight to the page being opened.
        side.querySelectorAll('.side-link.active, .side-sublink.active').forEach(function (a) { a.classList.remove('active'); a.removeAttribute('aria-current'); });
        side.querySelectorAll('.side-item.open').forEach(function (i) { i.classList.remove('open'); });
        var want = location.hash === '#proofs' ? page + '#proofs' : page;
        var link = side.querySelector('.side-link[href="' + want + '"]') || side.querySelector('.side-link[href="' + page + '"]');
        if (link) {
            link.classList.add('active');
            if (link.parentElement.querySelector('.side-submenu')) link.parentElement.classList.add('open');
            var sub = link.parentElement.querySelector('.side-sublink[href="' + page + location.search + location.hash + '"]');
            if (sub) sub.classList.add('active');
        }
        var nav = side.querySelector('.side-nav');
        if (nav) nav.scrollTop = Number(sessionStorage.getItem('lk_side_nav_scroll') || 0);
    } catch (e) { /* cosmetic only: layout.js draws the shell anyway */ }
})();
