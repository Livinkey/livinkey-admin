document.addEventListener("DOMContentLoaded", () => {
    renderLayout("activity_logs", "Activity Tracking", "App adoption, user activity and admin audit trail");
    let users = [];
    let activeUser = null;
    let page = 1;
    const pageSize = 25;
    // Sidebar submenu deep-link: ?status=installed|not_installed
    const _actStatusQs = new URLSearchParams(window.location.search).get('status');
    if (_actStatusQs === 'installed' || _actStatusQs === 'not_installed') {
        // Apply after DOM elements exist — deferred to end of init
        document.addEventListener('lk-activity-ready', () => {
            const el = document.getElementById('statusFilter');
            if (el) { el.value = _actStatusQs; }
        }, { once: true });
    }
    const timelineModal = new bootstrap.Modal(document.getElementById("timelineModal"));
    const messageModal = new bootstrap.Modal(document.getElementById("messageModal"));

    const canMessage=Permissions.hasPermission('activity_logs','message');
    const canExport=Permissions.hasPermission('activity_logs','export');

    // ---- iPhone / Android helpers
    const PLAT = { ios: { label: 'iPhone', icon: 'bi-apple', cls: 'bg-dark-subtle text-dark' }, android: { label: 'Android', icon: 'bi-android2', cls: 'bg-success-subtle text-success' }, web: { label: 'Web', icon: 'bi-globe2', cls: 'bg-info-subtle text-info' } };
    const platList = (u) => String(u.platforms || '').split(',').map(x => x.trim()).filter(Boolean);
    const platBadge = (p) => { const m = PLAT[p] || { label: p || 'Phone type not reported', icon: 'bi-phone', cls: 'bg-secondary-subtle text-secondary' }; return `<span class="badge ${m.cls}" title="${esc(m.label)}"><i class="bi ${m.icon} me-1"></i>${esc(m.label)}</span>`; };
    const versionText = (v) => LKApp.version(v);
    const canDelete=lkIsSuper((Auth.getSession()||{}).role)||Permissions.hasPermission('activity_logs','delete');
    const tlSel=new Set(); let tlUser=null, tlRows=[];
    if(!canExport) document.getElementById('exportBtn')?.classList.add('d-none');
    const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
    const date = v => v ? formatDateTime(v) : "—";

    async function loadPGs() {
        try {
            const r = await API.pgs.getAll();
            const select = document.getElementById("pgFilter");
            (r.data || []).forEach(pg => select.insertAdjacentHTML("beforeend", `<option value="${pg.id}">${esc(pg.name)}</option>`));
        } catch (_) {}
    }

    function params() {
        return {
            search: document.getElementById("searchInput").value.trim(),
            role: document.getElementById("roleFilter").value,
            pg_id: document.getElementById("pgFilter").value,
            module: document.getElementById("moduleFilter").value,
            action: document.getElementById("actionFilter").value,
            from: document.getElementById("fromDate").value,
            to: document.getElementById("toDate").value
        };
    }

    async function loadUsers() {
        const tbody=document.getElementById("usersTbody");
        PAGE_LOADER.table(tbody, 4, 'Loading activity...');
        try {
            const r=await API.activityLogs.users(params());
            users=r.data||[];
            renderUsers();
        } catch(e) {
            tbody.innerHTML=`<tr><td colspan="4" class="text-center py-5 text-danger">${esc(e.message||"Failed to load activity")}</td></tr>`;
        }
    }

    function renderUsers() {
        const tbody=document.getElementById("usersTbody");
        const status=document.getElementById("statusFilter").value;
        const plat=document.getElementById("platformFilter")?.value||"";
        let data=users.filter(u => (!status || (status==="installed" ? !!u.installed : status==="not_installed" ? !u.installed : u.status===status)) && (!plat || LKApp.phones(u).includes(plat)));
        const totalPages=Math.max(1,Math.ceil(data.length/pageSize));
        if(page>totalPages) page=totalPages;
        const visible=data.slice((page-1)*pageSize,page*pageSize);
        document.getElementById("pageInfo").textContent=`Page ${page} of ${totalPages} · ${data.length} users`;
        document.getElementById("prevPage").disabled=page<=1;
        document.getElementById("nextPage").disabled=page>=totalPages;
        if(!data.length){tbody.innerHTML='<tr><td colspan="4" class="text-center py-5 text-muted-soft">No users found.</td></tr>';return;}
        tbody.innerHTML=visible.map(u=>`
          <tr>
            <td data-label="User"><div class="cell-stack"><span class="cs-main">${esc(u.full_name||"—")}</span><span class="cs-sub ellip" title="${esc(u.email||"")}">${esc(u.email||"")}</span><span class="cs-sub">${u.role==="guest"?"Guest":"Tenant"} · ${esc(u.pg_name||"No PG")}</span></div></td>
            <td data-label="App status"><div class="cell-stack"><div class="cell-chips">${LKApp.badge(u.status)}${u.status!=='not_seen' ? ` ${(LKApp.phones(u).length ? LKApp.phones(u) : [null]).map(platBadge).join(' ')}` : ''}${u.installed ? ` <span class="cs-sub">${versionText(u.app_version)}</span>` : ''}</div><span class="cs-sub">Last active: ${date(u.last_app_activity)}</span></div></td>
            <td data-label="Recent activity"><button class="btn btn-sm btn-outline-brand" onclick="openTimeline(${u.id},'${esc(u.full_name||"User")}','${u.role}')"><i class="bi bi-clock-history me-1"></i>Timeline</button></td>
            <td class="text-end" data-label="">${canMessage
              ? `<button class="btn btn-sm btn-icon" title="Send Message" onclick="openMessage(${u.id},'${esc(u.full_name||"User")}')"><i class="bi bi-chat-left-text"></i></button>`
              : `<button class="btn btn-sm btn-icon" title="Message permission required" disabled><i class="bi bi-lock"></i></button>`}</td>
          </tr>`).join("");
    }

    async function loadStats() {
        try {
            const r=await API.activityLogs.stats(), d=r.data||{}, a=d.app_adoption||{}, l=d.last_30_days||{};
            const total=Number(a.total_tenants ?? a.total_users ?? 0), installed=Number(a.installed_tenants ?? a.installed_users ?? 0);
            document.getElementById("installedPct").textContent=total ? `${Math.round(installed/total*100)}%` : "0%";
            document.getElementById("installedCount").textContent=`${installed} of ${total} active users`;
            document.getElementById("activityCount").textContent=Number(l.total_activities||0).toLocaleString("en-IN");
            document.getElementById("profileCount").textContent=Number(l.active_profiles||0).toLocaleString("en-IN");
            const pgBody=document.getElementById("pgAdoptionTbody");
            pgBody.innerHTML=(d.per_pg||[]).length ? d.per_pg.map(pg=>{
                const total=Number(pg.total_users||0), installed=Number(pg.installed_users||0);
                return `<tr><td>${esc(pg.name||"—")}</td><td>${total}</td><td>${installed}</td><td>${total?Math.round(installed/total*100):0}%</td></tr>`;
            }).join("") : '<tr><td colspan="4" class="text-center text-muted-soft py-3">No PG data available.</td></tr>';

            const counts = d.status_breakdown || {};
            document.getElementById("statusBreakdown").innerHTML = Object.entries(LKApp.STATUS).map(([key, m]) =>
                `<button type="button" class="btn btn-sm border ${m.badge}" data-status="${key}" title="${esc(m.hint)}"><i class="bi ${m.icon} me-1"></i>${m.label} <b class="ms-1">${Number(counts[key] || 0)}</b></button>`).join('');

            // iPhone vs Android + versions
            const pl = {}; (d.platforms || []).forEach(x => { pl[x.platform] = Number(x.users || 0); });
            const known = ['ios', 'android', 'web'].filter(k => pl[k] > 0), sum = known.reduce((n, k) => n + pl[k], 0);
            document.getElementById("platformSplit").innerHTML = sum
                ? '<div class="d-flex flex-column gap-3">' + ['ios', 'android', 'web'].filter(k => pl[k] > 0).map(k => { const m = PLAT[k], pct = Math.round(pl[k] / sum * 100);
                    return `<div><div class="d-flex justify-content-between align-items-center mb-1"><span class="fw-semibold"><i class="bi ${m.icon} me-1"></i>${m.label}</span><span><b>${pl[k]}</b> <span class="text-muted-soft small">· ${pct}%</span></span></div><div class="progress" style="height:8px"><div class="progress-bar ${k === 'ios' ? 'bg-dark' : k === 'android' ? 'bg-success' : 'bg-info'}" style="width:${pct}%"></div></div></div>`; }).join('') + '</div>'
                : '<div class="text-muted-soft small">No phone types reported yet.</div>';
            const unreported = Number((d.platforms || []).find(x => !x.platform)?.users || 0);
            if (unreported) document.getElementById("platformSplit").insertAdjacentHTML('beforeend', `<div class="text-muted-soft small mt-2">${unreported} using the app without reporting a phone type (not included in the percentages).</div>`);
            const vb = document.getElementById("versionsTbody"), vers = d.versions || [];
            vb.innerHTML = vers.length ? vers.map(v => `<tr><td>${platBadge(v.platform)}</td><td>${v.version === 'unknown' ? '<span class="text-muted-soft">not reported</span>' : 'v' + esc(v.version)}</td><td><b>${Number(v.users || 0)}</b></td><td class="text-muted-soft small">${v.last_seen ? date(v.last_seen) : '—'}</td></tr>`).join('') : '<tr><td colspan="4" class="text-center text-muted-soft py-3">No version data yet.</td></tr>';
            document.getElementById("versionsNote").textContent = vers.some(v => v.version === 'unknown') ? 'Builds without a version were released before version reporting was added; they update as soon as the tenant opens a newer app.' : '';
        } catch (_) {}
    }

    // A status count is also a shortcut to that list.
    document.getElementById("statusBreakdown").addEventListener("click", (e) => {
        const b = e.target.closest("[data-status]"); if (!b) return;
        document.getElementById("statusFilter").value = b.dataset.status;
        page = 1; renderUsers();
        document.getElementById("usersTbody").closest(".card")?.scrollIntoView({ behavior: "smooth" });
    });

    window.openTimeline=async function(id,name,role){
        document.getElementById("timelineTitle").textContent=name;
        document.getElementById("timelineMeta").textContent=role==="guest"?"Guest":"Tenant";
        PAGE_LOADER.element(document.getElementById("timelineBody"), "Loading timeline...");
        document.getElementById("timelineFooter").hidden=true;
        timelineModal.show();
        try{
            const r=await API.activityLogs.list(role==="tenant"?{tenant_id:id,limit:100}:{guest_id:id,limit:100});
            const rows=r.data||[]; tlRows=rows; tlSel.clear(); tlUser={id,role,name};
            document.getElementById("timelineBody").innerHTML=rows.length?rows.map(x=>`
              <div class="d-flex gap-3 pb-3 mb-3 border-bottom">
                ${canDelete?`<div class="pt-2"><input type="checkbox" class="form-check-input tl-chk" data-id="${x.id}" aria-label="Select entry"></div>`:''}
                <div class="rounded-circle bg-light d-flex align-items-center justify-content-center" style="width:38px;height:38px;flex:0 0 38px"><i class="bi bi-activity"></i></div>
                <div class="flex-grow-1"><div class="fw-semibold">${esc(x.action.replaceAll("_"," "))}</div><div class="small text-muted-soft">${esc(x.module)} · ${date(x.created_at)}</div>
                <div class="small mt-1">Done by <strong>${esc(x.actor_name||"System")}, ${esc(x.actor_position||"System")}</strong></div>
                ${x.metadata&&Object.keys(x.metadata).length?`<div class="small text-muted-soft mt-1">${esc(JSON.stringify(x.metadata))}</div>`:""}</div>
              </div>`).join(""):'<div class="text-center py-4 text-muted-soft">No activity recorded yet.</div>';
            syncTl();
        }catch(e){document.getElementById("timelineBody").innerHTML=`<div class="text-danger">${esc(e.message)}</div>`;}
    };


    // ---- deleting app activity ----
    function syncTl(){
        const f=document.getElementById("timelineFooter");
        f.hidden=!canDelete||!tlRows.length;
        document.getElementById("tlDelSel").hidden=!tlSel.size;
        document.getElementById("timelineSel").textContent=tlSel.size?`${tlSel.size} selected`:`${tlRows.length} entr${tlRows.length===1?'y':'ies'} shown`;
    }
    document.getElementById("timelineBody").addEventListener("change",e=>{const c=e.target.closest(".tl-chk"); if(!c) return; c.checked?tlSel.add(c.dataset.id):tlSel.delete(c.dataset.id); syncTl();});
    async function delActivity(payload,title,body,typed){
        const ok=await LKUI.confirm({title,body,confirmText:"Delete permanently",requireText:typed?"DELETE":undefined});
        if(!ok) return false;
        try{ const r=await API.activityLogs.remove({scope:"app",...payload}); if(!r.success) throw new Error(r.message); LKUI.toast(r.message||"Deleted","success"); return true; }
        catch(e){ LKUI.toast(e.message||"Could not delete","danger"); return false; }
    }
    document.getElementById("tlDelSel").addEventListener("click",async()=>{
        if(await delActivity({ids:[...tlSel].map(Number)},`Delete ${tlSel.size} activity entr${tlSel.size===1?'y':'ies'}?`,"They will be removed from this user's timeline for good.")){
            openTimeline(tlUser.id,tlUser.name,tlUser.role); loadUsers(); loadStats();
        }
    });
    document.getElementById("tlDelAll").addEventListener("click",async()=>{
        const key=tlUser.role==="guest"?"guest_id":"tenant_id";
        if(await delActivity({filters:{[key]:tlUser.id},confirm:true},`Clear all activity for ${tlUser.name}?`,"Every recorded activity entry for this user will be removed. This cannot be undone.",true)){
            openTimeline(tlUser.id,tlUser.name,tlUser.role); loadUsers(); loadStats();
        }
    });
    const clearBtn=document.getElementById("clearAppBtn");
    if(clearBtn){
        clearBtn.hidden=!canDelete;
        clearBtn.addEventListener("click",async()=>{
            const days=await LKUI.prompt({title:"Clear app activity",body:"Delete app activity (tenants and guests) older than how many days? Leave 0 to delete ALL app activity that matches the current filters.",label:"Older than (days)",type:"number",value:"90",icon:"bi-eraser",tone:"warn"});
            if(days===null||days===undefined) return;
            const n=Math.max(0,parseInt(days,10)||0);
            const p=params();
            const filters={pg_id:p.pg_id,module:p.module,action:p.action,from:p.from,to:p.to};
            const label=n>0?`older than ${n} days`:"matching the current filters";
            if(await delActivity({filters,older_than_days:n||undefined,confirm:true},"Delete app activity?",`All app activity ${label} will be removed permanently. Admin audit logs are not affected.`,true)){ loadUsers(); loadStats(); }
        });
    }

    window.openMessage=function(id,name){
        activeUser=id;
        document.getElementById("messageRecipient").textContent=`— ${name}`;
        document.getElementById("messageForm").reset();
        messageModal.show();
    };

    document.getElementById("messageForm").addEventListener("submit",async e=>{
        e.preventDefault();
        const btn=e.target.querySelector("button[type=submit]");
        LOADER.show(btn,"Sending...");
        try{
            const r=await API.activityLogs.sendMessage(activeUser,document.getElementById("msgTitle").value,document.getElementById("msgBody").value,document.getElementById("msgSubject").value);
            showToast(r.message||"Message sent successfully.","success");
            messageModal.hide();
            loadUsers(); loadStats();
        }catch(err){showToast(err.message||"Failed to send message.","danger");}
        LOADER.hide(btn);
    });

    ["searchInput","roleFilter","pgFilter","moduleFilter","actionFilter","statusFilter","platformFilter","fromDate","toDate"].forEach(id=>document.getElementById(id)?.addEventListener(id==="searchInput"?"input":"change",id==="searchInput"?LKUI.debounce(()=>{page=1;loadUsers();},350):()=>{page=1;loadUsers();}));
    document.getElementById("clearFilters")?.addEventListener("click",()=>{
        ["searchInput","fromDate","toDate"].forEach(id=>{const el=document.getElementById(id); if(el) el.value="";});
        ["roleFilter","pgFilter","moduleFilter","actionFilter","statusFilter","platformFilter"].forEach(id=>{const el=document.getElementById(id); if(el) el.value="";});
        page=1; loadUsers();
    });
    document.getElementById("prevPage").addEventListener("click",()=>{if(page>1){page--;renderUsers();}});
    document.getElementById("nextPage").addEventListener("click",()=>{page++;renderUsers();});
    document.getElementById("refreshBtn").addEventListener("click",()=>{loadUsers();loadStats();});
    document.getElementById("recheckBtn")?.addEventListener("click", async (ev) => {
        const btn = ev.currentTarget; btn.disabled = true;
        try {
            const r = await API.activityLogs.recheckInstalls();
            if (window.LKUI && LKUI.toast) LKUI.toast(r.message || "Install check complete", "success");
            await loadUsers(); await loadStats();
        } catch (e) { if (window.LKUI && LKUI.toast) LKUI.toast(e.message || "Could not re-check installs", "danger"); }
        btn.disabled = false;
    });
    document.getElementById("exportBtn").addEventListener("click",()=>API.activityLogs.export({...params(),app_status:document.getElementById("statusFilter").value,from:document.getElementById("fromDate").value,to:document.getElementById("toDate").value}));

    loadPGs();
    // Apply URL status filter before first load
    if (_actStatusQs === 'installed' || _actStatusQs === 'not_installed') {
        const el = document.getElementById('statusFilter');
        if (el) el.value = _actStatusQs;
    }
    LKUI.onRefresh(() => Promise.all([loadUsers(), loadStats()]));
    loadUsers(); loadStats();
});