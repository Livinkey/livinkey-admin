// Stories: compose (text / photo / video), post, see live + earlier stories, who viewed, delete.
document.addEventListener('DOMContentLoaded', () => {
    renderLayout('stories', 'Stories', 'Share updates with tenants for 24 hours');
    const E = LKUI.esc, $ = (id) => document.getElementById(id);
    const can = (a) => Permissions.hasPermission('stories', a);
    if (!can('view')) {
        $('mainContent').innerHTML = '<div class="empty-state"><i class="bi bi-shield-lock"></i><p class="fw-semibold mb-1">No access</p><p class="mb-0">You do not have permission to view stories.</p></div>';
        return;
    }
    $('stNew').hidden = !can('add');

    const FONTS = { modern: ["Modern", "'Inter',sans-serif", 600], classic: ["Classic", "'Sora',sans-serif", 700], serif: ["Elegant", "'Playfair Display',serif", 700], script: ["Script", "'Pacifico',cursive", 400], bold: ["Poster", "'Bebas Neue',sans-serif", 400], mono: ["Typewriter", "'Space Mono',monospace", 700] };
    const BGS = ['#1f2a1c', '#0f172a', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0d9488', '#2563eb', '#facc15', '#f8fafc',
        'linear-gradient(135deg,#667eea,#764ba2)', 'linear-gradient(135deg,#f093fb,#f5576c)', 'linear-gradient(135deg,#4facfe,#00f2fe)', 'linear-gradient(135deg,#43e97b,#38f9d7)', 'linear-gradient(135deg,#fa709a,#fee140)', 'linear-gradient(160deg,#232526,#414345)'];
    const EMOJI = {
        '😊': '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😎 🤩 🥳 😌 🤗 🤔 😴 😢 😭 😡 🥺 😬 🙄 😮',
        '👍': '👍 👎 👏 🙌 🙏 💪 👋 🤝 ✌️ 🤞 👌 ☝️ 👉 👈 ✅ ❌ ⚠️ ❗ ❓ 💯 🔥 ✨ ⭐ 🌟 🎉 🎊 🎁 🏆 💡 📢 🔔',
        '🏠': '🏠 🏡 🛏️ 🛋️ 🚿 🚽 🧹 🧺 🔑 🚪 🪟 💧 ⚡ 🔌 💡 📶 🧊 🍽️ 🍳 🥘 ☕ 🍕 🍛 🥗 🧼 🧻 🔧 🛠️ 📦 🚗',
        '❤️': '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💖 💕 💞 💓 🌹 🌸 🌼 🌞 🌙 ⭐ 🌈 ☀️ ⛅ 🌧️ ❄️ 🪔 🕉️ 🎆 🎇 🎂 🥂 🧿'
    };
    const luminance = (hex) => { const m = /#([0-9a-f]{6})/i.exec(hex || ''); if (!m) return 0; const v = parseInt(m[1], 16); return (0.299 * (v >> 16 & 255) + 0.587 * (v >> 8 & 255) + 0.114 * (v & 255)) / 255; };
    const textFrac = (len) => len < 60 ? 0.105 : len < 140 ? 0.082 : len < 260 ? 0.068 : 0.056;   // same rule in the tenant app

    const S = { kind: 'text', font: 'modern', bg: BGS[0], color: '#ffffff', align: 'center', file: null, fileUrl: null, vidDur: null };

    // ---------------------------------------------------------------- list
    const left = (iso) => { const ms = new Date(iso).getTime() - Date.now(); if (ms <= 0) return 'Expired'; const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000); return `${h}h ${m}m left`; };
    const ago = (iso) => LKUI.timeAgo(iso);
    function cardThumb(s) {
        if (s.type === 'text') return `<div class="st-txt" style="background:${E(s.background)};color:${E(s.text_color)};font-family:${(FONTS[s.font] || FONTS.modern)[1]};font-weight:${(FONTS[s.font] || FONTS.modern)[2]};text-align:${E(s.text_align || 'center')};width:100%;height:100%;display:flex;align-items:center;justify-content:center">${E(String(s.text || '').slice(0, 90))}</div>`;
        return s.thumb_url ? `<img src="${E(s.thumb_url)}" alt="" loading="lazy">` : `<div class="text-white-50 small p-2 text-center"><i class="bi bi-image fs-3 d-block"></i>Media removed after 24h</div>`;
    }
    function card(s) {
        const icon = { text: 'bi-fonts', image: 'bi-image', video: 'bi-camera-video' }[s.type];
        const acts = [{ key: 'viewers', icon: 'bi-eye', label: 'Viewers', tone: 'view', primary: true }, can('delete') ? { key: 'delete', icon: 'bi-trash', label: 'Delete', tone: 'danger', primary: true } : null];
        return `<div class="st-card ${s.active ? '' : 'expired'}" data-id="${s.id}"><div class="st-thumb">${cardThumb(s)}<span class="st-badge"><i class="bi ${icon}"></i>${s.type}</span></div>
          <div class="st-meta"><div class="st-views"><i class="bi bi-eye me-1"></i>${s.views} / ${s.audience_size} seen</div>
          <div class="text-muted-soft">${E(ago(s.created_at))} · ${s.active ? E(left(s.expires_at)) : 'Expired'}</div>
          <div class="text-muted-soft">${s.audience_type === 'all' ? 'All tenants' : 'Selected PGs'}</div>
          <div class="mt-2">${LKUI.actions(acts)}</div></div></div>`;
    }
    let all = [];
    async function load() {
        try {
            const res = await API.stories.list(); all = res.data || [];
            const live = all.filter(s => s.active), old = all.filter(s => !s.active);
            $('stLive').innerHTML = live.map(card).join('') || '<div class="text-muted-soft small">Nothing live right now.</div>';
            $('stLiveCount').textContent = live.length ? `(${live.length})` : '';
            $('stOld').innerHTML = old.map(card).join('') || '<div class="text-muted-soft small">No earlier stories.</div>';
            $('stEmpty').classList.toggle('d-none', all.length > 0);
        } catch (e) { LKUI.toast(e.message || 'Could not load stories.', 'danger'); }
    }
    document.getElementById('mainContent').addEventListener('click', async (e) => {
        const b = e.target.closest('.st-card [data-act]'); if (!b) return;
        const id = Number(b.closest('.st-card').dataset.id);
        if (b.dataset.act === 'viewers') {
            const body = $('stViewBody'); body.innerHTML = '<div class="text-center py-4"><div class="spinner-border spinner-border-sm"></div></div>'; bootstrap.Modal.getOrCreateInstance($('stViewModal')).show();
            try {
                const r = (await API.stories.viewers(id)).data;
                body.innerHTML = `<div class="mb-3 fw-semibold">${r.views} of ${r.audience_size} tenants have seen this story.</div>` + (r.viewers.length ? r.viewers.map(v => `<div class="d-flex justify-content-between align-items-center py-2 border-bottom"><div><div class="fw-semibold">${E(v.full_name)}</div><div class="small text-muted-soft">${E([v.pg_name, v.room_number ? 'Room ' + v.room_number : ''].filter(Boolean).join(' · '))}</div></div><div class="small text-muted-soft text-end">${E(ago(v.viewed_at))}${v.view_count > 1 ? `<br>${v.view_count}× watched` : ''}</div></div>`).join('') : '<div class="text-muted-soft">Nobody has opened it yet.</div>');
            } catch (err) { body.innerHTML = `<div class="text-danger">${E(err.message || 'Could not load viewers.')}</div>`; }
        } else if (b.dataset.act === 'delete') {
            if (await LKUI.confirm({ title: 'Delete this story?', body: 'Tenants will no longer see it.', confirmText: 'Delete', tone: 'danger' })) {
                try { await API.stories.remove(id); LKUI.toast('Story deleted', 'success'); load(); } catch (err) { LKUI.toast(err.message || 'Could not delete.', 'danger'); }
            }
        }
    });

    // ---------------------------------------------------------------- composer
    function renderControls() {
        $('stFonts').innerHTML = Object.entries(FONTS).map(([k, f]) => `<button type="button" class="fontchip ${S.font === k ? 'on' : ''}" data-font="${k}" style="font-family:${f[1]};font-weight:${f[2]}">${f[0]}</button>`).join('');
        $('stBgs').innerHTML = BGS.map(b => `<button type="button" class="sw ${S.bg === b ? 'on' : ''}" data-bg="${E(b)}" style="background:${E(b)}" aria-label="Background"></button>`).join('') + `<input type="color" id="stBgPick" value="${/^#/.test(S.bg) ? S.bg : '#1f2a1c'}" title="Custom colour" style="width:34px;height:34px;border:0;padding:0;background:none">`;
        document.querySelectorAll('[data-al]').forEach(b => b.classList.toggle('active', b.dataset.al === S.align));
        document.querySelectorAll('[data-tc]').forEach(b => b.classList.toggle('on', b.dataset.tc === S.color));
    }
    function preview() {
        const cv = $('pvCanvas'), cap = $('pvCap');
        if (S.kind === 'text') {
            const t = $('stText').value, f = FONTS[S.font], w = cv.clientWidth || 258;
            cv.style.background = S.bg; cap.textContent = '';
            cv.innerHTML = `<div class="ptxt" style="font-family:${f[1]};font-weight:${f[2]};color:${S.color};text-align:${S.align};font-size:${Math.round(w * textFrac(t.length))}px">${E(t) || '<span style="opacity:.5">Your text appears here</span>'}</div>`;
        } else {
            cv.style.background = '#000'; cap.textContent = $('stCaption').value;
            cv.innerHTML = !S.fileUrl ? '<div class="text-white-50 small">Choose a file</div>' : (S.kind === 'video' ? `<video src="${S.fileUrl}" autoplay muted loop playsinline></video>` : `<img class="bgblur" src="${S.fileUrl}" alt=""><img src="${S.fileUrl}" alt="">`);
        }
    }
    function setKind(k) {
        S.kind = k; S.file = null; if (S.fileUrl) { URL.revokeObjectURL(S.fileUrl); S.fileUrl = null; } S.vidDur = null; $('stFileInfo').textContent = '';
        document.querySelectorAll('#stTabs .nav-link').forEach(b => b.classList.toggle('active', b.dataset.kind === k));
        $('paneText').classList.toggle('d-none', k !== 'text'); $('paneMedia').classList.toggle('d-none', k === 'text'); $('stDurWrap').classList.toggle('d-none', k === 'video');
        $('stFile').accept = k === 'video' ? 'video/mp4,video/quicktime,video/webm' : 'image/*';
        $('stDropTitle').textContent = k === 'video' ? 'Choose a video' : 'Choose a photo';
        $('stDropHint').textContent = k === 'video' ? 'or drop it here · MP4, MOV, WebM · up to 30 seconds and 40 MB' : 'or drop it here · JPG, PNG, WebP up to 8 MB';
        preview();
    }
    $('stTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) setKind(b.dataset.kind); });
    $('stFonts').addEventListener('click', (e) => { const b = e.target.closest('[data-font]'); if (b) { S.font = b.dataset.font; renderControls(); preview(); } });
    $('stBgs').addEventListener('click', (e) => { const b = e.target.closest('[data-bg]'); if (!b) return; S.bg = b.dataset.bg; const first = (/#[0-9a-f]{6}/i.exec(S.bg) || ['#000'])[0]; S.color = luminance(first) > 0.62 ? '#111111' : '#ffffff'; $('stTextColor').value = S.color; renderControls(); preview(); });
    $('stBgs').addEventListener('input', (e) => { if (e.target.id === 'stBgPick') { S.bg = e.target.value; S.color = luminance(S.bg) > 0.62 ? '#111111' : '#ffffff'; $('stTextColor').value = S.color; document.querySelectorAll('#stBgs .sw').forEach(x => x.classList.remove('on')); preview(); } });
    document.querySelectorAll('[data-tc]').forEach(b => b.onclick = () => { S.color = b.dataset.tc; $('stTextColor').value = S.color; renderControls(); preview(); });
    $('stTextColor').addEventListener('input', (e) => { S.color = e.target.value; preview(); });
    document.querySelectorAll('[data-al]').forEach(b => b.onclick = () => { S.align = b.dataset.al; renderControls(); preview(); });
    $('stText').addEventListener('input', () => { $('stCount').textContent = `${$('stText').value.length} / 500`; preview(); });
    $('stCaption').addEventListener('input', preview);

    // emoji picker (shared)
    let pop = null;
    function emojiFor(input, anchor) {
        if (pop) { pop.remove(); pop = null; return; }
        pop = document.createElement('div'); pop.className = 'emoji-pop';
        const keys = Object.keys(EMOJI); let cur = keys[0];
        const draw = () => { pop.innerHTML = `<div class="tabs">${keys.map(k => `<button type="button" class="${k === cur ? 'on' : ''}" data-k="${k}">${k}</button>`).join('')}</div><div class="grid">${EMOJI[cur].split(' ').map(x => `<button type="button" data-e="${x}">${x}</button>`).join('')}</div>`; };
        draw(); anchor.parentNode.appendChild(pop); pop.style.top = (anchor.offsetTop + anchor.offsetHeight + 6) + 'px'; pop.style.left = '0';
        pop.addEventListener('click', (e) => {
            const k = e.target.closest('[data-k]'); if (k) { cur = k.dataset.k; draw(); return; }
            const b = e.target.closest('[data-e]'); if (!b) return;
            const s = input.selectionStart ?? input.value.length, t = input.selectionEnd ?? s, ch = b.dataset.e;
            if (input.maxLength > 0 && input.value.length + ch.length > input.maxLength) return;
            input.value = input.value.slice(0, s) + ch + input.value.slice(t); input.focus(); input.setSelectionRange(s + ch.length, s + ch.length); input.dispatchEvent(new Event('input'));
        });
    }
    $('stEmojiBtn').onclick = (e) => emojiFor($('stText'), e.currentTarget);
    $('stEmojiBtn2').onclick = (e) => emojiFor($('stCaption'), e.currentTarget);
    document.addEventListener('click', (e) => { if (pop && !e.target.closest('.emoji-pop, #stEmojiBtn, #stEmojiBtn2')) { pop.remove(); pop = null; } });

    // files
    function useFile(f) {
        if (!f) return;
        const isVid = /^video\//.test(f.type) || /\.(mp4|mov|webm)$/i.test(f.name), isImg = /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
        if (S.kind === 'video' && !isVid) return LKUI.toast('Please choose a video file.', 'warning');
        if (S.kind === 'image' && !isImg) return LKUI.toast('Please choose a photo.', 'warning');
        if (S.kind === 'image' && f.size > 8 * 1024 * 1024) return LKUI.toast('Photos can be up to 8 MB.', 'warning');
        if (S.kind === 'video' && f.size > 40 * 1024 * 1024) return LKUI.toast('Videos can be up to 40 MB.', 'warning');
        if (S.fileUrl) URL.revokeObjectURL(S.fileUrl);
        S.file = f; S.fileUrl = URL.createObjectURL(f); S.vidDur = null;
        $('stFileInfo').textContent = `${f.name} · ${(f.size / 1048576).toFixed(1)} MB`;
        if (S.kind === 'video') {
            const v = document.createElement('video'); v.preload = 'metadata';
            v.onloadedmetadata = () => { S.vidDur = Math.ceil(v.duration || 0); if (S.vidDur > 30) { LKUI.toast('Stories can be up to 30 seconds. Please trim the video first.', 'warning'); S.file = null; S.fileUrl = null; $('stFileInfo').textContent = ''; } else $('stFileInfo').textContent += ` · ${S.vidDur}s`; preview(); };
            v.src = S.fileUrl;
        }
        preview();
    }
    $('stDrop').onclick = () => $('stFile').click();
    $('stFile').onchange = (e) => { useFile(e.target.files[0]); e.target.value = ''; };
    ['dragenter', 'dragover'].forEach(ev => $('stDrop').addEventListener(ev, (e) => { e.preventDefault(); $('stDrop').classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => $('stDrop').addEventListener(ev, (e) => { e.preventDefault(); $('stDrop').classList.remove('over'); }));
    $('stDrop').addEventListener('drop', (e) => useFile(e.dataTransfer.files[0]));

    // audience
    let pgsLoaded = false;
    $('stAud').addEventListener('change', async () => {
        const pg = $('stAud').value === 'pg'; $('stPgs').classList.toggle('d-none', !pg);
        if (pg && !pgsLoaded) { try { const r = await API.pgs.getAll(); $('stPgs').innerHTML = (r.data || []).map(p => `<label class="d-flex gap-2 align-items-center py-1"><input type="checkbox" class="form-check-input stPg" value="${p.id}"><span>${E(p.name)}</span></label>`).join('') || '<div class="small text-muted-soft">No PGs found.</div>'; pgsLoaded = true; } catch (e) { LKUI.toast('Could not load PGs.', 'danger'); } }
    });

    $('stNew').onclick = () => {
        S.font = 'modern'; S.bg = BGS[0]; S.color = '#ffffff'; S.align = 'center'; $('stText').value = ''; $('stCaption').value = ''; $('stCount').textContent = '0 / 500'; $('stTextColor').value = '#ffffff';
        $('stAud').value = 'all'; $('stPgs').classList.add('d-none'); document.querySelectorAll('.stPg').forEach(c => c.checked = false); $('stNotify').checked = true; $('stDur').value = '6';
        renderControls(); setKind('text'); bootstrap.Modal.getOrCreateInstance($('stModal')).show(); setTimeout(preview, 250);
    };
    $('stPost').onclick = async () => {
        const f = { type: S.kind, audience_type: $('stAud').value, notify: $('stNotify').checked ? '1' : '0', duration_sec: S.kind === 'video' ? (S.vidDur || 15) : $('stDur').value };
        if (S.kind === 'text') {
            if (!$('stText').value.trim()) return LKUI.toast('Type something for your story.', 'warning');
            Object.assign(f, { text_content: $('stText').value.trim(), font_key: S.font, bg_style: S.bg, text_color: S.color, text_align: S.align });
        } else {
            if (!S.file) return LKUI.toast(S.kind === 'video' ? 'Choose a video first.' : 'Choose a photo first.', 'warning');
            f.caption = $('stCaption').value.trim();
        }
        if (f.audience_type === 'pg') { const ids = [...document.querySelectorAll('.stPg:checked')].map(c => c.value); if (!ids.length) return LKUI.toast('Choose at least one PG.', 'warning'); f.pg_ids = ids.join(','); }
        const btn = $('stPost'), old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Posting…';
        try { await API.stories.create(f, S.kind === 'text' ? null : S.file); LKUI.toast('Story posted. Tenants have been notified.', 'success'); bootstrap.Modal.getOrCreateInstance($('stModal')).hide(); load(); }
        catch (e) { LKUI.toast(e.message || 'Could not post the story.', 'danger'); }
        finally { btn.disabled = false; btn.innerHTML = old; }
    };
    $('stModal').addEventListener('hidden.bs.modal', () => { if (S.fileUrl) { URL.revokeObjectURL(S.fileUrl); S.fileUrl = null; } $('pvCanvas').innerHTML = ''; });

    load();
});
