/* CampusRAG Admin panel logic (externalised for CSP). */
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
let token=sessionStorage.getItem("cr_admin_token")||"";
let csrf=sessionStorage.getItem("cr_admin_csrf")||"";
const SCRIPTS={
 1:"Hi! Nenu Shaivika Groups team nundi. CampusRAG Tutor gurinchi adiginanduku thanks 🙏\nMeeru student aa, Class Rep (CR) aa, leka college staff aa?\n60 seconds lo demo chupistanu — mee college notice PDF unte pampandi, live ga answer chupistanu.",
 2:"Hi [Name], okka chinna tip: ee month lo chala colleges lo exam fee deadlines unnayi — miss ayithe late fee kattali.\nCampusRAG mee notice ni chadivi, deadline mundu WhatsApp lo remind chestundi.\nRepu 10 nimishalu free demo chudandi — mee own document tho ne. Time cheppandi, nenu ready chestanu.",
 3:"[Name], mee kosam launch offer: Student Pro ₹99/month matrame (first 200 members ki 12 months price lock), 7-day money-back kuda undi.\nFree plan tho start cheyandi — nachakapothe cancel cheyochu, risk ledu.\nStart: campusrag-tutor-shaivika.vercel.app — UPI tho 1 minute lo ayipothundi. Nenemaina help kavala?",
 4:"Hi [Name], CampusRAG lo kotha B.Tech Student Hub vachindi — attendance calculator, CGPA planner, viva prep anni free. Try cheyandi: campusrag-tutor-shaivika.vercel.app"
};
async function api(url,opts={}){let r;try{r=await fetch(url,{...opts,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(csrf?{"x-csrf-token":csrf}:{})}});}catch(e){return{status:0,d:{ok:false,error:"Network error — the admin API is unreachable. Check your connection and try again."}};}const d=await r.json().catch(()=>({}));if(d&&d.csrf){csrf=d.csrf;sessionStorage.setItem("cr_admin_csrf",csrf);}if(r.status===401&&!url.includes("action=login")){showLogin("Session expired — log in again.");}return{status:r.status,d};}
function showLogin(msg){$("loginCard").style.display="";$("panel").style.display="none";$("logoutBtn").style.display="none";$("rtPill").textContent="🔒 Locked";if(msg)$("loginMsg").textContent=msg;}
function showPanel(){$("loginCard").style.display="none";$("panel").style.display="";$("logoutBtn").style.display="";$("rtPill").textContent="🟢 Admin live";loadDash();loadCrm();loadTasks();loadHealth();}
$("loginBtn").addEventListener("click",async()=>{
  const r=await api("/api/admin?action=login",{method:"POST",body:JSON.stringify({username:$("loginUser").value.trim(),password:$("loginPass").value})});
  if(r.d.ok){token=r.d.token;csrf=r.d.csrf||"";sessionStorage.setItem("cr_admin_token",token);sessionStorage.setItem("cr_admin_csrf",csrf);$("loginPass").value="";showPanel();}
  else $("loginMsg").textContent="⚠️ "+(r.d.error||"Login failed.");
});
$("logoutBtn").addEventListener("click",async()=>{await api("/api/admin?action=logout",{method:"POST",body:"{}"});token="";csrf="";sessionStorage.removeItem("cr_admin_token");sessionStorage.removeItem("cr_admin_csrf");showLogin("Logged out.");});
const ADMIN_TABS=["dash","crm","tasks","contacts","ops","content","coupons"];
function selectAdminTab(b,focus){
  document.querySelectorAll("[data-tab]").forEach(x=>{const on=x===b;x.classList.toggle("active",on);x.setAttribute("aria-selected",on?"true":"false");x.tabIndex=on?0:-1;});
  ADMIN_TABS.forEach(t=>$("tab-"+t).style.display=t===b.dataset.tab?"":"none");
  if(focus)b.focus();
  if(b.dataset.tab==="contacts")loadContacts(); if(b.dataset.tab==="ops"){loadHealth();loadOutbox();loadActivity();}
  if(b.dataset.tab==="content")loadAnnouncement();
  if(b.dataset.tab==="coupons")loadCoupons();
}
document.querySelectorAll("[data-tab]").forEach(b=>{
  b.setAttribute("role","tab"); b.setAttribute("aria-controls","tab-"+b.dataset.tab);
  if(!b.id)b.id="admintab-"+b.dataset.tab;
  const panel=$("tab-"+b.dataset.tab);
  if(panel){panel.setAttribute("role","tabpanel");panel.setAttribute("aria-labelledby",b.id);}
  b.addEventListener("click",()=>selectAdminTab(b,false));
  b.addEventListener("keydown",e=>{
    const tabs=[...document.querySelectorAll("[data-tab]")]; const i=tabs.indexOf(b);
    if(e.key==="ArrowRight"){e.preventDefault();selectAdminTab(tabs[(i+1)%tabs.length],true);}
    else if(e.key==="ArrowLeft"){e.preventDefault();selectAdminTab(tabs[(i-1+tabs.length)%tabs.length],true);}
    else if(e.key==="Home"){e.preventDefault();selectAdminTab(tabs[0],true);}
    else if(e.key==="End"){e.preventDefault();selectAdminTab(tabs[tabs.length-1],true);}
  });
});
{const first=document.querySelector("[data-tab].active")||document.querySelector("[data-tab]"); if(first){document.querySelectorAll("[data-tab]").forEach(x=>{const on=x===first;x.setAttribute("aria-selected",on?"true":"false");x.tabIndex=on?0:-1;});}}
const card=(n,l)=>`<div class="stat"><div class="n">${n}</div><div class="l">${l}</div></div>`;
async function loadDash(){
  const[ops,rev,crm]=await Promise.all([api("/api/admin-ops"),api("/api/admin-stats"),api("/api/crm?action=dashboard")]);
  const o=ops.d,r=rev.d,c=crm.d;
  $("dashStats").innerHTML=card(o.userCount??"—","Users")+card(o.questionsToday??"—","Questions today")+card(o.notificationsTotal??"—","Notifications sent")+card(o.agentRunsToday??"—","Agent runs today")+card(o.hubOwners??"—","Hub students")+card("₹"+((r.mrrReal||0).toLocaleString("en-IN")),"Real MRR")+card(r.activeSubscribers??"—","Paying subscribers")+card((c.totals&&c.totals.leads)??"—","CRM leads");
  $("dashNote").textContent="Payments: "+(r.paymentsMode||"—")+" · Next automation: "+(o.nextRunAt?new Date(o.nextRunAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"—")+" · Updated "+new Date().toLocaleTimeString("en-IN");
  if(c.ok){const t=c.totals;$("crmStats").innerHTML=card(t.leadsToday,"Leads today")+card(t.leadsWeek,"Leads this week")+card(t.demosBooked,"Demos in pipeline")+card(t.won,"Won")+card("₹"+t.wonValue.toLocaleString("en-IN"),"Won value")+card(t.overdueTasks,"Overdue follow-ups")+card(t.staleLeads,"Stale leads");
  $("crmSources").innerHTML="<b>Sources:</b> "+Object.entries(c.bySource).map(([k,v])=>esc(k)+" ("+v+")").join(" · ")+"<br><b>Stages:</b> "+Object.entries(c.byStage).map(([k,v])=>esc(k)+" ("+v+")").join(" · ");
  $("overdueBadge").style.display=t.overdueTasks?"":"none";$("overdueBadge").textContent=t.overdueTasks;}
  const fb=(o.feedback||[]).slice(0,8),nps=o.nps||[];
  $("feedbackBox").innerHTML=(nps.length?`<p><b>Helpfulness:</b> ${(nps.reduce((s,x)=>s+x.stars,0)/nps.length).toFixed(1)}★ (${nps.length} surveys)</p>`:"")+(fb.length?fb.map(f=>`<div>${f.rating>0?"👍":"👎"} ${esc(f.question||"")} ${f.comment?"— “"+esc(f.comment)+"”":""}</div>`).join(""):"No feedback yet.");
  $("contactMsgs").innerHTML=(o.contacts&&o.contacts.length)?o.contacts.map(c=>`<div style="border-bottom:1px solid var(--line);padding:8px 0"><b>${esc(c.name)}</b> &lt;${esc(c.email)}&gt; · ${esc(c.topic||"")}<br>${esc(c.message)}</div>`).join(""):"No contact messages yet.";
}
$("dashRefresh").addEventListener("click",loadDash);
setInterval(()=>{if($("panel").style.display!=="none"&&!document.hidden){loadDash();}},30000);

let LEADS=[],STAGES=[],RULES={};
async function loadCrm(){
  const r=await api("/api/crm?action=leads");if(!r.d.ok)return;
  LEADS=r.d.leads;STAGES=r.d.stages;RULES=r.d.stageRules||{};
  $("pipeline").innerHTML=STAGES.map(st=>`<div class="col"><h4>${esc(st)} (${LEADS.filter(l=>l.stage===st).length})</h4><div class="rule">${esc(RULES[st]||"")}</div>${LEADS.filter(l=>l.stage===st).map(l=>`<div class="lead" data-lead="${l.id}"><b>${esc(l.name||l.phone||l.email)}</b><div class="meta">${esc(l.type)} · ${esc(l.source)}${l.keyword?" · "+esc(l.keyword):""}<br>${esc(l.phone||"")} ${esc(l.email||"")}${l.value?"<br>₹"+Number(l.value).toLocaleString("en-IN"):""}</div><select data-move="${l.id}">${STAGES.map(s2=>`<option ${s2===l.stage?"selected":""}>${esc(s2)}</option>`).join("")}</select></div>`).join("")||'<p class="small">No leads here.</p>'}</div>`).join("");
  document.querySelectorAll("[data-move]").forEach(sel=>sel.addEventListener("change",async e=>{e.stopPropagation();const r2=await api("/api/crm?action=move-stage",{method:"POST",body:JSON.stringify({id:sel.dataset.move,stage:sel.value})});$("crmMsg").textContent=r2.d.ok?"✅ Moved to "+sel.value:"⚠️ Move failed";loadCrm();loadDash();}));
  document.querySelectorAll("[data-lead]").forEach(el=>el.addEventListener("click",e=>{if(e.target.tagName!=="SELECT")openLead(el.dataset.lead);}));
}
async function openLead(id){
  const r=await api("/api/crm?action=lead-detail&id="+encodeURIComponent(id));if(!r.d.ok)return;
  const l=r.d.lead;$("leadDetail").style.display="";
  $("ldTitle").textContent="🎯 "+(l.name||l.phone||l.email)+" — "+l.stage;
  const wa=l.phone?`<a class="btn small" target="_blank" rel="noopener" href="https://wa.me/${String(l.phone).replace(/\D/g,"").replace(/^(\d{10})$/,"91$1")}?text=${encodeURIComponent((SCRIPTS[1]||"").replace("[Name]",l.name||""))}">💬 WhatsApp Touch 1</a>`:"";
  $("ldBody").innerHTML=`<p class="small">${esc(l.type)} · ${esc(l.source)} · ${esc(l.phone||"")} · ${esc(l.email||"")} · Value ₹${Number(l.value||0).toLocaleString("en-IN")}<br>Stage exit rule: ${esc(RULES[l.stage]||"")}</p>
  <div class="row">${wa}<button class="btn ghost small" id="ldDemo">📅 Mark Demo Booked</button><button class="btn ghost small" id="ldCoupon">🎟️ Create personal coupon</button><span class="small" id="ldCouponMsg"></span></div>
  ${(r.d.couponRedemptions||[]).length?`<h4>🎟️ Coupon usage</h4>${r.d.couponRedemptions.map(x=>`<div>${esc(x.code)} — saved ₹${Number(x.discount||0).toLocaleString("en-IN")} on ${esc(x.plan)} (paid ₹${Number(x.amountPaid||0).toLocaleString("en-IN")}) · ${new Date(x.at).toLocaleString("en-IN")}</div>`).join("")}`:""}
  <h4>Tasks</h4>${(r.d.tasks||[]).map(t=>`<div>${t.status==="done"?"✅":"⏳"} ${esc(t.label)} — due ${new Date(t.dueAt).toLocaleString("en-IN")} ${t.status!=="done"?`<button class="btn ghost small" data-task="${t.id}" data-label="${esc(t.label)}">Done</button>`:""}</div>`).join("")||"<p class=small>No tasks.</p>"}
  <h4>Payments (Cashfree subscriptions)</h4>${(r.d.payments||[]).length?r.d.payments.map(p=>`<div>💳 ${esc(p.plan)} · ${esc(p.status)}</div>`).join(""):"<p class=small>No linked subscription yet.</p>"}
  <h4>Timeline</h4><div class="timeline">${(r.d.activities||[]).map(a=>`<div><span class="badge">${esc(a.kind)}</span> ${esc(a.text)}<br><span class="small">${new Date(a.createdAt).toLocaleString("en-IN")}</span></div>`).join("")}</div>
  <div class="row" style="margin-top:10px"><input id="ldNote" placeholder="Add note / call outcome…" style="flex:1;min-width:200px"><button class="btn small" id="ldNoteBtn">Add note</button></div>`;
  $("ldDemo").addEventListener("click",async()=>{await api("/api/crm?action=move-stage",{method:"POST",body:JSON.stringify({id,stage:"Demo Booked"})});loadCrm();openLead(id);});
  $("ldCoupon").addEventListener("click",async()=>{const m=$("ldCouponMsg");m.textContent="Creating…";const r2=await api("/api/coupon?action=lead-coupon",{method:"POST",body:JSON.stringify({leadId:id,type:"percent",value:10})});if(r2.d.ok){m.innerHTML=`✅ Code <b>${esc(r2.d.coupon.code)}</b> (${esc(r2.d.summary)}, 30 days) ${r2.d.whatsappUrl?`<a target="_blank" rel="noopener" href="${r2.d.whatsappUrl}">💬 Send on WhatsApp</a>`:""}`;loadCoupons();}else m.textContent="⚠️ "+(r2.d.error||"Failed");});
  $("ldNoteBtn").addEventListener("click",async()=>{await api("/api/crm?action=add-activity",{method:"POST",body:JSON.stringify({leadId:id,kind:"note",text:$("ldNote").value})});openLead(id);});
  document.querySelectorAll("[data-task]").forEach(b=>b.addEventListener("click",async()=>{await api("/api/crm?action=complete-task",{method:"POST",body:JSON.stringify({id:b.dataset.task,leadId:id,label:b.dataset.label})});openLead(id);loadTasks();}));
  $("leadDetail").scrollIntoView({behavior:"smooth"});
}
$("addLeadBtn").addEventListener("click",()=>{$("addLeadForm").style.display=$("addLeadForm").style.display==="none"?"":"none";});
$("nlSave").addEventListener("click",async()=>{
  const r=await api("/api/crm?action=create-lead",{method:"POST",body:JSON.stringify({name:$("nlName").value,phone:$("nlPhone").value,email:$("nlEmail").value,type:$("nlType").value,source:$("nlSource").value,value:+$("nlValue").value||0})});
  $("crmMsg").textContent=r.d.ok?"✅ Lead added — Touch 1 task created + admin notified.":"⚠️ "+(r.d.error||"Failed");loadCrm();loadDash();loadTasks();
});
$("csvFile").addEventListener("change",async e=>{
  const f=e.target.files[0];if(!f)return;const text=await f.text();
  const lines=text.trim().split(/\r?\n/);const head=lines[0].split(",").map(h=>h.trim().toLowerCase().replace(/"/g,""));
  const rows=lines.slice(1).map(line=>{const cells=line.split(",").map(c=>c.trim().replace(/^"|"$/g,""));const o={};head.forEach((h,i)=>o[h]=cells[i]||"");return{name:o.name||"",phone:o.phone||"",email:o.email||"",type:o.type||"student",source:o.source||"csv-import",value:+o.value||0};}).filter(r=>r.name||r.phone||r.email);
  const r=await api("/api/crm?action=import",{method:"POST",body:JSON.stringify({rows})});
  $("crmMsg").textContent=r.d.ok?`✅ Imported ${r.d.created} lead(s).`:"⚠️ Import failed";loadCrm();
});
$("exportBtn").addEventListener("click",async()=>{
  const r=await api("/api/crm?action=export");if(!r.d.ok)return;
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([r.d.csv],{type:"text/csv"}));a.download="campusrag-crm-leads.csv";a.click();
});
async function loadTasks(){
  const r=await api("/api/crm?action=tasks");if(!r.d.ok)return;
  const leadMap={};LEADS.forEach(l=>leadMap[l.id]=l);
  const pending=r.d.tasks.filter(t=>t.status==="pending");
  $("taskList").innerHTML=pending.length?`<table><tr><th>Task</th><th>Lead</th><th>Due</th><th>WhatsApp</th><th></th></tr>${pending.map(t=>{const l=leadMap[t.leadId]||{};const script=(SCRIPTS[t.touch]||SCRIPTS[4]).replace("[Name]",l.name||"");const wa=l.phone?`<a target="_blank" rel="noopener" href="https://wa.me/${String(l.phone).replace(/\D/g,"").replace(/^(\d{10})$/,"91$1")}?text=${encodeURIComponent(script)}">💬 Send</a>`:"—";return`<tr class="${t.overdue?"overdue":""}"><td>${esc(t.label)} ${t.overdue?'<span class="badge red">OVERDUE</span>':""}</td><td>${esc(l.name||l.phone||t.leadId)}</td><td>${new Date(t.dueAt).toLocaleString("en-IN")}</td><td>${wa}</td><td><button class="btn ghost small" data-done="${t.id}" data-lead="${t.leadId}" data-label="${esc(t.label)}">Done</button></td></tr>`;}).join("")}</table>`:"<p class=small>No pending follow-ups. 🎉</p>";
  document.querySelectorAll("[data-done]").forEach(b=>b.addEventListener("click",async()=>{await api("/api/crm?action=complete-task",{method:"POST",body:JSON.stringify({id:b.dataset.done,leadId:b.dataset.lead,label:b.dataset.label})});loadTasks();loadDash();}));
}
async function loadContacts(){
  const r=await api("/api/crm?action=contacts");if(!r.d.ok)return;
  $("contactList").innerHTML=r.d.contacts.length?`<table><tr><th>Name</th><th>Type</th><th>Phone</th><th>Email</th><th>Source</th></tr>${r.d.contacts.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.type)}</td><td>${esc(c.phone||"")}</td><td>${esc(c.email||"")}</td><td>${esc(c.source||"")}</td></tr>`).join("")}</table>`:"<p class=small>No contacts yet — add a lead or book a demo from the app.</p>";
}
async function loadHealth(){
  const r=await api("/api/health");const d=r.d;if(!d.ok)return;
  $("healthBox").innerHTML=`<div class="grid">${card(d.cron.lastStatus,"Cron status")}${card(d.cron.runCount,"Cron runs")}${card(d.email.providerConfigured?d.email.provider:"Queued","Email mode")}${card(d.email.outbox.deadLetter,"Emails need attention")}${card(d.push.fcmConfigured?"Ready":"Client-ready","FCM push")}</div><p class="small">Last run: ${d.cron.lastRunAt?new Date(d.cron.lastRunAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"—"} · Next: ${new Date(d.cron.nextRunAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} · Last results: ${d.cron.lastReport?d.cron.lastReport.notificationsCreated+" notifications, "+d.cron.lastReport.pushSent+" push sent":"—"}</p>`;
}
$("healthBtn").addEventListener("click",loadHealth);
$("cronBtn").addEventListener("click",async()=>{$("cronMsg").textContent="Running…";const r=await api("/api/admin/cron",{method:"POST",body:"{}"});$("cronMsg").textContent=r.d.ok?`✅ Done: ${r.d.notificationsCreated} notifications, ${r.d.deduped} deduped, ${r.d.pushSent} push sent.`:"⚠️ "+(r.d.error||"Failed");loadHealth();loadDash();});
async function loadOutbox(){
  const r=await api("/api/outbox");if(!r.d.ok){$("outboxBox").innerHTML="<p class=small>"+esc(r.d.error||"Unavailable")+"</p>";return;}
  $("outboxBox").innerHTML=(r.d.providerConfigured?"<p class=small>✅ Email provider connected — sends immediately.</p>":"<p class=small>📬 No provider yet — emails queue honestly (never faked). Connect Resend free (2 min) to send.</p>")+(r.d.items.length?`<table><tr><th>To</th><th>Kind</th><th>Status</th><th>When</th><th></th></tr>${r.d.items.map(m=>`<tr class="${m.deadLetter?"overdue":""}"><td>${esc(m.to)}</td><td>${esc(m.kind)}</td><td>${esc(m.status)}${m.deadLetter?' <span class="badge red">DEAD-LETTER</span>':""}</td><td>${new Date(m.createdAt).toLocaleString("en-IN")}</td><td><button class="btn ghost small" data-retry="${m.id}">Retry</button></td></tr>`).join("")}</table>`:"<p class=small>Outbox empty.</p>");
  document.querySelectorAll("[data-retry]").forEach(b=>b.addEventListener("click",async()=>{const r2=await api("/api/outbox",{method:"POST",body:JSON.stringify({id:b.dataset.retry})});alert(r2.d.note||r2.d.status||"Retry attempted");loadOutbox();}));
}
async function loadActivity(){
  const r=await fetch("/api/agent-log?limit=20").then(x=>x.json()).catch(()=>({}));
  $("activityBox").innerHTML=(r.entries&&r.entries.length)?r.entries.map(a=>`<div style="padding:6px 0;border-bottom:1px solid var(--line)">🤖 <b>${esc(a.agent)}:</b> ${esc(a.action)}<br><span class="small">${esc(a.detail||"")} · ${new Date(a.createdAt).toLocaleString("en-IN")}</span></div>`).join(""):"<p class=small>No agent activity yet.</p>";
}
async function loadAnnouncement(){
  const r=await api("/api/announcement");if(r.d.ok){$("annText").value=r.d.announcement.text||"";$("annActive").checked=Boolean(r.d.announcement.active);}
}
$("annSave").addEventListener("click",async()=>{const r=await api("/api/announcement",{method:"POST",body:JSON.stringify({text:$("annText").value,active:$("annActive").checked})});$("annMsg").textContent=r.d.ok?"✅ Saved — live on the app now.":"⚠️ Save failed";});

/* ---------- Coupons & Offers ---------- */
let COUPONS=[], editingCode=null;
function cpMsg(t){$("couponMsg").textContent=t;}
async function loadCoupons(){
  const r=await api("/api/coupon?action=list");if(!r.d.ok){$("couponList").innerHTML="<p class=small>"+esc(r.d.error||"Unavailable")+"</p>";return;}
  COUPONS=r.d.coupons;const t=r.d.totals;
  $("couponStats").innerHTML=card(t.activeCoupons,"Active coupons")+card(t.liveOffers,"Live offers")+card(t.redemptions,"Redemptions")+card("₹"+t.revenue.toLocaleString("en-IN"),"Coupon revenue")+card("₹"+t.discountGiven.toLocaleString("en-IN"),"Discount given");
  $("couponList").innerHTML=COUPONS.length?`<table><tr><th>Code</th><th>Discount</th><th>Plans</th><th>Used</th><th>Revenue</th><th>Validity</th><th>Status</th><th>Actions</th></tr>${COUPONS.map(c=>{
    const now=Date.now();const live=c.active!==false&&(!c.startsAt||new Date(c.startsAt).getTime()<=now)&&(!c.endsAt||new Date(c.endsAt).getTime()>=now);
    const status=c.active===false?'<span class="badge red">OFF</span>':live?'<span class="badge green">LIVE</span>':'<span class="badge amber">SCHEDULED/ENDED</span>';
    const plans=(c.plans&&c.plans.length)?c.plans.join(", "):"all paid";
    const valid=(c.startsAt?new Date(c.startsAt).toLocaleDateString("en-IN"):"now")+" → "+(c.endsAt?new Date(c.endsAt).toLocaleDateString("en-IN"):"no end");
    return`<tr><td><b>${esc(c.code)}</b>${c.isOffer?' <span class="badge">📣 OFFER</span>':""}${c.campaign?`<br><span class="small">${esc(c.campaign)}</span>`:""}${c.leadId?`<br><span class="small">personal · lead</span>`:""}</td><td>${esc(c.summary)}</td><td>${esc(plans)}</td><td>${c.usedCount}${c.usageLimit?" / "+c.usageLimit:""}</td><td>₹${Number(c.revenue||0).toLocaleString("en-IN")}<br><span class="small">−₹${Number(c.discountGiven||0).toLocaleString("en-IN")}</span></td><td>${valid}</td><td>${status}</td>
    <td><button class="btn ghost small" data-cp-copy="${esc(c.code)}">📋 Copy</button> <button class="btn ghost small" data-cp-edit="${esc(c.code)}">✏️ Edit</button> <button class="btn ghost small" data-cp-toggle="${esc(c.code)}">${c.active===false?"▶ Activate":"⏸ Deactivate"}</button> <button class="btn ghost small" data-cp-del="${esc(c.code)}">🗑</button></td></tr>`;}).join("")}</table>`:"<p class=small>No coupons yet — create your first one above. 🚀 WELCOME50 is a good start.</p>";
  const reds=r.d.recentRedemptions||[];
  $("redemptionList").innerHTML=reds.length?`<table><tr><th>Code</th><th>Plan</th><th>Paid</th><th>Saved</th><th>Customer</th><th>When</th></tr>${reds.map(x=>`<tr><td><b>${esc(x.code)}</b></td><td>${esc(x.plan)}</td><td>₹${Number(x.amountPaid||0).toLocaleString("en-IN")}</td><td>₹${Number(x.discount||0).toLocaleString("en-IN")}</td><td>${esc(x.email||x.ownerId||"")}</td><td>${new Date(x.at).toLocaleString("en-IN")}</td></tr>`).join("")}</table>`:"<p class=small>No redemptions yet.</p>";
  document.querySelectorAll("[data-cp-copy]").forEach(b=>b.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(b.dataset.cpCopy);cpMsg("📋 Copied "+b.dataset.cpCopy);}catch(e){cpMsg(b.dataset.cpCopy);}}));
  document.querySelectorAll("[data-cp-toggle]").forEach(b=>b.addEventListener("click",async()=>{const r2=await api("/api/coupon?action=toggle",{method:"POST",body:JSON.stringify({code:b.dataset.cpToggle})});cpMsg(r2.d.ok?"✅ Updated "+b.dataset.cpToggle:"⚠️ Failed");loadCoupons();}));
  document.querySelectorAll("[data-cp-del]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Delete coupon "+b.dataset.cpDel+"? Redemption history stays."))return;const r2=await api("/api/coupon?action=delete",{method:"POST",body:JSON.stringify({code:b.dataset.cpDel})});cpMsg(r2.d.ok?"🗑 Deleted":"⚠️ Failed");loadCoupons();}));
  document.querySelectorAll("[data-cp-edit]").forEach(b=>b.addEventListener("click",()=>{const c=COUPONS.find(x=>x.code===b.dataset.cpEdit);if(c)fillCouponForm(c);}));
}
function toLocalInput(iso){if(!iso)return"";const d=new Date(iso);const p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+"T"+p(d.getHours())+":"+p(d.getMinutes());}
function fillCouponForm(c){
  editingCode=c.code;$("couponForm").style.display="";$("couponFormTitle").textContent="Edit coupon "+c.code;
  $("cpCode").value=c.code;$("cpCode").disabled=true;$("cpType").value=c.type;$("cpValue").value=c.value;$("cpCampaign").value=c.campaign||"";
  document.querySelectorAll(".cpPlan").forEach(x=>x.checked=(c.plans||[]).includes(x.value));
  $("cpUsageLimit").value=c.usageLimit||0;$("cpPerUser").value=c.perUserLimit===undefined?1:c.perUserLimit;
  $("cpStarts").value=toLocalInput(c.startsAt);$("cpEnds").value=toLocalInput(c.endsAt);
  $("cpIsOffer").checked=Boolean(c.isOffer);$("cpOfferFields").style.display=c.isOffer?"":"none";
  $("cpOfferTitle").value=c.offerTitle||"";$("cpOfferText").value=c.offerText||"";$("cpActive").checked=c.active!==false;
  $("couponForm").scrollIntoView({behavior:"smooth"});
}
function resetCouponForm(offer){
  editingCode=null;$("couponForm").style.display="";$("couponFormTitle").textContent=offer?"📣 Release a public offer":"Create coupon";
  $("cpCode").value="";$("cpCode").disabled=false;$("cpType").value="percent";$("cpValue").value="";$("cpCampaign").value="";
  document.querySelectorAll(".cpPlan").forEach(x=>x.checked=false);
  $("cpUsageLimit").value=0;$("cpPerUser").value=1;$("cpStarts").value="";$("cpEnds").value="";
  $("cpIsOffer").checked=Boolean(offer);$("cpOfferFields").style.display=offer?"":"none";
  $("cpOfferTitle").value="";$("cpOfferText").value="";$("cpActive").checked=true;
  $("couponForm").scrollIntoView({behavior:"smooth"});
}
$("couponNewBtn").addEventListener("click",()=>resetCouponForm(false));
$("offerNewBtn").addEventListener("click",()=>resetCouponForm(true));
$("cpCancelBtn").addEventListener("click",()=>{$("couponForm").style.display="none";editingCode=null;});
$("cpIsOffer").addEventListener("change",e=>{$("cpOfferFields").style.display=e.target.checked?"":"none";});
$("cpGenBtn").addEventListener("click",async()=>{const r=await api("/api/coupon?action=generate&prefix="+encodeURIComponent(($("cpCampaign").value||"SAVE").replace(/\s+/g,"").slice(0,8)||"SAVE"));if(r.d.ok)$("cpCode").value=r.d.code;});
$("cpSaveBtn").addEventListener("click",async()=>{
  const body={code:$("cpCode").value.trim(),type:$("cpType").value,value:+$("cpValue").value||0,campaign:$("cpCampaign").value.trim(),
    plans:[...document.querySelectorAll(".cpPlan")].filter(x=>x.checked).map(x=>x.value),
    usageLimit:+$("cpUsageLimit").value||0,perUserLimit:+$("cpPerUser").value||0,
    startsAt:$("cpStarts").value?new Date($("cpStarts").value).toISOString():null,
    endsAt:$("cpEnds").value?new Date($("cpEnds").value).toISOString():null,
    isOffer:$("cpIsOffer").checked,offerTitle:$("cpOfferTitle").value.trim(),offerText:$("cpOfferText").value.trim(),active:$("cpActive").checked};
  const action=editingCode?"update":"create";
  const r=await api("/api/coupon?action="+action,{method:"POST",body:JSON.stringify(body)});
  if(r.d.ok){cpMsg("✅ Saved "+r.d.coupon.code+" — "+r.d.summary+(r.d.coupon.isOffer?" · banner is live on Home + Pricing":""));$("couponForm").style.display="none";editingCode=null;loadCoupons();}
  else cpMsg("⚠️ "+(r.d.error||"Save failed"));
});
$("welcomeBtn").addEventListener("click",async()=>{
  const r=await api("/api/coupon?action=create",{method:"POST",body:JSON.stringify({code:"WELCOME50",type:"percent",value:50,plans:["pro","classrep"],usageLimit:200,perUserLimit:1,campaign:"Launch",isOffer:true,offerTitle:"🚀 Launch Offer — 50% off",offerText:"First 200 students · Student Pro & Class Rep · UPI accepted · 7-day money-back",active:true})});
  cpMsg(r.d.ok?"🚀 WELCOME50 is LIVE — banner showing on Home + Pricing!":"⚠️ "+(r.d.error||"Failed"));loadCoupons();
});

(async()=>{const r=await api("/api/admin?action=me");if(r.d.ok)showPanel();else showLogin();})();
