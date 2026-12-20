/* ===== KaizenQ B.Tech Student Hub — Part 2: Hub Agents + expansion tools =====
   Loaded after campusrag-btech.js; uses the window.__BTechHub bridge. */
(function () {
  "use strict";
  var H = window.__BTechHub;
  if (!H) return;
  var B = window.BTech;
  var $ = H.$, esc = H.esc, save = H.save, showTab = H.showTab;
  function state() { return H.getState(); }
  // Local on() helper: hub.html does not load campusrag-app.js (which defines the global on),
  // so bind2 must not rely on it — without this, bind2 threw "on is not defined" and every
  // part-2 control (notes, resume, pomodoro, converter, agent toggles) stayed unbound.
  function on(id, ev, fn) { var e = $(id); if (e) e.addEventListener(ev, fn); }
  var attendance = B.attendance, daysUntil = B.daysUntil, revisionPlan = B.revisionPlan,
      backlogPlan = B.backlogPlan, streakDays = B.streakDays, evaluateHubAgents = B.evaluateHubAgents,
      vivaFromChunks = B.vivaFromChunks, searchFormulas = B.searchFormulas, convertUnit = B.convertUnit,
      convertBase = B.convertBase, cgpaToPercentFormula = B.cgpaToPercentFormula,
      percentToCgpaFormula = B.percentToCgpaFormula, projectIdeas = B.projectIdeas,
      FORMULAS = B.FORMULAS, PROJECTS = B.PROJECTS, QUICK_LINKS = B.QUICK_LINKS, UNITS = B.UNITS,
      STREAMS = B.STREAMS, YEAR_FOCUS = B.YEAR_FOCUS;
  var fmtDate = H.fmtDate, parseDateOnly = H.parseDateOnly;

  /* ---------- Hub Agents (automations) ---------- */
  function runHubAgents() {
    var notes = evaluateHubAgents(state(), new Date());
    notes.forEach(function (n) {
      if (window.CampusAgents && CampusAgents.notify) CampusAgents.notify(n.type, n.title, n.body, { dedupKey: n.dedupKey });
      if (window.CampusAgents && CampusAgents.logActivity) { try { CampusAgents.logActivity(n.agent, n.title, n.body.slice(0, 160)); } catch (e) {} }
    });
    return notes;
  }
  function renderAgentToggles() {
    var defs = [
      ["attendance", "📊 Attendance Agent", "Alerts near 75% + weekly summary"],
      ["examPrep", "⏰ Exam Prep Agent", "Revision nudges, hall-ticket & day-before alerts"],
      ["streak", "🍅 Study Streak Agent", "Streak nudges + weekly progress"],
      ["backlog", "📚 Backlog Agent", "Supplementary countdown + weekly check"],
      ["placement", "💼 Placement Agent", "Weekly targets + internship deadlines"],
      ["cgpa", "🎯 CGPA Goal Agent", "Target tracking + needed SGPA"]
    ];
    $("btechAgentToggles").innerHTML = defs.map(function (d) {
      var onState = state().agents[d[0]] !== false;
      return '<div class="toggle-row"><div><div class="tt">' + d[1] + '</div><div class="td">' + d[2] + '</div></div>' +
        '<span class="switch"><input type="checkbox" data-agent="' + d[0] + '"' + (onState ? " checked" : "") + ' aria-label="' + d[1] + '"><span class="track"></span></span></div>';
    }).join("");
  }

  /* ---------- Today dashboard ---------- */
  function renderToday() {
    var todayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
    var todayClasses = state().timetable.filter(function (c) { return c.day === todayName; }).sort(function (a, b) { return (a.time || "") < (b.time || "") ? -1 : 1; });
    var nextExam = state().exams.filter(function (e) { var d = daysUntil(e.date); return d !== null && d >= 0; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
    var ta = state().attendance.rows.reduce(function (x, r) { return x + (+r.attended || 0); }, 0);
    var tt = state().attendance.rows.reduce(function (x, r) { return x + (+r.total || 0); }, 0);
    var ov = attendance(ta, tt, state().attendance.target);
    var streak = streakDays(state().pomodoro.log, new Date());
    var todayKey = new Date().toISOString().slice(0, 10);
    var todayMin = state().pomodoro.log.filter(function (e) { return e.date === todayKey; }).reduce(function (x, e) { return x + (+e.minutes || 0); }, 0);
    var items = H.placementItems();
    var pDone = items.filter(function (it) { return state().placement.done[it]; }).length;
    var nextOpp = state().opportunities.filter(function (o) { var d = o.deadline ? daysUntil(o.deadline) : null; return d !== null && d >= 0; }).sort(function (a, b) { return a.deadline < b.deadline ? -1 : 1; })[0];
    function card(icon, title, body, tab) {
      return '<div class="stat-card" style="text-align:left"><div class="l" style="font-size:15px;font-weight:900;color:var(--ink)">' + icon + " " + title + '</div><p class="sub" style="margin:6px 0">' + body + '</p><button class="btn btn-ghost btn-small" type="button" data-goto="' + tab + '">Open →</button></div>';
    }
    $("btechTodayGrid").innerHTML =
      card("🗓️", "Today's classes (" + todayName + ")", todayClasses.length ? todayClasses.map(function (c) { return esc(c.time) + " " + esc(c.subject); }).join(" · ") : "No classes today — revision day!", "timetable") +
      card("⏰", "Nearest exam", nextExam ? "<b>" + esc(nextExam.subject) + "</b> in <b>" + daysUntil(nextExam.date) + (daysUntil(nextExam.date) === 1 ? " day" : " days") + "</b> (" + fmtDate(parseDateOnly(nextExam.date)) + ")" : "No exams added yet.", "exams") +
      card("📊", "Attendance", ov.pct === null ? "Add subjects to track attendance." : "<b>" + ov.pct + "%</b> overall — " + (ov.status === "safe" ? "can skip " + ov.canSkip + " more" : !isFinite(ov.needMore) ? state().attendance.target + "% no longer reachable — attend every remaining class" : "attend " + ov.needMore + " more to reach " + state().attendance.target + "%"), "attendance") +
      card("🍅", "Study streak", "<b>" + streak + (streak === 1 ? " day" : " days") + "</b> streak · " + todayMin + " min studied today", "pomodoro") +
      card("💼", "Placement progress", "<b>" + pDone + "/" + items.length + "</b> tasks done" + (nextOpp ? " · Next deadline: " + esc(nextOpp.name) + " (" + daysUntil(nextOpp.deadline) + "d)" : ""), "placement") +
      card("📚", "Backlogs", state().backlogs.length ? state().backlogs.length + (state().backlogs.length === 1 ? " subject" : " subjects") + " in your plan" + (state().suppDate ? " · Supplementary in " + daysUntil(state().suppDate) + (daysUntil(state().suppDate) === 1 ? " day" : " days") : "") : "No backlogs — keep it that way! 🎉", "backlog");
    $("btechTodayGrid").querySelectorAll("[data-goto]").forEach(function (b) { b.addEventListener("click", function () { showTab(b.getAttribute("data-goto")); }); });
  }

  /* ---------- Formulas ---------- */
  function renderFormulas() {
    var cats = ["All"].concat(Array.from(new Set(FORMULAS.map(function (f) { return f.cat; }))));
    var sel = $("btechFormulaCat");
    if (!sel.options.length) sel.innerHTML = cats.map(function (c) { return "<option>" + c + "</option>"; }).join("");
    var list = searchFormulas($("btechFormulaQ").value, sel.value);
    $("btechFormulaList").innerHTML = list.length ? list.map(function (f) {
      return '<div class="btech-item"><div class="btech-item-head"><b>' + esc(f.name) + '</b><span class="btech-chip">' + esc(f.cat) + '</span>' +
        '<button class="btn btn-ghost btn-small" type="button" data-copy="' + esc(f.f) + '">📋 Copy</button></div>' +
        '<p style="margin:6px 0;font-weight:800">' + esc(f.f) + '</p><p class="small">' + esc(f.note) + '</p></div>';
    }).join("") : '<p class="small">No formulas match — try another search.</p>';
    $("btechFormulaList").querySelectorAll("[data-copy]").forEach(function (b) {
      b.addEventListener("click", function () { if (navigator.clipboard) navigator.clipboard.writeText(b.getAttribute("data-copy")); b.textContent = "Copied ✓"; });
    });
  }

  /* ---------- Converter ---------- */
  function renderConverter() {
    var cat = $("btechConvCat").value;
    var units = cat === "temperature" ? ["C", "F", "K"] : Object.keys(UNITS[cat] || {});
    ["btechConvFrom", "btechConvTo"].forEach(function (id, idx) {
      var sel = $(id), cur = sel.value;
      sel.innerHTML = units.map(function (u) { return "<option>" + u + "</option>"; }).join("");
      sel.value = units.indexOf(cur) !== -1 ? cur : units[idx === 0 ? 0 : Math.min(1, units.length - 1)];
    });
    var v = parseFloat($("btechConvVal").value);
    var out = convertUnit(cat, v, $("btechConvFrom").value, $("btechConvTo").value);
    $("btechConvOut").innerHTML = out === null ? "Enter a value to convert." :
      "<b>" + v + " " + esc($("btechConvFrom").value) + " = " + out + " " + esc($("btechConvTo").value) + "</b>";
    var bv = $("btechBaseVal").value;
    var bOut = convertBase(bv, +$("btechBaseFrom").value, +$("btechBaseTo").value);
    var names = { 2: "Binary", 8: "Octal", 10: "Decimal", 16: "Hex" };
    $("btechBaseOut").innerHTML = bOut === null ? "Enter a valid number for the selected base." :
      "<b>" + esc(String(bv).toUpperCase()) + " (" + names[$("btechBaseFrom").value] + ") = " + bOut + " (" + names[$("btechBaseTo").value] + ")</b>" +
      "<br><span class='small'>All bases: Bin " + (convertBase(bv, +$("btechBaseFrom").value, 2) || "—") + " · Oct " + (convertBase(bv, +$("btechBaseFrom").value, 8) || "—") + " · Dec " + (convertBase(bv, +$("btechBaseFrom").value, 10) || "—") + " · Hex " + (convertBase(bv, +$("btechBaseFrom").value, 16) || "—") + "</span>";
    // Percentage <-> CGPA
    var cg = parseFloat($("btechPctCgpa").value), pc = parseFloat($("btechPctPct").value), formula = $("btechPctFormula").value;
    $("btechPctOut").innerHTML =
      (isNaN(cg) ? "" : "CGPA <b>" + cg + "</b> → <b>" + cgpaToPercentFormula(cg, formula) + "%</b> · ") +
      (isNaN(pc) ? "" : "Percentage <b>" + pc + "%</b> → CGPA <b>" + percentToCgpaFormula(pc, formula) + "</b>") +
      ((isNaN(cg) && isNaN(pc)) ? "Enter CGPA or percentage." : "") +
      "<br><span class='small'>Note: conversion rules differ by university — ×9.5 is the most common (CBSE-style), (CGPA−0.75)×10 is used by some universities. Check your university's rule.</span>";
  }

  /* ---------- Projects ---------- */
  function renderProjects() {
    var interests = ["All"].concat(Array.from(new Set(PROJECTS.flatMap(function (p) { return p.tags; }))));
    var sel = $("btechProjInterest");
    if (!sel.options.length) sel.innerHTML = interests.map(function (i) { return "<option>" + i + "</option>"; }).join("");
    var list = projectIdeas(state().stream, state().year, sel.value);
    $("btechProjList").innerHTML = list.map(function (p) {
      return '<div class="btech-item"><div class="btech-item-head"><b>' + esc(p.t) + '</b><span class="btech-chip">' + esc(p.type) + '</span><span class="btech-chip">' + esc(p.d) + '</span></div>' +
        '<p class="small" style="margin:4px 0">Stack: ' + esc(p.stack) + ' · Tags: ' + p.tags.map(esc).join(", ") + '</p></div>';
    }).join("");
  }

  /* ---------- Resume ---------- */
  function resumeHtml() {
    var r = state().resume;
    function lines(t) { return esc(t).replace(/\n/g, "<br>"); }
    return '<div style="font-family:Arial,sans-serif;color:#111;line-height:1.55">' +
      '<div style="margin:0;font-size:26px;font-weight:800;font-family:Sora,Inter,sans-serif">' + esc(r.name || "Your Name") + '</div>' +
      '<p style="margin:2px 0;color:#444">' + esc(r.headline || (state().stream + " · " + (YEAR_FOCUS[state().year] || {}).label)) + '</p>' +
      '<p style="margin:2px 0;color:#444">' + esc(r.email) + (r.phone ? " · " + esc(r.phone) : "") + '</p><hr>' +
      (r.skills ? '<h3 style="margin:12px 0 4px">Skills</h3><p style="margin:0">' + lines(r.skills) + '</p>' : "") +
      (r.projects ? '<h3 style="margin:12px 0 4px">Projects</h3><p style="margin:0">' + lines(r.projects) + '</p>' : "") +
      (r.education ? '<h3 style="margin:12px 0 4px">Education</h3><p style="margin:0">' + lines(r.education) + '</p>' : "") +
      (r.achievements ? '<h3 style="margin:12px 0 4px">Achievements</h3><p style="margin:0">' + lines(r.achievements) + '</p>' : "") +
      '<p style="color:#888;font-size:12px;margin-top:16px">Made with KaizenQ Student Hub · Shaivika Groups</p></div>';
  }
  function renderResume() {
    ["name", "headline", "email", "phone", "skills", "projects", "education", "achievements"].forEach(function (f) {
      var el = $("btechRes_" + f);
      if (el && document.activeElement !== el) el.value = state().resume[f] || "";
    });
    $("btechResumePreview").innerHTML = resumeHtml();
  }
  function printHtml(html) {
    var pc = $("printCard");
    if (!pc) { window.print(); return; }
    pc.innerHTML = html;
    window.print();
    if (window.updatePrintCard) { try { updatePrintCard(); } catch (e) {} }
  }

  /* ---------- Notes ---------- */
  function renderNotes() {
    var q = ($("btechNoteQ").value || "").toLowerCase();
    var list = state().notes.filter(function (n) { return !q || (n.subject + " " + n.title + " " + n.text).toLowerCase().indexOf(q) !== -1; });
    $("btechNoteList").innerHTML = list.length ? list.map(function (n) {
      var i = state().notes.indexOf(n);
      return '<div class="btech-item"><div class="btech-item-head"><b>' + esc(n.title || "Untitled") + '</b><span class="btech-chip">' + esc(n.subject || "General") + '</span></div>' +
        '<p class="small" style="margin:4px 0">' + esc((n.text || "").slice(0, 160)) + (n.text && n.text.length > 160 ? "…" : "") + '</p>' +
        '<div class="row" style="margin-top:4px"><button class="btn btn-primary btn-small" type="button" data-note-ask="' + i + '">🤖 Ask questions on this note</button>' +
        '<button class="btn btn-ghost btn-small" type="button" data-note-viva="' + i + '">🎤 Viva from this note</button>' +
        '<button class="btn btn-ghost btn-small" type="button" data-note-del="' + i + '">✕</button></div></div>';
    }).join("") : '<p class="small">No notes yet — add subject notes below, then ask questions on them with the RAG engine.</p>';
  }

  /* ---------- Exam Toolkit ---------- */
  var EXAM_DAY_CHECK = ["Hall ticket printed + college ID", "Exam centre location checked", "Pens, scale, calculator (if allowed)", "Formula / key-points sheet revised", "Previous year questions practiced", "Sleep 7+ hours the night before", "Reach centre 30 minutes early", "Water bottle + light breakfast"];
  function renderExamToolkit() {
    $("btechExamCheckList").innerHTML = EXAM_DAY_CHECK.map(function (c) {
      return '<label class="btech-check"><input type="checkbox" data-examcheck="' + esc(c) + '"' + (state().examCheck[c] ? " checked" : "") + '> <span>' + esc(c) + '</span></label>';
    }).join("");
  }
  function formatAnswer() {
    var q = $("btechAnsQ").value.trim();
    var pts = $("btechAnsPoints").value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean);
    var marks = $("btechAnsMarks").value;
    if (!q || !pts.length) { $("btechAnsOut").innerHTML = "Enter the question + your key points (one per line)."; return; }
    var html;
    if (marks === "2") {
      html = "<b>2-mark answer format</b> (4–5 lines):<br><b>Q: " + esc(q) + "</b><br>" +
        "Definition: " + esc(pts[0]) + (pts[1] ? "<br>" + esc(pts[1]) : "") +
        "<br><span class='small'>Tip: 2-mark = definition + 1–2 key points + example if asked. No long intro.</span>";
    } else {
      html = "<b>10-mark answer format</b> (1.5–2 pages):<br><b>Q: " + esc(q) + "</b><br><b>Introduction:</b> " + esc(pts[0]) + "<br><b>Diagram / block diagram:</b> (draw neat labelled diagram here)<br>" +
        pts.slice(1).map(function (p, i) { return "<b>" + (i + 1) + ".</b> " + esc(p); }).join("<br>") +
        "<br><b>Conclusion:</b> Summarise in 2 lines + one real application.<br><span class='small'>Tip: headings + diagram + underlined keywords fetch more marks than long paragraphs.</span>";
    }
    $("btechAnsOut").innerHTML = html;
  }

  /* ---------- Lab Record ---------- */
  function labHtml() {
    var exp = $("btechLabExp").value.trim() || "Experiment";
    var subj = $("btechLabSubject").value.trim();
    function sec(title, body) { return '<h3 style="margin:14px 0 4px">' + title + '</h3><p style="margin:0;white-space:pre-wrap">' + esc(body) + '</p>'; }
    return '<div style="font-family:Arial,sans-serif;color:#111;line-height:1.6"><h2 style="text-align:center;margin:0">' + esc(exp) + '</h2>' +
      (subj ? '<p style="text-align:center;color:#444;margin:2px 0">' + esc(subj) + '</p>' : "") + '<hr>' +
      sec("Aim", $("btechLabAim").value || "To perform and verify… (write the aim of the experiment)") +
      sec("Apparatus / Components Required", $("btechLabApp").value || "List all apparatus with specifications…") +
      sec("Theory", $("btechLabTheory").value || "Brief theory with formulas and circuit/block diagram description…") +
      sec("Procedure", $("btechLabProc").value || "1. …\n2. …\n3. …") +
      sec("Observations & Calculations", $("btechLabObs").value || "Tabulate readings; show one sample calculation…") +
      sec("Result", $("btechLabResult").value || "The experiment was performed and the result was verified…") +
      sec("Conclusion", $("btechLabConc").value || "What you learned + real-world application…") +
      '<p style="color:#888;font-size:12px;margin-top:16px">Template by KaizenQ Student Hub · Shaivika Groups — fill in your own readings and words.</p></div>';
  }
  function renderLab() { $("btechLabPreview").innerHTML = labHtml(); }

  /* ---------- Pomodoro ---------- */
  var pomo = { timer: null, mode: "work", left: 25 * 60, running: false };
  function pomoRender() {
    var m = Math.floor(pomo.left / 60), sec = pomo.left % 60;
    $("btechPomoClock").textContent = String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
    $("btechPomoMode").textContent = pomo.mode === "work" ? "🍅 Focus time" : "🌿 Break time";
    $("btechPomoToggle").textContent = pomo.running ? "⏸ Pause" : "▶ Start";
    var streak = streakDays(state().pomodoro.log, new Date());
    var todayKey = new Date().toISOString().slice(0, 10);
    var todayMin = state().pomodoro.log.filter(function (e) { return e.date === todayKey; }).reduce(function (x, e) { return x + (+e.minutes || 0); }, 0);
    var totalMin = state().pomodoro.log.reduce(function (x, e) { return x + (+e.minutes || 0); }, 0);
    $("btechPomoStats").innerHTML = "🔥 Streak: <b>" + streak + (streak === 1 ? " day" : " days") + "</b> · Today: <b>" + todayMin + " min</b> · Total: <b>" + totalMin + " min</b> · Sessions: " + state().pomodoro.log.length;
    $("btechPomoLog").innerHTML = state().pomodoro.log.slice(-7).reverse().map(function (e) {
      return '<div class="btech-plan-day">🍅 ' + esc(e.date) + ' — ' + e.minutes + ' min' + (e.subject ? " · " + esc(e.subject) : "") + '</div>';
    }).join("") || '<p class="small">No sessions yet — start your first Pomodoro!</p>';
    $("btechPomoWork").value = state().pomodoro.workMin;
    $("btechPomoBreak").value = state().pomodoro.breakMin;
  }
  function pomoTick() {
    pomo.left--;
    if (pomo.left <= 0) {
      clearInterval(pomo.timer); pomo.running = false;
      if (pomo.mode === "work") {
        state().pomodoro.log.push({ date: new Date().toISOString().slice(0, 10), minutes: state().pomodoro.workMin, subject: $("btechPomoSubject").value.trim() });
        save();
        if (window.CampusAgents && CampusAgents.notify) CampusAgents.notify("study", "🍅 Pomodoro complete!", state().pomodoro.workMin + " focused minutes logged. Take a " + state().pomodoro.breakMin + "-minute break.", {});
        pomo.mode = "break"; pomo.left = state().pomodoro.breakMin * 60;
      } else {
        pomo.mode = "work"; pomo.left = state().pomodoro.workMin * 60;
        if (window.CampusAgents && CampusAgents.notify) CampusAgents.notify("study", "🌿 Break over", "Ready for the next focus session?", {});
      }
      pomoRender(); renderToday(); runHubAgents();
      return;
    }
    pomoRender();
  }

  /* ---------- Quick Links ---------- */
  function renderLinks() {
    $("btechLinkList").innerHTML = QUICK_LINKS.map(function (l) {
      return '<div class="btech-item"><div class="btech-item-head"><b>' + esc(l.name) + '</b><a class="btn btn-ghost btn-small" href="' + esc(l.url) + '" target="_blank" rel="noopener">Open ↗</a></div><p class="small" style="margin:4px 0">' + esc(l.desc) + ' · ' + esc(l.url) + '</p></div>';
    }).join("");
  }


  var _bound2 = false;
  function bind2() {
    if (_bound2) return;
    _bound2 = true;
    // Agent toggles
    on("btechAgentToggles", "change", function (e) {
      var k = e.target.getAttribute("data-agent");
      if (k) { state().agents[k] = e.target.checked; save(); if (e.target.checked) runHubAgents(); }
    });
    on("btechRunAgents", "click", function () {
      var notes = runHubAgents();
      $("btechAgentMsg").textContent = notes.length ? "Agents checked: " + notes.length + " update(s) sent to your Notification Center 🔔" : "Agents checked — all good, nothing new to alert.";
    });

    // Formulas
    on("btechFormulaQ", "input", renderFormulas);
    on("btechFormulaCat", "change", renderFormulas);

    // Converter
    ["btechConvCat", "btechConvFrom", "btechConvTo", "btechConvVal", "btechBaseFrom", "btechBaseTo", "btechBaseVal", "btechPctCgpa", "btechPctPct", "btechPctFormula"].forEach(function (id) {
      $(id).addEventListener("input", renderConverter);
      $(id).addEventListener("change", renderConverter);
    });

    // Projects
    on("btechProjInterest", "change", renderProjects);

    // Resume
    ["name", "headline", "email", "phone", "skills", "projects", "education", "achievements"].forEach(function (f) {
      $("btechRes_" + f).addEventListener("input", function () { state().resume[f] = this.value; save(); renderResume(); });
    });
    on("btechResumePrint", "click", function () { printHtml(resumeHtml()); });

    // Notes
    on("btechNoteAdd", "click", function () {
      var text = $("btechNoteText").value.trim();
      if (!text) { $("btechNoteMsg").textContent = "Paste note text first."; return; }
      state().notes.push({ subject: $("btechNoteSubject").value.trim(), title: $("btechNoteTitle").value.trim() || "Untitled", text: text, updatedAt: new Date().toISOString() });
      $("btechNoteText").value = ""; $("btechNoteTitle").value = ""; $("btechNoteMsg").textContent = "Saved ✓";
      save(); renderNotes();
    });
    on("btechNoteQ", "input", renderNotes);
    on("btechNoteList", "click", function (e) {
      var ask = e.target.getAttribute("data-note-ask"), viva = e.target.getAttribute("data-note-viva"), del = e.target.getAttribute("data-note-del");
      if (del !== null) { state().notes.splice(+del, 1); save(); renderNotes(); }
      if (ask !== null) {
        var n = state().notes[+ask];
        var doc = $("doc");
        if (doc && n) { doc.value = n.text; doc.dispatchEvent(new Event("input", { bubbles: true })); if (typeof analyzeDocument === "function") analyzeDocument(); var demo = $("demo"); if (demo && demo.scrollIntoView) demo.scrollIntoView({ behavior: "smooth" }); }
        else if (n) { try { localStorage.setItem("campusrag_pending_doc", n.text); } catch (e) {} window.location.href = "app.html#demo"; }
      }
      if (viva !== null) {
        var n2 = state().notes[+viva];
        if (n2) { $("btechVivaText").value = n2.text; showTab("viva"); H.generateViva(); }
      }
    });

    // Exam toolkit
    on("btechImpGen", "click", function () {
      var ch = H.currentChunks();
      if (!ch.length) { $("btechImpList").innerHTML = '<p class="small">Load notes in the Live Demo or Notes Organizer first.</p>'; return; }
      var qs = vivaFromChunks(ch, 12);
      $("btechImpList").innerHTML = qs.length ? qs.map(function (v, i) {
        return '<div class="btech-item"><b>Important Q' + (i + 1) + '. ' + esc(v.q) + '</b><details><summary>Answer points (from your notes)</summary><p class="sub" style="margin:8px 0">' + esc(v.answer) + '</p><p class="small">Source: ' + esc(v.source) + '</p></details></div>';
      }).join("") : '<p class="small">No clear concepts found in this document.</p>';
    });
    on("btechAnsFormat", "click", formatAnswer);
    on("btechExamCheckList", "change", function (e) {
      var k = e.target.getAttribute("data-examcheck");
      if (k) { state().examCheck[k] = e.target.checked; save(); }
    });

    // Lab
    ["btechLabExp", "btechLabSubject", "btechLabAim", "btechLabApp", "btechLabTheory", "btechLabProc", "btechLabObs", "btechLabResult", "btechLabConc"].forEach(function (id) {
      $(id).addEventListener("input", renderLab);
    });
    on("btechLabPrint", "click", function () { printHtml(labHtml()); });

    // Pomodoro
    on("btechPomoToggle", "click", function () {
      if (pomo.running) { clearInterval(pomo.timer); pomo.running = false; }
      else { pomo.timer = setInterval(pomoTick, 1000); pomo.running = true; }
      pomoRender();
    });
    on("btechPomoReset", "click", function () {
      clearInterval(pomo.timer); pomo.running = false; pomo.mode = "work"; pomo.left = state().pomodoro.workMin * 60; pomoRender();
    });
    on("btechPomoWork", "input", function () { state().pomodoro.workMin = Math.max(1, +this.value || 25); if (!pomo.running && pomo.mode === "work") pomo.left = state().pomodoro.workMin * 60; save(); pomoRender(); });
    on("btechPomoBreak", "input", function () { state().pomodoro.breakMin = Math.max(1, +this.value || 5); save(); pomoRender(); });

    // Supplementary date (backlog agent)
    on("btechBacklogSupp", "change", function () { state().suppDate = this.value; save(); runHubAgents(); });

  }
  window.__BTechHub2 = {
    renderAll: function () {
      renderToday(); renderAgentToggles(); renderFormulas(); renderConverter(); renderProjects();
      renderResume(); renderNotes(); renderExamToolkit(); renderLab(); pomoRender(); renderLinks();
    },
    bind: bind2,
    runHubAgents: runHubAgents
  };
  // If part 1 already initialized (script order safety), refresh.
  if (H.ready) {
    try { bind2(); window.__BTechHub2.renderAll(); } catch (e) {}
  }
})();
