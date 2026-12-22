/* Developer console – system status, environment, maintenance mode, logs, database, tools, accounts, audit. */
document.addEventListener('DOMContentLoaded', () => {
    renderLayout('developer', 'Developer console', 'System status, settings and tools');
    const E = LKUI.esc, $ = (id) => document.getElementById(id);
    const me = Auth.getSession() || {};
    if (me.role !== 'developer') { location.replace('dashboard.html'); return; }

    const R = (path, method = 'GET', body = null) => apiRequest('/developer' + path, method, body);
    const toast = (m, t = 'success') => LKUI.toast(m, t);
    const err = (e) => toast((e && e.message) || 'Something went wrong', 'danger');
    const busy = (btn, on, txt) => { if (!btn) return; if (on) { btn._h = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner-border spinner-border-sm"></span> ${txt || ''}`; } else { btn.disabled = false; if (btn._h) btn.innerHTML = btn._h; } };
    const pad = (n) => String(n).padStart(2, '0');
    const dur = (s) => { s = Math.max(0, Math.floor(s)); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + (h || d ? h + 'h ' : '') + m + 'm'; };
    const cd = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (d ? d + 'd ' : '') + pad(h) + ':' + pad(m) + ':' + pad(x); };
    const when = (ms) => ms ? LKUI.fmtDateTime(new Date(Number(ms))) : '—';
    const toLocalInput = (ms) => { const d = new Date(Number(ms)); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    const chip = (t, c = 'gray') => `<span class="chip chip-${c}">${E(t)}</span>`;

    // ------------------------------------------------------------------ panes
    const timers = {};
    const stopTimers = () => Object.keys(timers).forEach((k) => { clearInterval(timers[k]); delete timers[k]; });
    const loaded = {};
    function showPane(p) {
        stopTimers();
        document.querySelectorAll('.settings-pane').forEach((x) => x.classList.toggle('active', x.id === 'pane-' + p));
        document.querySelectorAll('#dvNav button').forEach((b) => b.classList.toggle('active', b.dataset.pane === p));
        history.replaceState(null, '', '#' + p);
        ({ overview: initOverview, environment: initEnv, maintenance: initMaint, theme: initTheme, apptheme: initAppTheme, logs: initLogs, database: initDb, tools: () => {}, accounts: loadAccounts, audit: loadAudit }[p] || (() => {}))();
    }
    document.querySelectorAll('#dvNav button').forEach((b) => b.addEventListener('click', () => showPane(b.dataset.pane)));
    window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if ($('pane-' + h)) showPane(h); });

    // ================================================================== OVERVIEW
    async function loadOverview() {
        try {
            const r = await R('/overview'); const d = r.data;
            const p = d.process, db = d.database, t = d.traffic;
            const dot = (ok) => `<span class="dv-dot ${ok ? 'ok' : 'bad'}"></span>`;
            const mem = p.memory;
            $('ovCards').innerHTML = [
                ['Server', `${dot(true)}Online`, `Up ${dur(p.uptime_s)} · Node ${E(p.node)} · ${E(p.env)}<br>Memory ${mem.rss_mb} MB (heap ${mem.heap_used_mb}/${mem.heap_total_mb}) · CPU load ${p.cpu.load_1m} on ${p.cpu.cores} core(s)`],
                ['Database', `${dot(db.ok)}${db.ok ? db.latency_ms + ' ms' : 'DOWN'}`, db.ok ? `MySQL ${E(db.version || '')}<br>${db.tables} tables · ${db.size_mb} MB${db.pool ? `<br>Connections: ${db.pool.open ?? '?'} open, ${db.pool.free ?? '?'} idle, ${db.pool.waiting ?? 0} waiting (limit ${db.pool.limit ?? '?'})` : ''}` : E(db.error || '')],
                ['Traffic', `${t.total.toLocaleString()} requests`, `2xx ${t.status['2xx']} · 3xx ${t.status['3xx']} · 4xx ${t.status['4xx']} · <b class="${t.status['5xx'] ? 'text-danger' : ''}">5xx ${t.status['5xx']}</b><br>since ${when(t.since)}`],
                ['Build', E(p.app_version ? 'v' + p.app_version : 'version n/a'), `${p.commit ? 'Commit ' + E(p.commit) + '<br>' : ''}Time zone ${E(p.timezone)}<br>Server time ${when(p.server_time)}`]
            ].map(([l, big, sub]) => `<div class="col-md-6 col-xl-3"><div class="dv-stat"><div class="lbl">${l}</div><div class="big">${big}</div><div class="small text-muted-soft mt-1">${sub}</div></div></div>`).join('');

            $('ovIntegrations').innerHTML = d.integrations.map((i) => `<div class="col-md-6 col-xl-4"><div class="dv-stat py-2"><div class="fw-semibold"><span class="dv-dot ${i.configured ? 'ok' : 'off'}"></span>${E(i.name)}</div><div class="small text-muted-soft">${i.configured ? 'Configured' : 'Not configured'}${i.detail ? ' · ' + E(i.detail) : ''}</div></div></div>`).join('');

            $('ovJobs').innerHTML = d.jobs.length ? d.jobs.map((j) => `<tr><td data-label="Job"><div class="fw-semibold">${E(j.name)}</div></td><td data-label="Schedule"><code>${E(j.expr)}</code> <span class="text-muted-soft small">${E(j.timezone)}</span></td><td data-label="Last run">${j.last_run ? LKUI.seen(new Date(j.last_run)) : '<span class="text-muted-soft">not yet since start</span>'}</td><td data-label="Took">${j.last_ms != null ? j.last_ms + ' ms' : '—'}</td><td data-label="Runs">${j.runs}</td><td data-label="Result">${j.last_error ? chip('Failed: ' + j.last_error.slice(0, 60), 'red') : (j.runs ? chip('OK', 'green') : '—')}</td></tr>`).join('') : '<tr><td colspan="6" class="text-muted-soft">No jobs registered.</td></tr>';

            const max = Math.max(1, ...t.per_minute.map((m) => m.requests));
            $('ovTraffic').innerHTML = t.per_minute.length ? `<div class="small text-muted-soft mb-1">Requests per minute (last ${t.per_minute.length} min) · red = minutes with server errors</div><div class="dv-spark">${t.per_minute.map((m) => `<i class="${m.errors ? 'e' : ''}" style="height:${Math.max(4, m.requests / max * 100)}%" title="${new Date(m.t).toLocaleTimeString()} · ${m.requests} req · ${m.avg_ms} ms avg"></i>`).join('')}</div>` : '<div class="text-muted-soft small">No traffic recorded yet.</div>';
            $('ovErrors').innerHTML = t.recent_errors.length ? t.recent_errors.slice(0, 12).map((x) => `<div class="small"><span class="text-danger fw-semibold">${x.status}</span> ${E(x.method)} ${E(x.path)} <span class="text-muted-soft">· ${LKUI.timeAgo(new Date(x.t))}</span></div>`).join('') : '<div class="small text-muted-soft">None 🎉</div>';
            $('ovSlow').innerHTML = t.slow.length ? t.slow.slice(0, 12).map((x) => `<div class="small"><span class="fw-semibold">${(x.ms / 1000).toFixed(1)} s</span> ${E(x.method)} ${E(x.path)} <span class="text-muted-soft">· ${LKUI.timeAgo(new Date(x.t))}</span></div>`).join('') : '<div class="small text-muted-soft">None</div>';
        } catch (e) { $('ovCards').innerHTML = `<div class="col-12"><div class="alert alert-danger mb-0">Could not load status: ${E(e.message || e)}</div></div>`; }
    }
    function initOverview() { loadOverview(); timers.ov = setInterval(() => { if (!document.hidden) loadOverview(); }, 15000); }
    $('btnOvRefresh').addEventListener('click', loadOverview);
    $('btnDeep').addEventListener('click', async (ev) => {
        const b = ev.currentTarget; busy(b, true, 'Checking…');
        try {
            const r = await R('/health-check', 'POST'); const c = r.data;
            const names = { database: 'Database', whatsapp: 'WhatsApp (Bigtos)', email: 'E-mail (SMTP)', cloudinary: 'Cloudinary' };
            $('deepBox').hidden = false;
            $('deepBox').innerHTML = '<div class="row g-2">' + Object.keys(c).map((k) => `<div class="col-md-6"><div class="dv-stat py-2"><div class="fw-semibold"><span class="dv-dot ${c[k].ok ? 'ok' : 'bad'}"></span>${names[k] || k} <span class="text-muted-soft small">${c[k].ms} ms</span></div><div class="small ${c[k].ok ? 'text-muted-soft' : 'text-danger'}">${E(c[k].detail)}</div></div></div>`).join('') + '</div>';
        } catch (e) { err(e); } finally { busy(b, false); }
    });

    // ================================================================== ENVIRONMENT
    let envItems = [], envPending = [];
    async function loadEnv() {
        try {
            const r = await R('/env'); envItems = r.data.items; envPending = r.data.pending_restart || [];
            const groups = [...new Set(envItems.map((i) => i.group))];
            const sel = $('envGroup'), cur = sel.value;
            sel.innerHTML = '<option value="">All groups</option>' + groups.map((g) => `<option ${g === cur ? 'selected' : ''}>${E(g)}</option>`).join('');
            renderEnv();
        } catch (e) { $('envList').innerHTML = `<div class="alert alert-danger">${E(e.message || e)}</div>`; }
    }
    function initEnv() { loadEnv(); }
    function applyBadge(i) {
        if (i.apply === 'bootstrap') return chip('server .env only', 'gray');
        return i.apply === 'live' ? chip('applies instantly', 'green') : chip('needs restart', 'amber');
    }
    function envRow(i) {
        const locked = i.apply === 'bootstrap';
        let ctl;
        const ph = i.secret ? (i.is_set ? `${i.masked}  (type to replace)` : 'not set') : (i.example || '');
        if (locked) ctl = `<input class="form-control" disabled value="${E(i.secret ? (i.is_set ? i.masked : 'not set') : i.value)}">`;
        else if (i.type === 'select' || i.type === 'bool') {
            const opts = i.type === 'bool' ? ['', 'true', 'false'] : ['', ...(i.options || [])];
            ctl = `<select class="form-select" data-v>${opts.map((o) => `<option value="${E(o)}" ${String(i.value) === o ? 'selected' : ''}>${o === '' ? '— not set —' : E(o)}</option>`).join('')}</select>`;
        } else if (i.type === 'json') ctl = `<textarea class="form-control dv-mono" rows="3" data-v placeholder="${E(ph)}" spellcheck="false">${i.secret ? '' : E(i.value)}</textarea>`;
        else ctl = `<input class="form-control" data-v type="${i.secret ? 'password' : 'text'}" autocomplete="new-password" placeholder="${E(ph)}" value="${i.secret ? '' : E(i.value)}">`;
        const src = i.source === 'override' ? chip('changed here', 'blue') : i.source === 'env' ? chip('from .env', 'gray') : chip('not set', 'gray');
        const btns = locked ? '<span class="text-muted-soft small"><i class="bi bi-lock"></i> locked</span>'
            : `<button class="btn btn-brand btn-sm" data-save>Save</button>${i.source === 'override' ? '<button class="btn btn-outline-brand btn-sm" data-revert title="Remove my change and use the server\'s .env value">Revert</button>' : ''}`;
        const applyTxt = i.apply === 'live' ? 'Takes effect the moment you save.' : i.apply === 'restart' ? 'Saved now, but the server only reads it at start-up – restart afterwards.' : 'Needed before the database connects, so it can only be changed in the server\'s .env / hosting dashboard.';
        return `<div class="env-row" data-key="${E(i.key)}">
            <div><div class="fw-semibold">${E(i.label)} <button class="info" type="button" data-info title="What is this?"><i class="bi bi-info-circle"></i></button></div>
              <div class="k">${E(i.key)}</div><div class="mt-1 d-flex gap-1 flex-wrap">${src}${applyBadge(i)}${i.danger ? chip('careful', 'red') : ''}${i.pending_restart ? chip('restart pending', 'amber') : ''}</div></div>
            <div>${ctl}</div><div class="d-flex gap-1">${btns}</div>
            <div class="env-desc" hidden>${E(i.description)}<div class="mt-1 text-muted-soft">${E(applyTxt)}${i.example ? ' Example: <code>' + E(i.example) + '</code>' : ''}${i.updated_by ? ' · Last changed by ' + E(i.updated_by) + ' ' + (i.updated_at ? LKUI.timeAgo(i.updated_at) : '') : ''}</div></div></div>`;
    }
    function renderEnv() {
        const q = $('envSearch').value.trim().toLowerCase(), g = $('envGroup').value, only = $('envChanged').checked;
        const list = envItems.filter((i) => (!g || i.group === g) && (!only || i.source === 'override') && (!q || (i.key + ' ' + i.label + ' ' + i.description).toLowerCase().includes(q)));
        const byGroup = {}; list.forEach((i) => { (byGroup[i.group] = byGroup[i.group] || []).push(i); });
        $('envList').innerHTML = Object.keys(byGroup).map((gr) => `<div class="env-group"><h6>${E(gr)} <span class="text-muted-soft small fw-normal">${byGroup[gr].length}</span></h6>${byGroup[gr].map(envRow).join('')}</div>`).join('') || '<div class="text-muted-soft">Nothing matches.</div>';
        $('envPending').hidden = !envPending.length;
        $('envPendingTxt').textContent = `${envPending.length} change(s) saved – they apply after the next server restart (${envPending.join(', ')}).`;
    }
    ['input', 'change'].forEach((ev) => { $('envSearch').addEventListener(ev, LKUI.debounce ? LKUI.debounce(renderEnv, 150) : renderEnv); });
    $('envGroup').addEventListener('change', renderEnv); $('envChanged').addEventListener('change', renderEnv);
    $('envList').addEventListener('click', async (ev) => {
        const row = ev.target.closest('.env-row'); if (!row) return;
        const key = row.dataset.key, item = envItems.find((x) => x.key === key);
        if (ev.target.closest('[data-info]')) { row.querySelector('.env-desc').hidden = !row.querySelector('.env-desc').hidden; return; }
        if (ev.target.closest('[data-save]')) {
            const v = row.querySelector('[data-v]').value;
            if (item.secret && !v) { toast('Type the new value first – saved secrets are never shown.', 'warning'); return; }
            if (item.danger && !(await LKUI.confirm({ title: `Change ${item.label}?`, body: item.description, confirmText: 'Save', tone: 'warn', icon: 'bi-exclamation-triangle', requireText: 'CHANGE' }))) return;
            const b = ev.target.closest('[data-save]'); busy(b, true);
            try { const r = await R('/env/' + encodeURIComponent(key), 'PUT', { value: v }); toast(r.message || 'Saved'); await loadEnv(); } catch (e) { err(e); busy(b, false); }
        } else if (ev.target.closest('[data-revert]')) {
            if (!(await LKUI.confirm({ title: `Revert ${item.label}?`, body: 'The value saved here is removed and the server\'s own .env value applies again.', confirmText: 'Revert', tone: 'warn', icon: 'bi-arrow-counterclockwise' }))) return;
            try { const r = await R('/env/' + encodeURIComponent(key), 'DELETE'); toast(r.message || 'Reverted'); await loadEnv(); } catch (e) { err(e); }
        }
    });
    $('envNewBtn').addEventListener('click', async () => {
        const key = $('envNewKey').value.trim().toUpperCase(), val = $('envNewVal').value;
        if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(key)) { toast('Use capital letters, digits and underscores, e.g. MY_SETTING.', 'warning'); return; }
        try { const r = await R('/env/' + key, 'PUT', { value: val, secret: $('envNewSecret').checked }); toast(r.message || 'Saved'); $('envNewKey').value = ''; $('envNewVal').value = ''; await loadEnv(); } catch (e) { err(e); }
    });

    // ---------------------------------------------------------------- restart (shared)
    async function restartServer() {
        if (!(await LKUI.confirm({ title: 'Restart the server?', body: 'Everyone is disconnected for about a minute. Your host must be set to start the server again automatically (Render, PM2 and Docker do).', confirmText: 'Restart now', tone: 'danger', icon: 'bi-power', requireText: 'RESTART' }))) return;
        try {
            await R('/restart', 'POST', { confirm: 'RESTART' });
            toast('Restarting… this page reloads when the server is back.', 'info');
            const health = API_CONFIG.baseURL.replace(/\/api$/, '') + '/health';
            let tries = 0; const wait = setInterval(async () => {
                tries++;
                try { const r = await fetch(health, { cache: 'no-store' }); if (r.ok && tries > 2) { clearInterval(wait); location.reload(); } } catch (_) { /* still down */ }
                if (tries > 60) { clearInterval(wait); toast('The server did not come back within 3 minutes – check your hosting dashboard.', 'danger'); }
            }, 3000);
        } catch (e) { err(e); }
    }
    $('btnRestartEnv').addEventListener('click', restartServer); $('btnRestart').addEventListener('click', restartServer);

    // ================================================================== MAINTENANCE
    let mtData = null, mtEditing = null, mtOffset = 0;
    async function loadMaint() {
        try { const r = await R('/maintenance'); mtData = r.data; mtOffset = mtData.server_time - Date.now(); renderMaint(); } catch (e) { err(e); }
    }
    function initMaint() { loadMaint(); timers.mt = setInterval(tickMaint, 1000); timers.mt2 = setInterval(() => { if (!document.hidden) loadMaint(); }, 30000); }
    const mtNow = () => Date.now() + mtOffset;
    const targetsTxt = (t) => (t || []).map((x) => ({ admin: 'Admin panel', tenant: 'Tenant app', guest: 'Guest app', website: 'Website' }[x] || x)).join(', ');
    function phaseChip(p) { return ({ active: chip('● Running', 'red'), announced: chip('Announced', 'amber'), upcoming: chip('Scheduled', 'blue'), finished: chip('Finished', 'gray'), cancelled: chip('Cancelled', 'gray') })[p] || chip(p); }
    function renderMaint() {
        const a = mtData.active, u = mtData.upcoming;
        let h;
        if (a) h = `<div class="alert alert-${a.mode === 'block' ? 'danger' : 'info'} mb-0"><div class="d-flex flex-wrap justify-content-between gap-2"><div><div class="fw-bold fs-5">${a.mode === 'block' ? '🛠 Maintenance is RUNNING' : '🛈 Banner is showing'} – ${E(a.title)}</div><div>${E(a.message || '')}</div><div class="small mt-1">For: ${E(targetsTxt(a.targets))} · started ${when(a.starts_at)}${a.ends_at ? ' · ends ' + when(a.ends_at) : ' · no end time (you end it)'}</div></div><div class="text-end">${a.ends_at ? `<div class="small">Time left</div><div class="fs-3 dv-cd" id="mtCd" data-end="${a.ends_at}">${cd(a.ends_at - mtNow())}</div>` : ''}</div></div>
            <div class="d-flex gap-2 flex-wrap mt-3"><button class="btn btn-danger btn-sm" data-mt="end" data-id="${a.id}">End now</button><button class="btn btn-outline-dark btn-sm" data-mt="extend" data-min="15" data-id="${a.id}">+15 min</button><button class="btn btn-outline-dark btn-sm" data-mt="extend" data-min="30" data-id="${a.id}">+30 min</button><button class="btn btn-outline-dark btn-sm" data-mt="extend" data-min="60" data-id="${a.id}">+1 hour</button></div></div>`;
        else if (u) h = `<div class="alert alert-warning mb-0"><div class="fw-bold">⚠ Announced – ${E(u.title)}</div><div class="small">Starts ${when(u.starts_at)} (in <span class="dv-cd" id="mtCd" data-start="${u.starts_at}">${cd(u.starts_at - mtNow())}</span>) · ${E(targetsTxt(u.targets))} · ${u.mode === 'block' ? 'will block' : 'banner only'}</div></div>`;
        else h = '<div class="todo-ok"><i class="bi bi-check-circle fs-5"></i> No maintenance is running or announced. The system is fully open.</div>';
        $('mtState').innerHTML = h;
        $('mtHistory').innerHTML = mtData.history.length ? mtData.history.map((w) => {
            const acts = w.phase === 'active' ? `<button class="btn btn-outline-danger btn-sm" data-mt="end" data-id="${w.id}">End now</button>`
                : (w.phase === 'announced' || w.phase === 'upcoming') ? `<button class="btn btn-outline-brand btn-sm" data-mt="start" data-id="${w.id}">Start now</button> <button class="btn btn-outline-brand btn-sm" data-mt="edit" data-id="${w.id}">Edit</button> <button class="btn btn-outline-danger btn-sm" data-mt="cancel" data-id="${w.id}">Cancel</button>` : '';
            return `<tr><td data-label="Title"><div class="fw-semibold">${E(w.title)}</div><div class="cell-sub">${E((w.message || '').slice(0, 80))}</div></td><td data-label="When">${when(w.starts_at)}<div class="cell-sub">${w.ends_at ? 'until ' + when(w.ends_at) : 'open-ended'}</div></td><td data-label="Applies to">${E(targetsTxt(w.targets))}</td><td data-label="Mode">${w.mode === 'block' ? 'Blocks' : 'Banner'}</td><td data-label="State">${phaseChip(w.phase)}</td><td class="text-end">${acts}</td></tr>`;
        }).join('') : '<tr><td colspan="6" class="text-muted-soft">Nothing yet.</td></tr>';
    }
    function tickMaint() {
        const el = $('mtCd'); if (!el) return;
        if (el.dataset.end) { const left = Number(el.dataset.end) - mtNow(); el.textContent = cd(left); if (left <= 0) loadMaint(); }
        else if (el.dataset.start) { const left = Number(el.dataset.start) - mtNow(); el.textContent = cd(left); if (left <= 0) loadMaint(); }
    }
    document.getElementById('pane-maintenance').addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-mt]'); if (!b) return;
        const id = b.dataset.id, act = b.dataset.mt;
        try {
            if (act === 'edit') { startEdit(mtData.history.find((w) => String(w.id) === String(id))); return; }
            if (act === 'end' && !(await LKUI.confirm({ title: 'End maintenance now?', body: 'Everything opens immediately for all users.', confirmText: 'End maintenance', tone: 'warn', icon: 'bi-play-circle' }))) return;
            if (act === 'start' && !(await LKUI.confirm({ title: 'Start maintenance now?', body: 'The chosen audiences are blocked immediately (if the mode is "block").', confirmText: 'Start now', tone: 'danger', icon: 'bi-cone-striped' }))) return;
            if (act === 'cancel' && !(await LKUI.confirm({ title: 'Cancel this announcement?', body: 'The banner disappears for everyone.', confirmText: 'Cancel announcement', tone: 'warn', icon: 'bi-x-circle' }))) return;
            const r = await R(`/maintenance/${id}/${act}`, 'POST', act === 'extend' ? { minutes: Number(b.dataset.min) } : {});
            toast(r.message || 'Done'); loadMaint();
        } catch (e) { err(e); }
    });
    $('mtWhen').addEventListener('change', () => { $('mtStartWrap').hidden = $('mtWhen').value !== 'later'; });
    $('mtDur').addEventListener('change', () => { $('mtEnd').hidden = $('mtDur').value !== 'custom'; });
    function resetForm() { mtEditing = null; $('mtFormTitle').textContent = 'Announce maintenance'; $('mtSaveTxt').textContent = 'Announce'; $('mtCancelEdit').hidden = true; $('mtTitle').value = ''; $('mtMsg').value = ''; $('mtMode').value = 'block'; $('mtWhen').value = 'now'; $('mtStartWrap').hidden = true; $('mtDur').value = '60'; $('mtEnd').hidden = true; $('mtAnnounce').value = 'now'; document.querySelectorAll('.mt-target').forEach((c) => { c.checked = true; }); }
    function startEdit(w) {
        if (!w) return; mtEditing = w.id;
        $('mtFormTitle').textContent = 'Edit announcement'; $('mtSaveTxt').textContent = 'Save changes'; $('mtCancelEdit').hidden = false;
        $('mtTitle').value = w.title; $('mtMsg').value = w.message || ''; $('mtMode').value = w.mode;
        $('mtWhen').value = 'later'; $('mtStartWrap').hidden = false; $('mtStart').value = toLocalInput(w.starts_at);
        if (w.ends_at) { $('mtDur').value = 'custom'; $('mtEnd').hidden = false; $('mtEnd').value = toLocalInput(w.ends_at); } else { $('mtDur').value = 'open'; $('mtEnd').hidden = true; }
        $('mtAnnounce').value = 'now';
        document.querySelectorAll('.mt-target').forEach((c) => { c.checked = (w.targets || []).includes(c.value); });
        $('mtTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    $('mtCancelEdit').addEventListener('click', resetForm);
    // Shows the maintenance screen with whatever is typed in the form; nothing is saved or blocked.
    $('mtPreview').addEventListener('click', () => {
        const d = $('mtDur').value, at = Date.now();
        const end = d === 'open' ? null : d === 'custom' ? new Date($('mtEnd').value).getTime() : at + Number(d) * 60000;
        window.LKMaint.preview({ title: $('mtTitle').value.trim() || 'We are upgrading Livinkey', message: $('mtMsg').value.trim(), starts_at: at, ends_at: end > at ? end : null })
            .catch(() => toast('Could not load the preview.', 'danger'));
    });
    $('mtSave').addEventListener('click', async (ev) => {
        const title = $('mtTitle').value.trim(); if (!title) { toast('Give it a title.', 'warning'); return; }
        const targets = [...document.querySelectorAll('.mt-target')].filter((c) => c.checked).map((c) => c.value);
        if (!targets.length) { toast('Choose who it applies to.', 'warning'); return; }
        const start = $('mtWhen').value === 'now' ? Date.now() : new Date($('mtStart').value).getTime();
        if (!Number.isFinite(start)) { toast('Choose a start time.', 'warning'); return; }
        const d = $('mtDur').value;
        const end = d === 'open' ? null : d === 'custom' ? new Date($('mtEnd').value).getTime() : start + Number(d) * 60000;
        if (end !== null && (!Number.isFinite(end) || end <= start)) { toast('The end must be after the start.', 'warning'); return; }
        const annMs = { now: null, '1h': 3600e3, '6h': 6 * 3600e3, '24h': 24 * 3600e3 }[$('mtAnnounce').value];
        const body = { title, message: $('mtMsg').value.trim(), mode: $('mtMode').value, targets, starts_at: start, ends_at: end, announce_from: annMs ? start - annMs : null };
        const startsNowBlocking = body.mode === 'block' && start <= Date.now() + 1000;
        if (startsNowBlocking && !(await LKUI.confirm({ title: 'Block the system now?', body: `${targets.join(', ')} will be stopped immediately and see only the maintenance screen. You can still work.`, confirmText: 'Start maintenance', tone: 'danger', icon: 'bi-cone-striped' }))) return;
        busy(ev.currentTarget, true, 'Saving…');
        try {
            const r = mtEditing ? await R('/maintenance/' + mtEditing, 'PUT', body) : await R('/maintenance', 'POST', body);
            toast(r.message || 'Saved'); resetForm(); loadMaint();
        } catch (e) { err(e); } finally { busy(ev.currentTarget, false); }
    });

    // ================================================================== LOGS
    let lgLast = 0, lgBusy = false;
    const LV = { error: 'l-error', warn: 'l-warn', http: 'l-http', debug: 'l-debug' };
    function lgAppend(lines) {
        if (!lines.length) return;
        const box = $('lgBox'); const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
        box.insertAdjacentHTML('beforeend', lines.map((l) => `<div class="${LV[l.level] || ''}"><span class="t">${new Date(l.t).toLocaleTimeString()}</span> ${E(l.msg)}</div>`).join(''));
        while (box.childElementCount > 1500) box.removeChild(box.firstChild);
        if (stick) box.scrollTop = box.scrollHeight;
    }
    async function lgPoll(reset) {
        if (lgBusy) return; lgBusy = true;
        try {
            if (reset) { lgLast = 0; $('lgBox').innerHTML = ''; }
            const qs = new URLSearchParams({ since: lgLast, level: $('lgLevel').value, q: $('lgSearch').value.trim(), limit: reset ? 400 : 300 });
            const r = await R('/logs?' + qs.toString());
            lgLast = r.data.last_id; lgAppend(r.data.lines);
            if (reset) $('lgBox').scrollTop = $('lgBox').scrollHeight;
        } catch (e) { /* ignore a failed poll */ } finally { lgBusy = false; }
    }
    function initLogs() { lgPoll(true); timers.lg = setInterval(() => { if ($('lgLive').checked && !document.hidden) lgPoll(false); }, 2000); }
    $('lgLevel').addEventListener('change', () => lgPoll(true));
    $('lgSearch').addEventListener('input', LKUI.debounce ? LKUI.debounce(() => lgPoll(true), 300) : () => lgPoll(true));
    $('lgClear').addEventListener('click', async () => { try { await R('/logs', 'DELETE'); $('lgBox').innerHTML = ''; } catch (e) { err(e); } });

    // ================================================================== DATABASE
    async function initDb() {
        if (loaded.db) return; loaded.db = true;
        try {
            const r = await R('/db/tables');
            $('dbTables').innerHTML = r.data.tables.map((t) => `<button type="button" data-t="${E(t.name)}"><span>${E(t.name)}</span><span class="text-muted-soft">${Number(t.approx_rows || 0).toLocaleString()} · ${t.size_kb} KB</span></button>`).join('');
        } catch (e) { err(e); }
    }
    $('dbTables').addEventListener('click', (ev) => { const b = ev.target.closest('[data-t]'); if (!b) return; $('dbSql').value = `SELECT * FROM \`${b.dataset.t}\` ORDER BY 1 DESC LIMIT 50`; runSql(); });
    async function runSql() {
        const sql = $('dbSql').value.trim(); if (!sql) return;
        const b = $('dbRun'); busy(b, true, 'Running…');
        try {
            const r = await R('/db/query', 'POST', { sql }); const d = r.data;
            $('dbInfo').textContent = `${d.row_count} row(s) · ${d.ms} ms${d.truncated ? ' · showing first 500' : ''}`;
            const cell = (v) => v === null ? '<span class="text-muted-soft">NULL</span>' : E(typeof v === 'object' ? JSON.stringify(v) : v);
            $('dbResult').innerHTML = d.rows.length ? `<table class="data-table"><thead><tr>${d.columns.map((c) => `<th>${E(c)}</th>`).join('')}</tr></thead><tbody>${d.rows.map((row) => `<tr>${d.columns.map((c) => `<td title="${E(row[c] === null ? '' : String(row[c]))}">${cell(row[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<div class="text-muted-soft p-2">No rows.</div>';
        } catch (e) { $('dbInfo').textContent = ''; $('dbResult').innerHTML = `<div class="alert alert-danger">${E(e.message || e)}</div>`; } finally { busy(b, false); }
    }
    $('dbRun').addEventListener('click', runSql);
    $('dbSql').addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runSql(); } });

    // ================================================================== TOOLS
    let lastTest = null;
    $('twSend').addEventListener('click', async (ev) => {
        const phone = $('twPhone').value.trim(); if (!phone) { toast('Enter a number with country code.', 'warning'); return; }
        const b = ev.currentTarget; busy(b, true);
        try {
            const r = await R('/tools/test-whatsapp', 'POST', { phone, message: $('twMsg').value.trim() });
            lastTest = r.data;
            $('twResult').hidden = false;
            $('twResult').innerHTML = `<div class="alert alert-info mb-2"><b>Accepted by Bigtos</b> for ${E(r.data.to)} – id ${E(r.data.id || '?')}.<br><span class="small">Accepted is <b>not</b> delivered. Wait ~30 seconds, then check.</span></div><button class="btn btn-outline-brand btn-sm" id="twCheck">Check delivery</button><div id="twVerdict" class="mt-2"></div>`;
            $('twCheck').onclick = checkDelivery;
        } catch (e) { $('twResult').hidden = false; $('twResult').innerHTML = `<div class="alert alert-danger mb-0">${E(e.message || e)}</div>`; } finally { busy(b, false); }
    });
    async function checkDelivery() {
        const b = $('twCheck'); busy(b, true, 'Checking…');
        try {
            const r = await R('/tools/check-whatsapp', 'POST', { to: lastTest.to, text: lastTest.text, id: lastTest.id, sent_at: lastTest.sent_at }); const s = r.data;
            const v = { ok: ['success', '✅ Delivered – this number receives WhatsApp messages.'], failed: ['danger', s.notOnWhatsApp ? '❌ Failed: this number is NOT on WhatsApp. Messages to it will never arrive – use e-mail or another number.' : '❌ Failed: Bigtos reports the message was not delivered.'], pending: ['warning', '⏳ Still being sent – check again in a few seconds.'], unknown: ['secondary', '❔ Could not find the message in Bigtos History yet (or its format is not recognised). Try again in a minute; see the Server logs tab for the "[bigtos-history]" sample line.'] }[s.state] || ['secondary', JSON.stringify(s)];
            $('twVerdict').innerHTML = `<div class="alert alert-${v[0]} mb-0">${v[1]}</div>`;
        } catch (e) { err(e); } finally { busy(b, false); }
    }
    $('teSend').addEventListener('click', async (ev) => {
        const to = $('teTo').value.trim(); if (!to) { toast('Enter an e-mail address.', 'warning'); return; }
        const b = ev.currentTarget; busy(b, true);
        try { const r = await R('/tools/test-email', 'POST', { to }); toast(r.message || 'Sent'); } catch (e) { err(e); } finally { busy(b, false); }
    });
    $('btnCaches').addEventListener('click', async () => { try { const r = await R('/tools/clear-caches', 'POST', {}); toast(r.message || 'Cleared'); } catch (e) { err(e); } });

    // ================================================================== THEME PICKERS (website + app)
    // The list of themes comes from the server (backend config/festival.themes.js), so a new festival shows up here by itself.
    const NORMAL_THEME = { id: 'normal', label: 'Normal', group: 'Standard', emoji: '🔑', swatch: ['#92C24A', '#3F6B1A'], blurb: 'The standard Livinkey look.', dates: {}, native: true };
    let THEMES_LIST = [NORMAL_THEME];
    const themeById = (id) => THEMES_LIST.find((t) => t.id === id) || NORMAL_THEME;
    const GROUPS = ['All', 'India', 'Islamic', 'Global', 'Season'];
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    /** next occurrence (today or later, with a 2-day grace) from the approximate dates table, or null */
    function nextDate(t) {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const limit = today.getTime() - 2 * 86400000;
        for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
            const md = t.dates && t.dates[y]; if (!md) continue;
            const d = new Date(`${y}-${md}T00:00:00`);
            if (d.getTime() >= limit) return d;
        }
        return null;
    }
    const dayLabel = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
    const inDays = (d) => { const today = new Date(); today.setHours(0, 0, 0, 0); return Math.round((d - today) / 86400000); };

    function upcomingStrip(el, onPick, verb) {
        const list = THEMES_LIST.filter((t) => t.id !== 'normal').map((t) => ({ t, d: nextDate(t) })).filter((x) => x.d && inDays(x.d) <= 75).sort((a, b) => a.d - b.d).slice(0, 4);
        el.innerHTML = list.length ? `<span class="fw-semibold">Coming up:</span>` + list.map(({ t, d }) => { const n = inDays(d); return `<button type="button" class="tp-up" data-id="${E(t.id)}" title="Dates are approximate (lunar festivals follow moon sighting) - confirm before use">${E(t.emoji)} ${E(t.label)} <span class="text-muted-soft fw-normal">~${dayLabel(d)}${n <= 0 ? ' · now' : ' · in ' + n + 'd'}</span></button>`; }).join('') + `<span class="tp-note">${E(verb)}</span>` : '';
        el.onclick = (ev) => { const b = ev.target.closest('.tp-up'); if (b) onPick(b.dataset.id); };
    }

    /** grouped, searchable grid of themes. st = { pick, live, filter, q, onPick } */
    function renderPicker(el, st) {
        const q = st.q.trim().toLowerCase();
        const items = THEMES_LIST.filter((t) => (st.filter === 'All' || t.group === st.filter || t.id === 'normal') && (!q || t.label.toLowerCase().includes(q) || t.id.includes(q)));
        el.innerHTML = `<div class="tp-toolbar" role="tablist">${GROUPS.map((g) => `<button type="button" class="tp-filter ${g === st.filter ? 'on' : ''}" data-g="${g}">${g}</button>`).join('')}<input class="form-control form-control-sm tp-search" placeholder="Search festivals…" value="${E(st.q)}" aria-label="Search themes"></div>` +
            `<div class="tp-grid" role="radiogroup" aria-label="Theme">` + items.map((t) => {
                const d = nextDate(t), sw = t.swatch || ['#ddd', '#999'];
                return `<button type="button" class="tp-card ${t.id === st.pick ? 'selected' : ''}" data-id="${E(t.id)}" role="radio" aria-checked="${t.id === st.pick}" title="${E(t.blurb || '')}">` +
                    `<span class="tp-sw" style="background:linear-gradient(135deg,${E(sw[0])},${E(sw[1])})">${E(t.emoji)}</span><span class="tp-name">${E(t.label)}</span><span class="tp-sub">${d ? '~' + dayLabel(d) : '&nbsp;'}</span>` +
                    `<span class="tc-live chip chip-green" ${t.id === st.live ? '' : 'hidden'}>Live</span></button>`;
            }).join('') + (items.length ? '' : '<div class="text-muted-soft small p-2">No theme matches.</div>') + `</div>`;
        el.querySelectorAll('.tp-filter').forEach((b) => b.addEventListener('click', () => { st.filter = b.dataset.g; renderPicker(el, st); }));
        const search = el.querySelector('.tp-search');
        search.addEventListener('input', () => { st.q = search.value; const pos = search.selectionStart; renderPicker(el, st); const n = el.querySelector('.tp-search'); n.focus(); n.setSelectionRange(pos, pos); });
        el.querySelectorAll('.tp-card').forEach((b) => b.addEventListener('click', () => st.onPick(b.dataset.id)));
    }

    // ------------------------------------------------------------------ WEBSITE THEME
    let thLive = { theme: 'normal', snow: 'normal' }, thPick = 'normal';
    const thSt = { pick: 'normal', live: 'normal', filter: 'All', q: '', onPick: (id) => { thPick = id; thPaint(); } };
    function thPaint() {
        thSt.pick = thPick; thSt.live = thLive.theme; renderPicker($('thPicker'), thSt);
        const t = themeById(thPick), festive = thPick !== 'normal';
        $('thSnowRow').style.opacity = festive ? '1' : '.45'; $('thSnow').disabled = !festive;
        $('thSave').disabled = !(thPick !== thLive.theme || $('thSnow').value !== thLive.snow);
        $('thPreview').href = `https://livinkey.com/home.html?theme=${encodeURIComponent(thPick)}`;
        $('thPreview').innerHTML = `<i class="bi bi-eye"></i> Preview ${E(t.label)}`;
    }
    async function initTheme() {
        try {
            const r = await R('/theme'); if (r.data.theme_list) THEMES_LIST = [NORMAL_THEME, ...r.data.theme_list];
            thLive = { theme: r.data.theme, snow: r.data.snow }; thPick = thLive.theme; $('thSnow').value = thLive.snow;
            $('thInfo').textContent = r.data.updated_at ? `Last changed ${LKUI.timeAgo(r.data.updated_at)}${r.data.updated_by ? ' by ' + r.data.updated_by : ''}` : 'Never changed – the website uses the normal theme.';
            upcomingStrip($('thUpcoming'), (id) => { thPick = id; thPaint(); }, 'Click one to select it, then Apply.');
            thPaint();
        } catch (e) { err(e); }
    }
    $('thSnow').addEventListener('change', thPaint);
    $('thSave').addEventListener('click', async (ev) => {
        const b = ev.currentTarget; busy(b, true, 'Applying…');
        try {
            const r = await R('/theme', 'PUT', { theme: thPick, snow: $('thSnow').value });
            thLive = { theme: r.data.theme, snow: r.data.snow }; thPick = thLive.theme; $('thSnow').value = thLive.snow;
            $('thInfo').textContent = 'Saved just now. Visitors see it within about a minute.'; toast(r.message || 'Theme updated');
        } catch (e) { err(e); } finally { busy(b, false); thPaint(); }
    });

    // ------------------------------------------------------------------ APP THEME + ICON
    let atLive = null, at = { mode: 'same', theme: 'normal', snow: 'normal', icon: 'default', message: '' }, atWebsite = { theme: 'normal', snow: 'normal' };
    const atSt = { pick: 'normal', live: null, filter: 'All', q: '', onPick: (id) => { at.theme = id; atPaint(); } };
    const SNOW_NAME = { off: 'no moving effects', light: 'light effects', normal: 'normal effects', heavy: 'heavy effects' };

    function paintIcons() {
        const cards = [{ id: 'default', label: 'Default', sub: 'Normal icon', img: 'default' }, { id: 'auto', label: 'Match the theme', sub: 'Follows the theme', auto: true }]
            .concat(THEMES_LIST.filter((t) => t.id !== 'normal').map((t) => ({ id: t.id, label: t.label, sub: '', img: t.id })));
        const liveIcon = atLive && atLive.icon;
        $('atIcons').innerHTML = `<div class="tp-grid" role="radiogroup" aria-label="App icon">` + cards.map((c) =>
            `<button type="button" class="tp-card ${c.id === at.icon ? 'selected' : ''}" data-id="${E(c.id)}" role="radio" aria-checked="${c.id === at.icon}">` +
            (c.auto ? '<span class="tp-icon tp-auto"><i class="bi bi-magic"></i></span>' : `<img class="tp-icon" src="assets/img/app-icons/${E(c.img)}.png" alt="" loading="lazy" width="72" height="72">`) +
            `<span class="tp-name">${E(c.label)}</span><span class="tp-sub">${E(c.sub)}</span><span class="tc-live chip chip-green" ${c.id === liveIcon ? '' : 'hidden'}>Live</span></button>`).join('') + '</div>';
        $('atIcons').querySelectorAll('.tp-card').forEach((b) => b.addEventListener('click', () => { at.icon = b.dataset.id; atPaint(); }));
    }

    function atPaint() {
        document.querySelectorAll('#atModes .theme-choice').forEach((b) => {
            const on = b.dataset.val === at.mode; b.classList.toggle('selected', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
            b.querySelector('.tc-live').hidden = !atLive || b.dataset.val !== atLive.mode;
        });
        const manual = at.mode === 'manual';
        $('atManual').style.display = manual ? '' : 'none';
        if (manual) { atSt.pick = at.theme; atSt.live = atLive && atLive.mode === 'manual' ? atLive.theme : null; renderPicker($('atPicker'), atSt); }
        paintIcons();
        const theme = manual ? at.theme : atWebsite.theme, snow = manual ? $('atSnow').value : atWebsite.snow;
        const festive = theme !== 'normal';
        $('atSnowRow').style.opacity = festive ? '1' : '.45'; $('atSnow').disabled = !festive;
        const iconName = at.icon === 'auto' ? (festive ? themeById(theme).label + ' (matches the theme)' : 'default') : (at.icon === 'default' ? 'default' : themeById(at.icon).label);
        $('atEffective').innerHTML = `The app will show the <b>${E(themeById(theme).label)}</b> theme${festive ? ` with ${E(SNOW_NAME[snow] || snow)}` : ''} and the <b>${E(iconName)}</b> icon${manual ? '' : ' (theme follows the website)'}.`;
        const dirty = !atLive || at.mode !== atLive.mode || at.icon !== atLive.icon || ($('atMsg').value.trim() !== (atLive.message || '')) || (manual && (at.theme !== atLive.theme || $('atSnow').value !== atLive.snow));
        $('atSave').disabled = !dirty;
    }
    function atApply(d) {
        atLive = { mode: d.mode, theme: d.theme, snow: d.snow, icon: d.icon, message: d.message || '' };
        at = { ...atLive }; $('atSnow').value = d.snow; $('atMsg').value = d.message || '';
        if (d.website) atWebsite = d.website;
    }
    async function initAppTheme() {
        try {
            const r = await R('/app-theme'); if (r.data.theme_list) THEMES_LIST = [NORMAL_THEME, ...r.data.theme_list];
            atApply(r.data);
            $('atInfo').textContent = r.data.updated_at ? `Last changed ${LKUI.timeAgo(r.data.updated_at)}${r.data.updated_by ? ' by ' + r.data.updated_by : ''}` : 'Never changed – the app uses the normal theme and icon.';
            upcomingStrip($('atUpcoming'), (id) => { at.mode = 'manual'; at.theme = id; atPaint(); }, 'Click one to choose it manually for the app.');
            atPaint();
        } catch (e) { err(e); }
    }
    $('atModes').addEventListener('click', (ev) => { const b = ev.target.closest('.theme-choice'); if (!b) return; at.mode = b.dataset.val; atPaint(); });
    $('atSnow').addEventListener('change', atPaint);
    $('atMsg').addEventListener('input', atPaint);
    $('atSave').addEventListener('click', async (ev) => {
        const b = ev.currentTarget; busy(b, true, 'Applying…');
        try {
            const body = { mode: at.mode, icon: at.icon, message: $('atMsg').value.trim() };
            if (at.mode === 'manual') { body.theme = at.theme; body.snow = $('atSnow').value; }
            const r = await R('/app-theme', 'PUT', body); atApply(r.data);
            $('atInfo').textContent = 'Saved just now. The app picks it up when it opens or returns to the foreground.'; toast(r.message || 'App theme saved');
        } catch (e) { err(e); } finally { busy(b, false); atPaint(); }
    });

    // ================================================================== ACCOUNTS
    const ROLE = { developer: ['Developer', 'red'], super_admin: ['Super Admin', 'blue'], admin: ['Admin', 'gray'] };
    async function loadAccounts() {
        try {
            const r = await R('/accounts'); const myId = r.data.me;
            $('acBody').innerHTML = r.data.accounts.map((a) => {
                const self = Number(a.id) === Number(myId), locked = a.role === 'developer' && !self;
                const sel = locked ? '<span class="text-muted-soft small"><i class="bi bi-lock"></i> only he can change this</span>'
                    : `<select class="form-select form-select-sm d-inline-block" style="width:auto" data-role data-id="${a.id}" data-cur="${a.role}">${['admin', 'super_admin', 'developer'].map((x) => `<option value="${x}" ${a.role === x ? 'selected' : ''}>${ROLE[x][0]}</option>`).join('')}</select>`;
                return `<tr><td data-label="Name"><div class="fw-semibold">${E(a.name)}${self ? ' <span class="text-muted-soft">(you)</span>' : ''}</div><div class="cell-sub">${E(a.email)}</div></td><td data-label="Role">${chip(ROLE[a.role][0], ROLE[a.role][1])}</td><td data-label="Last sign-in">${a.last_login_at ? LKUI.seen(a.last_login_at) : '—'}</td><td data-label="Status">${a.is_active ? chip('Active', 'green') : chip('Disabled', 'gray')}</td><td class="text-end">${sel}</td></tr>`;
            }).join('');
        } catch (e) { err(e); }
    }
    $('acBody').addEventListener('change', async (ev) => {
        const s = ev.target.closest('[data-role]'); if (!s) return;
        const role = s.value, cur = s.dataset.cur;
        const ok = await LKUI.confirm({ title: 'Change role?', body: `This account becomes ${ROLE[role][0]}.${role === 'developer' ? ' A developer can manage everything, including this console.' : ''}${cur === 'developer' ? ' You will lose access to this console.' : ''}`, confirmText: 'Change role', tone: 'warn', icon: 'bi-person-lock' });
        if (!ok) { s.value = cur; return; }
        try { const r = await R(`/accounts/${s.dataset.id}/role`, 'POST', { role }); toast(r.message || 'Updated'); if (cur === 'developer') location.href = 'dashboard.html'; else loadAccounts(); } catch (e) { err(e); s.value = cur; }
    });
    $('acCreate').addEventListener('click', async (ev) => {
        const data = { name: $('acName').value.trim(), email: $('acEmail').value.trim(), phone: $('acPhone').value.trim(), role: $('acRole').value };
        if (!data.name || !data.email || !data.phone) { toast('Name, e-mail and phone are required.', 'warning'); return; }
        const b = ev.currentTarget; busy(b, true);
        try { const r = await API.admins.create(data, null); if (!r.success) throw r; toast(r.message || 'Account created'); ['acName', 'acEmail', 'acPhone'].forEach((i) => { $(i).value = ''; }); loadAccounts(); } catch (e) { err(e); } finally { busy(b, false); }
    });

    // ================================================================== AUDIT
    async function loadAudit() {
        try {
            const r = await R('/audit?limit=200');
            $('auBody').innerHTML = r.data.entries.length ? r.data.entries.map((a) => `<tr><td data-label="When">${LKUI.fmtDateTime(a.created_at)}</td><td data-label="Who">${E(a.admin_name || '')}</td><td data-label="Action">${chip(a.action.replace(/_/g, ' '), 'gray')}</td><td data-label="Target">${E(a.target || '')}</td><td data-label="Detail"><span class="small">${E((a.detail || '').slice(0, 220))}</span></td><td data-label="IP" class="small">${E(a.ip_address || '')}</td></tr>`).join('') : '<tr><td colspan="6" class="text-muted-soft">Nothing recorded yet.</td></tr>';
        } catch (e) { err(e); }
    }

    // ---------------------------------------------------------------- start
    const first = location.hash.slice(1);
    showPane($('pane-' + first) ? first : 'overview');
});
