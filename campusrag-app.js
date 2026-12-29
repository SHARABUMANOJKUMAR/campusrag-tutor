
const SAMPLE = `ABC College of Engineering, Kadapa — Official Student Notice 2027-28
Circular No. ABC/ADM/2027/14 · Issued by the Principal's Office

All students of B.Tech II, III and IV years are informed of the following fee, hostel, examination, library and scholarship rules for the academic year 2027-28. Students are advised to read this notice carefully and complete all payments and applications before the dates given below.

Tuition Fees:
The CSE tuition fee is Rs. 85,000 per year. The ECE tuition fee is Rs. 78,000 per year. The Mechanical tuition fee is Rs. 72,000 per year. Students must pay the tuition fee on or before 15 August 2027. A late fee of Rs. 500 per week applies after the last date. Fee payment is accepted online through the college portal and at the accounts office.

Hostel Rules:
Hostel admission opens on 1 July 2027. The hostel fee is Rs. 55,000 per year including mess charges. Hostel residents must return to the hostel by 9:30 PM every day. Visitors are allowed only on Sundays between 10 AM and 5 PM. Ragging in any form is strictly prohibited and will lead to immediate expulsion.

Examinations:
The semester examinations begin on 10 November 2027. Hall tickets will be issued from 3 November 2027 at the examination cell. Students must carry their college ID card and hall ticket to every examination. The minimum attendance required to write the examinations is 75 percent.

Library Rules:
The central library is open from 8 AM to 8 PM on all working days. Each student may borrow up to 3 books at a time for 14 days. A fine of Rs. 2 per day is charged for overdue books. Reference books and journals cannot be taken outside the library.

Scholarships:
Merit scholarships are awarded to students scoring above 85 percent in the previous semester. Scholarship applications close on 30 September 2027. Students must submit their mark sheet and income certificate with the application.

For any clarification, students may contact the college office between 9 AM and 5 PM on working days.
— Principal, ABC College of Engineering, Kadapa`;

var $ = function(id){ return document.getElementById(id); };
function on(id,ev,fn){ var e=$(id); if(e) e.addEventListener(ev,fn); }
function setText(id,v){ var e=$(id); if(e) e.textContent=v; }
const STOP = new Set("what is the a an and or of to in on for with how when where who which are was were do does did can i you your my me it this that from at by be will would should please tell give".split(" "));
let chunks = [], lang = "en", lastResult = null;
const stats = {docs:0, qs:0, totalMs:0, lastHash:""};
const MONTHS = {january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11,jan:0,feb:1,mar:2,apr:3,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11};
var extraDocs = []; var chunkDoc = []; var chunkPage = []; var chunkMeta = []; var mainDocMeta = null;
let _pdfJsPromise = null;
function loadPdfJs(){
  if(window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if(_pdfJsPromise) return _pdfJsPromise;
  _pdfJsPromise = new Promise((resolve,reject)=>{
    const sc=document.createElement("script"); sc.src="https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
    sc.onload=()=>{ try{ pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js"; }catch(e){} resolve(window.pdfjsLib); };
    sc.onerror=reject; document.head.appendChild(sc);
  });
  return _pdfJsPromise;
}
const EXAM_SAMPLE = `ABC College of Engineering — Semester Examination Timetable, November 2027
The III Semester examinations begin on 10 November 2027. Data Structures examination is on 12 November 2027. Database Management Systems examination is on 15 November 2027. Operating Systems examination is on 18 November 2027. The last date to apply for revaluation is 5 December 2027. Practical examinations will be conducted from 20 November 2027. Students must report to the examination hall 30 minutes before the examination.`;
const HOSTEL_SAMPLE = `ABC College Hostel and Mess Rules 2027-28
The hostel mess fee is Rs. 32,000 per year. Mess timings are 7 AM to 9 AM for breakfast and 7 PM to 9 PM for dinner. Hostel room allotment closes on 25 July 2027. Students must pay the mess fee on or before 5 August 2027. A late fee of Rs. 200 per week applies to mess fee payments after the last date. Guests are not allowed inside hostel rooms.`;
function mainDocName(){ const el=$("doc"); const t = el?el.value.trim():""; if(!t) return "Main document"; const first = t.split(/\n/)[0].trim(); return first.length > 42 ? first.slice(0,42)+"…" : (first || "Main document"); }
function allDocs(){ const docs = []; const el=$("doc"); const main = el?el.value.trim():""; if(main) docs.push({name: mainDocName(), text: main, meta: mainDocMeta}); extraDocs.forEach(d=>docs.push(d)); return docs; }
function docMetaFor(d){ const m=(d&&d.meta)||{}; const sg=window.CampusSafeguards; return Object.assign({},m,{docDate:m.docDate||(sg?sg.documentDate(d.text,d.name):null),quality:m.quality||"high",previews:m.previews||{}}); }
function combinedText(){ return allDocs().map(d=>d.text).join("\n\n"); }

function words(text){ return text.trim().split(/\s+/).filter(Boolean); }
function params(){ const v=(id,d)=>{const e=$(id); return e?+e.value:d;}; return {size:v("chunkSize",120), overlap:v("overlap",20), k:v("topK",3), temp:v("temp",0.2)}; }
function esc(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); }
function hash(s){ let h=0; for(let i=0;i<s.length;i++){ h=(h*31 + s.charCodeAt(i))|0; } return h; }

function chunkDocument(){
  const docs = allDocs();
  const {size, overlap} = params();
  chunks = []; chunkDoc = []; chunkPage = []; chunkMeta = [];
  if(!docs.length){ setText("chunkStat","No chunks yet"); setText("statChunks","0"); return; }
  const step = Math.max(10, size - Math.min(overlap, size - 10));
  docs.forEach(d=>{
    const parts = d.text.split(/\[Page (\d+)\]/);
    const segs = [];
    if(parts.length > 1){ if(parts[0].trim()) segs.push({page:null, text:parts[0]}); for(let j=1;j<parts.length;j+=2){ segs.push({page:+parts[j], text:parts[j+1]||""}); } }
    else segs.push({page:null, text:d.text});
    const meta = docMetaFor(d);
    segs.forEach(seg=>{
      // Pack whole lines first so a fee-table row is never split across
      // chunks; only a single over-long line falls back to word windows.
      const lines = seg.text.split(/\n+/).map(l=>l.trim()).filter(Boolean);
      let buf = [], bufWords = 0;
      const flush = ()=>{ if(buf.length){ chunks.push(buf.join("\n")); chunkDoc.push(d.name); chunkPage.push(seg.page); chunkMeta.push(meta); buf=[]; bufWords=0; } };
      lines.forEach(line=>{
        const lw = words(line).length;
        if(lw > size){ flush(); const w=words(line); for(let i=0;i<w.length;i+=step){ chunks.push(w.slice(i,i+size).join(" ")); chunkDoc.push(d.name); chunkPage.push(seg.page); chunkMeta.push(meta); if(i+size>=w.length) break; } return; }
        if(bufWords + lw > size && buf.length){ const last=buf[buf.length-1]; flush(); if(words(last).length<=overlap){ buf=[last]; bufWords=words(last).length; } }
        buf.push(line); bufWords += lw;
      });
      flush();
    });
  });
  setText("chunkStat", chunks.length + (chunks.length===1 ? " chunk created" : " chunks created") + (docs.length>1 ? " · " + docs.length + " documents" : ""));
  setText("statChunks", chunks.length);
}

const SYN = {apply:"application",applies:"application",applying:"application",applications:"application",borrowing:"borrow",borrowed:"borrow",timings:"timing",timing:"time",exams:"examination",exam:"examination",fees:"fee",tickets:"ticket",books:"book",rules:"rule",dates:"date",deadlines:"deadline",charges:"charge",students:"student",hostels:"hostel",scholarships:"scholarship",notices:"notice",circulars:"circular"};
function stem(t){
  if(SYN[t]) return SYN[t];
  if(t.length>4 && t.endsWith("ies")) return t.slice(0,-3)+"y";
  if(t.length>4 && t.endsWith("ing")) return t.slice(0,-3);
  if(t.length>3 && t.endsWith("es")) return t.slice(0,-2);
  if(t.length>3 && t.endsWith("s")) return t.slice(0,-1);
  return t;
}
function tokens(text){ return text.toLowerCase().replace(/[^a-z0-9%.\s]/g," ").split(/\s+/).filter(t=>t && !STOP.has(t) && t.length>1).map(stem); }
let _idfCache = {key:"", idf:{}};
function idfMap(){
  const key = chunks.length + ":" + hash(chunks.join("|").slice(0,4000));
  if(_idfCache.key === key) return _idfCache.idf;
  const df = {};
  chunks.forEach(c=>{ [...new Set(tokens(c))].forEach(t=>{ df[t]=(df[t]||0)+1; }); });
  const N = Math.max(1, chunks.length); const idf = {};
  Object.keys(df).forEach(t=>{ idf[t] = Math.log(1 + N/(1+df[t])); });
  _idfCache = {key, idf}; return idf;
}
function scoreChunk(qTokens, chunk){
  const cTokens = tokens(chunk); const freq = {}; cTokens.forEach(t=>freq[t]=(freq[t]||0)+1);
  const idf = idfMap();
  let dot = 0, qNorm = 0, cNorm = 0; const matched = [];
  qTokens.forEach(t=>{ const w = idf[t] || 1; qNorm += w*w; if(freq[t]){ dot += (1 + Math.log(freq[t])) * w * w; matched.push(t); } });
  Object.keys(freq).forEach(t=>{ const w = idf[t] || 1; cNorm += Math.pow((1+Math.log(freq[t]))*w, 2); });
  const cosine = (qNorm && cNorm) ? dot / (Math.sqrt(qNorm) * Math.sqrt(cNorm)) : 0;
  const coverage = qTokens.length ? matched.length / qTokens.length : 0;
  const score = cosine * 3 + coverage * 1.2 + matched.length * 0.15;
  return {score, matched};
}
function sentences(text){
  // Keep table rows / list lines as their own units; prose lines still
  // split into sentences. Flattening everything first was how a fee
  // amount could end up quoted beside the wrong branch.
  const out = [];
  String(text||"").split(/\n+/).forEach(line=>{
    const safe = line.replace(/\s+/g," ").trim().replace(/\b(Rs|Mr|Mrs|Ms|Dr|No|St)\./g,"$1␣").replace(/(\d)\.(\d)/g,"$1·$2");
    if(!safe) return;
    (safe.match(/[^.!?]+[.!?]+/g) || [safe]).forEach(s=>out.push(s.replace(/(\d)·(\d)/g,"$1.$2").replace(/␣/g,".").trim()));
  });
  return out.filter(Boolean);
}
function cleanSentence(s){
  let out = s.trim();
  const idx = out.lastIndexOf(": ");
  if(idx > 0 && idx < 90){
    const after = out.slice(idx+2);
    if(/\b(is|are|must|begin|opens|close|will|may|charged|awarded)\b/i.test(after)) out = after;
  }
  return out;
}
function pickSentences(qTokens, topChunks, temp){
  const scored = [];
  const wantsTime = qTokens.some(t=>["time","timing","when","date","day","deadline"].includes(t));
  const wantsMoney = qTokens.some(t=>["fee","pay","amount","cost","charge","price","date","deadline"].includes(t));
  let order = 0;
  [...topChunks].sort((a,b)=>a.i-b.i).forEach(c=>{
    sentences(c.text).forEach(s=>{
      const st = tokens(s); let sc=0;
      qTokens.forEach(t=>{ if(st.includes(t)) sc++; });
      const hasTime = /\b\d{1,2}:\d{2}\s*(AM|PM)?\b/i.test(s) || /\b\d{1,2}\s*(AM|PM)\b/.test(s);
      const hasDate = extractDates(s).length > 0;
      const hasAmount = /(?:Rs\.?|₹|INR)\s*[\d,]+/.test(s);
      if(sc>0 && wantsTime && (hasTime || hasDate)) sc += 1.5;
      if(sc===0 && wantsTime && hasTime) sc = 1.2;
      if(sc>0 && wantsMoney && hasAmount) sc += 2.5;
      else if(sc>0 && wantsMoney && hasDate) sc += 1;
      if(sc>0) scored.push({s:cleanSentence(s), sc, order:order++});
    });
  });
  scored.sort((a,b)=>b.sc-a.sc || a.order-b.order);
  const limit = temp <= 0.3 ? 2 : (temp <= 0.7 ? 3 : 4);
  const seen = new Set(); const out=[];
  for(const x of scored){ const key=x.s.toLowerCase(); if(!seen.has(key)){ seen.add(key); out.push(x.s);} if(out.length>=limit) break; }
  if(wantsMoney){
    const amtCands = scored.filter(x=>/(?:Rs\.?|₹|INR)\s*[\d,]+/.test(x.s)).map(x=>{ const st=tokens(x.s); let m=qTokens.filter(t=>st.includes(t)).length; for(let j=0;j<qTokens.length-1;j++){ for(let k2=0;k2<st.length-1;k2++){ if(st[k2]===qTokens[j] && st[k2+1]===qTokens[j+1]){ m+=2; break; } } } if(/late fee/i.test(x.s) && !qTokens.includes("late")) m-=3; return {x, m}; }).sort((a,b)=>b.m-a.m || b.x.sc-a.x.sc);
    const amt = amtCands[0] && amtCands[0].m>=2 ? amtCands[0].x : null;
    if(amt && !out.includes(amt.s)){ out.unshift(amt.s); if(out.length>limit) out.pop(); }
  }
  return out;
}

/* ---------- Smart Document Intelligence ---------- */
function extractDates(text){
  const out = []; const seen = new Set();
  const push = (d,label)=>{ if(!d || isNaN(d)) return; const key=d.toDateString(); if(!seen.has(key)){ seen.add(key); out.push({date:d,label}); } };
  // Reject impossible days (31 February, 29 Feb in a non-leap year): the
  // Date constructor silently rolls them into the next month, which would
  // put a wrong deadline on the student's alerts.
  const mk = (y, mo, da)=>{ const d = new Date(y, mo, da); return (d.getFullYear()===y && d.getMonth()===mo && d.getDate()===da) ? d : null; };
  let m;
  const re = /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{4})\b/gi;
  while((m = re.exec(text)) !== null){ push(mk(+m[3], MONTHS[m[2].toLowerCase()], +m[1]), m[0]); }
  const reUS = /\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2}),?\s+(\d{4})\b/gi;
  while((m = reUS.exec(text)) !== null){ push(mk(+m[3], MONTHS[m[1].toLowerCase()], +m[2]), m[0]); }
  const reIso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
  while((m = reIso.exec(text)) !== null){ const mm=+m[2], dd=+m[3]; if(mm>=1 && mm<=12 && dd>=1 && dd<=31) push(mk(+m[1], mm-1, dd), m[0]); }
  const reNum = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/g;
  while((m = reNum.exec(text)) !== null){
    const dd=+m[1], mm=+m[2];
    if(dd>=1 && dd<=31 && mm>=1 && mm<=12) push(mk(+m[3], mm-1, dd), m[0]);
  }
  return out.sort((a,b)=>a.date-b.date);
}
function extractAmounts(text){
  const out = []; const seen = new Set();
  const re = /(Rs\.?|₹|INR|\$|€|£|USD|EUR|GBP)\s*([\d,]*\d(?:\.\d{1,2})?)(?:\s*\/-)?/g; let m;
  const sym = s=>{ s=s.replace(/\.$/,""); if(/^(Rs|₹|INR)$/i.test(s)) return "Rs. "; if(s==="$"||/^USD$/i.test(s)) return "$"; if(s==="€"||/^EUR$/i.test(s)) return "€"; if(s==="£"||/^GBP$/i.test(s)) return "£"; return s+" "; };
  while((m = re.exec(text)) !== null){ const v = sym(m[1]) + m[2]; if(!seen.has(v)){ seen.add(v); out.push(v); } }
  const reSlash = /\b([\d,]{4,})\s*\/-/g;
  while((m = reSlash.exec(text)) !== null){ const v = "Rs. " + m[1]; if(!seen.has(v)){ seen.add(v); out.push(v); } }
  return out;
}
function currencyOf(amountStr){ if(!amountStr) return "Rs. "; if(amountStr.startsWith("$")) return "$"; if(amountStr.startsWith("€")) return "€"; if(amountStr.startsWith("£")) return "£"; return "Rs. "; }
function detectType(text){
  const t = text.toLowerCase();
  const rules = [
    {name:"Fee Notice", icon:"💰", keys:["tuition fee","fee payment","pay the","late fee","accounts office","fee is rs"]},
    {name:"Exam Timetable", icon:"📝", keys:["examination","hall ticket","semester","timetable","attendance required","examination cell"]},
    {name:"Hostel Rules", icon:"🏠", keys:["hostel","mess charges","residents","visitors are allowed","ragging"]},
    {name:"Library Rules", icon:"📚", keys:["library","borrow","overdue","reference books"]},
    {name:"Circular / Notice", icon:"📢", keys:["official student notice","notice","circular","students must","hereby"]}
  ];
  const scored = rules.map(r=>({name:r.name, icon:r.icon, hits:r.keys.filter(k=>t.includes(k)).length})).filter(r=>r.hits>0).sort((a,b)=>b.hits-a.hits);
  if(!scored.length) return {primary:"General Document", tags:["General Document"]};
  const tags = scored.map(s=>s.name);
  return {primary: scored[0].icon + " " + scored[0].name, tags};
}
function deadlineAlerts(text){
  const sents = sentences(text);
  const alerts = [];
  sents.forEach(s=>{
    const dates = extractDates(s);
    if(!dates.length) return;
    const low = s.toLowerCase();
    let label = null;
    if(/pay|fee/.test(low) && /before|last date/.test(low)) label = "Pay before";
    else if(/applications close|apply/.test(low)) label = "Apply before";
    else if(/hall ticket/.test(low)) label = "Hall tickets from";
    else if(/examinations begin|exams begin/.test(low)) label = "Exams begin";
    else if(/admission opens/.test(low)) label = "Admissions open";
    else if(/before|close|last date|deadline/.test(low)) label = "Deadline";
    if(label) alerts.push({label, date:dates[0].date, dateLabel:dates[0].label, sentence:s.trim()});
  });
  return alerts.sort((a,b)=>a.date-b.date);
}
function daysLeftText(date){
  const today = new Date(); today.setHours(0,0,0,0);
  const d = new Date(date); d.setHours(0,0,0,0);
  const diff = Math.round((d - today)/86400000);
  if(diff === 0) return {txt:"Today!", cls:"soon"};
  if(diff > 0) return {txt:diff + (diff===1?" day left":" days left"), cls: diff<=45 ? "soon" : "ok"};
  return {txt:Math.abs(diff) + (diff===-1?" day ago":" days ago"), cls:"past"};
}
function suggestedQuestions(text){
  const t = text.toLowerCase(); const qs = [];
  const branches = ["CSE","ECE","Mechanical","EEE","Civil"].filter(b=>t.includes(b.toLowerCase()));
  if(/tuition fee/.test(t)) qs.push("What is the " + (branches[0]||"") + " tuition fee and the last date to pay?");
  if(/scholarship/.test(t)) qs.push("Who can apply for merit scholarships and by when?");
  if(/examination/.test(t)) qs.push("When do the semester examinations begin?");
  if(/hostel/.test(t)) qs.push("What are the hostel rules and timings?");
  if(/library/.test(t)) qs.push("What are the library timings and borrowing rules?");
  if(/hall ticket/.test(t)) qs.push("When will hall tickets be issued?");
  if(/attendance/.test(t)) qs.push("What is the minimum attendance required for examinations?");
  if(!qs.length){
    const heads = text.split(/\n/).map(l=>l.trim()).filter(l=>/:$/.test(l)).slice(0,4);
    heads.forEach(h=>qs.push("What does the document say about " + h.replace(/:$/,"").toLowerCase() + "?"));
  }
  return [...new Set(qs)].slice(0,4);
}
function resetResultUI(msg){
  lastResult = null;
  $("answer").className = "answer";
  $("answer").textContent = msg || "Add a document and ask a question. Your cited answer will appear here.";
  $("sources").innerHTML = "<p class='small'>The exact chunks used for the answer will appear here as [1], [2], [3].</p>";
  $("confWrap").style.display = "none";
  $("comparePanel").innerHTML = "";
  $("printCard").innerHTML = "";
  const rb = $("receiptBox"); if(rb) rb.innerHTML = "";
}
function analyzeDocument(){ if(!$("doc")) return;
  const text = combinedText();
  chunkDocument();
  const hNow = hash(text);
  if(text && hNow !== stats.lastHash && lastResult){ resetResultUI("Document changed. Ask a question to get a fresh cited answer."); }
  if(!text){
    $("intelType").textContent="—"; $("intelTypeD").textContent="Add a document to detect its type.";
    $("intelDates").textContent="—"; $("intelAmounts").textContent="—"; $("intelDeadlines").textContent="—";
    $("alerts").innerHTML='<span class="small">Alerts appear here when a document has dates.</span>';
    $("suggestions").innerHTML='<span class="small">Add a document to get smart questions.</span>';
    if(window.renderUpgradePanels) renderUpgradePanels("", [], []);
    return;
  }
  const h = hash(text);
  if(h !== stats.lastHash){ stats.pendingHash = h; }
  const type = detectType(text);
  const dates = extractDates(text);
  const amounts = extractAmounts(text);
  const alerts = deadlineAlerts(text);
  $("intelType").textContent = type.primary;
  $("intelTypeD").textContent = "Also covers: " + type.tags.join(" · ");
  $("intelDates").textContent = dates.length;
  $("intelDatesD").textContent = dates.length ? dates.map(d=>d.label).join(" · ") : "No dates found.";
  $("intelAmounts").textContent = amounts.length;
  $("intelAmountsD").textContent = amounts.length ? amounts.join(" · ") : "No amounts found.";
  $("intelDeadlines").textContent = alerts.length;
  $("intelDeadlinesD").textContent = alerts.length ? alerts.map(a=>a.label + " " + a.dateLabel).join(" · ") : "No deadlines found.";
  $("alerts").innerHTML = alerts.length
    ? alerts.map(a=>{ const dl = daysLeftText(a.date); return `<span class="alert-chip ${dl.cls}" title="${esc(a.sentence)}">⏰ ${esc(a.label)} ${esc(a.dateLabel)} — ${dl.txt}</span>`; }).join("")
    : '<span class="small">No deadline dates found in this document.</span>';
  const qs = suggestedQuestions(text);
  $("suggestions").innerHTML = qs.length
    ? qs.map(q=>`<button type="button" data-q="${esc(q)}">💡 ${esc(q)}</button>`).join("")
    : '<span class="small">No suggested questions for this document.</span>';
  $("suggestions").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>{ $("q").value = b.dataset.q; ask(); }));
  scheduleBackendSave();
  if(window.FirebaseApp){ FirebaseApp.Notify.deadlineAlerts(alerts); FirebaseApp.Notify.dailyDigest(alerts); }
  if(window.renderUpgradePanels) renderUpgradePanels(text, alerts, amounts);
}

/* ---------- Telugu translation (phrase mapping, sources stay original) ---------- */
const TE_MAP = [
  ["students must pay the tuition fee on or before","విద్యార్థులు ట్యూషన్ ఫీజును ఈ తేదీ లోపు చెల్లించాలి:"],
  ["the cse tuition fee is","CSE ట్యూషన్ ఫీజు"],
  ["the ece tuition fee is","ECE ట్యూషన్ ఫీజు"],
  ["the mechanical tuition fee is","మెకానికల్ ట్యూషన్ ఫీజు"],
  ["the hostel fee is","హాస్టల్ ఫీజు"],
  ["a late fee of","ఆలస్య రుసుము"],
  ["applies after the last date","చివరి తేదీ తర్వాత వర్తిస్తుంది"],
  ["fee payment is accepted online through the college portal and at the accounts office","ఫీజు చెల్లింపు కళాశాల పోర్టల్ ద్వారా ఆన్‌లైన్‌లో మరియు అకౌంట్స్ ఆఫీసులో స్వీకరించబడుతుంది"],
  ["hostel admission opens on","హాస్టల్ ప్రవేశం ప్రారంభమయ్యే తేదీ:"],
  ["including mess charges","మెస్ ఛార్జీలతో సహా"],
  ["hostel residents must return to the hostel by","హాస్టల్ విద్యార్థులు ఈ సమయానికి హాస్టల్‌కు తిరిగి రావాలి:"],
  ["every day","ప్రతిరోజూ"],
  ["visitors are allowed only on sundays between","సందర్శకులు ఆదివారాల్లో మాత్రమే ఈ సమయాల్లో అనుమతించబడతారు:"],
  ["ragging in any form is strictly prohibited","ఏ రూపంలోనైనా ర్యాగింగ్ ఖచ్చితంగా నిషేధించబడింది"],
  ["the semester examinations begin on","సెమిస్టర్ పరీక్షలు ప్రారంభమయ్యే తేదీ:"],
  ["hall tickets will be issued from","హాల్ టిక్కెట్లు జారీ చేయబడే తేదీ:"],
  ["at the examination cell","పరీక్షా విభాగంలో"],
  ["students must carry their college id card and hall ticket to every examination","విద్యార్థులు ప్రతి పరీక్షకు కళాశాల ID కార్డు మరియు హాల్ టిక్కెట్ తీసుకురావాలి"],
  ["the minimum attendance required to write the examinations is","పరీక్షలు రాయడానికి అవసరమైన కనీస హాజరు:"],
  ["the central library is open from","కేంద్ర లైబ్రరీ తెరిచి ఉండే సమయం:"],
  ["on all working days","అన్ని పని దినాల్లో"],
  ["each student may borrow up to","ప్రతి విద్యార్థి గరిష్టంగా తీసుకోవచ్చు:"],
  ["books at a time for","పుస్తకాలు, కాలం:"],
  ["days","రోజులు"],
  ["a fine of","జరిమానా"],
  ["is charged for overdue books","గడువు దాటిన పుస్తకాలకు వసూలు చేయబడుతుంది"],
  ["reference books and journals cannot be taken outside the library","రెఫరెన్స్ పుస్తకాలు మరియు జర్నళ్లు లైబ్రరీ బయటకు తీసుకెళ్లకూడదు"],
  ["merit scholarships are awarded to students scoring above","పైగా మార్కులు సాధించిన విద్యార్థులకు మెరిట్ స్కాలర్‌షిప్‌లు ఇవ్వబడతాయి:"],
  ["in the previous semester","గత సెమిస్టర్‌లో"],
  ["scholarship applications close on","స్కాలర్‌షిప్ దరఖాస్తులు ముగిసే తేదీ:"],
  ["students must submit their mark sheet and income certificate with the application","విద్యార్థులు దరఖాస్తుతో పాటు మార్క్ షీట్ మరియు ఆదాయ ధ్రువీకరణ పత్రం సమర్పించాలి"],
  ["official student notice","అధికారిక విద్యార్థి నోటీసు"],["college of engineering","ఇంజనీరింగ్ కళాశాల"],["tuition fees","ట్యూషన్ ఫీజులు"],
  ["tuition fee","ట్యూషన్ ఫీజు"],["per year","సంవత్సరానికి"],["per week","వారానికి"],["per day","రోజుకు"],
  ["percent","శాతం"],["students","విద్యార్థులు"],["student","విద్యార్థి"],["fee","ఫీజు"],["hostel","హాస్టల్"],
  ["examinations","పరీక్షలు"],["examination","పరీక్ష"],["library","లైబ్రరీ"],["scholarship","స్కాలర్‌షిప్"],
  ["books","పుస్తకాలు"],["last date","చివరి తేదీ"],["on or before","లోపు"],["college","కళాశాల"],
  ["january","జనవరి"],["february","ఫిబ్రవరి"],["march","మార్చి"],["april","ఏప్రిల్"],["may","మే"],["june","జూన్"],["july","జూలై"],["august","ఆగస్టు"],["september","సెప్టెంబర్"],["october","అక్టోబర్"],["november","నవంబర్"],["december","డిసెంబర్"],
  ["the last date to pay is","చెల్లించాల్సిన చివరి తేదీ:"],["last date to pay","చెల్లించాల్సిన చివరి తేదీ"],["is rs.","రూ."],["rs.","రూ."],
];
function translateTe(text){
  let out = text;
  const sorted = [...TE_MAP].sort((a,b)=>b[0].length-a[0].length);
  // Letter lookarounds: phrases must match as whole words, otherwise short
  // entries corrupt unrelated words ("fee" inside "feedback", "may" in "mayor").
  sorted.forEach(([en,te])=>{ out = out.replace(new RegExp("(?<![A-Za-z])" + en.replace(/[.*+?^${}()|[\]\\]/g,"\\$&") + "(?![A-Za-z])","gi"), te); });
  return out;
}
const TE_NOANSWER = "ఈ పత్రంలో దీని గురించి ప్రస్తావన లేదు.";
/* ---------- Hindi translation (phrase mapping, sources stay original) ---------- */
const HI_MAP = [
  ["students must pay the tuition fee on or before","छात्रों को ट्यूशन फीस इस तारीख तक जमा करनी है:"],
  ["the cse tuition fee is","CSE ट्यूशन फीस"],
  ["the ece tuition fee is","ECE ट्यूशन फीस"],
  ["the mechanical tuition fee is","मैकेनिकल ट्यूशन फीस"],
  ["the hostel fee is","हॉस्टल फीस"],
  ["a late fee of","विलंब शुल्क"],
  ["applies after the last date","अंतिम तिथि के बाद लागू होगा"],
  ["fee payment is accepted online through the college portal and at the accounts office","फीस भुगतान कॉलेज पोर्टल से ऑनलाइन और अकाउंट्स ऑफिस में स्वीकार किया जाता है"],
  ["hostel admission opens on","हॉस्टल प्रवेश शुरू होने की तिथि:"],
  ["including mess charges","मेस शुल्क सहित"],
  ["hostel residents must return to the hostel by","हॉस्टल के छात्रों को इस समय तक हॉस्टल लौटना है:"],
  ["every day","हर दिन"],
  ["visitors are allowed only on sundays between","मेहमानों को केवल रविवार को इस समय अनुमति है:"],
  ["ragging in any form is strictly prohibited","किसी भी रूप में रैगिंग सख्त मना है"],
  ["the semester examinations begin on","सेमेस्टर परीक्षाएं शुरू होने की तिथि:"],
  ["hall tickets will be issued from","हॉल टिकट जारी होने की तिथि:"],
  ["at the examination cell","परीक्षा विभाग में"],
  ["students must carry their college id card and hall ticket to every examination","छात्रों को हर परीक्षा में कॉलेज ID कार्ड और हॉल टिकट लाना है"],
  ["the minimum attendance required to write the examinations is","परीक्षा देने के लिए न्यूनतम उपस्थिति:"],
  ["the central library is open from","केंद्रीय पुस्तकालय खुलने का समय:"],
  ["on all working days","सभी कार्य दिवसों पर"],
  ["each student may borrow up to","प्रत्येक छात्र अधिकतम ले सकता है:"],
  ["books at a time for","पुस्तकें, अवधि:"],
  ["days","दिन"],
  ["a fine of","जुर्माना"],
  ["is charged for overdue books","देर से लौटाई गई पुस्तकों पर लगाया जाता है"],
  ["reference books and journals cannot be taken outside the library","संदर्भ पुस्तकें और जर्नल पुस्तकालय से बाहर नहीं ले जा सकते"],
  ["merit scholarships are awarded to students scoring above","से अधिक अंक पाने वाले छात्रों को मेरिट छात्रवृत्ति दी जाती है:"],
  ["in the previous semester","पिछले सेमेस्टर में"],
  ["scholarship applications close on","छात्रवृत्ति आवेदन बंद होने की तिथि:"],
  ["students must submit their mark sheet and income certificate with the application","छात्रों को आवेदन के साथ मार्कशीट और आय प्रमाणपत्र जमा करना है"],
  ["official student notice","आधिकारिक छात्र सूचना"],["college of engineering","इंजीनियरिंग कॉलेज"],["tuition fees","ट्यूशन फीस"],
  ["tuition fee","ट्यूशन फीस"],["per year","प्रति वर्ष"],["per week","प्रति सप्ताह"],["per day","प्रति दिन"],
  ["percent","प्रतिशत"],["students","छात्र"],["student","छात्र"],["fee","फीस"],["hostel","हॉस्टल"],
  ["examinations","परीक्षाएं"],["examination","परीक्षा"],["library","पुस्तकालय"],["scholarship","छात्रवृत्ति"],
  ["books","पुस्तकें"],["last date","अंतिम तिथि"],["on or before","तक"],["college","कॉलेज"],
  ["january","जनवरी"],["february","फ़रवरी"],["march","मार्च"],["april","अप्रैल"],["may","मई"],["june","जून"],["july","जुलाई"],["august","अगस्त"],["september","सितंबर"],["october","अक्टूबर"],["november","नवंबर"],["december","दिसंबर"],
  ["the last date to pay is","भुगतान की अंतिम तिथि:"],["last date to pay","भुगतान की अंतिम तिथि"],["is rs.","रु."],["rs.","रु."],
];
function translateHi(text){
  let out = text;
  const sorted = [...HI_MAP].sort((a,b)=>b[0].length-a[0].length);
  // Letter lookarounds: whole-word matches only (see translateTe).
  sorted.forEach(([en,hi])=>{ out = out.replace(new RegExp("(?<![A-Za-z])" + en.replace(/[.*+?^${}()|[\]\\]/g,"\\$&") + "(?![A-Za-z])","gi"), hi); });
  return out;
}
const HI_NOANSWER = "इस दस्तावेज़ में इसके बारे में कुछ नहीं लिखा है।";
function translateAnswer(text){ return lang==="te" ? translateTe(text) : (lang==="hi" ? translateHi(text) : text); }


