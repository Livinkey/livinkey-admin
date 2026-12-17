/* ==========================================================================
   Livinkey Admin — signature editor (Receipt settings)
   LKSigEditor.create(rootEl, { onChange }) -> { loadSaved(dataUrl), result(), reset(), isCleared(), markCleared() }

   What it does
   - Upload a photo/scan of a signature OR draw one with a finger / mouse.
   - Crop: the frame has exactly the shape of the "Authorised Signatory" box on the printed receipt
     (214 x 42 pt), so what you frame here is what fills the box. Drag to move, pinch / slider / Ctrl+wheel to zoom,
     rotate in 90° steps, or press "Auto-fit" to frame the ink for you.
   - Remove background: turns paper, shadows and uneven lighting transparent so only the ink remains.
     Strength slider + ink colour (original / black / blue). Saved as PNG with transparency.
   Output is always OUT_W x OUT_H pixels (the box shape), PNG when the background is removed (or the source is
   transparent), otherwise JPEG.
   ========================================================================== */
(function () {
    'use strict';
    const BOX_W = 214, BOX_H = 42;                 // printed box (pt) - keep in sync with backend receipt.pdf.js
    const RATIO = BOX_W / BOX_H;
    const OUT_W = 1070, OUT_H = Math.round(OUT_W / RATIO);
    const MAX_SRC = 2400;
    const INKS = { black: [17, 17, 20], blue: [22, 42, 140] };

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

    // ---------------------------------------------------------------- background removal
    /** sliding-window maximum along one axis (monotonic deque) */
    function maxFilter(src, w, h, r, horizontal) {
        const out = new Float32Array(src.length);
        const n = horizontal ? w : h, lines = horizontal ? h : w;
        const at = (line, i) => horizontal ? line * w + i : i * w + line;
        const dq = new Int32Array(n);
        for (let line = 0; line < lines; line++) {
            let head = 0, tail = 0;
            for (let i = 0; i < n + r; i++) {
                if (i < n) {
                    const v = src[at(line, i)];
                    while (tail > head && src[at(line, dq[tail - 1])] <= v) tail--;
                    dq[tail++] = i;
                }
                const c = i - r;
                if (c >= 0) {
                    while (dq[head] < c - r) head++;
                    out[at(line, c)] = src[at(line, dq[head])];
                }
            }
        }
        return out;
    }
    function boxBlur(src, w, h, r) {
        const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
        for (let y = 0; y < h; y++) {
            let sum = 0, cnt = 0; const row = y * w;
            for (let x = 0; x < Math.min(w, r); x++) { sum += src[row + x]; cnt++; }
            for (let x = 0; x < w; x++) {
                if (x + r < w) { sum += src[row + x + r]; cnt++; }
                if (x - r - 1 >= 0) { sum -= src[row + x - r - 1]; cnt--; }
                tmp[row + x] = sum / cnt;
            }
        }
        for (let x = 0; x < w; x++) {
            let sum = 0, cnt = 0;
            for (let y = 0; y < Math.min(h, r); y++) { sum += tmp[y * w + x]; cnt++; }
            for (let y = 0; y < h; y++) {
                if (y + r < h) { sum += tmp[(y + r) * w + x]; cnt++; }
                if (y - r - 1 >= 0) { sum -= tmp[(y - r - 1) * w + x]; cnt--; }
                out[y * w + x] = sum / cnt;
            }
        }
        return out;
    }
    /**
     * Per-pixel "how much is this ink" (0..1) plus the paper brightness, for an RGBA ImageData that is already on white.
     * The paper level is estimated locally (grey -> maximum filter wider than a pen stroke -> blur), so shadows,
     * gradients and phone-camera vignetting disappear instead of turning into grey patches.
     */
    function inkMap(imgData, strength) {
        const { width: w, height: h, data } = imgData;
        const gray = new Float32Array(w * h);
        for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        const r = Math.max(4, Math.round(Math.min(w, h) * 0.14));
        let bg = maxFilter(maxFilter(gray, w, h, r, true), w, h, r, false);
        bg = boxBlur(bg, w, h, Math.max(2, Math.round(r * 0.8)));
        const t0 = 0.035 + 0.24 * (strength / 100), t1 = t0 + 0.2;
        const alpha = new Float32Array(w * h);
        for (let i = 0; i < alpha.length; i++) {
            const b = Math.max(bg[i], 40);
            const dark = 1 - Math.min(1, gray[i] / b);
            alpha[i] = smooth(t0, t1, dark);
        }
        return { alpha, bg };
    }
    function removeBackground(canvas, strength, ink) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data;
        const { alpha, bg } = inkMap(img, strength);
        const fixed = INKS[ink] || null;
        for (let i = 0, p = 0; i < alpha.length; i++, p += 4) {
            const a = alpha[i];
            if (a <= 0.004) { d[p] = d[p + 1] = d[p + 2] = 0; d[p + 3] = 0; continue; }
            if (fixed) { d[p] = fixed[0]; d[p + 1] = fixed[1]; d[p + 2] = fixed[2]; }
            else {
                // remove the paper's brightness from the ink colour, then deepen it a little so thin strokes stay readable
                const k = 255 / Math.max(bg[i], 40);
                d[p] = Math.min(255, d[p] * k * 0.8); d[p + 1] = Math.min(255, d[p + 1] * k * 0.8); d[p + 2] = Math.min(255, d[p + 2] * k * 0.8);
            }
            d[p + 3] = Math.round(a * 255);
        }
        ctx.putImageData(img, 0, 0);
    }
    /** bounding box (in source pixels) of the ink in a source canvas, or null when nothing was found */
    function inkBounds(srcCanvas, strength) {
        const k = Math.min(1, 700 / Math.max(srcCanvas.width, srcCanvas.height));
        const w = Math.max(8, Math.round(srcCanvas.width * k)), h = Math.max(8, Math.round(srcCanvas.height * k));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(srcCanvas, 0, 0, w, h);
        const { alpha } = inkMap(x.getImageData(0, 0, w, h), strength);
        let x0 = w, y0 = h, x1 = -1, y1 = -1, hits = 0;
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
            if (alpha[yy * w + xx] > 0.5) { hits++; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
        }
        if (hits < 20 || x1 < x0 || y1 < y0) return null;
        // ignore a few stray specks: only trust boxes that are not the whole picture edge to edge
        return { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
    }

    // ---------------------------------------------------------------- component
    function create(root, opts = {}) {
        const $ = (s) => root.querySelector(s);
        const el = {
            current: $('[data-sig=current]'), curImg: $('[data-sig=curImg]'),
            modeUpload: $('[data-sig=modeUpload]'), modeDraw: $('[data-sig=modeDraw]'),
            file: $('[data-sig=file]'), uploadWrap: $('[data-sig=uploadWrap]'), drop: $('[data-sig=drop]'),
            drawWrap: $('[data-sig=drawWrap]'), pad: $('[data-sig=pad]'), padClear: $('[data-sig=padClear]'), padUse: $('[data-sig=padUse]'),
            editor: $('[data-sig=editor]'), stage: $('[data-sig=stage]'),
            zoom: $('[data-sig=zoom]'), rotate: $('[data-sig=rotate]'), fit: $('[data-sig=fit]'), reset: $('[data-sig=resetView]'), another: $('[data-sig=another]'),
            bg: $('[data-sig=bg]'), strength: $('[data-sig=strength]'), strengthWrap: $('[data-sig=strengthWrap]'), ink: $('[data-sig=ink]'),
            prevBox: $('[data-sig=prevBox]'), prev: $('[data-sig=prev]'), prevNote: $('[data-sig=prevNote]'),
            remove: $('[data-sig=remove]'), adjust: $('[data-sig=adjust]'), sizeInfo: $('[data-sig=sizeInfo]')
        };
        const st = {
            src: null, srcAlpha: false, s: 1, ox: 0, oy: 0, savedUrl: null, dirty: false, cleared: false, url: null,
            W: 0, H: 0, fx: 0, fy: 0, fw: 0, fh: 0, dpr: 1
        };
        const ctx = el.stage.getContext('2d');
        const out = document.createElement('canvas'); out.width = OUT_W; out.height = OUT_H;
        const outCtx = out.getContext('2d', { willReadFrequently: true });
        const show = (node, on) => { if (node) node.hidden = !on; };
        const changed = () => { if (opts.onChange) opts.onChange(); };

        // ---- layout
        function layout() {
            const wrapW = Math.max(240, Math.floor(el.stage.parentElement.clientWidth || el.stage.getBoundingClientRect().width || 320));
            const W = Math.min(wrapW, 720);
            st.W = W; st.fw = Math.round(W * 0.9); st.fh = Math.round(st.fw / RATIO);
            st.H = Math.max(Math.round(W * 0.46), st.fh + 90);
            st.fx = Math.round((W - st.fw) / 2); st.fy = Math.round((st.H - st.fh) / 2);
            st.dpr = Math.min(2.5, window.devicePixelRatio || 1);
            el.stage.style.width = W + 'px'; el.stage.style.height = st.H + 'px';
            el.stage.width = Math.round(W * st.dpr); el.stage.height = Math.round(st.H * st.dpr);
        }
        const checker = (() => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.fillStyle = '#e9ece6'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#f7f8f5'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8); return c; })();

        // ---- view math
        const baseScale = () => (st.src ? st.fw / st.src.width : 1);
        const zMin = 0.1, zMax = 16;
        const zFromSlider = (v) => zMin * Math.pow(zMax / zMin, v / 100);
        const sliderFromZ = (z) => 100 * Math.log(z / zMin) / Math.log(zMax / zMin);
        const zoomNow = () => st.s / baseScale();
        function setScale(newS, px, py) {
            const lo = baseScale() * zMin, hi = baseScale() * zMax;
            newS = clamp(newS, lo, hi);
            const k = newS / st.s;
            st.ox = px - (px - st.ox) * k; st.oy = py - (py - st.oy) * k; st.s = newS;
            el.zoom.value = String(sliderFromZ(zoomNow()));
        }
        function containView() {
            if (!st.src) return;
            const s = Math.min(st.fw / st.src.width, st.fh / st.src.height);
            st.s = s; st.ox = st.fx + (st.fw - st.src.width * s) / 2; st.oy = st.fy + (st.fh - st.src.height * s) / 2;
            el.zoom.value = String(sliderFromZ(zoomNow()));
        }
        function fitInk() {
            if (!st.src) return false;
            const b = inkBounds(st.src, Number(el.strength.value));
            if (!b) return false;
            const padX = 0.97, padY = 0.8;
            const s = clamp(Math.min(st.fw * padX / b.w, st.fh * padY / b.h), baseScale() * zMin, baseScale() * zMax);
            st.s = s; st.ox = st.fx + st.fw / 2 - (b.x + b.w / 2) * s; st.oy = st.fy + st.fh / 2 - (b.y + b.h / 2) * s;
            el.zoom.value = String(sliderFromZ(zoomNow()));
            return true;
        }

        // ---- drawing the stage
        function drawStage() {
            const c = ctx; c.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
            c.clearRect(0, 0, st.W, st.H);
            c.fillStyle = c.createPattern(checker, 'repeat'); c.fillRect(0, 0, st.W, st.H);
            if (st.src) {
                if (!st.srcAlpha) { c.fillStyle = '#fff'; c.fillRect(st.ox, st.oy, st.src.width * st.s, st.src.height * st.s); }
                c.imageSmoothingQuality = 'high';
                c.drawImage(st.src, st.ox, st.oy, st.src.width * st.s, st.src.height * st.s);
            }
            // dim everything outside the frame
            c.save(); c.beginPath(); c.rect(0, 0, st.W, st.H); c.rect(st.fx, st.fy, st.fw, st.fh);
            c.fillStyle = 'rgba(14,20,16,.55)'; c.fill('evenodd'); c.restore();
            c.lineWidth = 2; c.strokeStyle = '#92C24A'; c.strokeRect(st.fx - 1, st.fy - 1, st.fw + 2, st.fh + 2);
            // corner ticks
            c.strokeStyle = '#fff'; c.lineWidth = 3; const L = 14;
            [[st.fx, st.fy, 1, 1], [st.fx + st.fw, st.fy, -1, 1], [st.fx, st.fy + st.fh, 1, -1], [st.fx + st.fw, st.fy + st.fh, -1, -1]].forEach(([x, y, dx, dy]) => {
                c.beginPath(); c.moveTo(x, y + dy * L); c.lineTo(x, y); c.lineTo(x + dx * L, y); c.stroke();
            });
        }

        // ---- result (what gets saved)
        let renderTimer = null;
        function scheduleRender() { clearTimeout(renderTimer); renderTimer = setTimeout(renderOut, 50); }
        function renderOut() {
            if (!st.src) return;
            const removeBg = el.bg.checked;
            const transparent = removeBg || st.srcAlpha;
            outCtx.setTransform(1, 0, 0, 1, 0, 0);
            outCtx.clearRect(0, 0, OUT_W, OUT_H);
            if (!transparent || removeBg) { outCtx.fillStyle = '#fff'; outCtx.fillRect(0, 0, OUT_W, OUT_H); }
            const k = OUT_W / st.fw;
            outCtx.imageSmoothingQuality = 'high';
            outCtx.setTransform(k, 0, 0, k, -st.fx * k, -st.fy * k);
            outCtx.drawImage(st.src, st.ox, st.oy, st.src.width * st.s, st.src.height * st.s);
            outCtx.setTransform(1, 0, 0, 1, 0, 0);
            if (removeBg) removeBackground(out, Number(el.strength.value), el.ink.value);
            // preview
            const pc = el.prev, pctx = pc.getContext('2d');
            pc.width = OUT_W; pc.height = OUT_H; pctx.clearRect(0, 0, OUT_W, OUT_H); pctx.drawImage(out, 0, 0);
            el.prevBox.classList.toggle('is-transparent', transparent);
            el.prevNote.textContent = transparent
                ? 'Checkerboard = transparent. On the receipt it prints as plain paper with only the ink.'
                : 'This is exactly what fills the signature box on the receipt.';
            st.url = transparent ? out.toDataURL('image/png') : out.toDataURL('image/jpeg', 0.92);
            st.dirty = true; st.cleared = false;
            el.sizeInfo.textContent = `${Math.round((st.url.length * 3 / 4) / 1024)} KB`;
            changed();
        }
        function redraw() { drawStage(); scheduleRender(); }

        // ---- sources
        function setSource(canvas, hasAlpha, { autoFit = true } = {}) {
            st.src = canvas; st.srcAlpha = !!hasAlpha;
            show(el.uploadWrap, false); show(el.drawWrap, false); show(el.editor, true); show(el.current, false);
            layout(); containView();
            if (autoFit && el.bg.checked) fitInk();
            redraw();
        }
        function canvasFromImage(img) {
            const k = Math.min(1, MAX_SRC / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * k));
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            return c;
        }
        function hasTransparency(canvas) {
            const k = Math.min(1, 200 / Math.max(canvas.width, canvas.height));
            const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(canvas.width * k)); t.height = Math.max(1, Math.round(canvas.height * k));
            const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, t.width, t.height);
            const d = x.getImageData(0, 0, t.width, t.height).data;
            for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
            return false;
        }
        function loadFile(file) {
            if (!file) return;
            if (!/^image\//.test(file.type)) { toast('Please choose an image (JPG or PNG).', 'warning'); return; }
            const url = URL.createObjectURL(file); const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                const c = canvasFromImage(img);
                const alpha = /png|webp|gif/.test(file.type) && hasTransparency(c);
                el.bg.checked = true; syncBgUi();
                setSource(c, alpha);
            };
            img.onerror = () => { URL.revokeObjectURL(url); toast('That image could not be read.', 'warning'); };
            img.src = url;
        }
        const toast = (m, t) => (window.LKUI ? LKUI.toast(m, t) : console.log(m));

        // ---- events: upload / drop
        el.file.addEventListener('change', (e) => { loadFile(e.target.files[0]); e.target.value = ''; });
        ['dragenter', 'dragover'].forEach(ev => el.drop.addEventListener(ev, (e) => { e.preventDefault(); el.drop.classList.add('over'); }));
        ['dragleave', 'drop'].forEach(ev => el.drop.addEventListener(ev, (e) => { e.preventDefault(); el.drop.classList.remove('over'); }));
        el.drop.addEventListener('drop', (e) => loadFile(e.dataTransfer.files && e.dataTransfer.files[0]));

        // ---- events: mode switch
        function setMode(m) {
            el.modeUpload.classList.toggle('active', m === 'upload'); el.modeDraw.classList.toggle('active', m === 'draw');
            show(el.editor, false); show(el.uploadWrap, m === 'upload'); show(el.drawWrap, m === 'draw');
            if (m === 'draw') sizePad();
        }
        el.modeUpload.addEventListener('click', () => setMode('upload'));
        el.modeDraw.addEventListener('click', () => setMode('draw'));
        el.another.addEventListener('click', () => { st.src = null; setMode('upload'); });

        // ---- draw pad
        const pctx = el.pad.getContext('2d'); let drawing = false, padInk = false, last = null;
        function sizePad() { el.pad.width = 1200; el.pad.height = 400; pctx.clearRect(0, 0, 1200, 400); padInk = false; }
        const pp = (e) => { const r = el.pad.getBoundingClientRect(); return [(e.clientX - r.left) * el.pad.width / r.width, (e.clientY - r.top) * el.pad.height / r.height]; };
        el.pad.addEventListener('pointerdown', (e) => { drawing = true; el.pad.setPointerCapture(e.pointerId); last = pp(e); pctx.beginPath(); pctx.arc(last[0], last[1], 2.2, 0, 7); pctx.fillStyle = '#111'; pctx.fill(); padInk = true; e.preventDefault(); });
        el.pad.addEventListener('pointermove', (e) => {
            if (!drawing) return; const p = pp(e);
            pctx.lineWidth = e.pointerType === 'pen' && e.pressure ? 1.5 + e.pressure * 4 : 4.2; pctx.lineCap = 'round'; pctx.lineJoin = 'round'; pctx.strokeStyle = '#111';
            pctx.beginPath(); pctx.moveTo(last[0], last[1]); pctx.lineTo(p[0], p[1]); pctx.stroke(); last = p; e.preventDefault();
        });
        const endDraw = () => { drawing = false; };
        el.pad.addEventListener('pointerup', endDraw); el.pad.addEventListener('pointercancel', endDraw);
        el.padClear.addEventListener('click', () => { pctx.clearRect(0, 0, el.pad.width, el.pad.height); padInk = false; });
        el.padUse.addEventListener('click', () => {
            if (!padInk) { toast('Draw your signature first.', 'info'); return; }
            const c = document.createElement('canvas'); c.width = el.pad.width; c.height = el.pad.height; c.getContext('2d').drawImage(el.pad, 0, 0);
            el.bg.checked = false; syncBgUi();                 // a drawing is already ink on transparent
            setSource(c, true, { autoFit: false });
            if (!fitInk()) containView();
            redraw();
        });

        // ---- stage interaction (drag, pinch, ctrl+wheel)
        const ptrs = new Map(); let pinch = null;
        const sp = (e) => { const r = el.stage.getBoundingClientRect(); return [(e.clientX - r.left) * st.W / r.width, (e.clientY - r.top) * st.H / r.height]; };
        el.stage.addEventListener('pointerdown', (e) => {
            if (!st.src) return; el.stage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, sp(e));
            if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: st.s }; }
            e.preventDefault();
        });
        el.stage.addEventListener('pointermove', (e) => {
            if (!ptrs.has(e.pointerId)) return; const p = sp(e), prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, p);
            if (ptrs.size === 1) { st.ox += p[0] - prev[0]; st.oy += p[1] - prev[1]; }
            else if (ptrs.size === 2 && pinch) {
                const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
                if (pinch.d > 0) setScale(pinch.s * d / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
            }
            redraw(); e.preventDefault();
        });
        const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; };
        el.stage.addEventListener('pointerup', up); el.stage.addEventListener('pointercancel', up);
        el.stage.addEventListener('wheel', (e) => {
            if (!st.src || !(e.ctrlKey || e.metaKey)) return;
            e.preventDefault(); const [x, y] = sp(e); setScale(st.s * Math.exp(-e.deltaY * 0.0025), x, y); redraw();
        }, { passive: false });

        // ---- controls
        el.zoom.addEventListener('input', () => { if (!st.src) return; setScale(baseScale() * zFromSlider(Number(el.zoom.value)), st.fx + st.fw / 2, st.fy + st.fh / 2); redraw(); });
        el.rotate.addEventListener('click', () => {
            if (!st.src) return;
            const c = document.createElement('canvas'); c.width = st.src.height; c.height = st.src.width;
            const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(st.src, 0, 0);
            st.src = c; containView(); if (el.bg.checked) fitInk(); redraw();
        });
        el.fit.addEventListener('click', () => { if (!fitInk()) { containView(); toast('No signature ink was found to frame. Try a lower background-removal strength.', 'info'); } redraw(); });
        el.reset.addEventListener('click', () => { containView(); redraw(); });
        function syncBgUi() { show(el.strengthWrap, el.bg.checked); }
        el.bg.addEventListener('change', () => { syncBgUi(); redraw(); });
        el.strength.addEventListener('input', scheduleRender);
        el.ink.addEventListener('change', scheduleRender);
        window.addEventListener('resize', () => { if (st.src && !root.closest('[hidden]') && el.editor && !el.editor.hidden) { const before = { fw: st.fw, ox: st.ox, oy: st.oy, s: st.s, fx: st.fx, fy: st.fy }; layout(); const k = st.fw / before.fw; st.s = before.s * k; st.ox = st.fx + (before.ox - before.fx) * k; st.oy = st.fy + (before.oy - before.fy) * k; drawStage(); } });

        // ---- saved signature
        function showCurrent(url) {
            st.savedUrl = url || null;
            if (url) { el.curImg.src = url; show(el.current, true); el.prevBox.classList.remove('is-transparent'); } else show(el.current, false);
        }
        el.adjust.addEventListener('click', () => {
            if (!st.savedUrl) return; const img = new Image();
            img.onload = () => { const c = canvasFromImage(img); el.bg.checked = false; syncBgUi(); setSource(c, /^data:image\/png/.test(st.savedUrl) && hasTransparency(c), { autoFit: false }); };
            img.src = st.savedUrl;
        });
        el.remove.addEventListener('click', () => { api.markCleared(); toast('The saved signature will be removed when you save.', 'info'); });

        const api = {
            /** call each time the settings dialog opens */
            loadSaved(dataUrl) {
                st.src = null; st.dirty = false; st.cleared = false; st.url = null; renderTimer && clearTimeout(renderTimer);
                show(el.editor, false); show(el.drawWrap, false); show(el.uploadWrap, true);
                el.modeUpload.classList.add('active'); el.modeDraw.classList.remove('active');
                showCurrent(dataUrl); show(el.remove, !!dataUrl); show(el.adjust, !!dataUrl);
                el.bg.checked = true; syncBgUi();
            },
            /** { dataUrl } when the admin made a new signature, { dataUrl: null } when they removed it, otherwise null */
            result() { if (st.cleared) return { dataUrl: null }; if (st.dirty && st.url) return { dataUrl: st.url }; return null; },
            markCleared() { st.cleared = true; st.dirty = false; st.url = null; st.src = null; show(el.editor, false); show(el.current, false); show(el.uploadWrap, true); show(el.drawWrap, false); show(el.remove, false); show(el.adjust, false); changed(); },
            /** the dialog just became visible: measure the stage */
            shown() { if (st.src && !el.editor.hidden) { layout(); containView(); redraw(); } }
        };
        syncBgUi();
        return api;
    }

    window.LKSigEditor = { create, BOX_W, BOX_H, OUT_W, OUT_H, _inkMap: inkMap, _inkBounds: inkBounds };
})();
