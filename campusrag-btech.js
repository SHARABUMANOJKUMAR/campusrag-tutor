/* ===== CampusRAG Tutor — B.Tech Student Hub =====
   Real-time problem solvers for ALL students: every branch (CSE, ECE, EEE,
   MECH, CIVIL, IT, AI/DS and more), every year (1st–4th), Diploma and
   Degree (B.Sc / B.Com / BA). Core calculators are FREE for everyone.
   Only the AI viva generator has a free daily limit (Pro = unlimited).
   Pure math functions are exported for Node tests (module.exports guard). */
(function () {
  "use strict";

  /* ---------- Pure calculators (testable) ---------- */

  // Attendance: current %, classes that can be skipped, classes needed.
  function attendance(attended, total, targetPct) {
    attended = Math.max(0, Math.floor(+attended || 0));
    total = Math.max(0, Math.floor(+total || 0));
    var p = Math.min(100, Math.max(1, +targetPct || 75)) / 100;
    if (total === 0) return { pct: null, canSkip: 0, needMore: 0, status: "no-data" };
    // attended can never exceed total; clamp so a typo (60/50) cannot
    // produce a >100% attendance figure. Note: when target is 100% and a
    // class was already missed, needMore is Infinity (unreachable) —
    // message sites must special-case it instead of printing it.
    attended = Math.min(attended, total);
    var pct = (attended / total) * 100;
    var canSkip = 0, needMore = 0;
    if (pct >= p * 100) {
      canSkip = Math.max(0, Math.floor(attended / p - total));
      // guard float edge: verify skipping canSkip still keeps >= target
      while (canSkip > 0 && (attended / (total + canSkip)) * 100 < p * 100 - 1e-9) canSkip--;
    } else {
      needMore = Math.ceil((p * total - attended) / (1 - p));
      while ((attended + needMore) / (total + needMore) < p - 1e-12) needMore++;
      while (needMore > 0 && (attended + needMore - 1) / (total + needMore - 1) >= p - 1e-12) needMore--;
    }
    return {
      pct: Math.round(pct * 100) / 100,
      canSkip: canSkip,
      needMore: needMore,
      status: pct >= p * 100 ? "safe" : "short"
    };
  }

  var GRADE_POINTS = { "O": 10, "A+": 9, "A": 8, "B+": 7, "B": 6, "C": 5, "P": 4, "F": 0, "AB": 0 };
  function gradePoints(g) {
    if (g === null || g === undefined || g === "") return null;
    var n = parseFloat(g);
    if (!isNaN(n) && String(g).trim() !== "" && /^[0-9.]+$/.test(String(g).trim())) return Math.min(10, Math.max(0, n));
    var key = String(g).trim().toUpperCase();
    return Object.prototype.hasOwnProperty.call(GRADE_POINTS, key) ? GRADE_POINTS[key] : null;
  }

  // subjects: [{credits, grade}] -> SGPA (10-point)
  function sgpa(subjects) {
    var pts = 0, cr = 0;
    (subjects || []).forEach(function (s) {
      var c = parseFloat(s.credits) || 0;
      var g = gradePoints(s.grade);
      if (c > 0 && g !== null) { pts += c * g; cr += c; }
    });
    if (cr === 0) return { sgpa: null, credits: 0, points: 0 };
    return { sgpa: Math.round((pts / cr) * 100) / 100, credits: cr, points: Math.round(pts * 100) / 100 };
  }

  // semesters: [{credits, sgpa}] -> CGPA
  function cgpa(semesters) {
    var pts = 0, cr = 0;
    (semesters || []).forEach(function (s) {
      var c = parseFloat(s.credits) || 0;
      var g = parseFloat(s.sgpa);
      if (c > 0 && !isNaN(g)) { pts += c * g; cr += c; }
    });
    if (cr === 0) return { cgpa: null, credits: 0, points: 0 };
    return { cgpa: Math.round((pts / cr) * 100) / 100, credits: cr, points: Math.round(pts * 100) / 100 };
  }

  function cgpaToPercent(c, factor) {
    var f = parseFloat(factor) || 9.5;
    var v = parseFloat(c);
    if (isNaN(v)) return null;
    return Math.round(v * f * 100) / 100;
  }
  function percentToCgpa(pct, factor) {
    var f = parseFloat(factor) || 9.5;
    var v = parseFloat(pct);
    if (isNaN(v) || f === 0) return null;
    return Math.round((v / f) * 100) / 100;
  }

  // What SGPA is needed next semester to reach a target CGPA?
  function neededSgpa(targetCgpa, doneCredits, earnedPoints, nextCredits) {
    var t = parseFloat(targetCgpa), dc = parseFloat(doneCredits) || 0,
        ep = parseFloat(earnedPoints) || 0, nc = parseFloat(nextCredits) || 0;
    if (isNaN(t) || nc <= 0) return { needed: null, status: "no-data" };
    var needed = (t * (dc + nc) - ep) / nc;
    if (needed <= 0) return { needed: 0, status: "already" };
    if (dc > 0 && ep / dc >= t) return { needed: Math.round(needed * 100) / 100, status: "above" };
    if (needed > 10) return { needed: Math.round(needed * 100) / 100, status: "impossible" };
    return { needed: Math.round(needed * 100) / 100, status: "ok" };
  }

  function parseDateOnly(s) {
    if (!s) return null;
    var d = new Date(s + "T00:00:00");
    return isNaN(d.getTime()) ? null : d;
  }
  function daysUntil(dateStr, today) {
    var d = parseDateOnly(dateStr);
    if (!d) return null;
    var t = today ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : new Date();
    t = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    return Math.round((d - t) / 86400000);
  }
  function fmtDate(d) {
    return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }

  // Revision plan: spread topics over days before exam; last day = mock + light revision.
  function revisionPlan(examDateStr, topics, today) {
    var exam = parseDateOnly(examDateStr);
    if (!exam) return [];
    var t = today ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : new Date();
    t = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    var days = Math.round((exam - t) / 86400000);
    var list = (topics || []).map(function (x) { return String(x).trim(); }).filter(Boolean);
    if (days < 0) return [{ date: fmtDate(exam), label: "Exam day passed", items: [] }];
    if (days === 0) return [{ date: fmtDate(exam), label: "Exam today — light revision only", items: list.slice(0, 3) }];
    var studyDays = Math.max(1, days - 1); // keep last day for mock
    var plan = [];
    if (!list.length) list = ["Unit 1", "Unit 2", "Unit 3", "Unit 4", "Unit 5"];
    var perDay = Math.ceil(list.length / studyDays);
    var idx = 0;
    for (var i = 0; i < studyDays && idx < list.length; i++) {
      var d = new Date(t.getTime() + i * 86400000);
      var items = list.slice(idx, idx + perDay);
      idx += perDay;
      plan.push({ date: fmtDate(d), label: i === 0 ? "Start today" : "Study day " + (i + 1), items: items });
    }
    var mockDay = new Date(exam.getTime() - 86400000);
    if (days >= 2) plan.push({ date: fmtDate(mockDay), label: "Mock test + weak topics", items: ["Previous year questions", "Formula / key-points sheet", "Sleep early"] });
    plan.push({ date: fmtDate(exam), label: "🎯 Exam day", items: ["Revise only key points", "Reach centre 30 min early"] });
    return plan;
  }

  var DIFF_WEIGHT = { easy: 1, medium: 2, hard: 3 };
  // Backlogs: [{subject, credits, difficulty, topics}] -> priority + schedule
  function backlogPlan(backlogs, hoursPerDay, startDate, supplementaryDateStr) {
    var hpd = Math.max(0.5, parseFloat(hoursPerDay) || 2);
    var start = startDate ? new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate()) : new Date();
    start = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    var scored = (backlogs || []).map(function (b) {
      var cr = parseFloat(b.credits) || 3;
      var dw = DIFF_WEIGHT[String(b.difficulty || "medium").toLowerCase()] || 2;
      var topics = Math.max(1, parseInt(b.topics, 10) || 5);
      var hours = topics * (1 + dw * 0.5); // harder topics take longer
      return {
        subject: b.subject || "Subject", credits: cr, difficulty: b.difficulty || "medium",
        topics: topics, score: cr * 3 + dw * 2, hours: Math.round(hours * 10) / 10,
        days: Math.max(1, Math.ceil(hours / hpd))
      };
    }).sort(function (a, b) { return b.score - a.score; });
    var cursor = new Date(start.getTime());
    scored.forEach(function (s, i) {
      s.priority = i + 1;
      s.from = fmtDate(cursor);
      var end = new Date(cursor.getTime() + (s.days - 1) * 86400000);
      s.to = fmtDate(end);
      cursor = new Date(end.getTime() + 86400000);
    });
    var totalDays = scored.reduce(function (a, s) { return a + s.days; }, 0);
    var finish = scored.length ? new Date(start.getTime() + (totalDays - 1) * 86400000) : start;
    var suppDays = supplementaryDateStr ? daysUntil(supplementaryDateStr, start) : null;
    return {
      items: scored, totalDays: totalDays, finishDate: fmtDate(finish),
      fitsBeforeSupplementary: suppDays === null ? null : (totalDays <= suppDays)
    };
  }

  /* ---------- Branch + stream data (for ALL students) ---------- */
  var STREAMS = {
    "B.Tech — CSE": ["Data Structures & Algorithms", "DBMS", "Operating Systems", "Computer Networks", "OOP (Java/C++)", "Compiler Design", "Theory of Computation", "Software Engineering"],
    "B.Tech — IT": ["Data Structures", "DBMS", "Operating Systems", "Computer Networks", "Web Technologies", "Cloud Computing", "Cyber Security basics"],
    "B.Tech — AI / ML / Data Science": ["Machine Learning", "Statistics & Probability", "Python for Data Science", "Deep Learning basics", "DBMS", "Data Structures", "Linear Algebra"],
    "B.Tech — ECE": ["Analog Circuits", "Digital Electronics", "Signals & Systems", "Control Systems", "Analog & Digital Communication", "Microprocessors", "VLSI basics", "Electromagnetic Fields"],
    "B.Tech — EEE": ["Circuit Theory", "Electrical Machines", "Power Systems", "Control Systems", "Power Electronics", "Measurements & Instrumentation"],
    "B.Tech — Mechanical": ["Thermodynamics", "Fluid Mechanics", "Strength of Materials", "Manufacturing Processes", "Heat Transfer", "Machine Design", "Engineering Drawing"],
    "B.Tech — Civil": ["Structural Analysis", "RCC Design", "Surveying", "Geotechnical Engineering", "Transportation Engineering", "Hydraulics & Fluid Mechanics"],
    "B.Tech — Other branches": ["Core subject 1", "Core subject 2", "Engineering Mathematics", "Aptitude & Communication"],
    "Diploma (Polytechnic)": ["Engineering Mathematics", "Core branch subjects", "Workshop Practice", "Engineering Drawing", "Communication Skills"],
    "Degree — B.Sc": ["Core subject depth (Maths/Physics/Chemistry/CS)", "Practicals & lab records", "Statistics basics", "Computer fundamentals"],
    "Degree — B.Com": ["Financial Accounting", "Business Law", "Taxation basics", "Finance & Banking", "Marketing basics", "Tally / Excel skills"],
    "Degree — BA / BBA / Other": ["Core subject depth", "Communication & writing", "Aptitude basics", "Computer fundamentals"]
  };
  var COMMON_PLACEMENT = [
    "Aptitude: percentages, ratios, time & work practice",
    "Resume ready (1 page, projects first)",
    "Communication: 2-minute self-introduction practice",
    "One strong project with demo / GitHub or portfolio link",
    "LinkedIn profile updated",
    "Mock interview practice with a friend"
  ];
  var YEAR_FOCUS = {
    "1": { label: "1st Year — strong basics", tip: "Focus: attendance above 75%, good CGPA base, timetable habit. Placements come later — build concepts now.", highlight: ["attendance", "cgpa", "timetable", "exams"] },
    "2": { label: "2nd Year — build skills", tip: "Focus: core subjects depth, clear any backlogs early, start one skill (coding / core tool) and viva confidence.", highlight: ["backlog", "viva", "cgpa", "exams"] },
    "3": { label: "3rd Year — internships & prep", tip: "Focus: internships, hackathons, placement basics (aptitude + core), and keep CGPA safe above company cut-offs.", highlight: ["opportunities", "placement", "viva", "cgpa"] },
    "4": { label: "Final Year — placements & projects", tip: "Focus: placement checklist daily, project viva mastery, apply widely, and protect attendance in the final semester.", highlight: ["placement", "viva", "opportunities", "attendance"] }
  };

  /* ---------- Viva question generation (grounded in the document) ---------- */
  function splitSentences(text) {
    return String(text || "").replace(/\s+/g, " ").match(/[^.!?]+[.!?]+/g) || [];
  }
  var VIVA_STOP = { the:1, and:1, for:1, with:1, that:1, this:1, from:1, are:1, was:1, were:1, will:1, can:1, has:1, have:1, its:1, into:1, than:1, then:1, when:1, which:1, each:1, also:1, using:1, used:1, use:1, per:1, all:1, any:1, one:1, two:1, include:1, includes:1, including:1, gives:1, give:1, follows:1, follow:1, known:1, called:1, such:1, other:1, more:1, most:1, between:1, within:1, about:1, there:1, their:1, they:1, been:1, being:1, only:1, very:1, often:1, may:1, should:1, where:1, what:1, how:1, why:1, who:1 };
  function keyPhrases(text, max) {
    var words = String(text || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean);
    var uni = {}, bi = {};
    words.forEach(function (w, i) {
      if (w.length > 3 && !VIVA_STOP[w]) uni[w] = (uni[w] || 0) + 1;
      var n = words[i + 1];
      if (n && w.length > 2 && n.length > 2 && !VIVA_STOP[w] && !VIVA_STOP[n]) bi[w + " " + n] = (bi[w + " " + n] || 0) + 1;
    });
    var phrases = Object.keys(bi).filter(function (p) { return bi[p] >= 2; }).sort(function (a, b) { return bi[b] - bi[a]; });
    var singles = Object.keys(uni).sort(function (a, b) { return uni[b] - uni[a]; }).filter(function (w) {
      return !phrases.some(function (p) { return p.indexOf(w) !== -1; });
    });
    return phrases.concat(singles).slice(0, max || 8);
  }
  function bestSentencesFor(term, sentences, n) {
    var t = String(term).toLowerCase();
    var scored = sentences.map(function (s, i) {
      var low = s.toLowerCase();
      var score = 0;
      t.split(/\s+/).forEach(function (w) { if (w.length > 2 && low.indexOf(w) !== -1) score += 2; });
      if (/ is | are | means | refers to | defined as /.test(low)) score += 2;
      if (s.length > 40 && s.length < 320) score += 1;
      return { s: s.trim(), i: i, score: score };
    }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, n || 2);
  }
  // chunksArr: [{text, doc, page}] -> [{q, answer, source}]
  function vivaFromChunks(chunksArr, maxQ) {
    var out = [], seen = {};
    var allSent = [];
    (chunksArr || []).forEach(function (c, ci) {
      splitSentences(c.text).forEach(function (s) { allSent.push({ s: s, ci: ci }); });
    });
    function pushQ(q, term) {
      var key = q.toLowerCase();
      if (seen[key] || out.length >= (maxQ || 10)) return;
      var hits = bestSentencesFor(term, allSent.map(function (x) { return x.s; }), 2);
      if (!hits.length) return;
      var ci = allSent[hits[0].i] ? allSent[hits[0].i].ci : 0;
      var c = chunksArr[ci] || {};
      seen[key] = 1;
      out.push({
        q: q,
        answer: hits.map(function (h) { return h.s; }).join(" "),
        source: "[" + (ci + 1) + "]" + (c.doc ? " " + c.doc : "") + (c.page ? " · p. " + c.page : "")
      });
    }
    // 1) Definition sentences -> "What is X?"
    allSent.forEach(function (x) {
      var m = x.s.match(/^\s*([A-Z][A-Za-z0-9 ()/-]{2,60}?)\s+(is|are|means|refers to|is defined as)\s+/);
      if (m) {
        var term = m[1].trim().replace(/^(A|An|The)\s+/i, "");
        if (term.length > 2) pushQ("What is " + term + "?", term);
      }
    });
    // 2) Advantages / types / features sentences
    allSent.forEach(function (x) {
      var m = x.s.match(/(advantages|disadvantages|types|features|applications|steps|components) of ([A-Za-z][A-Za-z0-9 /-]{2,40}?)(?:\s+(?:include|includes|are|is)\b|[,:.]|$)/i);
      if (m) {
        var obj = m[2].trim().replace(/\s+/g, " ");
        if (obj.split(/\s+/).length <= 5) pushQ("What are the " + m[1].toLowerCase() + " of " + obj + "?", obj);
      }
    });
    // 3) Key phrases -> "Explain X."
    var fullText = (chunksArr || []).map(function (c) { return c.text; }).join(" ");
    keyPhrases(fullText, 10).forEach(function (t) {
      pushQ("Explain " + t + " with an example.", t);
    });
    return out;
  }


  /* ---------- Unit + number-system converters ---------- */
  var UNITS = {
    length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, inch: 0.0254, ft: 0.3048, mile: 1609.344 },
    mass: { kg: 1, g: 0.001, tonne: 1000, lb: 0.453592, quintal: 100 },
    pressure: { Pa: 1, kPa: 1000, bar: 100000, atm: 101325, psi: 6894.76, "mmHg": 133.322 },
    energy: { J: 1, kJ: 1000, cal: 4.184, kcal: 4184, kWh: 3600000, eV: 1.602e-19 },
    data: { B: 1, KB: 1024, MB: 1048576, GB: 1073741824, TB: 1099511627776, bit: 0.125 },
    angle: { deg: 1, rad: 57.2957795, grad: 0.9, rev: 360 }
  };
  function convertUnit(cat, value, from, to) {
    var v = parseFloat(value);
    if (isNaN(v)) return null;
    if (cat === "temperature") {
      var c;
      if (from === "C") c = v; else if (from === "F") c = (v - 32) * 5 / 9; else if (from === "K") c = v - 273.15; else return null;
      var out = to === "C" ? c : to === "F" ? c * 9 / 5 + 32 : to === "K" ? c + 273.15 : null;
      return out === null ? null : Math.round(out * 1e6) / 1e6;
    }
    var table = UNITS[cat];
    if (!table || !(from in table) || !(to in table)) return null;
    return Math.round((v * table[from] / table[to]) * 1e8) / 1e8;
  }
  function convertBase(value, fromBase, toBase) {
    var str = String(value == null ? "" : value).trim().toUpperCase().replace(/^0X/, "").replace(/^0B/, "");
    if (!str) return null;
    var valid = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^[0-9]+$/, 16: /^[0-9A-F]+$/ };
    // Validate toBase too: n.toString(1) / toString(37) throw RangeError.
    if (!valid[fromBase] || !valid[toBase] || !valid[fromBase].test(str)) return null;
    var n = parseInt(str, fromBase);
    if (isNaN(n)) return null;
    return n.toString(toBase).toUpperCase();
  }
  // Percentage <-> CGPA with multiple university formulas
  function cgpaToPercentFormula(cgpa, formula) {
    var c = parseFloat(cgpa);
    if (isNaN(c)) return null;
    if (formula === "minus075") return Math.round((c - 0.75) * 10 * 100) / 100;
    if (formula === "x10") return Math.round(c * 10 * 100) / 100;
    return Math.round(c * 9.5 * 100) / 100; // default x9.5
  }
  function percentToCgpaFormula(pct, formula) {
    var p = parseFloat(pct);
    if (isNaN(p)) return null;
    if (formula === "minus075") return Math.round((p / 10 + 0.75) * 100) / 100;
    if (formula === "x10") return Math.round((p / 10) * 100) / 100;
    return Math.round((p / 9.5) * 100) / 100;
  }

  /* ---------- Formula sheets (branch-wise, standard formulas) ---------- */
  var FORMULAS = [
    { cat: "Maths", name: "Derivative of x^n", f: "d/dx (x^n) = n·x^(n−1)", note: "Power rule" },
    { cat: "Maths", name: "Derivative of sin x / cos x", f: "d/dx sin x = cos x · d/dx cos x = −sin x", note: "Trig derivatives" },
    { cat: "Maths", name: "Derivative of e^x / ln x", f: "d/dx e^x = e^x · d/dx ln x = 1/x", note: "Exponential & log" },
    { cat: "Maths", name: "Product rule", f: "(uv)' = u·v' + v·u'", note: "Differentiation" },
    { cat: "Maths", name: "Quotient rule", f: "(u/v)' = (v·u' − u·v') / v²", note: "Differentiation" },
    { cat: "Maths", name: "Integral of x^n", f: "∫x^n dx = x^(n+1)/(n+1) + C (n ≠ −1)", note: "Integration" },
    { cat: "Maths", name: "Integral of 1/x, e^x", f: "∫(1/x)dx = ln|x| + C · ∫e^x dx = e^x + C", note: "Integration" },
    { cat: "Maths", name: "Integration by parts", f: "∫u dv = u·v − ∫v du", note: "ILATE order" },
    { cat: "Maths", name: "Laplace: e^(at)", f: "L{e^(at)} = 1/(s−a)", note: "Laplace transform" },
    { cat: "Maths", name: "Laplace: sin(at), cos(at)", f: "L{sin at} = a/(s²+a²) · L{cos at} = s/(s²+a²)", note: "Laplace transform" },
    { cat: "Maths", name: "Laplace: t^n", f: "L{t^n} = n! / s^(n+1)", note: "Laplace transform" },
    { cat: "Maths", name: "Quadratic formula", f: "x = [−b ± √(b²−4ac)] / 2a", note: "Roots of ax²+bx+c=0" },
    { cat: "Maths", name: "AP sum", f: "S_n = n/2 · [2a + (n−1)d]", note: "Arithmetic progression" },
    { cat: "Maths", name: "GP sum", f: "S_n = a(r^n − 1)/(r − 1)", note: "Geometric progression" },
    { cat: "Physics", name: "Equations of motion", f: "v = u + at · s = ut + ½at² · v² = u² + 2as", note: "Kinematics" },
    { cat: "Physics", name: "Newton's 2nd law", f: "F = m·a", note: "Force (N), mass (kg), accel (m/s²)" },
    { cat: "Physics", name: "Kinetic / potential energy", f: "KE = ½mv² · PE = mgh", note: "Energy in joules" },
    { cat: "Physics", name: "Ohm's law & power", f: "V = I·R · P = V·I = I²R = V²/R", note: "Electricity" },
    { cat: "Physics", name: "Wave relation", f: "v = f·λ", note: "Speed = frequency × wavelength" },
    { cat: "CSE", name: "Binary search", f: "O(log n)", note: "Sorted array, divide & conquer" },
    { cat: "CSE", name: "Bubble / selection / insertion sort", f: "O(n²) worst case", note: "Simple sorts" },
    { cat: "CSE", name: "Merge sort / quick sort (avg)", f: "O(n log n)", note: "Divide & conquer sorts" },
    { cat: "CSE", name: "Hash table search (avg)", f: "O(1) average, O(n) worst", note: "Hashing" },
    { cat: "CSE", name: "BFS / DFS", f: "O(V + E)", note: "Graph traversal" },
    { cat: "CSE", name: "Normal forms", f: "1NF atomic · 2NF no partial dependency · 3NF no transitive dependency · BCNF every determinant is a candidate key", note: "DBMS normalization" },
    { cat: "CSE", name: "CPU scheduling: turnaround", f: "Turnaround = Completion − Arrival · Waiting = Turnaround − Burst", note: "Operating systems" },
    { cat: "ECE", name: "Resonance frequency (LC)", f: "f₀ = 1 / (2π√(LC))", note: "Series/parallel resonance" },
    { cat: "ECE", name: "Capacitive / inductive reactance", f: "X_C = 1/(2πfC) · X_L = 2πfL", note: "AC circuits" },
    { cat: "ECE", name: "Nyquist sampling", f: "f_s ≥ 2·f_max", note: "Sampling theorem" },
    { cat: "ECE", name: "De Morgan's laws", f: "(A+B)' = A'·B' · (A·B)' = A' + B'", note: "Digital logic" },
    { cat: "ECE", name: "Bandwidth (AM)", f: "BW = 2·f_m", note: "Amplitude modulation" },
    { cat: "EEE", name: "Three-phase power", f: "P = √3 · V_L · I_L · cos φ", note: "Balanced 3-phase" },
    { cat: "EEE", name: "Transformer turns ratio", f: "V₁/V₂ = N₁/N₂ = I₂/I₁", note: "Ideal transformer" },
    { cat: "EEE", name: "Synchronous speed", f: "N_s = 120f / P (rpm)", note: "AC machines, P = poles" },
    { cat: "EEE", name: "Slip", f: "s = (N_s − N_r) / N_s", note: "Induction motor" },
    { cat: "MECH", name: "First law of thermodynamics", f: "ΔU = Q − W", note: "Closed system (sign per convention)" },
    { cat: "MECH", name: "Carnot efficiency", f: "η = 1 − T_L/T_H", note: "Temperatures in Kelvin" },
    { cat: "MECH", name: "Ideal gas law", f: "PV = mRT", note: "R = specific gas constant" },
    { cat: "MECH", name: "Bernoulli's equation", f: "p/ρg + v²/2g + z = constant", note: "Fluid mechanics" },
    { cat: "MECH", name: "Stress & strain", f: "σ = F/A · ε = ΔL/L · E = σ/ε", note: "Strength of materials" },
    { cat: "CIVIL", name: "Bending stress", f: "σ = M·y / I", note: "Flexure formula" },
    { cat: "CIVIL", name: "Deflection: cantilever (end load)", f: "δ = P·L³ / (3EI)", note: "Beam deflection" },
    { cat: "CIVIL", name: "Deflection: simply supported (centre load)", f: "δ = P·L³ / (48EI)", note: "Beam deflection" },
    { cat: "CIVIL", name: "Discharge (continuity)", f: "Q = A·V", note: "Open channel / pipe flow" },
    { cat: "CIVIL", name: "Water-cement ratio effect", f: "Lower w/c → higher strength (Abram's law)", note: "Concrete technology" }
  ];
  function searchFormulas(q, cat) {
    var query = String(q || "").toLowerCase().trim();
    return FORMULAS.filter(function (x) {
      if (cat && cat !== "All" && x.cat !== cat) return false;
      if (!query) return true;
      return (x.name + " " + x.f + " " + x.note + " " + x.cat).toLowerCase().indexOf(query) !== -1;
    });
  }

  /* ---------- Project ideas (curated per branch group) ---------- */
  var PROJECTS = [
    { g: "CSE", t: "College notice Q&A chatbot (RAG)", d: "Medium", stack: "HTML/JS, embeddings or TF-IDF, Firebase", type: "Major", tags: ["AI", "Web"] },
    { g: "CSE", t: "Attendance tracker with 75% alerts", d: "Easy", stack: "HTML/JS, localStorage or Firebase", type: "Mini", tags: ["Web", "App"] },
    { g: "CSE", t: "Smart timetable generator", d: "Medium", stack: "React/JS, constraint logic", type: "Mini", tags: ["Web"] },
    { g: "CSE", t: "Hostel complaint management system", d: "Medium", stack: "Node/Express, MySQL, HTML", type: "Major", tags: ["Web"] },
    { g: "CSE", t: "Fake-news detector using ML", d: "Hard", stack: "Python, scikit-learn, Flask", type: "Major", tags: ["AI", "ML"] },
    { g: "CSE", t: "Expense tracker PWA with charts", d: "Easy", stack: "JS PWA, Chart.js", type: "Mini", tags: ["App", "Web"] },
    { g: "AI/DS", t: "Student performance predictor", d: "Medium", stack: "Python, pandas, scikit-learn", type: "Mini", tags: ["ML", "Data"] },
    { g: "AI/DS", t: "Handwritten digit recognizer", d: "Medium", stack: "TensorFlow/Keras, MNIST", type: "Mini", tags: ["AI", "ML"] },
    { g: "AI/DS", t: "Sentiment analysis of college feedback", d: "Medium", stack: "Python, NLTK/transformers", type: "Major", tags: ["AI", "Data"] },
    { g: "AI/DS", t: "Crop disease detection from leaf images", d: "Hard", stack: "CNN, TensorFlow, Flask", type: "Major", tags: ["AI", "ML"] },
    { g: "ECE", t: "Smart street light with LDR + motion sensor", d: "Easy", stack: "Arduino, LDR, PIR sensor", type: "Mini", tags: ["Embedded", "IoT"] },
    { g: "ECE", t: "IoT weather station with cloud dashboard", d: "Medium", stack: "ESP32, DHT11, ThingSpeak/Firebase", type: "Major", tags: ["IoT", "Embedded"] },
    { g: "ECE", t: "RFID-based attendance system", d: "Medium", stack: "Arduino/ESP32, RFID RC522", type: "Mini", tags: ["Embedded", "IoT"] },
    { g: "ECE", t: "Heart-rate monitor with MAX30102", d: "Hard", stack: "ESP32, MAX30102, signal filtering", type: "Major", tags: ["Embedded", "Health"] },
    { g: "EEE", t: "Solar MPPT charge controller", d: "Hard", stack: "Buck converter, Arduino, P&O algorithm", type: "Major", tags: ["Power", "Renewable"] },
    { g: "EEE", t: "Automatic power factor correction", d: "Medium", stack: "CT/PT sensing, relay capacitor bank", type: "Major", tags: ["Power"] },
    { g: "EEE", t: "Smart energy meter with GSM alerts", d: "Medium", stack: "Energy meter IC, GSM module", type: "Mini", tags: ["Power", "IoT"] },
    { g: "MECH", t: "Solar water heater efficiency study", d: "Easy", stack: "Flat-plate collector, thermocouples", type: "Mini", tags: ["Thermal", "Renewable"] },
    { g: "MECH", t: "Automatic seed sowing machine (model)", d: "Medium", stack: "CAD design, chain-drive mechanism", type: "Major", tags: ["Design", "Agriculture"] },
    { g: "MECH", t: "Regenerative braking demo rig", d: "Hard", stack: "DC motor-generator, supercapacitor", type: "Major", tags: ["Automobile", "Design"] },
    { g: "CIVIL", t: "Low-cost water filter using local materials", d: "Easy", stack: "Sand/gravel/charcoal filter, turbidity tests", type: "Mini", tags: ["Environment"] },
    { g: "CIVIL", t: "Structural health monitoring with sensors", d: "Hard", stack: "Strain gauges, Arduino, data logging", type: "Major", tags: ["Structures", "IoT"] },
    { g: "CIVIL", t: "Rainwater harvesting design for campus block", d: "Medium", stack: "Survey, runoff calculations, AutoCAD", type: "Mini", tags: ["Environment", "Design"] },
    { g: "General", t: "Portfolio website with projects + resume", d: "Easy", stack: "HTML/CSS/JS, GitHub Pages/Vercel", type: "Mini", tags: ["Web", "Career"] },
    { g: "General", t: "Study-group planner app", d: "Easy", stack: "JS, Firebase", type: "Mini", tags: ["App", "Web"] }
  ];
  function streamGroup(stream) {
    var s = String(stream || "");
    if (/AI|ML|Data/i.test(s)) return "AI/DS";
    if (/CSE|IT/i.test(s)) return "CSE";
    if (/ECE/i.test(s)) return "ECE";
    if (/EEE/i.test(s)) return "EEE";
    if (/Mech/i.test(s)) return "MECH";
    if (/Civil/i.test(s)) return "CIVIL";
    return "General";
  }
  function projectIdeas(stream, year, interest) {
    var g = streamGroup(stream);
    var yr = parseInt(year, 10) || 1;
    var list = PROJECTS.filter(function (p) { return p.g === g || p.g === "General"; });
    if (interest && interest !== "All") {
      var f = list.filter(function (p) { return p.tags.indexOf(interest) !== -1; });
      if (f.length) list = f;
    }
    // Year fit: 1st-2nd year -> Mini/Easy first; final year -> Major first.
    return list.slice().sort(function (a, b) {
      function score(p) {
        var sc = 0;
        if (yr >= 4 && p.type === "Major") sc -= 2;
        if (yr <= 2 && p.type === "Mini") sc -= 2;
        if (yr <= 2 && p.d === "Easy") sc -= 1;
        if (p.g === g) sc -= 1;
        return sc;
      }
      return score(a) - score(b);
    });
  }

  /* ---------- Pomodoro streak ---------- */
  function streakDays(log, today) {
    var days = {};
    (log || []).forEach(function (e) { if (e && e.date) days[e.date] = 1; });
    var t = today ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : new Date();
    t = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    function key(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
    var streak = 0;
    var cursor = new Date(t.getTime());
    if (!days[key(cursor)]) cursor = new Date(cursor.getTime() - 86400000); // allow streak through yesterday
    while (days[key(cursor)]) { streak++; cursor = new Date(cursor.getTime() - 86400000); }
    return streak;
  }

  var QUICK_LINKS = [
    { name: "NPTEL", desc: "Free IIT/IISc courses + certificates", url: "https://nptel.ac.in" },
    { name: "SWAYAM", desc: "Govt. free online courses", url: "https://swayam.gov.in" },
    { name: "Internshala", desc: "Internships for all branches", url: "https://internshala.com" },
    { name: "AICTE Internship Portal", desc: "Official AICTE internships", url: "https://internship.aicte-india.org" },
    { name: "Unstop", desc: "Hackathons & competitions", url: "https://unstop.com" },
    { name: "Devfolio", desc: "Hackathon platform", url: "https://devfolio.co" },
    { name: "GeeksforGeeks", desc: "DSA + core subject practice", url: "https://www.geeksforgeeks.org" },
    { name: "LeetCode", desc: "Coding interview practice", url: "https://leetcode.com" },
    { name: "HackerRank", desc: "Coding practice + certifications", url: "https://www.hackerrank.com" },
    { name: "CodeChef", desc: "Competitive programming", url: "https://www.codechef.com" }
  ];

  // Local YYYY-MM-DD (toISOString is UTC: local midnight in IST formats
  // as the previous day, which shifted week keys and "today" checks).
  function localDateKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function weekKey(d) {
    var t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var day = (t.getDay() + 6) % 7;
    t.setDate(t.getDate() - day);
    return localDateKey(t);
  }
  // Pure evaluator: returns notifications to create. Testable in Node via BTech.evaluateHubAgents.
  function evaluateHubAgents(st, today) {
    var out = [];
    var t = today ? new Date(today.getFullYear(), today.getMonth(), today.getDate()) : new Date();
    t = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    var wk = weekKey(t);
    var ag = st.agents || {};
    function on(k) { return ag[k] !== false; }
    // 1) Attendance Agent
    if (on("attendance") && st.attendance && st.attendance.rows) {
      var target = st.attendance.target || 75;
      st.attendance.rows.forEach(function (r) {
        if (!r.subject || !(+r.total)) return;
        var a = attendance(r.attended, r.total, target);
        if (a.pct === null) return;
        if (a.status === "short") {
          out.push({ agent: "Attendance Agent", type: "deadline", title: "📊 Attendance alert: " + r.subject + " at " + a.pct + "%",
            body: isFinite(a.needMore) ? r.subject + " is below " + target + "%. Attend the next " + a.needMore + " class(es) to reach " + target + "%." : r.subject + " is below " + target + "%. " + target + "% is no longer reachable this term — attend every remaining class to get as close as possible.",
            dedupKey: "btech-att-below|" + r.subject + "|" + a.pct + "|" + wk });
        } else if (a.canSkip <= 2) {
          out.push({ agent: "Attendance Agent", type: "deadline", title: "📊 Careful: " + r.subject + " at " + a.pct + "%",
            body: "Only " + a.canSkip + " more bunk(s) and " + r.subject + " drops below " + target + "%. Plan carefully!",
            dedupKey: "btech-att-near|" + r.subject + "|" + a.canSkip + "|" + wk });
        }
      });
      var ta = st.attendance.rows.reduce(function (x, r) { return x + (+r.attended || 0); }, 0);
      var tt = st.attendance.rows.reduce(function (x, r) { return x + (+r.total || 0); }, 0);
      var ov = attendance(ta, tt, target);
      if (ov.pct !== null) out.push({ agent: "Attendance Agent", type: "insight", title: "📊 Weekly attendance summary: " + ov.pct + "%",
        body: "Overall " + ta + "/" + tt + " classes (" + ov.pct + "%). " + (ov.status === "safe" ? "You can skip " + ov.canSkip + " more overall." : isFinite(ov.needMore) ? "Attend " + ov.needMore + " more to reach " + target + "%." : target + "% overall is no longer reachable — attend every remaining class."),
        dedupKey: "btech-att-weekly|" + wk });
    }
    // 2) Exam Prep Agent
    if (on("examPrep") && st.exams) {
      st.exams.forEach(function (e) {
        var d = daysUntil(e.date, t);
        if (d === null || d < 0) return;
        var topics = (e.topics || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
        var plan = revisionPlan(e.date, topics, t);
        var todayItems = plan.length && plan[0] ? plan[0].items : [];
        if ([7, 3, 1, 0].indexOf(d) !== -1) {
          out.push({ agent: "Exam Prep Agent", type: "deadline", title: "⏰ " + e.subject + " exam " + (d === 0 ? "today" : d === 1 ? "tomorrow" : "in " + d + " days"),
            body: (d === 0 ? "Exam today — revise only key points, reach 30 min early." : "Revise today: " + (todayItems.length ? todayItems.join(", ") : "your revision plan in the Hub") + "."),
            dedupKey: "btech-exam|" + e.subject + "|" + e.date + "|" + d });
        }
        if (d === 7) out.push({ agent: "Exam Prep Agent", type: "deadline", title: "🎫 Hall-ticket reminder: " + e.subject,
          body: "Your " + e.subject + " exam is in 7 days. Download/print your hall ticket and check your exam centre now.",
          dedupKey: "btech-hallticket|" + e.subject + "|" + e.date });
        if (d === 1) out.push({ agent: "Exam Prep Agent", type: "deadline", title: "✅ Day-before checklist: " + e.subject,
          body: "Mock test done? Formula sheet ready? Hall ticket + ID packed? Sleep early — tomorrow is " + e.subject + ".",
          dedupKey: "btech-daybefore|" + e.subject + "|" + e.date });
      });
    }
    // 3) Study Streak Agent
    if (on("streak") && st.pomodoro) {
      var log = st.pomodoro.log || [];
      var streak = streakDays(log, t);
      var todayKey = localDateKey(t);
      var studiedToday = log.some(function (e) { return e.date === todayKey; });
      if (streak > 0 && !studiedToday) out.push({ agent: "Study Streak Agent", type: "study", title: "🍅 Keep your " + streak + "-day streak alive",
        body: "One 25-minute Pomodoro today keeps your streak going. Open the Study Timer in the Hub.",
        dedupKey: "btech-streak|" + todayKey });
      var weekAgo = new Date(t.getTime() - 7 * 86400000);
      var thisWeek = log.filter(function (e) { return e.date >= weekKey(t); }).reduce(function (x, e) { return x + (+e.minutes || 0); }, 0);
      if (log.length) out.push({ agent: "Study Streak Agent", type: "insight", title: "🍅 Weekly study progress: " + thisWeek + " min",
        body: "You studied " + thisWeek + " minutes this week. Current streak: " + streak + (streak === 1 ? " day" : " days") + ". Keep going!",
        dedupKey: "btech-streak-weekly|" + wk });
    }
    // 4) Backlog Agent
    if (on("backlog") && st.backlogs && st.backlogs.length) {
      var supp = st.suppDate || "";
      var sd = supp ? daysUntil(supp, t) : null;
      if (sd !== null && [14, 7, 3, 1, 0].indexOf(sd) !== -1) {
        out.push({ agent: "Backlog Agent", type: "deadline", title: "📚 Supplementary exam " + (sd === 0 ? "today" : "in " + sd + " days"),
          body: st.backlogs.length + " backlog subject(s) in your plan. Follow the priority order in the Hub.",
          dedupKey: "btech-supp|" + supp + "|" + sd });
      }
      out.push({ agent: "Backlog Agent", type: "study", title: "📚 Backlog weekly check",
        body: "Priority #1 this week: " + (backlogPlan(st.backlogs, 2, t, supp || null).items[0] || {}).subject + ". Tick off finished topics and keep the plan moving.",
        dedupKey: "btech-backlog-weekly|" + wk });
    }
    // 5) Placement Agent
    if (on("placement")) {
      var items = (function () {
        var core = (STREAMS[st.stream] || []).map(function (x) { return "Core: " + x + " — revise + 20 MCQs"; });
        return COMMON_PLACEMENT.concat(core);
      })();
      var done = items.filter(function (it) { return st.placement && st.placement.done && st.placement.done[it]; }).length;
      var remaining = items.length - done;
      if (remaining > 0) {
        var perWeek = 2;
        if (st.placement && st.placement.targetDate) {
          var dd = daysUntil(st.placement.targetDate, t);
          if (dd && dd > 0) perWeek = Math.max(1, Math.ceil(remaining / Math.max(1, Math.ceil(dd / 7))));
        }
        out.push({ agent: "Placement Agent", type: "study", title: "💼 Placement target this week: " + perWeek + " task(s)",
          body: done + "/" + items.length + " done. This week: finish " + perWeek + " checklist item(s) (DSA/aptitude/core/resume) in the Hub.",
          dedupKey: "btech-placement-weekly|" + wk });
      }
      (st.opportunities || []).forEach(function (o) {
        if (!o.deadline) return;
        var od = daysUntil(o.deadline, t);
        if ([3, 1, 0].indexOf(od) !== -1) out.push({ agent: "Placement Agent", type: "deadline",
          title: "🚀 " + o.name + " — deadline " + (od === 0 ? "today" : od === 1 ? "tomorrow" : "in " + od + " days"),
          body: "Apply before the deadline: " + o.name + (o.platform ? " on " + o.platform : "") + ".",
          dedupKey: "btech-opp|" + o.name + "|" + o.deadline + "|" + od });
      });
    }
    // 6) CGPA Goal Agent
    if (on("cgpa") && st.cgpa) {
      var r = sgpa(st.cgpa.subjects || []);
      var all = (st.cgpa.semesters || []).slice();
      if (r.sgpa !== null) all.push({ credits: r.credits, sgpa: r.sgpa });
      var c = cgpa(all);
      if (c.cgpa !== null) {
        var need = neededSgpa(st.cgpa.target, c.credits, c.points, 20);
        if (need.status === "impossible" || (need.status === "ok" && need.needed > 9.5)) {
          out.push({ agent: "CGPA Goal Agent", type: "insight", title: "🎯 CGPA trajectory alert: " + c.cgpa + " → target " + st.cgpa.target,
            body: "Reaching " + st.cgpa.target + " next semester needs SGPA " + need.needed + " — very tough in one sem. Aim for 9.5+ now and extend the target over 2 semesters.",
            dedupKey: "btech-cgpa-risk|" + wk + "|" + c.cgpa });
        } else if (need.status === "ok") {
          out.push({ agent: "CGPA Goal Agent", type: "insight", title: "🎯 CGPA on track: need SGPA " + need.needed + " next sem",
            body: "Current CGPA " + c.cgpa + ". Score SGPA " + need.needed + " next semester (20 credits) to reach " + st.cgpa.target + ".",
            dedupKey: "btech-cgpa-track|" + wk + "|" + c.cgpa });
        } else if (need.status === "above" || need.status === "already") {
          out.push({ agent: "CGPA Goal Agent", type: "insight", title: "🎯 CGPA " + c.cgpa + " — above your " + st.cgpa.target + " target 🎉",
            body: "Great work! Keep SGPA " + (need.needed || "steady") + "+ to stay above target.",
            dedupKey: "btech-cgpa-above|" + wk + "|" + c.cgpa });
        }
      }
    }
    return out;
  }

  var BTech = {
    attendance: attendance, gradePoints: gradePoints, sgpa: sgpa, cgpa: cgpa,
    cgpaToPercent: cgpaToPercent, percentToCgpa: percentToCgpa, neededSgpa: neededSgpa,
    daysUntil: daysUntil, revisionPlan: revisionPlan, backlogPlan: backlogPlan,
    vivaFromChunks: vivaFromChunks, STREAMS: STREAMS, YEAR_FOCUS: YEAR_FOCUS,
    convertUnit: convertUnit, convertBase: convertBase, cgpaToPercentFormula: cgpaToPercentFormula,
    percentToCgpaFormula: percentToCgpaFormula, searchFormulas: searchFormulas, FORMULAS: FORMULAS,
    projectIdeas: projectIdeas, PROJECTS: PROJECTS, streakDays: streakDays, QUICK_LINKS: QUICK_LINKS, UNITS: UNITS, evaluateHubAgents: evaluateHubAgents, weekKey: weekKey,
    COMMON_PLACEMENT: COMMON_PLACEMENT, GRADE_POINTS: GRADE_POINTS
  };
  if (typeof module !== "undefined" && module.exports) module.exports = BTech;
  if (typeof window !== "undefined") window.BTech = BTech;
  if (typeof document === "undefined") return;

  /* ---------- UI (browser only) ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function lsGet(k, fb) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ownerId() {
    if (window.FirebaseApp && FirebaseApp.ownerId) return FirebaseApp.ownerId();
    var id = null;
    try { id = localStorage.getItem("campusrag_client_id"); } catch (e) {}
    return id || "guest";
  }
  function fsReady() { return Boolean(window.FirebaseApp && FirebaseApp.isReady() && window.firebase); }
  function db() { return window.firebase.firestore(); }

  var LS_KEY = "campusrag_btech_v1";
  var state = lsGet(LS_KEY, null) || {
    stream: "B.Tech — CSE", year: "1", lang: (function(){ try{ return localStorage.getItem("campusrag_lang") || "en"; }catch(e){ return "en"; } })(),
    attendance: { target: 75, target2: 65, rows: [{ subject: "Maths (sample — edit me)", attended: 40, total: 50 }] },
    cgpa: { subjects: [{ name: "Subject 1", credits: 4, grade: "A" }, { name: "Subject 2", credits: 3, grade: "B+" }], semesters: [], target: 8.5, factor: 9.5 },
    exams: [], backlogs: [], placement: { done: {}, targetDate: "" },
    opportunities: [], timetable: [], vivaCount: { day: "", n: 0 }, vivaLast: [],
    notes: [], pomodoro: { log: [], workMin: 25, breakMin: 5 },
    resume: { name: "", headline: "", email: "", phone: "", skills: "", projects: "", education: "", achievements: "" },
    examCheck: {}, lab: { exp: "", subject: "" },
    agents: { attendance: true, examPrep: true, streak: true, backlog: true, placement: true, cgpa: true },
    suppDate: ""
  };
  var saveTimer = null;
  function save() {
    lsSet(LS_KEY, state);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      if (!fsReady()) return;
      try {
        state._updatedAt = Date.now(); db().collection("btech_hub").doc(ownerId()).set({ ownerId: ownerId(), data: JSON.stringify(state), updatedAt: new Date().toISOString() }, { merge: true }).catch(function () {});
      } catch (e) {}
    }, 600);
  }
  function loadFromCloud() {
    if (!fsReady()) return;
    try {
      db().collection("btech_hub").doc(ownerId()).get().then(function (snap) {
        if (snap.exists && snap.data().data) {
          try { state = JSON.parse(snap.data().data); lsSet(LS_KEY, state); renderAll(); } catch (e) {}
        }
      }).catch(function () {});
    } catch (e) {}
  }

  /* ---------- Headings in English / Telugu / Hindi ---------- */
  var HEADINGS = {
    hubTitle: { en: "🎓 KaizenQ Student Hub — free tools for every student", te: "🎓 KaizenQ Student Hub — ప్రతి విద్యార్థికి ఉచిత tools", hi: "🎓 KaizenQ Student Hub — हर छात्र के लिए मुफ़्त tools" },
    attendance: { en: "📊 Attendance Calculator (75% rule)", te: "📊 హాజరు కాలిక్యులేటర్ (75% నియమం)", hi: "📊 उपस्थिति कैलकुलेटर (75% नियम)" },
    cgpa: { en: "🎯 CGPA / SGPA Calculator", te: "🎯 CGPA / SGPA కాలిక్యులేటర్", hi: "🎯 CGPA / SGPA कैलकुलेटर" },
    exams: { en: "⏰ Exam Countdown + Revision Planner", te: "⏰ పరీక్ష కౌంట్‌డౌన్ + రివిజన్ ప్లాన్", hi: "⏰ परीक्षा काउंटडाउन + रिवीज़न प्लान" },
    viva: { en: "🎤 Viva / Lab Prep from Your Notes", te: "🎤 మీ నోట్స్ నుండి Viva / Lab తయారీ", hi: "🎤 आपके नोट्स से Viva / Lab तैयारी" },
    backlog: { en: "📚 Backlog Planner", te: "📚 బ్యాక్‌లాగ్ ప్లానర్", hi: "📚 बैकलॉग प्लानर" },
    placement: { en: "💼 Placement Prep Checklist", te: "💼 ప్లేస్‌మెంట్ తయారీ చెక్‌లిస్ట్", hi: "💼 प्लेसमेंट तैयारी चेकलिस्ट" },
    opportunities: { en: "🚀 Internship & Hackathon Tracker", te: "🚀 ఇంటర్న్‌షిప్ & హ్యాకథాన్ ట్రాకర్", hi: "🚀 इंटर्नशिप और हैकाथॉन ट्रैकर" },
    timetable: { en: "🗓️ Timetable / Class Schedule", te: "🗓️ టైమ్‌టేబుల్ / క్లాస్ షెడ్యూల్", hi: "🗓️ टाइमटेबल / क्लास शेड्यूल" },
    today: { en: "☀️ Today for you", te: "☀️ ఈరోజు మీ కోసం", hi: "☀️ आज आपके लिए" },
    formulas: { en: "📐 Formula Sheets", te: "📐 ఫార్ములా షీట్లు", hi: "📐 फ़ॉर्मूला शीट" },
    converter: { en: "🔁 Unit & Number Converter", te: "🔁 యూనిట్ & నంబర్ కన్వర్టర్", hi: "🔁 यूनिट और नंबर कन्वर्टर" },
    projects: { en: "💡 Project Ideas Generator", te: "💡 ప్రాజెక్ట్ ఐడియాలు", hi: "💡 प्रोजेक्ट आइडिया" },
    resume: { en: "📄 Resume Builder", te: "📄 రెజ్యూమ్ బిల్డర్", hi: "📄 रिज़्यूमे बिल्डर" },
    notes: { en: "📝 Notes Organizer", te: "📝 నోట్స్ ఆర్గనైజర్", hi: "📝 नोट्स ऑर्गनाइज़र" },
    examtoolkit: { en: "🧰 Exam Toolkit", te: "🧰 పరీక్ష టూల్‌కిట్", hi: "🧰 परीक्षा टूलकिट" },
    lab: { en: "🔬 Lab Record Helper", te: "🔬 ల్యాబ్ రికార్డ్ హెల్పర్", hi: "🔬 लैब रिकॉर्ड हेल्पर" },
    pomodoro: { en: "🍅 Daily Study Timer", te: "🍅 రోజువారీ స్టడీ టైమర్", hi: "🍅 दैनिक स्टडी टाइमर" },
    links: { en: "🔗 Quick Links for Students", te: "🔗 విద్యార్థుల కోసం క్విక్ లింక్స్", hi: "🔗 छात्रों के लिए क्विक लिंक" }
  };
  var TABS_I18N = {
    today: ["☀️ Today","☀️ ఈరోజు","☀️ आज"], attendance: ["📊 Attendance","📊 హాజరు","📊 उपस्थिति"],
    cgpa: ["🎯 CGPA","🎯 CGPA","🎯 CGPA"], exams: ["⏰ Exams","⏰ పరీక్షలు","⏰ परीक्षाएँ"],
    viva: ["🎤 Viva Prep","🎤 Viva తయారీ","🎤 Viva तैयारी"], backlog: ["📚 Backlogs","📚 బ్యాక్‌లాగ్‌లు","📚 बैकलॉग"],
    placement: ["💼 Placement","💼 ప్లేస్‌మెంట్","💼 प्लेसमेंट"], opportunities: ["🚀 Internships","🚀 ఇంటర్న్‌షిప్‌లు","🚀 इंटर्नशिप"],
    timetable: ["🗓️ Timetable","🗓️ టైమ్‌టేబుల్","🗓️ टाइमटेबल"], formulas: ["📐 Formulas","📐 ఫార్ములాలు","📐 फ़ॉर्मूले"],
    converter: ["🔁 Converter","🔁 కన్వర్టర్","🔁 कन्वर्टर"], projects: ["💡 Projects","💡 ప్రాజెక్ట్‌లు","💡 प्रोजेक्ट"],
    resume: ["📄 Resume","📄 రెజ్యూమ్","📄 रिज़्यूमे"], notes: ["📝 Notes","📝 నోట్స్","📝 नोट्स"],
    examtoolkit: ["🧰 Exam Toolkit","🧰 పరీక్ష టూల్‌కిట్","🧰 परीक्षा टूलकिट"], lab: ["🔬 Lab Record","🔬 ల్యాబ్ రికార్డ్","🔬 लैब रिकॉर्ड"],
    pomodoro: ["🍅 Study Timer","🍅 స్టడీ టైమర్","🍅 स्टडी टाइमर"], links: ["🔗 Quick Links","🔗 క్విక్ లింక్స్","🔗 क्विक लिंक"]
  };
  var HUB_TEXT_I18N = [
    ["Your branch / stream","మీ బ్రాంచ్ / స్ట్రీమ్","आपकी ब्रांच / स्ट्रीम"],
    ["Your year","మీ సంవత్సరం","आपका वर्ष"],
    ["1st Year","1వ సంవత్సరం","पहला वर्ष"],["2nd Year","2వ సంవత్సరం","दूसरा वर्ष"],["3rd Year","3వ సంవత్సరం","तीसरा वर्ष"],["Final Year","చివరి సంవత్సరం","अंतिम वर्ष"],
    ["＋ Add subject","＋ సబ్జెక్ట్ జోడించండి","＋ विषय जोड़ें"],
    ["＋ Add past semester","＋ గత సెమిస్టర్ జోడించండి","＋ पिछला सेमेस्टर जोड़ें"],
    ["＋ Add exam","＋ పరీక్ష జోడించండి","＋ परीक्षा जोड़ें"],
    ["＋ Add backlog subject","＋ బ్యాక్‌లాగ్ సబ్జెక్ట్ జోడించండి","＋ बैकलॉग विषय जोड़ें"],
    ["🎤 Generate viva questions","🎤 Viva ప్రశ్నలు సృష్టించండి","🎤 Viva प्रश्न बनाएँ"],
    ["▶ Run agents now","▶ ఏజెంట్లను ఇప్పుడే నడపండి","▶ एजेंट अभी चलाएँ"],
    ["🤖 Hub Agents & Automations","🤖 Hub ఏజెంట్లు & ఆటోమేషన్‌లు","🤖 Hub एजेंट और ऑटोमेशन"],
    ["Main target % (usually 75)","ప్రధాన లక్ష్యం % (సాధారణంగా 75)","मुख्य लक्ष्य % (आमतौर पर 75)"],
    ["Subject","సబ్జెక్ట్","विषय"],["Exam date","పరీక్ష తేదీ","परीक्षा तिथि"],
    ["Target CGPA","లక్ష్య CGPA","लक्ष्य CGPA"],
    ["💚 Free for all students — every calculator is free, no sign-in needed","💚 అందరు విద్యార్థులకు ఉచితం — ప్రతి కాలిక్యులేటర్ ఉచితం, సైన్-ఇన్ అవసరం లేదు","💚 सभी छात्रों के लिए मुफ़्त — हर कैलकुलेटर मुफ़्त, साइन-इन ज़रूरी नहीं"]
  ];
  function applyLang() {
    var idx = state.lang === "te" ? 1 : (state.lang === "hi" ? 2 : 0);
    Object.keys(HEADINGS).forEach(function (k) {
      document.querySelectorAll('[data-btech-h="' + k + '"]').forEach(function (el) {
        el.textContent = HEADINGS[k][state.lang] || HEADINGS[k].en;
      });
    });
    Object.keys(TABS_I18N).forEach(function (k) {
      var t = document.getElementById("btech-tab-" + k);
      if (t) t.textContent = TABS_I18N[k][idx];
    });
    document.querySelectorAll("button,label,h3,option,span.btech-free").forEach(function (el) {
      if (el.children.length) return;
      var txt = el.textContent.trim();
      HUB_TEXT_I18N.forEach(function (row) { if (row.indexOf(txt) !== -1) el.textContent = row[idx]; });
    });
    try { localStorage.setItem("campusrag_lang", state.lang); } catch (e) {}
    document.documentElement.setAttribute("lang", state.lang === "te" ? "te" : (state.lang === "hi" ? "hi" : "en-IN"));
    [["btechLangEn", "en"], ["btechLangTe", "te"], ["btechLangHi", "hi"]].forEach(function (pair) {
      var b = $(pair[0]);
      if (b) { b.classList.toggle("active", state.lang === pair[1]); b.setAttribute("aria-pressed", state.lang === pair[1] ? "true" : "false"); }
    });
  }

  /* ---------- Deadline notifications via Deadline Agent ---------- */
  function notifyDeadline(kind, name, dateStr) {
    // Respect the Hub agent toggles: Exam Prep Agent owns exam alerts,
    // Placement Agent owns opportunity deadlines.
    var ag = state.agents || {};
    if (kind === "Exam" && ag.examPrep === false) return;
    if (kind !== "Exam" && ag.placement === false) return;
    var d = daysUntil(dateStr);
    if (d === null || d < 0) return;
    var marks = [7, 3, 1, 0];
    if (marks.indexOf(d) === -1) return;
    if (window.CampusAgents && CampusAgents.notify) {
      var when = d === 0 ? "today" : d === 1 ? "tomorrow" : "in " + d + " days";
      CampusAgents.notify("deadline", "⏰ " + kind + " " + when + ": " + name,
        name + " is on " + fmtDate(parseDateOnly(dateStr)) + ". Open the B.Tech Hub to see your plan.",
        { dedupKey: "btech|" + kind + "|" + name + "|" + dateStr + "|" + d });
    }
  }
  function scanDeadlines() {
    state.exams.forEach(function (e) { notifyDeadline("Exam", e.subject, e.date); });
    state.opportunities.forEach(function (o) { if (o.deadline) notifyDeadline(o.type || "Opportunity", o.name, o.deadline); });
  }

  /* ---------- Tabs ---------- */
  var TABS = ["today", "attendance", "cgpa", "exams", "viva", "backlog", "placement", "opportunities", "timetable", "formulas", "converter", "projects", "resume", "notes", "examtoolkit", "lab", "pomodoro", "links"];
  function showTab(tab) {
    TABS.forEach(function (t) {
      var p = $("btech-panel-" + t), b = $("btech-tab-" + t);
      if (p) {
        p.style.display = t === tab ? "" : "none";
        p.setAttribute("role", "tabpanel");
        p.setAttribute("aria-labelledby", "btech-tab-" + t);
      }
      if (b) {
        b.classList.toggle("active", t === tab);
        b.setAttribute("aria-selected", t === tab ? "true" : "false");
        b.setAttribute("aria-controls", "btech-panel-" + t);
        b.tabIndex = t === tab ? 0 : -1;
      }
    });
  }

  /* ---------- Attendance ---------- */
  function renderAttendance() {
    var rows = state.attendance.rows;
    var html = "";
    rows.forEach(function (r, i) {
      var a = attendance(r.attended, r.total, state.attendance.target);
      var a2 = attendance(r.attended, r.total, state.attendance.target2);
      var msg;
      if (a.pct === null) msg = "Enter classes to see your %";
      else if (a.status === "safe") msg = "✅ Safe — you can skip <b>" + a.canSkip + "</b> more class(es) and stay ≥ " + state.attendance.target + "%";
      else if (!isFinite(a.needMore)) msg = "⚠️ " + state.attendance.target + "% is no longer reachable — attend every remaining class to get as close as possible";
      else msg = "⚠️ Attend the next <b>" + a.needMore + "</b> class(es) in a row to reach " + state.attendance.target + "%";
      var msg2 = a2.pct === null ? "" : (a2.status === "safe" ? " · ≥" + state.attendance.target2 + "%: can skip " + a2.canSkip : !isFinite(a2.needMore) ? " · ≥" + state.attendance.target2 + "%: no longer reachable" : " · ≥" + state.attendance.target2 + "%: need " + a2.needMore + " more");
      html += '<div class="btech-row">' +
        '<input type="text" data-att="subject" data-i="' + i + '" value="' + esc(r.subject) + '" placeholder="Subject" aria-label="Subject">' +
        '<input type="number" min="0" data-att="attended" data-i="' + i + '" value="' + esc(r.attended) + '" placeholder="Attended" aria-label="Classes attended">' +
        '<input type="number" min="0" data-att="total" data-i="' + i + '" value="' + esc(r.total) + '" placeholder="Total" aria-label="Total classes">' +
        '<span class="btech-pct">' + (a.pct === null ? "—" : a.pct + "%") + '</span>' +
        '<button class="btn btn-ghost btn-small" type="button" data-att-del="' + i + '" aria-label="Remove subject">✕</button>' +
        '<div class="btech-msg">' + msg + msg2 + '</div></div>';
    });
    $("btechAttRows").innerHTML = html || '<p class="small">Add a subject to start.</p>';
    var ta = rows.reduce(function (s, r) { return s + (+r.attended || 0); }, 0);
    var tt = rows.reduce(function (s, r) { return s + (+r.total || 0); }, 0);
    var overall = attendance(ta, tt, state.attendance.target);
    $("btechAttOverall").innerHTML = overall.pct === null ? "Overall attendance appears here." :
      "Overall: <b>" + overall.pct + "%</b> (" + ta + "/" + tt + ") — " +
      (overall.status === "safe" ? "✅ you can skip <b>" + overall.canSkip + "</b> more class(es) overall and stay ≥ " + state.attendance.target + "%" : !isFinite(overall.needMore) ? "⚠️ " + state.attendance.target + "% overall is no longer reachable — attend every remaining class" : "⚠️ attend <b>" + overall.needMore + "</b> more class(es) to reach " + state.attendance.target + "%");
    $("btechAttTarget").value = state.attendance.target;
    $("btechAttTarget2").value = state.attendance.target2;
  }

  /* ---------- CGPA ---------- */
  function renderCgpa() {
    var html = "";
    state.cgpa.subjects.forEach(function (s, i) {
      html += '<div class="btech-row">' +
        '<input type="text" data-cg="name" data-i="' + i + '" value="' + esc(s.name) + '" placeholder="Subject" aria-label="Subject name">' +
        '<input type="number" min="0" step="0.5" data-cg="credits" data-i="' + i + '" value="' + esc(s.credits) + '" placeholder="Credits" aria-label="Credits">' +
        '<input type="text" data-cg="grade" data-i="' + i + '" value="' + esc(s.grade) + '" placeholder="Grade (O/A+/A/B+/B/C/P/F or points)" aria-label="Grade">' +
        '<span class="btech-pct">' + (gradePoints(s.grade) === null ? "—" : gradePoints(s.grade) + " pts") + '</span>' +
        '<button class="btn btn-ghost btn-small" type="button" data-cg-del="' + i + '" aria-label="Remove subject">✕</button></div>';
    });
    $("btechCgRows").innerHTML = html;
    var r = sgpa(state.cgpa.subjects);
    $("btechSgpaOut").innerHTML = r.sgpa === null ? "Enter credits + grades to see SGPA." :
      "This semester SGPA: <b>" + r.sgpa + "</b> · Percentage ≈ <b>" + cgpaToPercent(r.sgpa, state.cgpa.factor) + "%</b> (×" + state.cgpa.factor + ") · Credits: " + r.credits;
    var semHtml = "";
    state.cgpa.semesters.forEach(function (s, i) {
      semHtml += '<div class="btech-row"><span class="btech-pct">Sem ' + (i + 1) + '</span>' +
        '<input type="number" min="0" step="0.5" data-sem="credits" data-i="' + i + '" value="' + esc(s.credits) + '" placeholder="Credits" aria-label="Semester credits">' +
        '<input type="number" min="0" max="10" step="0.01" data-sem="sgpa" data-i="' + i + '" value="' + esc(s.sgpa) + '" placeholder="SGPA" aria-label="Semester SGPA">' +
        '<button class="btn btn-ghost btn-small" type="button" data-sem-del="' + i + '" aria-label="Remove semester">✕</button></div>';
    });
    $("btechSemRows").innerHTML = semHtml || '<p class="small">Add past semesters (credits + SGPA) to compute CGPA.</p>';
    var all = state.cgpa.semesters.slice();
    if (r.sgpa !== null) all.push({ credits: r.credits, sgpa: r.sgpa });
    var c = cgpa(all);
    var need = neededSgpa(state.cgpa.target, c.credits, c.points, 20);
    var needMsg = "";
    if (c.cgpa !== null) {
      if (need.status === "already") needMsg = " 🎉 Target already reached — even a low next semester keeps you above " + state.cgpa.target + "!";
      else if (need.status === "above") needMsg = " 🎉 You are already above target " + state.cgpa.target + " — score SGPA <b>" + need.needed + "</b>+ next semester (20 credits) to stay above.";
      else if (need.status === "impossible") needMsg = " ⚠️ Target " + state.cgpa.target + " needs SGPA " + need.needed + " next sem (20 credits) — not possible in one sem; aim for 10 and extend the plan.";
      else if (need.status === "ok") needMsg = " 🎯 To reach CGPA <b>" + state.cgpa.target + "</b>, score SGPA <b>" + need.needed + "</b> next semester (20 credits).";
    }
    $("btechCgpaOut").innerHTML = c.cgpa === null ? "CGPA appears here." :
      "CGPA: <b>" + c.cgpa + "</b> · Percentage ≈ <b>" + cgpaToPercent(c.cgpa, state.cgpa.factor) + "%</b> · Total credits: " + c.credits + needMsg;
    $("btechCgTarget").value = state.cgpa.target;
    $("btechCgFactor").value = state.cgpa.factor;
  }

  /* ---------- Exams ---------- */
  function renderExams() {
    var html = "";
    var sorted = state.exams.slice().sort(function (a, b) { return (a.date || "") < (b.date || "") ? -1 : 1; });
    sorted.forEach(function (e) {
      var i = state.exams.indexOf(e);
      var d = daysUntil(e.date);
      var chip = d === null ? "" : d < 0 ? '<span class="btech-chip bad">Done</span>' : d === 0 ? '<span class="btech-chip bad">Today!</span>' : d <= 3 ? '<span class="btech-chip warn">' + d + (d === 1 ? ' day left' : ' days left') + '</span>' : '<span class="btech-chip ok">' + d + ' days left</span>';
      var plan = revisionPlan(e.date, (e.topics || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean));
      var planHtml = plan.map(function (p) { return '<div class="btech-plan-day"><b>' + esc(p.date) + '</b> — ' + esc(p.label) + (p.items.length ? ': ' + p.items.map(esc).join(", ") : "") + '</div>'; }).join("");
      html += '<div class="btech-item"><div class="btech-item-head"><b>' + esc(e.subject) + '</b> ' + chip +
        '<span class="small">' + (e.date ? fmtDate(parseDateOnly(e.date)) : "") + '</span>' +
        '<button class="btn btn-ghost btn-small" type="button" data-exam-del="' + i + '">✕</button></div>' +
        '<details><summary>📅 Revision plan</summary>' + planHtml + '</details></div>';
    });
    $("btechExamList").innerHTML = html || '<p class="small">Add your first exam — countdown + revision plan appear automatically. Deadline Agent will remind you 7, 3, 1 and 0 days before.</p>';
  }

  /* ---------- Viva ---------- */
  function isPro() {
    try { return Boolean(window.SaaS && SaaS.state && SaaS.state.plan && SaaS.state.plan !== "free"); } catch (e) { return false; }
  }
  function vivaFreeLeft() {
    var today = new Date().toISOString().slice(0, 10);
    if (state.vivaCount.day !== today) { state.vivaCount = { day: today, n: 0 }; }
    return Math.max(0, 3 - state.vivaCount.n);
  }
  function currentChunks() {
    var out = [];
    try {
      if (typeof chunks !== "undefined" && chunks && chunks.length) {
        chunks.forEach(function (c, i) {
          out.push({ text: c, doc: (typeof chunkDoc !== "undefined" && chunkDoc[i]) || "Document", page: (typeof chunkPage !== "undefined" && chunkPage[i]) || null });
        });
        return out;
      }
    } catch (e) {}
    var txt = ($("btechVivaText") && $("btechVivaText").value || "").trim();
    if (txt) {
      var words = txt.split(/\s+/);
      for (var i = 0; i < words.length; i += 90) out.push({ text: words.slice(i, i + 105).join(" "), doc: "Your notes", page: null });
    }
    return out;
  }
  function renderViva() {
    var list = state.vivaLast || [];
    $("btechVivaList").innerHTML = list.length ? list.map(function (v, i) {
      return '<div class="btech-item"><b>Q' + (i + 1) + '. ' + esc(v.q) + '</b>' +
        '<details><summary>Show grounded answer</summary><p class="sub" style="margin:8px 0">' + esc(v.answer) + '</p><p class="small">Source: ' + esc(v.source) + '</p></details></div>';
    }).join("") : '<p class="small">Load a lab manual / notes in the Live Demo above (or paste notes below), then tap Generate. Questions + answers come only from your document, with sources.</p>';
    $("btechVivaGate").textContent = isPro() ? "Pro: unlimited viva generations ✨" : "Free: " + vivaFreeLeft() + " viva generation(s) left today · Student Pro = unlimited";
  }
  function generateViva() {
    if (!isPro() && vivaFreeLeft() <= 0) {
      $("btechVivaGate").innerHTML = "Free limit reached for today. <a href=\"#pricing\">Student Pro (₹99/month)</a> unlocks unlimited viva generations — all calculators stay free forever.";
      return;
    }
    var ch = currentChunks();
    if (!ch.length) { $("btechVivaGate").textContent = "Add a document in the Live Demo (or paste notes below) first."; return; }
    var qs = vivaFromChunks(ch, 10);
    if (!qs.length) { $("btechVivaGate").textContent = "Could not find clear concepts in this document — try a lab manual or class notes with definitions."; return; }
    state.vivaLast = qs;
    state.vivaCount.n += 1;
    save(); renderViva();
    if (window.CampusAgents && CampusAgents.notify) CampusAgents.notify("agent", "🎤 Viva prep ready", qs.length + " likely viva questions generated from your notes with grounded answers.", { silent: true });
  }

  /* ---------- Backlog ---------- */
  function renderBacklog() {
    if ($("btechBacklogSupp").value !== state.suppDate) $("btechBacklogSupp").value = state.suppDate || "";
    var plan = backlogPlan(state.backlogs, parseFloat($("btechBacklogHours").value) || 2, null, state.suppDate || null);
    var rows = state.backlogs.map(function (b, i) {
      return '<div class="btech-row"><input type="text" data-bl="subject" data-i="' + i + '" value="' + esc(b.subject) + '" placeholder="Backlog subject" aria-label="Backlog subject">' +
        '<input type="number" min="1" data-bl="credits" data-i="' + i + '" value="' + esc(b.credits) + '" placeholder="Credits" aria-label="Credits">' +
        '<select data-bl="difficulty" data-i="' + i + '" aria-label="Difficulty">' +
        ["easy", "medium", "hard"].map(function (d) { return '<option value="' + d + '"' + (b.difficulty === d ? " selected" : "") + '>' + d + '</option>'; }).join("") + '</select>' +
        '<input type="number" min="1" data-bl="topics" data-i="' + i + '" value="' + esc(b.topics) + '" placeholder="Topics" aria-label="Topics count">' +
        '<button class="btn btn-ghost btn-small" type="button" data-bl-del="' + i + '">✕</button></div>';
    }).join("");
    $("btechBacklogRows").innerHTML = rows || '<p class="small">Add backlog subjects — priority order + dates appear below.</p>';
    $("btechBacklogOut").innerHTML = plan.items.length ?
      plan.items.map(function (s) { return '<div class="btech-plan-day"><b>Priority ' + s.priority + ': ' + esc(s.subject) + '</b> (' + s.credits + ' credits, ' + esc(s.difficulty) + ', ' + s.topics + ' topics, ~' + s.hours + ' hrs) — ' + esc(s.from) + ' → ' + esc(s.to) + '</div>'; }).join("") +
      '<p class="sub" style="margin-top:8px">Total: <b>' + plan.totalDays + ' days</b>, finish by <b>' + esc(plan.finishDate) + '</b>' +
      (plan.fitsBeforeSupplementary === true ? ' ✅ fits before your supplementary exam.' : plan.fitsBeforeSupplementary === false ? ' ⚠️ increase daily hours to finish before the supplementary exam.' : '') + '</p>'
      : "";
  }

  /* ---------- Placement ---------- */
  function placementItems() {
    var core = (STREAMS[state.stream] || []).map(function (s) { return "Core: " + s + " — revise + 20 MCQs"; });
    return COMMON_PLACEMENT.concat(core);
  }
  function renderPlacement() {
    var items = placementItems();
    var done = items.filter(function (it) { return state.placement.done[it]; }).length;
    var pct = items.length ? Math.round((done / items.length) * 100) : 0;
    var weeks = null, perWeek = null;
    if (state.placement.targetDate) {
      var d = daysUntil(state.placement.targetDate);
      if (d !== null && d > 0) { weeks = Math.max(1, Math.ceil(d / 7)); perWeek = Math.ceil((items.length - done) / weeks); }
    }
    $("btechPlaceOut").innerHTML = "Progress: <b>" + done + "/" + items.length + " (" + pct + "%)</b>" +
      (perWeek !== null ? " · Target: finish <b>" + perWeek + " item(s) per week</b> for " + weeks + " week(s)" : " · Set a target date to get weekly targets") +
      '<div class="conf-bar" style="margin-top:8px"><div class="conf-fill" style="width:' + pct + '%"></div></div>';
    $("btechPlaceList").innerHTML = items.map(function (it) {
      return '<label class="btech-check"><input type="checkbox" data-place="' + esc(it) + '"' + (state.placement.done[it] ? " checked" : "") + '> <span>' + esc(it) + '</span></label>';
    }).join("");
    $("btechPlaceDate").value = state.placement.targetDate || "";
  }

  /* ---------- Opportunities ---------- */
  var SAMPLE_OPPS = [
    { name: "Internshala — internships for all branches", type: "Internship", platform: "Internshala", deadline: "", link: "https://internshala.com/internships", sample: true },
    { name: "Unstop — hackathons & competitions", type: "Hackathon", platform: "Unstop", deadline: "", link: "https://unstop.com/hackathons", sample: true },
    { name: "Devfolio — hackathons", type: "Hackathon", platform: "Devfolio", deadline: "", link: "https://devfolio.co/hackathons", sample: true },
    { name: "HackerEarth — coding challenges", type: "Hackathon", platform: "HackerEarth", deadline: "", link: "https://www.hackerearth.com/challenges/", sample: true }
  ];
  function renderOpportunities() {
    var all = state.opportunities.concat(SAMPLE_OPPS);
    $("btechOppList").innerHTML = all.map(function (o, idx) {
      var i = state.opportunities.indexOf(o);
      var d = o.deadline ? daysUntil(o.deadline) : null;
      var chip = o.sample ? '<span class="btech-chip">Sample — add your deadlines</span>' :
        d === null ? "" : d < 0 ? '<span class="btech-chip bad">Closed</span>' : d <= 3 ? '<span class="btech-chip warn">' + d + (d === 1 ? ' day left' : ' days left') + '</span>' : '<span class="btech-chip ok">' + d + ' days left</span>';
      return '<div class="btech-item"><div class="btech-item-head"><b>' + esc(o.name) + '</b> ' + chip + '</div>' +
        '<p class="small" style="margin:4px 0">' + esc(o.type || "") + (o.platform ? " · " + esc(o.platform) : "") + (o.deadline ? " · Deadline: " + fmtDate(parseDateOnly(o.deadline)) : "") + '</p>' +
        '<div class="row" style="margin-top:4px">' + (o.link ? '<a class="btn btn-ghost btn-small" href="' + esc(o.link) + '" target="_blank" rel="noopener">Open ↗</a>' : "") +
        (o.sample ? '<button class="btn btn-primary btn-small" type="button" data-opp-copy="' + idx + '">＋ Track this</button>' : '<button class="btn btn-ghost btn-small" type="button" data-opp-del="' + i + '">✕ Remove</button>') + '</div></div>';
    }).join("");
  }

  /* ---------- Timetable ---------- */
  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function renderTimetable() {
    var todayName = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][new Date().getDay()];
    var todayClasses = state.timetable.filter(function (c) { return c.day === todayName; }).sort(function (a, b) { return (a.time || "") < (b.time || "") ? -1 : 1; });
    $("btechToday").innerHTML = "<b>Today (" + todayName + "):</b> " + (todayClasses.length ?
      todayClasses.map(function (c) { return esc(c.time) + " " + esc(c.subject) + (c.room ? " (" + esc(c.room) + ")" : ""); }).join(" · ") :
      (todayName === "Sunday" ? "Sunday — rest / revision day 🌿" : "No classes added for today yet."));
    $("btechTtGrid").innerHTML = DAYS.map(function (day) {
      var cls = state.timetable.filter(function (c) { return c.day === day; }).sort(function (a, b) { return (a.time || "") < (b.time || "") ? -1 : 1; });
      return '<div class="btech-day' + (day === todayName ? " today" : "") + '"><b>' + day + '</b>' +
        (cls.length ? cls.map(function (c) { var i = state.timetable.indexOf(c); return '<div class="btech-class">' + esc(c.time) + ' · ' + esc(c.subject) + (c.room ? ' · ' + esc(c.room) : '') + ' <button class="btech-x" type="button" data-tt-del="' + i + '" aria-label="Remove class">✕</button></div>'; }).join("") : '<p class="small">No classes</p>') + '</div>';
    }).join("");
  }

  /* ---------- Stream / year ---------- */
  function renderProfile() {
    var sel = $("btechStream");
    sel.innerHTML = Object.keys(STREAMS).map(function (s) { return '<option' + (s === state.stream ? " selected" : "") + '>' + esc(s) + '</option>'; }).join("");
    $("btechYear").value = state.year;
    var f = YEAR_FOCUS[state.year] || YEAR_FOCUS["1"];
    $("btechYearTip").innerHTML = "<b>" + esc(f.label) + ":</b> " + esc(f.tip);
    TABS.forEach(function (t) {
      var b = $("btech-tab-" + t);
      if (b) b.classList.toggle("btech-hot", f.highlight.indexOf(t) !== -1);
    });
    $("btechCoreSubjects").innerHTML = "<b>Your core subjects (" + esc(state.stream) + "):</b> " + (STREAMS[state.stream] || []).map(esc).join(" · ");
  }


  function renderAll() {
    applyLang(); renderProfile(); renderAttendance(); renderCgpa(); renderExams();
    renderViva(); renderBacklog(); renderPlacement(); renderOpportunities(); renderTimetable();
    if (window.__BTechHub2) window.__BTechHub2.renderAll();
  }
  // Bridge for campusrag-btech2.js (agents + expansion tools)
  window.__BTechHub = {
    getState: function () { return state; }, setState: function (v) { state = v; },
    save: save, $: $, esc: esc, showTab: showTab, renderAll: renderAll,
    placementItems: placementItems, currentChunks: currentChunks, generateViva: generateViva,
    renderBacklog: renderBacklog, renderPlacement: renderPlacement, renderToday: null,
    fmtDate: fmtDate, parseDateOnly: parseDateOnly, scanDeadlines: scanDeadlines
  };

  /* ---------- Events ---------- */
  function onEv(id, ev, fn){ var e = $(id); if (e) e.addEventListener(ev, fn); }
  function bind() {
    TABS.forEach(function (t) { var b = $("btech-tab-" + t); if (b) b.addEventListener("click", function () { showTab(t); }); });
    // Keyboard: Left/Right/Home/End move between tabs (WAI-ARIA tabs pattern).
    TABS.forEach(function (t, i) {
      var b = $("btech-tab-" + t); if (!b) return;
      b.addEventListener("keydown", function (e) {
        var j = null;
        if (e.key === "ArrowRight") j = (i + 1) % TABS.length;
        else if (e.key === "ArrowLeft") j = (i - 1 + TABS.length) % TABS.length;
        else if (e.key === "Home") j = 0;
        else if (e.key === "End") j = TABS.length - 1;
        if (j === null) return;
        e.preventDefault();
        showTab(TABS[j]);
        var nb = $("btech-tab-" + TABS[j]); if (nb) nb.focus();
      });
    });
    [["btechLangEn", "en"], ["btechLangTe", "te"], ["btechLangHi", "hi"]].forEach(function (pair) {
      var b = $(pair[0]); if (b) b.addEventListener("click", function () { state.lang = pair[1]; save(); applyLang(); });
    });
    // Mirror the main answer-language toggle into hub headings.
    [["langEn", "en"], ["langTe", "te"], ["langHi", "hi"]].forEach(function (pair) {
      var b = $(pair[0]); if (b) b.addEventListener("click", function () { state.lang = pair[1]; save(); applyLang(); });
    });
    onEv("btechStream", "change", function () { state.stream = this.value; save(); renderProfile(); renderPlacement(); });
    onEv("btechYear", "change", function () { state.year = this.value; save(); renderProfile(); });

    // Attendance
    onEv("btechAttRows", "input", function (e) {
      var i = e.target.getAttribute("data-i"), f = e.target.getAttribute("data-att");
      if (i === null || !f) return;
      state.attendance.rows[+i][f] = f === "subject" ? e.target.value : (+e.target.value || 0);
      save(); renderAttendance();
      var el = document.querySelector('[data-att="' + f + '"][data-i="' + i + '"]');
      if (el) { el.focus(); var v = el.value; el.value = ""; el.value = v; }
    });
    onEv("btechAttRows", "click", function (e) {
      var d = e.target.getAttribute("data-att-del");
      if (d !== null) { state.attendance.rows.splice(+d, 1); save(); renderAttendance(); }
    });
    onEv("btechAttAdd", "click", function () { state.attendance.rows.push({ subject: "", attended: 0, total: 0 }); save(); renderAttendance(); });
    onEv("btechAttTarget", "input", function () { state.attendance.target = Math.min(100, Math.max(1, +this.value || 75)); save(); renderAttendance(); });
    onEv("btechAttTarget2", "input", function () { state.attendance.target2 = Math.min(100, Math.max(1, +this.value || 65)); save(); renderAttendance(); });

    // CGPA
    onEv("btechCgRows", "input", function (e) {
      var i = e.target.getAttribute("data-i"), f = e.target.getAttribute("data-cg");
      if (i === null || !f) return;
      state.cgpa.subjects[+i][f] = f === "credits" ? (+e.target.value || 0) : e.target.value;
      save(); renderCgpa();
      var el = document.querySelector('[data-cg="' + f + '"][data-i="' + i + '"]');
      if (el) { el.focus(); var v = el.value; el.value = ""; el.value = v; }
    });
    onEv("btechCgRows", "click", function (e) { var d = e.target.getAttribute("data-cg-del"); if (d !== null) { state.cgpa.subjects.splice(+d, 1); save(); renderCgpa(); } });
    onEv("btechCgAdd", "click", function () { state.cgpa.subjects.push({ name: "", credits: 3, grade: "" }); save(); renderCgpa(); });
    onEv("btechSemRows", "input", function (e) {
      var i = e.target.getAttribute("data-i"), f = e.target.getAttribute("data-sem");
      if (i === null || !f) return;
      state.cgpa.semesters[+i][f] = +e.target.value || 0; save(); renderCgpa();
      var el = document.querySelector('[data-sem="' + f + '"][data-i="' + i + '"]');
      if (el) { el.focus(); var v = el.value; el.value = ""; el.value = v; }
    });
    onEv("btechSemRows", "click", function (e) { var d = e.target.getAttribute("data-sem-del"); if (d !== null) { state.cgpa.semesters.splice(+d, 1); save(); renderCgpa(); } });
    onEv("btechSemAdd", "click", function () { state.cgpa.semesters.push({ credits: 20, sgpa: "" }); save(); renderCgpa(); });
    onEv("btechCgTarget", "input", function () { state.cgpa.target = +this.value || 8.5; save(); renderCgpa(); });
    onEv("btechCgFactor", "input", function () { state.cgpa.factor = +this.value || 9.5; save(); renderCgpa(); });

    // Exams
    onEv("btechExamAdd", "click", function () {
      var subject = $("btechExamSubject").value.trim(), date = $("btechExamDate").value;
      if (!subject || !date) { $("btechExamMsg").textContent = "Enter subject + exam date."; return; }
      state.exams.push({ subject: subject, date: date, topics: $("btechExamTopics").value.trim() });
      $("btechExamSubject").value = ""; $("btechExamTopics").value = ""; $("btechExamMsg").textContent = "";
      save(); renderExams(); notifyDeadline("Exam", subject, date);
    });
    onEv("btechExamList", "click", function (e) { var d = e.target.getAttribute("data-exam-del"); if (d !== null) { state.exams.splice(+d, 1); save(); renderExams(); } });

    // Viva
    onEv("btechVivaGen", "click", generateViva);

    // Backlog
    onEv("btechBacklogRows", "input", function (e) {
      var i = e.target.getAttribute("data-i"), f = e.target.getAttribute("data-bl");
      if (i === null || !f) return;
      state.backlogs[+i][f] = (f === "credits" || f === "topics") ? (+e.target.value || 0) : e.target.value;
      save(); renderBacklog();
      var el = document.querySelector('[data-bl="' + f + '"][data-i="' + i + '"]');
      if (el) { el.focus(); var v = el.value; el.value = ""; el.value = v; }
    });
    onEv("btechBacklogRows", "click", function (e) { var d = e.target.getAttribute("data-bl-del"); if (d !== null) { state.backlogs.splice(+d, 1); save(); renderBacklog(); } });
    onEv("btechBacklogAdd", "click", function () { state.backlogs.push({ subject: "", credits: 3, difficulty: "medium", topics: 5 }); save(); renderBacklog(); });
    onEv("btechBacklogHours", "input", renderBacklog);
    onEv("btechBacklogSupp", "input", renderBacklog);

    // Placement
    onEv("btechPlaceList", "change", function (e) {
      var k = e.target.getAttribute("data-place");
      if (k) { state.placement.done[k] = e.target.checked; save(); renderPlacement(); }
    });
    onEv("btechPlaceDate", "input", function () { state.placement.targetDate = this.value; save(); renderPlacement(); });

    // Opportunities
    onEv("btechOppAdd", "click", function () {
      var name = $("btechOppName").value.trim();
      if (!name) { $("btechOppMsg").textContent = "Enter a name."; return; }
      state.opportunities.push({ name: name, type: $("btechOppType").value, platform: $("btechOppPlatform").value.trim(), deadline: $("btechOppDeadline").value, link: $("btechOppLink").value.trim() });
      $("btechOppName").value = ""; $("btechOppPlatform").value = ""; $("btechOppLink").value = ""; $("btechOppMsg").textContent = "";
      save(); renderOpportunities(); scanDeadlines();
    });
    onEv("btechOppList", "click", function (e) {
      var d = e.target.getAttribute("data-opp-del"), c = e.target.getAttribute("data-opp-copy");
      if (d !== null) { state.opportunities.splice(+d, 1); save(); renderOpportunities(); }
      if (c !== null) {
        var all = state.opportunities.concat(SAMPLE_OPPS);
        var s = all[+c];
        if (s) { state.opportunities.push({ name: s.name, type: s.type, platform: s.platform, deadline: "", link: s.link }); save(); renderOpportunities(); }
      }
    });

    // Timetable
    onEv("btechTtAdd", "click", function () {
      var subject = $("btechTtSubject").value.trim();
      if (!subject) { $("btechTtMsg").textContent = "Enter subject."; return; }
      state.timetable.push({ day: $("btechTtDay").value, time: $("btechTtTime").value || "09:00", subject: subject, room: $("btechTtRoom").value.trim() });
      $("btechTtSubject").value = ""; $("btechTtRoom").value = ""; $("btechTtMsg").textContent = "";
      save(); renderTimetable();
    });
    onEv("btechTtGrid", "click", function (e) { var d = e.target.getAttribute("data-tt-del"); if (d !== null) { state.timetable.splice(+d, 1); save(); renderTimetable(); } });
  }


    if (window.__BTechHub2) window.__BTechHub2.bind();
  function init() {
    if (!$("btech")) return;
    bind(); renderAll(); showTab("today"); window.__BTechHub.ready = true;
    // Part 2 (campusrag-btech2.js) loads before DOMContentLoaded fires, so its
    // listeners must be bound here — otherwise notes/resume/pomodoro/converter
    // controls render but never respond. bind2() is idempotent.
    if (window.__BTechHub2) window.__BTechHub2.bind();
    loadFromCloud();
    setTimeout(function () { scanDeadlines(); if (window.__BTechHub2) window.__BTechHub2.runHubAgents(); }, 2500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();

// Real-time Hub sync: apply remote Hub state from another device.
if (typeof document !== "undefined") document.addEventListener("campusrag-rt-hub", function (e) {
  try {
    if (!window.__BTechHub || !window.__BTechHub.ready) return;
    var remote = JSON.parse((e.detail && e.detail.data) || "null");
    if (!remote) return;
    var local = window.__BTechHub.getState();
    if (JSON.stringify(remote) === JSON.stringify(local)) return;
    if ((remote._updatedAt || 0) >= (local._updatedAt || 0)) {
      window.__BTechHub.setState(remote);
      window.__BTechHub.renderAll();
    }
  } catch (err) {}
});
