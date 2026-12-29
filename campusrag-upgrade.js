
/* ===== Competition upgrade: multi-doc, timetable, fee calculator, planner+.ics, receipt, Judge Tour, dark mode, PWA ===== */
function fmtMoney(n, cur){ const loc = cur==="Rs. " ? "en-IN" : "en-US"; return (cur||"Rs. ") + Math.round(n).toLocaleString(loc); }
function parseAmount(v){ const n = parseInt(String(v).replace(/[^0-9]/g,""),10); return isNaN(n)?0:n; }
function lateFeeRule(text){
  const m = text.match(/late fee of (?:Rs\.?|₹|INR)\s*([\d,]+)\s*per\s*(week|day|month)/i);
  if(m) return {amount: parseAmount(m[1]), per: m[2].toLowerCase()};
  return {amount: 500, per: "week"};
}
function timetableRows(text){
  const rows = [];
  sentences(text).forEach(s=>{
    const dates = extractDates(s); if(!dates.length) return;
    const clean = s.trim().replace(/\s+/g," ");
    let event = clean.replace(/^[^:]{0,40}:\s*/,"");
    if(event.length > 110) event = event.slice(0,110) + "…";
    dates.forEach(d=>rows.push({event, date:d.date, label:d.label, source:clean}));
  });
  const seen = new Set();
  return rows.filter(r=>{ const k=r.label+"|"+r.event.slice(0,40); if(seen.has(k)) return false; seen.add(k); return true; }).sort((a,b)=>a.date-b.date);
}
function plannerTasks(alerts){
  const tasks = [];
  const add = (date, title, detail)=>{ const d=new Date(date); tasks.push({date:d, title, detail}); };
  alerts.forEach(a=>{
    const base = new Date(a.date);
    const minus = n=>{ const d=new Date(base); d.setDate(d.getDate()-n); return d; };
    add(minus(7), "Prepare: " + a.label + " " + a.dateLabel, "Check documents and amount. Source: " + a.sentence.slice(0,120));
    add(minus(3), "Final check: " + a.label + " " + a.dateLabel, "Confirm payment method / application is ready.");
    add(minus(1), "Tomorrow: " + a.label + " " + a.dateLabel, "Last full day — complete it today if possible.");
    add(base, "⏰ " + a.label + " " + a.dateLabel, a.sentence.slice(0,140));
  });
  return tasks.sort((x,y)=>x.date-y.date);
}
function icsEscape(t){ return String(t).replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\n/g,"\\n"); }
function icsDate(d){ const p=n=>String(n).padStart(2,"0"); return d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+"T090000"; }
function buildICS(tasks){
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//CampusRAG Tutor//Deadline Planner//EN"];
  tasks.forEach((t,i)=>{
    lines.push("BEGIN:VEVENT","UID:campusrag-"+Date.now()+"-"+i+"@campusrag-tutor","DTSTAMP:"+icsDate(new Date()),"DTSTART:"+icsDate(t.date),"SUMMARY:"+icsEscape(t.title),"DESCRIPTION:"+icsEscape(t.detail+" — CampusRAG Tutor"),"BEGIN:VALARM","TRIGGER:-PT9H","ACTION:DISPLAY","DESCRIPTION:"+icsEscape(t.title),"END:VALARM","END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
let _lastAlerts = [];
function renderUpgradePanels(text, alerts, amounts){
  _lastAlerts = alerts || [];
  // Timetable
  const tt = $("timetable");
  if(tt){
    const rows = text ? timetableRows(text) : [];
    tt.innerHTML = rows.length
      ? `<table class="tt"><tr><th>Event (from document)</th><th>Date</th><th>Days left</th></tr>${rows.map(r=>{ const dl=daysLeftText(r.date); return `<tr><td>${esc(r.event)}</td><td><b>${esc(r.label)}</b></td><td>${dl.txt}</td></tr>`; }).join("")}</table><p class="small">${rows.length} dated events extracted automatically from your document(s).</p>`
      : '<p class="small">Add a document — every dated event becomes a timetable row.</p>';
  }
  // Fee calculator inputs
  const sel = $("calcAmount");
  if(sel){
    const prev = sel.value;
    sel.innerHTML = amounts && amounts.length ? amounts.map(a=>`<option value="${parseAmount(a)}">${esc(a)}</option>`).join("") : '<option value="">Add a document first</option>';
    if(prev) sel.value = prev;
    const rule = lateFeeRule(text || "");
    if(!$("calcLate").dataset.touched) $("calcLate").value = rule.amount;
    $("calcLate").dataset.per = rule.per;
    const pay = _lastAlerts.find(a=>a.label==="Pay before") || _lastAlerts[0];
    if(pay && !$("calcDue").dataset.touched){ const d=pay.date; $("calcDue").value = d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
    if(!$("calcPay").value){ const t=new Date(); $("calcPay").value = t.getFullYear()+"-"+String(t.getMonth()+1).padStart(2,"0")+"-"+String(t.getDate()).padStart(2,"0"); }
    runCalc();
  }
  // Planner
  const pl = $("planner");
  if(pl){
    const tasks = plannerTasks(_lastAlerts);
    pl.innerHTML = tasks.length
      ? tasks.map(t=>`<div class="plan-item"><span class="plan-date">${t.date.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}</span><span><b>${esc(t.title)}</b><br><span class="small">${esc(t.detail)}</span></span></div>`).join("")
      : '<p class="small">Your deadline plan appears here — prepare, check, and pay steps for every date in the document.</p>';
  }
}
function runCalc(){
  const out = $("calcOut"); if(!out) return;
  const amount = parseAmount($("calcAmount").value);
  const dueV = $("calcDue").value, payV = $("calcPay").value;
  if(!amount || !dueV || !payV){ out.textContent = "Load a document to calculate the exact payable amount."; return; }
  const due = new Date(dueV+"T00:00:00"), pay = new Date(payV+"T00:00:00");
  const latePer = parseAmount($("calcLate").value); const per = $("calcLate").dataset.per || "week";
  const daysLate = Math.max(0, Math.round((pay-due)/86400000));
  let units = 0;
  if(daysLate>0){ units = per==="day" ? daysLate : (per==="month" ? Math.ceil(daysLate/30) : Math.ceil(daysLate/7)); }
  const lateFee = units * latePer;
  const cur = (typeof currencyOf==="function") ? currencyOf($("calcAmount").selectedOptions && $("calcAmount").selectedOptions[0] ? $("calcAmount").selectedOptions[0].textContent : "") : "Rs. ";
  out.innerHTML = daysLate===0
    ? `✅ On time — no late fee.<br><span class="total">Total payable: ${fmtMoney(amount,cur)}</span><br><span class="small">Pay on or before ${due.toLocaleDateString("en-IN",{day:"numeric",month:"long",year:"numeric"})}.</span>`
    : `⚠️ ${daysLate} ${daysLate === 1 ? "day" : "days"} late = ${units} ${per}${units === 1 ? "" : "s"} × ${fmtMoney(latePer,cur)} late fee = <b>${fmtMoney(lateFee,cur)}</b><br><span class="total">Total payable: ${fmtMoney(amount+lateFee,cur)}</span><br><span class="small">Fee ${fmtMoney(amount,cur)} + late fee ${fmtMoney(lateFee,cur)}. Late-fee rule read from your document (editable above).</span>`;
}
["calcAmount","calcDue","calcPay","calcLate"].forEach(id=>{ const el=$(id); if(el) el.addEventListener("input",()=>{ el.dataset.touched="1"; runCalc(); }); });
on("icsBtn", "click", ()=>{
  const tasks = plannerTasks(_lastAlerts);
  if(!tasks.length){ toast("Add a document with deadlines first"); return; }
  const blob = new Blob([buildICS(tasks)], {type:"text/calendar"});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "campusrag-deadlines.ics"; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 3000);
  toast("✅ Calendar reminders downloaded — open the file to add them");
});

/* ---------- Answer receipt (verifiable proof) ---------- */
function receiptIdFor(r){
  const base = r.q + "|" + (r.answerText||"") + "|" + (r.ranked||[]).map(c=>c.text).join("|") + "|" + (r.confidence||0);
  let h1 = 5381, h2 = 52711;
  for(let i=0;i<base.length;i++){ const c = base.charCodeAt(i); h1 = ((h1*33) ^ c) >>> 0; h2 = ((h2*31) + c) >>> 0; }
  return "CR-" + h1.toString(36).toUpperCase() + "-" + h2.toString(36).toUpperCase();
}
let _receiptTime = "";
function renderReceipt(){
  const box = $("receiptBox"); if(!box) return;
  if(!lastResult || lastResult.noAnswer){ box.innerHTML = ""; return; }
  _receiptTime = new Date().toLocaleString("en-IN",{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"});
  const rid = receiptIdFor(lastResult);
  lastResult.receiptId = rid;
  box.innerHTML = `<div class="receipt" role="status">
    <b>🧾 Answer Receipt — verifiable proof</b><br>
    Receipt ID: <span class="rid">${rid}</span> · ${_receiptTime}<br>
    Question: ${esc(lastResult.q)}<br>
    Confidence: <b>${lastResult.confidence}%</b> · Sources: ${lastResult.ranked.length} chunk(s) from ${[...new Set(lastResult.ranked.map(c=>c.doc))].map(esc).join(", ")}<br>
    <span class="small">Show this receipt to anyone — the ID is computed from the exact question, answer and source lines, so any change breaks the ID.</span><br>
    <button class="btn btn-ghost btn-small" id="verifyBtn" type="button" style="margin-top:8px">✓ Verify this receipt</button>
    <span class="small" id="verifyOut"></span>
  </div>`;
  on("verifyBtn", "click", ()=>{
    const recomputed = receiptIdFor(lastResult);
    $("verifyOut").textContent = recomputed === lastResult.receiptId ? " ✅ Verified — ID matches the answer and sources exactly." : " ❌ Mismatch — content changed after receipt.";
  });
}
on("receiptBtn", "click", ()=>{
  if(!lastResult || lastResult.noAnswer){ toast("Ask a question with an answer first"); return; }
  if(window.SaaS && !SaaS.guardFeature("shareAnswers","Answer receipt PDF")){ renderReceipt(); return; }
  renderReceipt();
  const a = translateAnswer(lastResult.answerText);
  const s = lastResult.ranked.map((c,i)=>`<div class="src"><b>[${i+1}]</b> [${esc(c.doc||"Document")}] ${esc(c.text)}</div>`).join("");
  $("printCard").innerHTML = `<h1><img src="assets/logo.svg" alt="" width="44" height="44" style="vertical-align:middle;border-radius:10px"> CampusRAG Tutor — Answer Receipt</h1><p><b>Receipt ID:</b> ${lastResult.receiptId} · ${_receiptTime}</p><p><b>Question:</b> ${esc(lastResult.q)}</p><p><b>Answer:</b> ${esc(a)}</p><p><b>Confidence:</b> ${lastResult.confidence}% (${esc(lastResult.confLabel)})</p><h3>Sources (exact lines used)</h3>${s}<p style="color:#666">Verify: open CampusRAG Tutor, load the same document, ask the same question — the receipt ID must match. Built by Shaivika Groups · KaizenQ</p>`;
  window.print();
});

/* ---------- Multi-document UI ---------- */
function renderDocSlots(){
  const box = $("docSlots"); if(!box) return;
  if(!extraDocs.length){ box.innerHTML = '<span class="small">Only the main document is active. Add another to ask across documents.</span>'; return; }
  box.innerHTML = extraDocs.map((d,i)=>`<div class="doc-slot"><span><span class="doc-badge ${i===0?"b2":"b3"}">Doc ${i+2}</span><span class="dn">${esc(d.name)}</span> <span class="small">· ${words(d.text).length} words</span></span><button class="btn btn-ghost btn-small" type="button" data-rm="${i}">✕ Remove</button></div>`).join("");
  box.querySelectorAll("[data-rm]").forEach(b=>b.addEventListener("click",()=>{ extraDocs.splice(+b.dataset.rm,1); renderDocSlots(); analyzeDocument(); renderMap(); toast("Document removed"); }));
}
function addExtraDoc(name, text, meta){
  if(window.SaaS && !SaaS.guardFeature("multiDoc","Multi-document ask")) return;
  if(extraDocs.length >= 2){ toast("Maximum 3 documents — remove one first"); return; }
  if(extraDocs.some(d=>d.name===name)){ toast("That document is already added"); return; }
  extraDocs.push({name, text, meta: meta||null}); renderDocSlots(); analyzeDocument(); renderMap();
  toast("✅ Added: " + name + " — now ask across all documents");
}
on("addExamBtn", "click", ()=>addExtraDoc("Exam Timetable — Nov 2027", EXAM_SAMPLE));
on("addHostelBtn", "click", ()=>addExtraDoc("Hostel & Mess Rules 2027-28", HOSTEL_SAMPLE));
on("file2", "change", async e=>{
  const f = e.target.files[0]; if(!f) return;
  if(/\.(jpe?g|png|webp|heic)$/i.test(f.name) || (f.type||"").startsWith("image/")){
    toast("Photo OCR is not available yet — upload a text PDF or paste the text"); e.target.value=""; return;
  }
  if(!/\.(txt|md|pdf)$/i.test(f.name)){ toast("Please choose a .txt, .md or .pdf file"); e.target.value=""; return; }
  try{
    let text = "", meta = null;
    if(f.name.toLowerCase().endsWith(".pdf")){
      try{ await loadPdfJs(); }catch(e){}
      if(window.pdfjsLib && window.CampusSafeguards){
        const out = await CampusSafeguards.extractPdf(f, pdfjsLib);
        text = out.text; meta = out.meta;
        if(meta.quality==="unreadable"){ toast("Scanned/image PDF: no readable text layer and no OCR yet — paste the text instead"); e.target.value=""; return; }
        if(meta.warning) toast("⚠️ "+meta.warning);
      }
    } else { text = await f.text(); }
    if(text.trim().length < 20){ toast("Could not read text from that file"); return; }
    addExtraDoc(f.name.replace(/\.[^.]+$/,""), text, meta);
  }catch(err){ toast("Could not read that file"); }
  e.target.value = "";
});

/* ---------- Dark mode ---------- */
function applyTheme(t){
  document.documentElement.setAttribute("data-theme", t);
  try{ localStorage.setItem("campusrag_theme", t); }catch(e){}
  setText("themeBtn", t==="dark" ? "☀️ Light" : "🌙 Dark");
  var _mt=document.querySelector('meta[name="theme-color"]'); if(_mt) _mt.setAttribute("content", t==="dark" ? "#0b1020" : "#6d28d9");
}
on("themeBtn", "click", ()=>applyTheme(document.documentElement.getAttribute("data-theme")==="dark" ? "light" : "dark"));
window.__crShellBound = 1; /* theme+install bound here; campusrag-motion.js shell block skips */
(function(){ let t = "light"; try{ t = localStorage.getItem("campusrag_theme") || "light"; }catch(e){} applyTheme(t); })(); /* Light is the default theme; dark only via the toggle */

/* ---------- PWA: service worker + install ---------- */
let _installPrompt = null;
window.addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); _installPrompt = e; const b = $("installBtn"); if(b) b.style.display = ""; });
on("installBtn", "click", async ()=>{ if(!_installPrompt) return; _installPrompt.prompt(); try{ await _installPrompt.userChoice; }catch(e){} _installPrompt = null; const b = $("installBtn"); if(b) b.style.display = "none"; });
if("serviceWorker" in navigator){ window.addEventListener("load", ()=>{ navigator.serviceWorker.register("firebase-messaging-sw.js").catch(()=>{}); }); }

/* ---------- Keyboard shortcut ---------- */
document.addEventListener("keydown", e=>{
  const q = $("q");
  if(e.key === "/" && q && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){ e.preventDefault(); q.focus(); }
  const tb = $("tourBox");
  if(e.key === "Escape" && tb && tb.classList.contains("show")) endTour();
});

/* ---------- 60-Second Judge Tour ---------- */
const TOUR = [
  {t:"1 · One real problem", x:"Students miss fee deadlines buried in long PDFs. Watch CampusRAG solve it live — first, we load a real college notice plus an exam timetable (multi-document).", hl:"#demo", act:()=>{ $("doc").value = SAMPLE; analyzeDocument(); if(!extraDocs.length) addExtraDoc("Exam Timetable — Nov 2027", EXAM_SAMPLE); }},
  {t:"2 · Smart intelligence + alerts", x:"The app instantly detects document types, fees and dates across BOTH documents — and shows deadline alerts with days left, an auto-built timetable, a fee calculator and a study planner.", hl:"#smart", act:()=>{ $("smart").scrollIntoView({behavior:"smooth",block:"start"}); }},
  {t:"3 · Ask across documents", x:"Now a real student question. TF-IDF semantic retrieval searches every chunk of every document and ranks the evidence.", hl:"#q", act:()=>{ $("q").value = "What is the CSE tuition fee, the last date to pay, and when is the Data Structures examination?"; ask(); }},
  {t:"4 · Proof, not promises", x:"The answer carries a confidence meter, matched keywords, exact source lines labelled by document, and a retrieval map. Save it as a verifiable Answer Receipt — any change breaks the receipt ID.", hl:"#receiptBox", act:()=>{ renderReceipt(); const r=$("receiptBox"); if(r) r.scrollIntoView({behavior:"smooth",block:"center"}); }},
  {t:"5 · Telugu + honest answers", x:"One tap switches the answer to Telugu for students who need it. And when the document has no answer, the app says so instead of guessing — try it.", hl:"#answer", act:()=>{ setLang("te"); setTimeout(()=>{ $("q").value="What is the college bus route to the airport?"; ask(); }, 1200); }},
  {t:"6 · From answer to action", x:"Deadlines become a planner with prepare/check/pay steps and downloadable calendar reminders (.ics). The fee calculator shows the exact payable amount with late-fee math from the document itself.", hl:"#planner", act:()=>{ setLang("en"); $("q").value="What is the CSE tuition fee and the last date to pay?"; ask(); const pl=$("planner"); if(pl) pl.scrollIntoView({behavior:"smooth",block:"center"}); }},
  {t:"7 · Your turn", x:"That is CampusRAG Tutor: real-time problem solver, full-stack with Firebase, installable as an app, honest by design. Paste your own college document and ask anything.", hl:"#doc", act:()=>{ $("doc").scrollIntoView({behavior:"smooth",block:"center"}); }}
];
let _tourI = 0, _tourTimer = null;
function tourShow(i){
  _tourI = Math.max(0, Math.min(TOUR.length-1, i));
  const st = TOUR[_tourI];
  $("tourStep").textContent = "Judge Tour · Step " + (_tourI+1) + " of " + TOUR.length;
  $("tourTitle").textContent = st.t;
  $("tourText").textContent = st.x;
  $("tourFill").style.width = Math.round((_tourI+1)/TOUR.length*100) + "%";
  $("tourNext").textContent = _tourI === TOUR.length-1 ? "✓ Finish" : "Next →";
  document.querySelectorAll(".tour-hl").forEach(el=>el.classList.remove("tour-hl"));
  try{ st.act(); }catch(e){}
  const target = document.querySelector(st.hl);
  if(target){ target.classList.add("tour-hl"); setTimeout(()=>target.scrollIntoView({behavior:"smooth",block:"center"}), 350); }
  clearTimeout(_tourTimer);
  if(_tourI < TOUR.length-1) _tourTimer = setTimeout(()=>tourShow(_tourI+1), 6500);
}
function endTour(){ window.__tourDemo = false; clearTimeout(_tourTimer); const tb = $("tourBox"); if(tb) tb.classList.remove("show"); document.querySelectorAll(".tour-hl").forEach(el=>el.classList.remove("tour-hl")); const back = $("tourBtn") || $("onboardTourBtn"); if(back) back.focus(); }
function startTour(){
  // The tour demos live Tutor elements (#doc/#demo/#smart) that exist only on
  // the Tutor page — from any other page, go there and run the real demo.
  if(!$("doc")){ location.href = "/app?tour=1"; return; }
  window.__tourDemo = true;
  const tb = $("tourBox"); if(tb){ tb.setAttribute("aria-modal", "true"); tb.classList.add("show"); }
  tourShow(0);
  const nx = $("tourNext"); if(nx) nx.focus();
}
on("tourBtn", "click", startTour);
on("onboardTourBtn", "click", startTour);
on("tourNext", "click", ()=>{ if(_tourI === TOUR.length-1){ endTour(); toast("🎉 Tour complete — now try your own document!"); } else tourShow(_tourI+1); });
on("tourBack", "click", ()=>tourShow(_tourI-1));
on("tourExit", "click", endTour);

/* ---------- Shareable answer links + PWA shortcuts ---------- */
function showSharedAnswer(){
  const m = location.hash.match(/#a=([A-Za-z0-9_-]+)/); if(!m) return;
  try{
    const payload = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g,"+").replace(/_/g,"/")))));
    const banner = $("sharedBanner");
    if(banner) banner.innerHTML = `<div class="shared-banner">🔗 <b>Shared answer</b> — someone shared this CampusRAG answer with you. Question: “${esc(payload.q||"")}”</div>`;
    const ans = $("answer");
    if(payload.no){ ans.className="answer warn pop"; ans.textContent="This document does not mention that."; }
    else { ans.className="answer pop"; ans.textContent = payload.a || ""; }
    $("sources").innerHTML = (payload.s||[]).map((c,i)=>`<div class="source"><b>[${i+1}]</b> <span class="doc-badge">${esc(c.d||"Document")}</span>${c.p?`<span class="page-ref">p. ${c.p}</span>`:""}<br>${esc(c.t||"")}</div>`).join("") || "<p class='small'>No sources in this shared answer.</p>";
    if(payload.c){ $("confWrap").style.display="block"; setText("confPct", payload.c + "% · shared"); requestAnimationFrame(()=>{ $("confFill").style.width = payload.c + "%"; }); $("whyText").innerHTML = "<b>Shared answer</b> — confidence and sources travelled with the link. Load the same document below to verify it yourself."; }
    $("q").value = payload.q || "";
    document.querySelector("#demo").scrollIntoView({behavior:"smooth"});
  }catch(e){}
}
/* init */
renderDocSlots();
analyzeDocument();
showSharedAnswer();
(function(){
  const params = new URLSearchParams(location.search);
  const docEl = $("doc");
  if(params.get("demo")==="sample"){
    if(!docEl){ location.replace("/app?demo=sample"); return; }
    if(!docEl.value.trim()){ docEl.value=SAMPLE; analyzeDocument(); }
  }
  if(params.get("tour")==="1"){ setTimeout(startTour, 600); }
})();
