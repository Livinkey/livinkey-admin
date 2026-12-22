/*
 * The animated maintenance screen: a night-shift crew digging, sawing, breaking rock and fixing things
 * while the system is away. Self-contained (SVG + CSS, no libraries), loaded on demand by api.js.
 *
 *   const screen = LKMaintScreen.create({ now, onRetry, onClose });
 *   screen.update({ title, message, starts_at, ends_at });   // safe to call on every poll
 *   screen.destroy();
 */
(function () {
    'use strict';
    if (window.LKMaintScreen) return;

    const NS = 'http://www.w3.org/2000/svg';
    const INK = '#0b120d', SKIN = '#d9a074', SKIN2 = '#a86f4a', PANTS = '#3d5a80', PANTS2 = '#2c4361',
        SHIRT = '#e8ede6', VEST = '#92c24a', VEST2 = '#f28c28', HAT = '#ffc93c', BOOT = '#2a1f18', WOOD = '#a8713f', STEEL = '#c3ccd4';

    const CSS = `
.lk-mx{position:fixed;inset:0;z-index:5000;overflow-x:hidden;overflow-y:auto;color:#fff;text-align:center;font-family:'Inter',system-ui,-apple-system,sans-serif;background:linear-gradient(180deg,#08111a 0%,#10241f 55%,#1f3a26 100%)}
.lk-mx *{box-sizing:border-box}
.lk-mx-wrap{min-height:100%;display:flex;flex-direction:column}
.lk-mx-head{position:relative;z-index:2;padding:clamp(1rem,3vh,2.2rem) 1.1rem .5rem;max-width:760px;width:100%;margin:0 auto}
.lk-mx-logo{height:34px;width:auto;margin-bottom:clamp(.5rem,1.6vh,1rem)}
.lk-mx-pill{display:inline-flex;align-items:center;gap:.5rem;font-size:.72rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#ffd978;border:1px solid rgba(255,201,60,.35);background:rgba(255,201,60,.1);padding:.32rem .8rem;border-radius:999px}
.lk-mx-pill i{width:8px;height:8px;border-radius:50%;background:#ffc93c;animation:lkmxPulse 1.4s ease-out infinite}
.lk-mx h1{color:#fff;font-size:clamp(1.45rem,4.2vw,2.3rem);font-weight:800;line-height:1.2;margin:.7rem 0 .45rem;overflow-wrap:anywhere}
.lk-mx-msg{color:#c9d8cc;font-size:clamp(.92rem,2.2vw,1.05rem);line-height:1.6;margin:0 auto;max-width:600px;white-space:pre-line;overflow-wrap:anywhere}
.lk-mx-count{display:flex;justify-content:center;gap:clamp(.4rem,1.5vw,.8rem);margin-top:clamp(.7rem,2vh,1.2rem)}
.lk-mx-tile{min-width:clamp(62px,17vw,86px);background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:.5rem .4rem}
.lk-mx-tile b{display:block;font-size:clamp(1.5rem,5.5vw,2.2rem);font-weight:800;font-variant-numeric:tabular-nums;line-height:1.15}
.lk-mx-tile span{font-size:.66rem;letter-spacing:.12em;text-transform:uppercase;color:#9fb4a4}
.lk-mx-soon{margin-top:1rem;color:#b9dc85;font-weight:600}
.lk-mx-bar{height:6px;border-radius:99px;background:rgba(255,255,255,.1);margin:.85rem auto 0;max-width:420px;overflow:hidden}
.lk-mx-bar u{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#92c24a,#d4ee9f);transition:width 1s linear}
.lk-mx-note{font-size:.75rem;color:#8fa596;margin-top:.35rem}
.lk-mx-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:.55rem;margin-top:clamp(.7rem,2vh,1.1rem)}
.lk-mx button{font:600 .86rem/1 inherit;font-family:inherit;border-radius:10px;padding:.68rem 1.05rem;cursor:pointer;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;transition:transform .15s,background .15s}
.lk-mx button:hover{background:rgba(255,255,255,.14);transform:translateY(-1px)}
.lk-mx button.primary{background:#92c24a;border-color:#92c24a;color:#0e1410}
.lk-mx button:focus-visible,.lk-mx .lk-crew:focus-visible{outline:2px solid #ffc93c;outline-offset:3px}
.lk-mx-status{min-height:1.4em;margin-top:.55rem;font-size:.85rem;color:#b9dc85}
.lk-mx-stage{margin-top:auto;width:100%}
.lk-mx-stage svg{display:block;width:100%;height:auto;margin:0 auto;overflow:visible;touch-action:manipulation}
.lk-mx-ground{background:#2b1d12;padding:0 1rem .9rem;font-size:.76rem;color:#bfa98f}
.lk-crew{cursor:pointer;outline:none}
.lk-mx .tw{animation:lkmxTwinkle 3s ease-in-out infinite}
.lk-mx .cloud{animation:lkmxDrift 70s linear infinite}
.lk-mx.paused .tw,.lk-mx.paused .cloud,.lk-mx.paused .lk-mx-pill i{animation-play-state:paused}
@keyframes lkmxPulse{0%{box-shadow:0 0 0 0 rgba(255,201,60,.6)}100%{box-shadow:0 0 0 9px rgba(255,201,60,0)}}
@keyframes lkmxTwinkle{50%{opacity:.2}}
@keyframes lkmxDrift{from{transform:translateX(-260px)}to{transform:translateX(1320px)}}
@media (min-width:720px){
.lk-mx-wrap{height:100%}
.lk-mx-stage{flex:1 1 0;min-height:240px;margin-top:0;display:flex;align-items:flex-end}
.lk-mx-stage svg{height:100%;max-height:460px}}
@media (min-width:720px) and (max-height:860px){.lk-mx-head{padding-top:.8rem}.lk-mx-logo{height:26px;margin-bottom:.4rem}.lk-mx h1{font-size:1.6rem;margin:.45rem 0 .25rem}.lk-mx-msg{font-size:.92rem;line-height:1.45;max-width:760px}
.lk-mx-count{margin-top:.55rem}.lk-mx-tile{padding:.3rem .4rem}.lk-mx-tile b{font-size:1.45rem}.lk-mx-bar{margin-top:.55rem}.lk-mx-actions{margin-top:.6rem}.lk-mx button{padding:.55rem .9rem}.lk-mx-status{margin-top:.3rem}}
@media (max-width:719px){.lk-mx-stage svg{max-height:none}}`;

    // ---------------------------------------------------------------- tiny SVG helpers
    const el = (tag, attrs, parent) => {
        const n = document.createElementNS(NS, tag);
        for (const k in attrs) n.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(n);
        return n;
    };
    const set = (n, attrs) => { for (const k in attrs) n.setAttribute(k, attrs[k]); };
    const line = (p, color, width) => el('path', { stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, p);
    const lerp = (a, b, t) => a + (b - a) * t;
    const ease = (t) => t * t * (3 - 2 * t);
    /** Value at phase p (0..1) along [[phase, ...values]] key frames. */
    const key = (frames, p) => {
        let i = 0;
        while (i < frames.length - 2 && p >= frames[i + 1][0]) i++;
        const a = frames[i], b = frames[i + 1], t = ease(Math.min(1, Math.max(0, (p - a[0]) / (b[0] - a[0]))));
        return a.slice(1).map((v, j) => lerp(v, b[j + 1], t));
    };
    /** Middle joint of a two-bone limb from a to b. `bend` = which side it folds to. */
    const joint = (ax, ay, bx, by, l1, l2, bend) => {
        const dx = bx - ax, dy = by - ay;
        const d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.01, Math.hypot(dx, dy) || 0.01));
        const a = Math.atan2(dy, dx) + bend * Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
        return [ax + Math.cos(a) * l1, ay + Math.sin(a) * l1];
    };

    /** A worker drawn facing right (mirror the parent group to face left). Ground is y = 0. */
    function worker(parent, { vest = VEST, skin = SKIN } = {}) {
        const g = el('g', {}, parent);
        const backArm = line(g, skin === SKIN ? SKIN2 : '#8a5636', 9);
        const backLeg = line(g, PANTS2, 13), backBoot = line(g, BOOT, 10);
        const torso = line(g, SHIRT, 30), jacket = line(g, vest, 27), stripe = line(g, '#f4ffd9', 4);
        const frontLeg = line(g, PANTS, 13), frontBoot = line(g, BOOT, 10);
        const head = el('g', {}, g);
        el('rect', { x: -4, y: 6, width: 9, height: 10, fill: skin }, head);
        el('circle', { r: 13, fill: skin }, head);
        el('circle', { cx: 6, cy: -1, r: 1.8, fill: INK }, head);
        const mouth = line(head, INK, 1.6);
        el('path', { d: 'M-15 -4 Q-14 -21 1 -21 Q15 -20 15 -4 Z', fill: HAT }, head);
        el('rect', { x: -17, y: -6, width: 37, height: 5, rx: 2.5, fill: HAT }, head);
        el('rect', { x: -2, y: -22, width: 7, height: 15, rx: 3, fill: '#ffdf7e' }, head);
        const tool = el('g', {}, g);
        const frontArm = line(g, skin, 9), hand1 = el('circle', { r: 5.5, fill: '#f4b63f' }, g), hand2 = el('circle', { r: 5.5, fill: '#f4b63f' }, g);

        const limb = (node, a, b, l1, l2, bend) => {
            const [kx, ky] = joint(a[0], a[1], b[0], b[1], l1, l2, bend);
            node.setAttribute('d', `M${a[0]} ${a[1]}L${kx} ${ky}L${b[0]} ${b[1]}`);
        };
        return {
            g, tool,
            pose({ hip, lean, feet, hands, happy }) {
                const s = Math.sin(lean), c = Math.cos(lean);
                const neck = [hip[0] + s * 46, hip[1] - c * 46];
                const sh = [hip[0] + s * 38, hip[1] - c * 38];
                const d = `M${hip[0]} ${hip[1]}L${sh[0]} ${sh[1]}`;
                torso.setAttribute('d', d); jacket.setAttribute('d', d);
                const mx = lerp(hip[0], sh[0], 0.3), my = lerp(hip[1], sh[1], 0.3);
                stripe.setAttribute('d', `M${mx - c * 12} ${my - s * 12}L${mx + c * 12} ${my + s * 12}`);
                limb(backLeg, hip, feet[0], 33, 33, -1); limb(frontLeg, hip, feet[1], 33, 33, -1);
                backBoot.setAttribute('d', `M${feet[0][0] - 2} ${feet[0][1]}h13`); frontBoot.setAttribute('d', `M${feet[1][0] - 2} ${feet[1][1]}h13`);
                head.setAttribute('transform', `translate(${neck[0] + s * 10} ${neck[1] - c * 10}) rotate(${lean * 28})`);
                mouth.setAttribute('d', happy ? 'M3 5q5 5 9 0' : 'M4 6h6');
                limb(backArm, sh, hands[0], 29, 29, 1); limb(frontArm, sh, hands[1], 29, 29, 1);
                set(hand1, { cx: hands[0][0], cy: hands[0][1] }); set(hand2, { cx: hands[1][0], cy: hands[1][1] });
            }
        };
    }

    /** Re-used flying bits (soil, sawdust, sparks, dust). */
    function particles(parent) {
        const pool = [], layer = el('g', { 'pointer-events': 'none' }, parent);
        return {
            burst(x, y, n, { colors, vx, vy, spread = 50, size = 3.4, life = 0.9, gravity = 420, floor = 4 }) {
                for (let i = 0; i < n; i++) {
                    if (pool.length > 140) return;
                    const node = el('circle', { r: size * (0.5 + Math.random() * 0.8), fill: colors[i % colors.length] }, layer);
                    pool.push({ node, x, y, vx: vx + (Math.random() - 0.5) * spread * 2, vy: vy + (Math.random() - 0.5) * spread * 2, t: life * (0.7 + Math.random() * 0.5), gravity, floor });
                }
            },
            step(dt) {
                for (let i = pool.length - 1; i >= 0; i--) {
                    const p = pool[i];
                    p.t -= dt; p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt;
                    if (p.y > p.floor) { p.y = p.floor; p.vx *= 0.6; p.vy = 0; }
                    if (p.t <= 0) { p.node.remove(); pool.splice(i, 1); continue; }
                    set(p.node, { cx: p.x, cy: p.y, opacity: Math.min(1, p.t * 2.5) });
                }
            }
        };
    }

    // ---------------------------------------------------------------- the four work stations (each about 280 wide)
    const crossed = (prev, now, at) => (prev < now ? prev < at && now >= at : prev < at || now >= at);
    const SOIL = ['#8a5a33', '#6e4526', '#a8713f'];

    function digger(g) {
        el('ellipse', { cx: 72, cy: 4, rx: 46, ry: 9, fill: '#1c120b' }, g);
        const pile = el('path', { fill: '#7a4d2b' }, g);
        const w = worker(g), shaft = line(w.tool, WOOD, 7), grip = line(w.tool, WOOD, 6);
        const blade = el('path', { d: 'M-2 -11L22 -9Q34 0 22 9L-2 11Z', fill: STEEL, stroke: '#7d8a94', 'stroke-width': 1.5 }, w.tool);
        const load = el('path', { d: 'M2 -8Q14 -24 26 -7Z', fill: '#7a4d2b' }, w.tool);
        const bits = particles(g);
        // phase, blade x, blade y, shaft angle (deg), lean (rad)
        const F = [[0, 46, -26, 48, 0.35], [0.22, 66, -2, 55, 0.62], [0.36, 72, -6, 30, 0.58], [0.6, 80, -66, -12, 0.18], [0.7, 88, -82, -38, 0.08], [1, 46, -26, 48, 0.35]];
        let prev = 0, heap = 14;
        return { period: 1.9, step(p, dt, happy) {
            const [bx, by, deg, lean] = key(F, p), a = deg * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
            const at = (d) => [bx - ux * d, by - uy * d];
            const h1 = at(62), h2 = at(30), end = at(68);
            w.pose({ hip: [-22, -58 + lean * 8], lean, feet: [[-46, 0], [-4, 0]], hands: [h1, h2], happy });
            shaft.setAttribute('d', `M${end[0]} ${end[1]}L${bx} ${by}`);
            grip.setAttribute('d', `M${end[0] - uy * 7} ${end[1] + ux * 7}L${end[0] + uy * 7} ${end[1] - ux * 7}`);
            const t = `translate(${bx} ${by}) rotate(${deg})`;
            blade.setAttribute('transform', t); load.setAttribute('transform', t);
            load.setAttribute('opacity', p > 0.3 && p < 0.68 ? 1 : 0);
            if (crossed(prev, p, 0.22)) bits.burst(72, -2, 6, { colors: SOIL, vx: -10, vy: -90, size: 2.6 });
            if (crossed(prev, p, 0.68)) { bits.burst(bx + 14, by - 6, 16, { colors: SOIL, vx: 100, vy: -110, spread: 35, floor: -heap * 0.7 }); heap += 2.2; if (heap > 40) heap = 14; }
            prev = p;
            pile.setAttribute('d', `M96 4Q${128} ${-heap * 1.9} 164 4Z`);
            bits.step(dt);
        } };
    }

    function sawyers(g) {
        // trestle and log
        line(g, '#6b4527', 8).setAttribute('d', 'M-36 0L-12 -40M-12 0L-36 -40M12 0L36 -40M36 0L12 -40');
        el('rect', { x: -48, y: -60, width: 96, height: 24, rx: 12, fill: WOOD }, g);
        el('ellipse', { cx: 48, cy: -48, rx: 7, ry: 12, fill: '#d9a76a' }, g);
        el('ellipse', { cx: 48, cy: -48, rx: 3, ry: 6, fill: 'none', stroke: '#a8713f', 'stroke-width': 1.5 }, g);
        const left = worker(el('g', { transform: 'translate(-92 0)' }, g));
        const right = worker(el('g', { transform: 'translate(92 0) scale(-1 1)' }, g), { vest: VEST2, skin: SKIN2 });
        const saw = el('g', {}, g), bits = particles(g);
        el('path', { d: 'M-52 -6H52V6' + Array.from({ length: 13 }, (_, i) => `L${48 - i * 8} 12L${44 - i * 8} 6`).join('') + 'Z', fill: STEEL, stroke: '#7d8a94', 'stroke-width': 1.2 }, saw);
        line(saw, '#c2412d', 7).setAttribute('d', 'M-55 -16V10M55 -16V10');
        let timer = 0, depth = 0;
        return { period: 1.3, step(p, dt, happy) {
            const x = Math.sin(p * Math.PI * 2) * 17;
            depth = (depth + dt * 1.6) % 14;
            const y = -68 + depth;
            saw.setAttribute('transform', `translate(${x} ${y})`);
            left.pose({ hip: [x * 0.35, -58], lean: 0.34 + x * 0.008, feet: [[-22, 0], [16, 0]], hands: [[92 + x - 55, y - 8], [92 + x - 55, y + 4]], happy });
            right.pose({ hip: [-x * 0.35, -58], lean: 0.34 - x * 0.008, feet: [[-22, 0], [16, 0]], hands: [[92 - x - 55, y - 8], [92 - x - 55, y + 4]], happy });
            timer += dt;
            if (timer > 0.09) { timer = 0; bits.burst((Math.random() - 0.5) * 20, -52, 2, { colors: ['#e8c58c', '#d9a76a'], vx: x * 3, vy: 10, spread: 25, size: 2.2, life: 0.7 }); }
            bits.step(dt);
        } };
    }

    function breaker(g) {
        const rock = el('g', {}, g);
        el('path', { d: 'M34 3L44 -26L68 -36L96 -24L106 3Z', fill: '#77828a' }, rock);
        el('path', { d: 'M44 -26L68 -36L64 -14Z', fill: '#96a1a8' }, rock);
        line(rock, '#4a5258', 2).setAttribute('d', 'M68 -36L72 -20L64 -10L70 2');
        el('path', { d: 'M108 3L116 -10L128 -6L132 3Z', fill: '#667178' }, g);
        const w = worker(g, { vest: VEST2 }), shaft = line(w.tool, WOOD, 7), head = line(w.tool, '#aab4bc', 8);
        const bits = particles(g);
        // phase, hand x, hand y, handle angle (deg), lean
        const F = [[0, 16, -62, 24, 0.55], [0.45, -6, -128, -118, -0.05], [0.56, -10, -130, -128, -0.1], [0.72, 18, -60, 24, 0.58], [1, 16, -62, 24, 0.55]];
        let prev = 0, shake = 0;
        return { period: 1.45, step(p, dt, happy) {
            const [hx, hy, deg, lean] = key(F, p), a = deg * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
            const tip = [hx + ux * 50, hy + uy * 50];
            shaft.setAttribute('d', `M${hx - ux * 6} ${hy - uy * 6}L${tip[0]} ${tip[1]}`);
            head.setAttribute('d', `M${tip[0] - uy * 24 - ux * 8} ${tip[1] + ux * 24 - uy * 8}Q${tip[0] + ux * 7} ${tip[1] + uy * 7} ${tip[0] + uy * 24 - ux * 8} ${tip[1] - ux * 24 - uy * 8}`);
            w.pose({ hip: [-16, -58 + Math.max(0, lean) * 8], lean, feet: [[-40, 0], [4, 0]], hands: [[hx, hy], [hx + ux * 14, hy + uy * 14]], happy });
            if (crossed(prev, p, 0.72)) {
                shake = 0.18;
                bits.burst(64, -36, 12, { colors: ['#ffd95a', '#ff9f43', '#fff3c4'], vx: 10, vy: -130, spread: 110, size: 2.2, life: 0.55 });
                bits.burst(70, -20, 5, { colors: ['#96a1a8', '#77828a'], vx: 60, vy: -70, size: 3.4 });
            }
            prev = p;
            shake = Math.max(0, shake - dt);
            rock.setAttribute('transform', shake ? `translate(${(Math.random() - 0.5) * 4} 0)` : '');
            bits.step(dt);
        } };
    }

    function fixer(g) {
        el('rect', { x: 32, y: -148, width: 92, height: 150, rx: 8, fill: '#33434c', stroke: '#5b717d', 'stroke-width': 3 }, g);
        const leds = [0, 1, 2, 3, 4].map((i) => el('circle', { cx: 50 + i * 14, cy: -132, r: 4, fill: '#92c24a' }, g));
        const gear = (cx, cy, r, teeth, color) => {
            const wheel = el('g', {}, g);
            let d = '';
            for (let i = 0; i < teeth * 4; i++) {
                const a = i / (teeth * 4) * Math.PI * 2, rr = (i % 4 < 2) ? r + 5 : r - 1;
                d += `${i ? 'L' : 'M'}${(Math.cos(a) * rr).toFixed(1)} ${(Math.sin(a) * rr).toFixed(1)}`;
            }
            el('path', { d: d + 'Z', fill: color }, wheel);
            el('circle', { r: r * 0.38, fill: '#33434c' }, wheel);
            line(wheel, '#33434c', 3).setAttribute('d', `M${-r * 0.75} 0H${r * 0.75}`);
            return (deg) => wheel.setAttribute('transform', `translate(${cx} ${cy}) rotate(${deg})`);
        };
        const big = gear(70, -82, 22, 10, '#ffc93c'), small = gear(102, -56, 13, 7, '#c3ccd4'), tiny = gear(100, -104, 9, 6, '#f28c28');
        line(g, '#1e2a30', 3).setAttribute('d', 'M46 -28h66M46 -18h66M46 -8h44');
        el('rect', { x: -84, y: -18, width: 36, height: 20, rx: 3, fill: '#c2412d' }, g);
        line(g, '#8e2c1d', 3).setAttribute('d', 'M-74 -18v-7h16v7');
        const w = worker(g, { skin: SKIN2 }), wrench = line(w.tool, STEEL, 7), jaw = line(w.tool, STEEL, 5);
        let spin = 0, blink = 0;
        return { period: 1.1, step(p, dt, happy) {
            const turn = Math.sin(p * Math.PI * 2) * 0.55;
            const nut = [70, -82], a = Math.PI - 0.15 + turn;
            const h = [nut[0] + Math.cos(a) * 34, nut[1] + Math.sin(a) * 34];
            wrench.setAttribute('d', `M${h[0]} ${h[1]}L${nut[0]} ${nut[1]}`);
            jaw.setAttribute('d', `M${nut[0] - 7} ${nut[1] - 7}Q${nut[0] + 9} ${nut[1]} ${nut[0] - 7} ${nut[1] + 7}`);
            w.pose({ hip: [-4, -58], lean: 0.2 + turn * 0.12, feet: [[-22, 0], [10, 0]], hands: [[h[0] - 2, h[1] + 3], [lerp(h[0], nut[0], 0.3), lerp(h[1], nut[1], 0.3)]], happy });
            spin += dt * (happy ? 140 : 55);
            big(spin); small(-spin * 1.7 + 8); tiny(-spin * 2.4);
            blink += dt * 3;
            leds.forEach((l, i) => l.setAttribute('opacity', (Math.floor(blink) % 5 === i) ? 1 : 0.25));
        } };
    }

    const CREW = [
        { make: digger, name: 'Digger', says: ['Almost at the bottom of it!', 'One more scoop.', 'Found a loose cable. Fixed!'] },
        { make: sawyers, name: 'Sawing team', says: ['Push… and pull!', 'Measured twice, cutting once.', 'Teamwork!'] },
        { make: breaker, name: 'Rock breaker', says: ['Tough one, this.', 'That bug never stood a chance.', 'Stand back!'] },
        { make: fixer, name: 'Mechanic', says: ['Tightening the last bolts.', 'Gears are turning nicely.', 'Good as new, soon.'] }
    ];

    // ---------------------------------------------------------------- scenery
    function scenery(layer, width, horizon) {
        layer.textContent = '';
        for (let i = 0; i < 110; i++) {
            el('circle', { cx: ((i * 137.5) % (width + 800)) - 400, cy: 8 + (i * 61.8) % (horizon * 0.55), r: i % 7 ? 1.1 : 1.9, fill: '#dfeee4', class: 'tw', style: `animation-delay:${(i % 9) * 0.35}s` }, layer);
        }
        el('circle', { cx: width - 90, cy: 56, r: 48, fill: '#fff3c4', opacity: 0.08 }, layer);
        el('circle', { cx: width - 90, cy: 56, r: 25, fill: '#fff0bd' }, layer);
        [[0, 40, 0.14, 0], [0, 96, 0.09, -38]].forEach(([x, y, o, delay]) => {
            const cloud = el('g', { class: 'cloud', style: `animation-delay:${delay}s` }, layer);
            el('path', { d: `M${x} ${y}q10 -22 36 -14q14 -24 44 -10q28 -6 32 18q22 2 20 14h-134q-12 -2 2 -8z`, fill: '#cfe3d6', opacity: o }, cloud);
        });
        // buildings with lit windows
        for (let x = -478, i = 0; x < width + 400; x += 78, i++) {
            const h = 54 + ((i * 47) % 86), top = horizon - h;
            el('rect', { x, y: top, width: 66, height: h, fill: i % 2 ? '#12261d' : '#0f2019' }, layer);
            for (let r = 0; r < Math.floor((h - 16) / 20); r++) {
                for (let c = 0; c < 3; c++) {
                    if ((i * 7 + r * 3 + c) % 4 === 0) el('rect', { x: x + 11 + c * 18, y: top + 12 + r * 20, width: 8, height: 10, fill: '#ffd978', opacity: 0.55 }, layer);
                }
            }
        }
        // crane with a swinging crate
        const cx = Math.round(width * 0.13), top = 46;
        line(layer, '#c99a2b', 5).setAttribute('d', `M${cx - 12} ${horizon}V${top}M${cx + 12} ${horizon}V${top}`);
        let lattice = '';
        for (let y = top; y < horizon - 24; y += 24) lattice += `M${cx - 12} ${y}L${cx + 12} ${y + 24}M${cx + 12} ${y}L${cx - 12} ${y + 24}`;
        line(layer, '#c99a2b', 2).setAttribute('d', lattice);
        line(layer, '#ffc93c', 6).setAttribute('d', `M${cx - 60} ${top}H${cx + 170}`);
        line(layer, '#c99a2b', 2).setAttribute('d', `M${cx - 56} ${top}L${cx} ${top - 30}L${cx + 166} ${top}M${cx} ${top - 30}V${top}`);
        el('rect', { x: cx - 66, y: top - 2, width: 26, height: 20, fill: '#59656b' }, layer);
        const hook = el('g', {}, layer);
        line(hook, '#aab4bc', 1.6).setAttribute('d', 'M0 0V70');
        el('rect', { x: -20, y: 70, width: 40, height: 30, rx: 3, fill: '#a8713f', stroke: '#6b4527', 'stroke-width': 2 }, hook);
        line(hook, '#6b4527', 2).setAttribute('d', 'M-20 70L20 100M20 70L-20 100');
        return (t) => hook.setAttribute('transform', `translate(${cx + 140} ${top}) rotate(${Math.sin(t * 0.9) * 7})`);
    }

    /** Ground strip, cones and a striped barrier. */
    function ground(layer, width, y, depth) {
        el('rect', { x: -2000, y, width: width + 4000, height: depth, fill: '#4a3322' }, layer);
        el('rect', { x: -2000, y, width: width + 4000, height: 9, fill: '#6b4a2f' }, layer);
        for (let i = 0; i < Math.round(width / 26); i++) el('circle', { cx: (i * 97) % width, cy: y + 18 + (i * 29) % Math.max(10, depth - 26), r: 2 + (i % 3), fill: '#35241a' }, layer);
    }
    function cone(layer, x, y) {
        const g = el('g', { transform: `translate(${x} ${y})` }, layer);
        el('path', { d: 'M-14 0L-4 -38H4L14 0Z', fill: '#f2682a' }, g);
        el('path', { d: 'M-9.5 -16H9.5L7 -26H-7Z', fill: '#fff' }, g);
        el('rect', { x: -18, y: -2, width: 36, height: 6, rx: 2, fill: '#c94f1c' }, g);
    }

    // ---------------------------------------------------------------- the screen
    function create({ now = Date.now, onRetry = null, onClose = null, onSignIn = null } = {}) {
        if (!document.getElementById('lk-mx-css')) {
            const s = document.createElement('style'); s.id = 'lk-mx-css'; s.textContent = CSS; document.head.appendChild(s);
        }
        const root = document.createElement('div');
        root.className = 'lk-mx';
        root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'lkMxTitle');
        root.tabIndex = -1;
        root.innerHTML = `<div class="lk-mx-wrap">
  <div class="lk-mx-head">
    <img class="lk-mx-logo" src="assets/img/white_logo.png" alt="Livinkey">
    <div><span class="lk-mx-pill"><i></i>Crew at work</span></div>
    <h1 id="lkMxTitle"></h1>
    <p class="lk-mx-msg"></p>
    <div class="lk-mx-count" role="timer" aria-label="Time until we are back" hidden></div>
    <div class="lk-mx-soon" hidden>We will be back shortly.</div>
    <div class="lk-mx-bar" hidden><u></u></div><div class="lk-mx-note" hidden></div>
    <div class="lk-mx-actions">
      <button type="button" class="primary" data-a="retry">Check again</button>
      <button type="button" data-a="cheer">Cheer the crew</button>
      <button type="button" data-a="pause" aria-pressed="false">Pause animation</button>
      <button type="button" data-a="close" hidden>Close preview</button>
      <button type="button" data-a="signin" hidden>Developer sign in</button>
    </div>
    <div class="lk-mx-status" role="status">Tip: tap a worker to say hello.</div>
  </div>
  <div class="lk-mx-stage"></div>
  <div class="lk-mx-ground">Thank you for your patience. This page reopens by itself when the work is done.</div>
</div>`;
        const q = (s) => root.querySelector(s);
        const logo = q('.lk-mx-logo'); logo.onerror = () => logo.remove();
        const status = q('.lk-mx-status'), count = q('.lk-mx-count'), soon = q('.lk-mx-soon'), bar = q('.lk-mx-bar'), note = q('.lk-mx-note');
        if (onClose) q('[data-a=close]').hidden = false;
        if (onSignIn) { const b = q('[data-a=signin]'); b.hidden = false; b.onclick = () => onSignIn(); }

        const svg = el('svg', { 'aria-label': 'Animation of a maintenance crew digging, sawing and repairing', role: 'group' }, q('.lk-mx-stage'));
        const sky = el('g', { 'aria-hidden': 'true' }, svg), earth = el('g', { 'aria-hidden': 'true' }, svg), crewLayer = el('g', {}, svg);
        const fx = el('g', {}, svg), dust = particles(fx);

        let boost = 0, cheers = 0, narrow = null, swing = () => {};
        const stations = CREW.map((c, i) => {
            const g = el('g', { class: 'lk-crew', tabindex: 0, role: 'button', 'aria-label': `Say hello to the ${c.name.toLowerCase()}` }, crewLayer);
            const body = el('g', {}, g);
            const sim = c.make(body);
            el('rect', { x: -110, y: -160, width: 250, height: 170, fill: 'transparent' }, g);
            const bubble = el('g', { opacity: 0, 'pointer-events': 'none' }, g);
            const box = el('rect', { y: -200, height: 30, rx: 15, fill: '#fff' }, bubble);
            const tail = el('path', { d: 'M-7 -171L0 -160L7 -171Z', fill: '#fff' }, bubble);
            const text = el('text', { y: -180, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: '#14210f' }, bubble);
            const st = { g, sim, bubble, box, tail, text, phase: i * 0.23, talk: 0, happy: 0, line: 0, cfg: c };
            const hello = () => say(st, c.says[st.line++ % c.says.length]);
            g.addEventListener('click', (e) => { e.stopPropagation(); hello(); });
            g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hello(); } });
            return st;
        });

        function say(st, words) {
            st.text.textContent = words;
            const w = Math.max(90, words.length * 7.6 + 24);
            set(st.box, { x: -w / 2, width: w });
            st.talk = 2.6; st.happy = 2.6;
            st.bubble.setAttribute('opacity', 1);
            status.textContent = `${st.cfg.name}: “${words}”`;
            if (paused) frame(0);
        }

        // wide screens: one row. phones: two rows of two, so the workers stay large.
        function layout() {
            const isNarrow = root.clientWidth < 720;
            if (isNarrow === narrow) return;
            narrow = isNarrow;
            earth.textContent = '';
            const width = narrow ? 600 : 1200, horizon = narrow ? 250 : 262;
            const height = narrow ? 560 : 340;
            set(svg, { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'xMidYMax meet' });
            swing = scenery(sky, width, horizon);
            const spots = narrow ? [[120, 320], [440, 320], [130, 520], [430, 520]] : [[130, 300], [445, 300], [760, 300], [1040, 300]];
            if (narrow) { ground(earth, width, 320, 40); ground(earth, width, 520, 60); el('rect', { x: -2000, y: 360, width: 4600, height: 160, fill: '#2f2116' }, earth); }
            else ground(earth, width, 300, 60);
            stations.forEach((s, i) => s.g.setAttribute('transform', `translate(${spots[i][0]} ${spots[i][1]})`));
            if (narrow) { cone(earth, 280, 322); cone(earth, 300, 522); }
            else { cone(earth, 296, 304); cone(earth, 610, 304); cone(earth, 915, 304); }
        }

        svg.addEventListener('click', (e) => {
            const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
            const m = svg.getScreenCTM(); if (!m) return;
            const at = p.matrixTransform(m.inverse());
            dust.burst(at.x, at.y, 14, { colors: ['#ffc93c', '#92c24a', '#f28c28', '#ffffff'], vx: 0, vy: -120, spread: 90, floor: 600 });
        });

        let paused = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        let raf = 0, last = 0, clock = 0, info = {};
        function frame(dt) {
            const rate = boost > 0 ? 2.1 : 1;
            boost = Math.max(0, boost - dt);
            clock += dt;
            swing(clock);
            stations.forEach((s) => {
                s.phase = (s.phase + dt * rate / s.sim.period) % 1;
                s.happy = Math.max(0, s.happy - dt); s.talk = Math.max(0, s.talk - dt);
                if (!s.talk && !paused) s.bubble.setAttribute('opacity', 0);
                s.sim.step(s.phase, dt * rate, s.happy > 0 || boost > 0);
            });
            dust.step(dt);
        }
        const loop = (ts) => {
            const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0);
            last = ts;
            frame(dt);
            raf = requestAnimationFrame(loop);
        };
        function setPaused(v) {
            paused = v;
            root.classList.toggle('paused', v);
            const b = q('[data-a=pause]');
            b.textContent = v ? 'Play animation' : 'Pause animation';
            b.setAttribute('aria-pressed', String(v));
            cancelAnimationFrame(raf); last = 0;
            if (!v) raf = requestAnimationFrame(loop);
        }

        q('[data-a=cheer]').onclick = () => {
            cheers++; boost = 3.5;
            stations.forEach((s) => say(s, ['Thanks!', 'On it!', 'Full speed!', 'You got it!'][(stations.indexOf(s) + cheers) % 4]));
            status.textContent = cheers === 1 ? 'The crew heard you and picked up the pace.' : `Crew cheered ${cheers} times. They love it.`;
            if (paused) setPaused(false);
        };
        q('[data-a=pause]').onclick = () => setPaused(!paused);
        q('[data-a=close]').onclick = () => onClose && onClose();
        q('[data-a=retry]').onclick = async (e) => {
            const b = e.currentTarget;
            if (!onRetry) { status.textContent = 'This is a preview. Users see the real status here.'; return; }
            b.disabled = true; b.textContent = 'Checking…';
            await onRetry();
            if (!root.isConnected) return;
            b.disabled = false; b.textContent = 'Check again';
            status.textContent = 'Still under maintenance. We will reopen automatically.';
        };

        const pad = (n) => String(n).padStart(2, '0');
        function tick() {
            const end = info.ends_at;
            const left = end ? Math.max(0, Math.floor((end - now()) / 1000)) : 0;
            count.hidden = !end || !left; soon.hidden = !count.hidden;
            if (end && left) {
                const d = Math.floor(left / 86400);
                const parts = [[d, 'days'], [Math.floor(left % 86400 / 3600), 'hours'], [Math.floor(left % 3600 / 60), 'min'], [left % 60, 'sec']].filter((p, i) => i || p[0]);
                count.innerHTML = parts.map(([v, l]) => `<div class="lk-mx-tile"><b>${pad(v)}</b><span>${l}</span></div>`).join('');
            }
            const timed = end && info.starts_at && end > info.starts_at;
            bar.hidden = note.hidden = !timed;
            if (timed) {
                const pct = Math.round(Math.min(100, Math.max(0, (now() - info.starts_at) / (end - info.starts_at) * 100)));
                bar.firstChild.style.width = pct + '%';
                note.textContent = `${pct}% of the planned maintenance time has passed`;
            }
        }

        const onResize = () => { layout(); if (paused) frame(0); };
        // Outside <body>: the panel's own page observers must not react to every animation frame.
        document.documentElement.appendChild(root);
        layout();
        window.addEventListener('resize', onResize);
        const timer = setInterval(tick, 1000);
        frame(0.0001);
        setPaused(paused);
        root.focus({ preventScroll: true });

        return {
            el: root,
            update(data) {
                info = data || {};
                q('h1').textContent = info.title || 'Maintenance in progress';
                q('.lk-mx-msg').textContent = info.message || 'We are making Livinkey better. Please check back soon.';
                tick();
            },
            destroy() {
                cancelAnimationFrame(raf); clearInterval(timer);
                window.removeEventListener('resize', onResize);
                root.remove();
            }
        };
    }

    window.LKMaintScreen = { create };
})();
