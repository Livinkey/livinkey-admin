/* Crop / straighten editor for tenant documents.  LKDocCrop.open(documentId, label, onSaved) */
(function () {
    'use strict';
    const FULL = () => [[0, 0], [1, 0], [1, 1], [0, 1]];
    const copy = (q) => q.map((p) => p.slice());
    let modalEl, modal, canvas, ctx, img, st;

    function build() {
        if (modalEl) return;
        modalEl = document.createElement('div');
        modalEl.className = 'modal fade';
        modalEl.tabIndex = -1;
        modalEl.innerHTML = `
        <div class="modal-dialog modal-xl modal-dialog-centered modal-fullscreen-md-down"><div class="modal-content">
          <div class="modal-header"><h5 class="modal-title" data-title>Crop document</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button></div>
          <div class="modal-body p-2" style="background:#0f0f0f;text-align:center;min-height:45vh">
            <div class="text-white-50 py-5" data-status></div>
            <canvas style="max-width:100%;touch-action:none;cursor:crosshair;display:none;margin:0 auto"></canvas>
          </div>
          <div class="px-3 pt-2 small text-muted-soft" data-note></div>
          <div class="modal-footer justify-content-between gap-2">
            <div class="d-flex flex-wrap gap-2 align-items-center">
              <button type="button" class="btn btn-outline-brand btn-sm" data-act="auto"><i class="bi bi-magic me-1"></i>Auto-detect</button>
              <button type="button" class="btn btn-outline-brand btn-sm" data-act="full"><i class="bi bi-arrows-fullscreen me-1"></i>Whole picture</button>
              <button type="button" class="btn btn-outline-brand btn-sm" data-act="left" title="Turn left" aria-label="Turn left"><i class="bi bi-arrow-counterclockwise"></i></button>
              <button type="button" class="btn btn-outline-brand btn-sm" data-act="right" title="Turn right" aria-label="Turn right"><i class="bi bi-arrow-clockwise"></i></button>
              <label class="form-check form-switch mb-0 ms-1 small"><input class="form-check-input" type="checkbox" data-free> Straighten tilted photo (move each corner)</label>
            </div>
            <div class="d-flex flex-wrap gap-2">
              <button type="button" class="btn btn-soft-danger btn-sm" data-act="restore"><i class="bi bi-arrow-counterclockwise me-1"></i>Restore original</button>
              <button type="button" class="btn btn-brand" data-act="save"><i class="bi bi-crop me-1"></i>Save crop</button>
            </div>
          </div>
        </div></div>`;
        document.body.appendChild(modalEl);
        modal = new bootstrap.Modal(modalEl);
        canvas = modalEl.querySelector('canvas');
        ctx = canvas.getContext('2d');
        canvas.addEventListener('pointerdown', down);
        canvas.addEventListener('pointermove', move);
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointercancel', up);
        modalEl.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act); });
        modalEl.querySelector('[data-free]').addEventListener('change', (e) => {
            st.free = e.target.checked;
            if (!st.free) st.q = boxOf(st.q);
            draw();
        });
        modalEl.addEventListener('shown.bs.modal', () => { if (img) layout(); });
        window.addEventListener('resize', () => { if (img && modalEl.classList.contains('show')) layout(); });
    }

    const $ = (s) => modalEl.querySelector(s);
    const boxOf = (q) => {
        const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
        const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
        // keep each corner's identity (they may belong to a rotated view)
        return q.map((p) => [p[0] - l < r - p[0] ? l : r, p[1] - t < b - p[1] ? t : b]);
    };
    const isBox = (q) => q.every((p, i) => { const n = q[(i + 1) % 4]; return Math.abs(p[0] - n[0]) < 0.002 || Math.abs(p[1] - n[1]) < 0.002; });
    const convex = (q) => q.every((a, i) => {
        const b = q[(i + 1) % 4], c = q[(i + 2) % 4];
        return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0.0004;
    });

    // source fraction <-> view fraction for the chosen rotation
    const toView = ([x, y]) => [[x, y], [1 - y, x], [1 - x, 1 - y], [y, 1 - x]][st.turns];
    const toSource = ([x, y]) => [[x, y], [y, 1 - x], [1 - x, 1 - y], [1 - y, x]][st.turns];

    function layout() {
        const body = $('.modal-body');
        const side = st.turns % 2 === 1;
        const w = side ? img.naturalHeight : img.naturalWidth, h = side ? img.naturalWidth : img.naturalHeight;
        const pad = 16;
        const maxW = Math.max(200, body.clientWidth - 16), maxH = Math.max(220, window.innerHeight * 0.6);
        const s = Math.min((maxW - pad * 2) / w, (maxH - pad * 2) / h, 1.5);
        st.iw = w * s; st.ih = h * s; st.pad = pad;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = (st.iw + pad * 2) * dpr;
        canvas.height = (st.ih + pad * 2) * dpr;
        canvas.style.width = `${st.iw + pad * 2}px`;
        canvas.style.display = 'block';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw();
    }

    const screenQ = () => st.q.map((p) => { const [x, y] = toView(p); return [st.pad + x * st.iw, st.pad + y * st.ih]; });
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

    function picture() {
        ctx.save();
        ctx.translate(st.pad + st.iw / 2, st.pad + st.ih / 2);
        ctx.rotate(st.turns * Math.PI / 2);
        const side = st.turns % 2 === 1;
        const w = side ? st.ih : st.iw, h = side ? st.iw : st.ih;
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
    }

    function draw() {
        const q = screenQ();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        picture();
        const path = () => { ctx.moveTo(...q[0]); q.slice(1).forEach((p) => ctx.lineTo(...p)); ctx.closePath(); };
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.beginPath(); ctx.rect(0, 0, st.iw + st.pad * 2, st.ih + st.pad * 2); path(); ctx.fill('evenodd');
        ctx.strokeStyle = '#92C24A'; ctx.lineWidth = 2;
        ctx.beginPath(); path(); ctx.stroke();
        const dot = (p, r) => { ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); };
        q.forEach((p, i) => { dot(p, 9); dot(mid(p, q[(i + 1) % 4]), 6); });
        if (st.drag && st.drag.corner != null) loupe(q[st.drag.corner]);
    }

    /* magnifier in the far corner, so a finger never hides what is being aligned */
    function loupe(p) {
        const r = 56, z = 3, W = st.iw + st.pad * 2;
        const cx = p[0] < W / 2 ? W - r - 8 : r + 8, cy = r + 8;
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
        ctx.fillStyle = '#000'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        ctx.translate(cx, cy); ctx.scale(z, z); ctx.translate(-p[0], -p[1]);
        picture();
        ctx.restore();
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy + 12); ctx.stroke();
    }

    const point = (e) => {
        const r = canvas.getBoundingClientRect(), k = (st.iw + st.pad * 2) / r.width;
        return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
    };
    const viewPoint = (p) => [Math.min(1, Math.max(0, (p[0] - st.pad) / st.iw)), Math.min(1, Math.max(0, (p[1] - st.pad) / st.ih))];

    function down(e) {
        if (st.busy) return;
        const p = point(e), q = screenQ(), d = (a) => Math.hypot(a[0] - p[0], a[1] - p[1]);
        let best = null;
        q.forEach((c, i) => {
            if (d(c) < 28 && (!best || d(c) < best.d)) best = { d: d(c), corner: i };
            const m = mid(c, q[(i + 1) % 4]);
            if (d(m) < 22 && (!best || d(m) < best.d)) best = { d: d(m), edge: i };
        });
        const inside = q.every((a, i) => { const b = q[(i + 1) % 4]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0; });
        if (!best && inside) best = { move: true };
        if (!best) return;
        st.drag = { ...best, from: viewPoint(p), start: st.q.map(toView) };
        canvas.setPointerCapture(e.pointerId);
        e.preventDefault();
        draw();
    }

    function move(e) {
        if (!st || !st.drag) return;
        const to = viewPoint(point(e)), g = st.drag;
        let dx = to[0] - g.from[0], dy = to[1] - g.from[1];
        const q = copy(g.start);
        const shift = (i, x, y) => { q[i] = [Math.min(1, Math.max(0, g.start[i][0] + x)), Math.min(1, Math.max(0, g.start[i][1] + y))]; };
        if (g.move) {
            dx = Math.min(Math.max(dx, -Math.min(...q.map((p) => p[0]))), 1 - Math.max(...q.map((p) => p[0])));
            dy = Math.min(Math.max(dy, -Math.min(...q.map((p) => p[1]))), 1 - Math.max(...q.map((p) => p[1])));
            q.forEach((_, i) => shift(i, dx, dy));
        } else if (g.edge != null) {
            const a = g.edge, b = (a + 1) % 4;
            const horizontal = Math.abs(g.start[a][1] - g.start[b][1]) < Math.abs(g.start[a][0] - g.start[b][0]);
            shift(a, horizontal ? 0 : dx, horizontal ? dy : 0);
            shift(b, horizontal ? 0 : dx, horizontal ? dy : 0);
        } else {
            const i = g.corner;
            q[i] = to;
            if (!st.free) g.start.forEach((p, j) => {
                if (j === i) return;
                if (Math.abs(p[0] - g.start[i][0]) < 0.002) q[j][0] = to[0];
                if (Math.abs(p[1] - g.start[i][1]) < 0.002) q[j][1] = to[1];
            });
        }
        if (convex(q)) st.q = q.map(toSource);
        draw();
    }

    function up() { if (st && st.drag) { st.drag = null; draw(); } }

    function setCorners(q) {
        st.q = copy(q);
        st.free = !isBox(st.q);
        $('[data-free]').checked = st.free;
        draw();
    }

    const note = (text) => { $('[data-note]').textContent = text; };

    async function send(action, work) {
        const btn = $(`[data-act="${action}"]`), label = btn.innerHTML;
        st.busy = true;
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Working…';
        try {
            const res = await work();
            if (!res.success) throw new Error(res.message || 'Could not save.');
            showToast(res.message || 'Saved.', 'success');
            modal.hide();
            st.onSaved && st.onSaved(res.data);
        } catch (e) {
            showToast(e.message, 'danger');
        }
        st.busy = false;
        btn.disabled = false;
        btn.innerHTML = label;
    }

    function act(name) {
        if (!img || st.busy) return;
        if (name === 'auto') {
            if (!st.suggestion.corners) return note(`Auto-detect could not find safe edges: ${st.suggestion.reason || 'no clear edge'} Drag the handles instead.`);
            setCorners(st.suggestion.corners);
            note('Edges detected. Check that nothing important is cut off, then save.');
        } else if (name === 'full') {
            setCorners(FULL());
        } else if (name === 'left' || name === 'right') {
            st.turns = (st.turns + (name === 'right' ? 1 : 3)) % 4;
            layout();
        } else if (name === 'save') {
            send('save', () => API.documents.admin.crop(st.id, st.q, st.turns * 90));
        } else if (name === 'restore') {
            send('restore', () => API.documents.admin.restoreCrop(st.id));
        }
    }

    async function open(id, label, onSaved) {
        build();
        img = null;
        st = { id, onSaved, q: FULL(), turns: 0, free: false, busy: true, suggestion: {} };
        const mine = st;
        $('[data-title]').textContent = `Crop: ${label}`;
        $('[data-status]').textContent = 'Loading picture…';
        $('[data-status]').style.display = '';
        canvas.style.display = 'none';
        note('');
        $('[data-act="restore"]').style.display = 'none';
        $('[data-act="save"]').disabled = true;
        modal.show();
        try {
            const res = await API.documents.admin.getCrop(id);
            if (!res.success) throw new Error(res.message || 'Could not open this document.');
            const data = res.data, picture = new Image();
            await new Promise((ok, no) => { picture.onload = ok; picture.onerror = () => no(new Error('Could not show this picture.')); picture.src = data.image; });
            if (st !== mine) return; // another document was opened meanwhile
            img = picture;
            st.busy = false;
            st.suggestion = data.suggestion || {};
            st.turns = data.saved ? ((data.saved.rotate / 90) % 4 + 4) % 4 : 0;
            $('[data-status]').style.display = 'none';
            $('[data-act="restore"]').style.display = data.has_original ? '' : 'none';
            $('[data-act="save"]').disabled = false;
            layout();
            setCorners((data.saved && data.saved.corners) || st.suggestion.corners || FULL());
            note(data.has_original
                ? 'You are looking at the original upload, with the current crop marked. Nothing is ever lost: you can widen the crop or restore the original.'
                : 'Drag the handles to choose what to keep. The original upload is kept and can be restored.');
        } catch (e) {
            if (st === mine) $('[data-status]').textContent = e.message;
        }
    }

    window.LKDocCrop = { open };
})();
