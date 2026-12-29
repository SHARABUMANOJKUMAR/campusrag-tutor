/* ---------- Ask ---------- */
function renderAnswer(){
  if(!lastResult) return;
  const ans = $("answer"), src = $("sources");
  ans.classList.remove("pop"); void ans.offsetWidth; ans.classList.add("pop");
  if(lastResult.noAnswer){
    ans.className = "answer warn pop";
    ans.textContent = lang === "te" ? TE_NOANSWER : (lang === "hi" ? HI_NOANSWER : "This document does not mention that.");
    src.innerHTML = "<p class='small'>" + (lang==="te" ? "ఈ పత్రంలోని ఏ భాగం కూడా ఈ ప్రశ్నకు సమాధానం ఇవ్వదు, కాబట్టి CampusRAG Tutor ఊహించదు." : (lang==="hi" ? "इस दस्तावेज़ का कोई भाग इस प्रश्न का उत्तर नहीं देता, इसलिए CampusRAG Tutor अंदाज़ा नहीं लगाता।" : "No chunk in this document answers that question, so CampusRAG Tutor does not guess.")) + "</p>";
    $("confWrap").style.display = "none";
  } else {
    ans.className = "answer pop";
    ans.innerHTML = lang === "te"
      ? "<b>సమాధానం:</b> " + esc(translateTe(lastResult.answerText)) + "<br><span class='small'>మూల వాక్యాలు కింద ఇంగ్లీషులోనే ఉన్నాయి — సరిచూసుకోవచ్చు.</span>"
      : (lang === "hi"
        ? "<b>उत्तर:</b> " + esc(translateHi(lastResult.answerText)) + "<br><span class='small'>मूल स्रोत वाक्य नीचे अंग्रेज़ी में हैं — आप स्वयं जाँच सकते हैं।</span>"
        : (lastResult.warning?`<span class="answer-warning">⚠️ ${esc(lastResult.warning)}</span><br>`:"") + esc(lastResult.answerText));
    const conflictHtml = (lastResult.conflicts&&lastResult.conflicts.length)
      ? `<div class="source source-warn" role="alert"><b>⚠️ Conflicting values found.</b> ${lastResult.conflicts.map(cf=>esc(cf.entries.map(e=>e.raw+" in “"+e.doc+"”"+(e.date?" ("+e.date+")":"")).join(" vs "))).join("; ")}. ${lastResult.conflicts.some(cf=>cf.latest)?"The answer follows the most recent dated document; the older value is shown here, not hidden.":"No issue date was found to rank them, so verify with the college office before paying."}</div>` : "";
    src.innerHTML = conflictHtml + lastResult.ranked.map((c,idx)=>`<div class="source" id="src-${idx}"><b>[${idx+1}]</b> <span class="doc-badge">${esc(c.doc || "Document")}</span>${c.page?`<span class="page-ref">p. ${c.page}</span>`:""}${c.docDate?`<span class="page-ref">issued ${esc(c.docDate)}</span>`:""}${c.quality&&c.quality!=="high"?`<span class="page-ref">⚠️ ${esc(c.quality)} text quality</span>`:""}${c.tableRow?`<span class="page-ref">table row — check column</span>`:""} <span class="small">Chunk ${c.i+1}</span><br>${esc(c.text).replace(/\n/g,"<br>")}${c.preview?`<figure class="source-preview"><img src="${c.preview}" alt="Original page ${c.page||""} of ${esc(c.doc||"document")} — verify the quoted row here" loading="lazy"><figcaption>Original page ${c.page||""} — verify the amount/date in its row and column before paying.</figcaption></figure>`:""}</div>`).join("");
    $("confWrap").style.display = "block";
    setText("confPct", lastResult.confidence + "% · " + (lang==="te" ? (lastResult.confidence>=75?"ఎక్కువ":lastResult.confidence>=55?"మధ్యస్థం":"తక్కువ — మూలాలు చూడండి") : (lang==="hi" ? (lastResult.confidence>=75?"उच्च":lastResult.confidence>=55?"मध्यम":"कम — स्रोत देखें") : lastResult.confLabel)));
    requestAnimationFrame(()=>{ $("confFill").style.width = lastResult.confidence + "%"; });
    $("whyText").innerHTML = "<b>" + (lang==="te" ? "ఈ సమాధానం ఎందుకు?" : (lang==="hi" ? "यह उत्तर क्यों?" : "Why this answer?")) + "</b> " + esc(lastResult.why);
    $("kwChips").innerHTML = lastResult.matchedKw.map(k=>`<span class="kw">${esc(k)}</span>`).join("");
  }
  renderMap(); renderCompare(); updatePrintCard(); if(window.renderReceipt) renderReceipt();
}
function renderMap(){
  const map = $("retrievalMap");
  if(!chunks.length){ map.innerHTML = '<p class="small">Add a document to see the retrieval map.</p>'; return; }
  const ranked = lastResult && !lastResult.noAnswer ? lastResult.ranked : [];
  const rankOf = {}; ranked.forEach((c,i)=>{ rankOf[c.i] = {rank:i+1, score:c.score, matched:c.matched}; });
  const maxScore = ranked.length ? Math.max(...ranked.map(c=>c.score)) : 1;
  map.innerHTML = chunks.map((text,i)=>{
    const r = rankOf[i];
    const preview = text.slice(0,110) + (text.length>110?"…":"");
    return `<div class="chunk-tile ${r?"hit":""}" data-i="${i}" tabindex="0" role="button" aria-label="Chunk ${i+1}${r?", rank "+r.rank+", activate to jump to source":", activate to expand"}" title="${r?"Click to jump to source":"Click to expand this chunk"}">
      ${r?`<span class="rank">Rank #${r.rank}</span><br>`:""}<b>Chunk ${i+1}</b> · ${words(text).length} words<br><span class="doc-badge">${esc(chunkDoc[i]||"Document")}</span><br><span class="tile-body">${esc(preview)}</span>
      ${r?`<div class="score-bar"><div class="score-fill" style="width:${Math.round(r.score/maxScore*100)}%"></div></div><div style="margin-top:5px">Score ${r.score.toFixed(2)} · matched: ${r.matched.map(esc).join(", ")}</div>`:""}
    </div>`;
  }).join("");
  map.querySelectorAll(".chunk-tile").forEach(tile=>{ tile.addEventListener("keydown",e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); tile.click(); } }); tile.addEventListener("click",()=>{
    const i = +tile.dataset.i;
    const idx = ranked.findIndex(c=>c.i === i);
    if(idx >= 0){ const el = $("src-"+idx); if(el) el.scrollIntoView({behavior:"smooth", block:"center"}); }
    else {
      const open = tile.dataset.open === "1";
      tile.dataset.open = open ? "0" : "1";
      tile.querySelector(".tile-body").innerHTML = open
        ? esc(chunks[i].slice(0,110) + (chunks[i].length>110?"…":""))
        : esc(chunks[i]) + "<br><b>Not retrieved for this question</b> — lower match than the Top-K chunks.";
    }
  }); });
}
function renderCompare(){
  const panel = $("comparePanel");
  if(!$("compareToggle").checked || !lastResult || lastResult.noAnswer){ panel.innerHTML = ""; return; }
  const qTokens = lastResult.qTokens;
  const rows = lastResult.ranked.map((c,i)=>{
    const best = pickSentences(qTokens, [c], 0)[0] || c.text.slice(0,140)+"…";
    return `<tr><td><b>#${i+1}</b></td><td>Chunk ${c.i+1}</td><td>${c.score.toFixed(2)}</td><td>${c.matched.map(esc).join(", ")}</td><td>${esc(best)}</td></tr>`;
  }).join("");
  panel.innerHTML = `<label>⚖️ Compare mode — evidence across Top-K chunks</label>
    <div class="cmp-wrap"><table class="cmp"><tr><th>Rank</th><th>Chunk</th><th>Score</th><th>Matched keywords</th><th>Best sentence</th></tr>${rows}</table></div>
    <p class="small">Compare how each retrieved chunk supports the answer. Higher score = stronger match. Swipe sideways on small screens.</p>`;
}
function askCompute(){
  const t0 = performance.now();
  analyzeDocument();
  const q = $("q").value.trim();
  const ans = $("answer"), src = $("sources");
  if(!combinedText()){ ans.className="answer warn"; ans.textContent="Please add a document first — paste text or click “Load sample document”."; src.innerHTML=""; return; }
  if(!q){ ans.className="answer warn"; ans.textContent="Please type a question first."; return; }
  if(window.SaaS && !SaaS.guardAsk()) return;
  const qTokens = [...new Set(tokens(q))];
  if(stats.pendingHash !== undefined && stats.pendingHash !== stats.countedHash && $("doc").value.trim().length > 20){
    stats.docs++; stats.countedHash = stats.pendingHash; stats.lastHash = stats.pendingHash; setText("statDocs", stats.docs);
  }
  const {k, temp} = params();
  const sg = window.CampusSafeguards;
  const allDates = allDocs().map(d=>docMetaFor(d).docDate).filter(Boolean);
  const ranked = chunks.map((text,i)=>{
      const meta = (typeof chunkMeta!=="undefined"&&chunkMeta[i])||{};
      const base = scoreChunk(qTokens,text);
      const boost = sg ? sg.freshnessBoost(meta.docDate, allDates) : 0;
      return {text,i,doc:chunkDoc[i]||"Document",page:(typeof chunkPage!=="undefined"?chunkPage[i]:null),
        docDate:meta.docDate||null,quality:meta.quality||"high",
        preview:(meta.previews&&chunkPage[i])?meta.previews[chunkPage[i]]||null:null,
        tableRow:sg?sg.isTableLine(text):false,...base,score:base.score+boost,freshnessBoost:boost};
    })
    .filter(c=>c.matched.length>0).sort((a,b)=>b.score-a.score).slice(0,k);
  const best = ranked[0];
  const coverage = best ? best.matched.length / Math.max(1,qTokens.length) : 0;
  if(!best || coverage < 0.34){
    lastResult = {noAnswer:true, q, qTokens, ms:performance.now()-t0};
    renderAnswer(); logAskToBackend(); return;
  }
  const conflicts = sg ? sg.detectConflicts(ranked, qTokens) : [];
  let picked = pickSentences(qTokens, ranked, temp);
  // On a dated conflict, never present the superseded amount as the answer.
  conflicts.forEach(cf=>{
    if(cf.latest){
      const stale = cf.entries.filter(e=>e!==cf.latest).map(e=>e.raw.replace(/\s+/g,""));
      const kept = picked.filter(line=>!stale.some(raw=>line.replace(/\s+/g,"").includes(raw)));
      if(kept.length) picked = kept;
      if(!picked.some(line=>line.replace(/\s+/g,"").includes(cf.latest.raw.replace(/\s+/g,"")))) picked.unshift(cf.latest.line);
    }
  });
  const answerText = picked.length ? picked.join(" ") : ranked[0].text;
  const strength = Math.min(1, best.score / 3.2);
  let confidence = Math.max(35, Math.min(98, Math.round((coverage*0.55 + strength*0.45) * 100)));
  const lowQuality = ranked.some(c=>c.quality==="low"||c.quality==="unreadable");
  const tableRisk = ranked.some(c=>c.tableRow);
  if(lowQuality) confidence = Math.min(confidence, 64);
  if(conflicts.length) confidence = Math.min(confidence, 72);
  const warning = conflicts.length
    ? "Two documents give different values for this — see the conflict note under Sources." + (conflicts.some(cf=>cf.latest)?" This answer follows the most recent dated document.":"")
    : (lowQuality ? "This came from a low-text / possibly scanned PDF. Verify the amount and date on the original page preview under Sources."
      : (tableRisk ? "This value came from a table row. Check its column on the original page preview under Sources." : ""));
  const confLabel = confidence >= 75 ? "High" : (confidence >= 55 ? "Medium" : "Low — check sources");
  const matchedKw = [...new Set(ranked.flatMap(c=>c.matched))];
  const why = `TF-IDF semantic match: ${best.matched.length} of ${qTokens.length} question words matched in Chunk ${best.i+1} of “${best.doc}” (score ${best.score.toFixed(2)}). Top-${ranked.length} chunks across ${allDocs().length} document(s) were retrieved; the answer uses only their sentences.`;
  const ms = performance.now() - t0;
  lastResult = {noAnswer:false, q, qTokens, ranked, answerText, confidence, confLabel, matchedKw, why, ms, conflicts, warning};
  stats.qs++; stats.totalMs += ms;
  setText("statQs", stats.qs);
  setText("statTime", Math.round(stats.totalMs/Math.max(1,stats.qs)) + " ms");
  renderAnswer();
  logAskToBackend();
}

/* ---------- Share / copy / print ---------- */
function toast(msg){ const t=$("toast"); t.textContent=msg; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),2200); }
function answerPlainText(){
  if(!lastResult) return "";
  if(lastResult.noAnswer) return "Q: " + lastResult.q + "\nA: This document does not mention that.\n— CampusRAG Tutor";
  const a = translateAnswer(lastResult.answerText);
  const s = lastResult.ranked.map((c,i)=>`[${i+1}] ${c.text}`).join("\n");
  return `Q: ${lastResult.q}\nA: ${a}\nConfidence: ${lastResult.confidence}%\nSources:\n${s}\n— CampusRAG Tutor · Built by Shaivika Groups · KaizenQ`;
}
function updatePrintCard(){
  if(!lastResult){ $("printCard").innerHTML=""; return; }
  const a = lastResult.noAnswer ? "This document does not mention that." : (lang==="te" ? translateTe(lastResult.answerText) : lastResult.answerText);
  const s = lastResult.noAnswer ? "" : lastResult.ranked.map((c,i)=>`<div class="src"><b>[${i+1}]</b> ${esc(c.text)}</div>`).join("");
  $("printCard").innerHTML = `<h1><img src="assets/logo.svg" alt="" width="44" height="44" style="vertical-align:middle;border-radius:10px"> CampusRAG Tutor — Answer Card</h1><p><b>Question:</b> ${esc(lastResult.q)}</p><p><b>Answer:</b> ${esc(a)}</p>${lastResult.noAnswer?"":`<p><b>Confidence:</b> ${lastResult.confidence}%</p><h3>Sources</h3>${s}`}<p style="color:#666">Built by Shaivika Groups · KaizenQ</p>`;
}
on("copyBtn", "click", async ()=>{
  const txt = answerPlainText(); if(!txt){ toast("Ask a question first"); return; }
  try{ await navigator.clipboard.writeText(txt); toast("✅ Answer copied"); }
  catch(e){ const ta=document.createElement("textarea"); ta.value=txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("✅ Answer copied"); }
});
function shareLink(){
  if(!lastResult) return "";
  const payload = {q:lastResult.q, a:lastResult.noAnswer?"":lastResult.answerText, no:!!lastResult.noAnswer, c:lastResult.confidence||0,
    s:(lastResult.ranked||[]).map(c=>({d:c.doc||"Document", p:c.page||null, t:c.text.slice(0,220)}))};
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  return location.origin + location.pathname + "#a=" + enc;
}
on("shareBtn", "click", async ()=>{
  const txt = answerPlainText(); if(!txt){ toast("Ask a question first"); return; }
  const link = shareLink();
  const shareText = txt + "\n\nView this answer: " + link;
  if(navigator.share){ try{ await navigator.share({title:"CampusRAG Tutor answer", text:shareText, url:link}); return; }catch(e){} }
  try{ await navigator.clipboard.writeText(link); toast("✅ Answer link copied — anyone opening it sees this answer"); }
  catch(e){ try{ await navigator.clipboard.writeText(shareText); toast("✅ Answer copied"); }catch(e2){ toast("Copy the answer with the Copy button"); } }
});
on("printBtn", "click", ()=>{ if(!lastResult){ toast("Ask a question first"); return; } updatePrintCard(); window.print(); });

/* ---------- Language toggle ---------- */
/* ---------- UI language (English / Telugu / Hindi) — free for everyone ---------- */
const UI_I18N = {
  "#sampleBtn": {en:"Load sample document", te:"నమూనా పత్రం లోడ్ చేయండి", hi:"नमूना दस्तावेज़ लोड करें"},
  "#askBtn": {en:"Ask", te:"అడగండి", hi:"पूछें"},
  "#micBtn": {en:"🎙️ Voice", te:"🎙️ వాయిస్", hi:"🎙️ आवाज़"},
  "#feeBtn": {en:"Try: CSE fee question", te:"ప్రయత్నించండి: CSE ఫీజు ప్రశ్న", hi:"आज़माएँ: CSE फीस प्रश्न"},
  "#noBtn": {en:"Try a question with no answer", te:"సమాధానం లేని ప్రశ్నను ప్రయత్నించండి", hi:"बिना उत्तर वाला प्रश्न आज़माएँ"},
  "#copyBtn": {en:"📋 Copy answer", te:"📋 సమాధానం కాపీ చేయండి", hi:"📋 उत्तर कॉपी करें"},
  "#shareBtn": {en:"🔗 Share answer link", te:"🔗 సమాధాన లింక్ పంచుకోండి", hi:"🔗 उत्तर लिंक साझा करें"},
  "#printBtn": {en:"🖨️ Print answer card", te:"🖨️ సమాధాన కార్డు ప్రింట్ చేయండి", hi:"🖨️ उत्तर कार्ड प्रिंट करें"},
  "#receiptBtn": {en:"🧾 Answer receipt (PDF)", te:"🧾 సమాధాన రసీదు (PDF)", hi:"🧾 उत्तर रसीद (PDF)"},
  "#addExamBtn": {en:"＋ Add sample: Exam Timetable", te:"＋ నమూనా: పరీక్ష టైమ్‌టేబుల్", hi:"＋ नमूना: परीक्षा समय-सारणी"},
  "#addHostelBtn": {en:"＋ Add sample: Hostel & Mess Rules", te:"＋ నమూనా: హాస్టల్ & మెస్ నియమాలు", hi:"＋ नमूना: हॉस्टल और मेस नियम"}
};
const UI_TEXT_I18N = [
  ["1 · Your document", "1 · మీ పత్రం", "1 · आपका दस्तावेज़"],
  ["2 · Ask a question", "2 · ప్రశ్న అడగండి", "2 · प्रश्न पूछें"],
  ["Paste a college document", "కళాశాల పత్రాన్ని అతికించండి", "कॉलेज दस्तावेज़ चिपकाएँ"],
  ["Your question", "మీ ప్రశ్న", "आपका प्रश्न"],
  ["Answer", "సమాధానం", "उत्तर"],
  ["Answer confidence", "సమాధాన విశ్వాసం", "उत्तर विश्वास"],
  ["Was this answer helpful?", "ఈ సమాధానం ఉపయోగపడిందా?", "क्या यह उत्तर उपयोगी था?"],
  ["👍 Yes", "👍 అవును", "👍 हाँ"],
  ["👎 Not really", "👎 అంతగా కాదు", "👎 ज़्यादा नहीं"],
  ["🚩 Report wrong answer", "🚩 తప్పు సమాధానం నివేదించండి", "🚩 गलत उत्तर रिपोर्ट करें"],
  ["Compare mode", "పోలిక మోడ్", "तुलना मोड"],
  ["🧠 Smart Document Intelligence", "🧠 స్మార్ట్ డాక్యుమెంట్ ఇంటెలిజెన్స్", "🧠 स्मार्ट दस्तावेज़ इंटेलिजेंस"],
  ["Document type", "పత్రం రకం", "दस्तावेज़ प्रकार"],
  ["Key dates", "ముఖ్య తేదీలు", "मुख्य तिथियाँ"],
  ["Amounts found", "కనుగొన్న మొత్తాలు", "मिली राशियाँ"],
  ["Deadlines", "గడువులు", "समय-सीमाएँ"],
  ["📚 Multi-document ask — add up to 2 more documents", "📚 బహుళ-పత్ర ప్రశ్న — మరో 2 పత్రాలు జోడించండి", "📚 बहु-दस्तावेज़ प्रश्न — 2 और दस्तावेज़ जोड़ें"],
  ["Suggested questions", "సూచించిన ప్రశ్నలు", "सुझाए गए प्रश्न"],
  ["Sources", "మూలాలు", "स्रोत"],
  ["Retrieval map", "రిట్రీవల్ మ్యాప్", "रिट्रीवल मैप"],
  ["Live demo", "లైవ్ డెమో", "लाइव डेमो"],
  ["👋 New here?", "👋 కొత్తవారా?", "👋 नए हैं?"],
  ["▶ Start 60-second tour", "▶ 60-సెకన్ల టూర్ ప్రారంభించండి", "▶ 60-सेकंड टूर शुरू करें"],
  ["Got it, hide this", "అర్థమైంది, దాచండి", "समझ गया, छिपाएँ"]
];
function applyLangUI(){
  const idx = lang === "te" ? 1 : (lang === "hi" ? 2 : 0);
  Object.keys(UI_I18N).forEach(sel=>{ const el=document.querySelector(sel); if(el) el.textContent = UI_I18N[sel][lang] || UI_I18N[sel].en; });
  document.querySelectorAll("h2,h3,label,button,b,.t,.flow span,.conf-head span").forEach(el=>{
    if(el.children.length) return;
    const txt = el.textContent.trim();
    const bare = txt.replace(/^[^A-Za-z\u0C00-\u0C7F\u0900-\u097F]+/,"").trim();
    UI_TEXT_I18N.forEach(row=>{
      const bareRow = row.map(r=>r.replace(/^[^A-Za-z\u0C00-\u0C7F\u0900-\u097F]+/,"").trim());
      if(row.includes(txt) || bareRow.includes(bare)){
        const prefix = txt.slice(0, txt.length - bare.length);
        el.textContent = (idx===0 ? txt : prefix + row[idx].replace(/^[^A-Za-z\u0C00-\u0C7F\u0900-\u097F]+/,"").trim());
        if(idx===0) el.textContent = row[0].includes(bare) && prefix ? prefix + bareRow[0] : row[0];
      }
    });
  });
  const q = $("q"); if(q) q.placeholder = lang==="te" ? "మీ ప్రశ్న ఇక్కడ రాయండి…" : (lang==="hi" ? "अपना प्रश्न यहाँ लिखें…" : "Ask anything about this document…");
  const doc = $("doc"); if(doc) doc.placeholder = lang==="te" ? "ఫీజు సర్క్యులర్, పరీక్ష నోటీసు, హాస్టల్ నియమాలు అతికించండి…" : (lang==="hi" ? "फीस सर्कुलर, परीक्षा सूचना, हॉस्टल नियम चिपकाएँ…" : "Paste a fee circular, exam notice, hostel rules…");
  document.documentElement.setAttribute("lang", lang==="te" ? "te" : (lang==="hi" ? "hi" : "en-IN"));
  if(window.__setVoiceLang) window.__setVoiceLang(lang);
}
function setLang(l){
  lang = l;
  try{ localStorage.setItem("campusrag_lang", l); }catch(e){}
  [["langEn","en"],["langTe","te"],["langHi","hi"]].forEach(([id,v])=>{ const b=$(id); if(b){ b.classList.toggle("active", l===v); b.setAttribute("aria-pressed", l===v ? "true" : "false"); } });
  applyLangUI();
  renderAnswer();
}
(function(){ try{ const saved = localStorage.getItem("campusrag_lang"); if(saved && saved!=="en") setLang(saved); else applyLangUI(); }catch(e){ applyLangUI(); } })();
on("langEn", "click",()=>setLang("en"));
on("langTe", "click",()=>setLang("te"));
on("langHi", "click",()=>setLang("hi"));
on("compareToggle", "change", renderCompare);

/* ---------- Voice input ---------- */
(function(){
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const btn = $("micBtn"); if(!btn) return;
  if(!SR){ btn.disabled = true; btn.textContent = "🎙️ Voice (Chrome only)"; $("voiceMsg").textContent = "Voice input needs Chrome/Edge with microphone permission. Typing and suggested questions work everywhere."; return; }
  const rec = new SR(); rec.lang = "en-IN"; rec.interimResults = false; window.__setVoiceLang = function(l){ rec.lang = l==="te" ? "te-IN" : (l==="hi" ? "hi-IN" : "en-IN"); }; try{ window.__setVoiceLang(localStorage.getItem("campusrag_lang")||"en"); }catch(e){}
  btn.addEventListener("click", ()=>{ if(window.SaaS && !SaaS.guardFeature("voice","Voice questions")) return; try{ rec.start(); btn.classList.add("mic-on"); btn.textContent = "🔴 Listening…"; $("voiceMsg").textContent = "Speak your question now…"; }catch(e){ $("voiceMsg").textContent = "Could not start the microphone. Please allow mic permission."; } });
  rec.onresult = e=>{ const txt = e.results[0][0].transcript; $("q").value = txt; $("voiceMsg").textContent = "Heard: “" + txt + "”"; ask(); };
  rec.onerror = e=>{ $("voiceMsg").textContent = "Voice error (" + e.error + "). Please type your question instead."; };
  rec.onend = ()=>{ btn.classList.remove("mic-on"); btn.textContent = "🎙️ Voice"; };
})();

function ask(){
  const ans = $("answer");
  if(combinedText() && $("q").value.trim()){
    ans.className = "answer";
    ans.innerHTML = '<div class="thinking-wrap"><div class="lottie-think" id="thinkLot">💭</div><p class="small" style="margin:4px 0 0">Reading your document and finding the answer…</p></div>';
    if(window.CRAnim) CRAnim.thinking(document.getElementById("thinkLot"));
    setTimeout(askCompute, 950);
    return;
  }
  askCompute();
}
/* ---------- Events ---------- */
on("sampleBtn", "click",()=>{ $("doc").value=SAMPLE; analyzeDocument(); $("answer").className="answer"; $("answer").textContent="Sample document loaded. Smart alerts and suggested questions are ready — now ask a question."; renderMap(); });
on("doc", "input", ()=>{ if(mainDocMeta && !$("doc").value.includes("[Page ")) mainDocMeta=null; analyzeDocument(); });
on("askBtn", "click", ask);
on("q", "keydown", e=>{ if(e.key==="Enter") ask(); });
on("feeBtn", "click",()=>{ if(!$("doc").value.trim()){ $("doc").value=SAMPLE; analyzeDocument(); } $("q").value="What is the CSE tuition fee and the last date to pay?"; ask(); });
on("noBtn", "click",()=>{ if(!$("doc").value.trim()){ $("doc").value=SAMPLE; analyzeDocument(); } $("q").value="What is the college bus route to the airport?"; ask(); });
let sliderTimer = null;
["chunkSize","overlap","topK","temp"].forEach(id=>on(id,"input",()=>{
  $("csOut").textContent=$("chunkSize").value; $("ovOut").textContent=$("overlap").value;
  $("kOut").textContent=$("topK").value; $("tOut").textContent=(+$("temp").value).toFixed(1);
  chunkDocument();
  clearTimeout(sliderTimer);
  sliderTimer = setTimeout(()=>{
    if($("doc").value.trim() && $("q").value.trim() && lastResult){ ask(); }
    else { renderMap(); }
  }, 350);
}));
on("file", "change", async e=>{
  const f = e.target.files[0]; if(!f) return;
  if(/\.(jpe?g|png|webp|heic)$/i.test(f.name) || (f.type||"").startsWith("image/")){
    $("fileMsg").textContent="⚠️ Photo received, but CampusRAG does not run OCR yet, so it cannot read a photo honestly. Upload a text PDF, or paste the notice text — the answer will cite the exact lines.";
    e.target.value=""; return;
  }
  if(!/\.(txt|md|pdf)$/i.test(f.name)){ $("fileMsg").textContent="Please choose a .txt, .md or .pdf file — or paste the document text instead."; return; }
  try{
    if(f.name.toLowerCase().endsWith(".pdf")){
      try{ await loadPdfJs(); }catch(e){}
      if(window.pdfjsLib && window.CampusSafeguards){
        const {text, meta} = await CampusSafeguards.extractPdf(f, pdfjsLib);
        if(meta.quality==="unreadable"){ $("fileMsg").textContent="⚠️ "+meta.warning; e.target.value=""; return; }
        mainDocMeta = meta;
        $("doc").value=text;
        $("fileMsg").textContent="PDF loaded: "+f.name+" ("+meta.pages+" pages)"+(meta.warning?" ⚠️ "+meta.warning:" Table rows and original page previews are kept with each source.");
      } else { $("fileMsg").textContent="PDF reader could not load — please paste the text instead."; return; }
    } else { const t = await f.text(); if(t.trim().length < 5){ $("fileMsg").textContent="That file looks empty — please paste the document text instead."; return; } mainDocMeta=null; $("doc").value = t; $("fileMsg").textContent="File loaded: "+f.name; }
    analyzeDocument(); renderMap();
  }catch(err){ $("fileMsg").textContent="Could not read that file — please paste the text instead."; }
});
if("IntersectionObserver" in window){
  const io = new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add("show"); io.unobserve(e.target); } }),{threshold:.08});
  document.querySelectorAll(".reveal").forEach(el=>io.observe(el));
  setTimeout(()=>document.querySelectorAll(".reveal:not(.show)").forEach(el=>{ const r=el.getBoundingClientRect(); if(r.top < innerHeight) el.classList.add("show"); }), 1200);
} else {
  document.querySelectorAll(".reveal").forEach(el=>el.classList.add("show"));
}
/* ---------- Backend + Database (Vercel Serverless API + Vercel Blob DB) ---------- */
const Backend = (() => {
  let clientId = "";
  try {
    clientId = localStorage.getItem("campusrag_client_id") || "";
    if(!clientId){
      clientId = (crypto.randomUUID ? crypto.randomUUID() : "c" + Date.now().toString(36) + Math.random().toString(36).slice(2,10)).replace(/[^a-zA-Z0-9_-]/g,"");
      localStorage.setItem("campusrag_client_id", clientId);
    }
  } catch(e){ clientId = "anon" + Math.random().toString(36).slice(2,10); }
  return { clientId, online:false, savedHash:"", documentId:null, saveTimer:null, statsTimer:null };
})();

function lsGet(key, fallback){ try{ const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }catch(e){ return fallback; } }
function lsSet(key, value){ try{ localStorage.setItem(key, JSON.stringify(value)); }catch(e){} }

async function apiFetch(path, options){
  const ctrl = new AbortController();
  const timer = setTimeout(()=>ctrl.abort(), 9000);
  try{
    const res = await fetch(path, Object.assign({signal:ctrl.signal, headers:{"Content-Type":"application/json"}}, options||{}));
    const data = await res.json().catch(()=>({}));
    if(!res.ok || data.ok === false) throw new Error(data.error || ("HTTP " + res.status));
    return data;
  } finally { clearTimeout(timer); }
}

function setDbStatus(online, note){
  Backend.online = online;
  const el = $("dbStatus"); if(!el) return;
  el.className = "db-status " + (online ? "on" : "off");
  el.textContent = online
    ? (note === "firebase" ? "🟢 Firebase connected · Firestore live" : "🟢 Backend connected · Database live")
    : "🟡 Local mode · " + (note || "backend unreachable, data saved on this device");
}

function docTitle(text){
  const line = text.split("\n").map(l=>l.trim()).find(Boolean) || "Untitled document";
  return line.slice(0, 80);
}

function saveLocalDoc(record){
  const docs = lsGet("campusrag_docs", []).filter(d=>d.hash !== record.hash);
  docs.unshift(record);
  lsSet("campusrag_docs", docs.slice(0, 20));
}
function saveLocalHistory(item){
  const hist = lsGet("campusrag_history", []);
  hist.unshift(item);
  lsSet("campusrag_history", hist.slice(0, 50));
}

function scheduleBackendSave(){
  const text = $("doc").value.trim();
  if(text.length < 20) return;
  const h = hash(text);
  if(h === Backend.savedHash) return;
  clearTimeout(Backend.saveTimer);
  Backend.saveTimer = setTimeout(()=>saveDocumentToBackend(false), 1500);
}

async function saveDocumentToBackend(manual){
  const text = $("doc").value.trim();
  if(text.length < 20){ if(manual) toast("Add a document first"); return; }
  const h = hash(text);
  const type = detectType(text).primary.replace(/^\S+\s/, "");
  const local = { id:"local-"+h, hash:h, title:docTitle(text), type, chunkCount:chunks.length, text, createdAt:new Date().toISOString() };
  if(window.SaaS && !SaaS.registerDocument(h)){ if(manual) toast("Free plan: 3 documents/month used — upgrade for unlimited documents"); return; }
  saveLocalDoc(local);
  renderLibrary(lsGet("campusrag_docs", []));
  if(h === Backend.savedHash && !manual) return;
  // Firebase (primary database) — falls through to the Vercel API if unavailable.
  if(window.FirebaseApp && FirebaseApp.isReady()){
    try{
      const alerts = deadlineAlerts(text);
      const fid = await FirebaseApp.saveDocument({
        title:local.title, type, text, chunks:chunks.slice(0,200),
        chunkCount:chunks.length, alerts, amounts:extractAmounts(text)
      });
      if(fid){
        Backend.savedHash = h; Backend.documentId = fid;
        setDbStatus(true, "firebase");
        FirebaseApp.Mailer.documentSummary({title:local.title, type, alerts, amounts:extractAmounts(text), chunkCount:chunks.length});
        if(manual) toast("💾 Document saved to Firebase");
        loadLibrary(); scheduleStatsRefresh();
        return;
      }
    } catch(e){ /* fall through to Vercel API */ }
  }
  try{
    const data = await apiFetch("/api/documents", {method:"POST", body:JSON.stringify({
      clientId:Backend.clientId, title:local.title, type, chunkCount:chunks.length,
      text, chunks:chunks.slice(0,200)
    })});
    Backend.savedHash = h; Backend.documentId = data.id;
    setDbStatus(true);
    if(manual) toast("💾 Document saved to database");
    loadLibrary(); scheduleStatsRefresh();
  } catch(e){
    setDbStatus(false);
    if(manual) toast("Saved on this device (backend offline)");
  }
}

async function logAskToBackend(){
  if(!lastResult) return;
  if(window.SaaS) SaaS.recordQuestion();
  const item = {
    id:"local-"+Date.now().toString(36),
    question:lastResult.q,
    answer:lastResult.noAnswer ? "This document does not mention that." : lastResult.answerText,
    confidence:lastResult.noAnswer ? 0 : lastResult.confidence,
    noAnswer:lastResult.noAnswer,
    language:lang,
    sourcesCount:lastResult.noAnswer ? 0 : lastResult.ranked.length,
    createdAt:new Date().toISOString()
  };
  saveLocalHistory(item);
  renderHistory(lsGet("campusrag_history", []));
  if(window.FirebaseApp) FirebaseApp.Notify.answerReady(item.question, lastResult.ms || 0);
  // Firebase (primary database) — falls through to the Vercel API if unavailable.
  if(window.FirebaseApp && FirebaseApp.isReady()){
    try{
      await saveDocumentToBackend(false);
      const fid = await FirebaseApp.logQuestion({
        documentId:Backend.documentId, question:item.question, answer:item.answer,
        confidence:item.confidence, noAnswer:item.noAnswer, language:item.language, sourcesCount:item.sourcesCount
      });
      if(fid){ setDbStatus(true, "firebase"); loadHistory(); scheduleStatsRefresh(); return; }
    } catch(e){ /* fall through to Vercel API */ }
  }
  try{
    await saveDocumentToBackend(false);
    await apiFetch("/api/ask", {method:"POST", body:JSON.stringify({
      clientId:Backend.clientId, documentId:Backend.documentId,
      question:item.question, answer:item.answer, confidence:item.confidence,
      noAnswer:item.noAnswer, language:item.language, sourcesCount:item.sourcesCount
    })});
    setDbStatus(true);
    loadHistory(); scheduleStatsRefresh();
  } catch(e){ setDbStatus(false); }
}

function scheduleStatsRefresh(){
  clearTimeout(Backend.statsTimer);
  Backend.statsTimer = setTimeout(loadCommunityStats, 800);
}

async function loadCommunityStats(){
  // Firebase (primary database) first.
  if(window.FirebaseApp && FirebaseApp.isReady()){
    try{
      const s = await FirebaseApp.loadStats();
      if(s){
        setDbStatus(true, "firebase");
        setText("cDocs", s.totalDocuments || "—");
        setText("cQs", s.totalQuestions || "—");
        setText("cConf", s.avgConfidence ? s.avgConfidence + "%" : "—");
        setText("cAnswered", s.answeredCount || "—");
        ($("recentList")||{}).innerHTML = (s.recentQuestions && s.recentQuestions.length)
          ? s.recentQuestions.slice(0,6).map(r=>`<div class="recent-q">❓ ${esc(r.question)}${r.confidence?`<span class="conf-tag">${r.confidence}%</span>`:""}</div>`).join("")
          : '<p class="small">No community questions yet — ask the first one!</p>';
        return;
      }
    } catch(e){ /* fall through to Vercel API */ }
  }
  try{
    const s = await apiFetch("/api/stats");
    setDbStatus(true);
    setText("cDocs", s.totalDocuments || "—");
    setText("cQs", s.totalQuestions || "—");
    setText("cConf", s.avgConfidence ? s.avgConfidence + "%" : "—");
    setText("cAnswered", s.answeredCount || "—");
    ($("recentList")||{}).innerHTML = (s.recentQuestions && s.recentQuestions.length)
      ? s.recentQuestions.slice(0,6).map(r=>`<div class="recent-q">❓ ${esc(r.question)}${r.confidence?`<span class="conf-tag">${r.confidence}%</span>`:""}</div>`).join("")
      : '<p class="small">No community questions yet — ask the first one!</p>';
  } catch(e){
    setDbStatus(false);
    const docs = lsGet("campusrag_docs", []), hist = lsGet("campusrag_history", []);
    const answered = hist.filter(h=>!h.noAnswer);
    setText("cDocs", docs.length || "—");
    setText("cQs", hist.length || "—");
    setText("cConf", answered.length ? Math.round(answered.reduce((a,h)=>a+h.confidence,0)/answered.length) + "%" : "—");
    setText("cAnswered", answered.length || "—");
    ($("recentList")||{}).innerHTML = hist.length
      ? hist.slice(0,6).map(r=>`<div class="recent-q">❓ ${esc(r.question)}${r.confidence?`<span class="conf-tag">${r.confidence}%</span>`:""}</div>`).join("")
      : '<p class="small">Ask a question and it will appear here.</p>';
  }
}

function fmtDate(iso){
  try{ return new Date(iso).toLocaleString("en-IN", {day:"numeric", month:"short", hour:"numeric", minute:"2-digit"}); }catch(e){ return ""; }
}

function renderLibrary(docs){
  const box = $("docLibrary"); if(!box) return;
  if(!docs || !docs.length){ box.innerHTML = '<div class="empty-state"><div class="lottie-empty" data-lottie="empty-doc" data-loop="1">📄</div><p class="small">No saved documents yet. Load the sample or paste a document — it saves automatically.</p></div>'; if(window.CRAnim) CRAnim.init(box); return; }
  box.innerHTML = docs.map((d,i)=>`<button type="button" class="lib-item" data-i="${i}">
    <div class="lt">📄 ${esc(d.title)}</div>
    <div class="lm">${esc(d.type||"Document")} · ${d.chunkCount||0} chunks · ${fmtDate(d.createdAt)} · Tap to reload</div>
  </button>`).join("");
  box.querySelectorAll(".lib-item").forEach(btn=>btn.addEventListener("click",()=>{
    const d = docs[+btn.dataset.i]; if(!d) return;
    $("doc").value = d.text || "";
    Backend.savedHash = hash((d.text||"").trim()); Backend.documentId = d.id && !String(d.id).startsWith("local-") ? d.id : Backend.documentId;
    analyzeDocument(); renderMap();
    document.getElementById("demo").scrollIntoView({behavior:"smooth"});
    toast("📄 Document reloaded: " + d.title);
  }));
}

async function loadLibrary(){
  if(window.FirebaseApp && FirebaseApp.isReady()){
    try{
      const remote = await FirebaseApp.loadDocuments();
      if(remote){
        setDbStatus(true, "firebase");
        remote.forEach(d=>{ d.hash = hash((d.text||"").trim()); });
        const localOnly = lsGet("campusrag_docs", []).filter(l=>!remote.some(r=>r.hash===l.hash));
        renderLibrary([...remote, ...localOnly]);
        return;
      }
    } catch(e){ /* fall through to Vercel API */ }
  }
  try{
    const data = await apiFetch("/api/documents?clientId=" + encodeURIComponent(Backend.clientId));
    setDbStatus(true);
    const remote = data.documents || [];
    remote.forEach(d=>{ d.hash = hash((d.text||"").trim()); });
    const localOnly = lsGet("campusrag_docs", []).filter(l=>!remote.some(r=>r.hash===l.hash));
    renderLibrary([...remote, ...localOnly]);
  } catch(e){
    setDbStatus(false);
    renderLibrary(lsGet("campusrag_docs", []));
  }
}

function renderHistory(items){
  const box = $("historyList"); if(!box) return;
  if(!items || !items.length){ box.innerHTML = '<p class="small">Ask a question and it will be saved here.</p>'; return; }
  const limit = window.SaaS ? SaaS.historyLimit() : 50;
  const shown = items.slice(0, limit);
  const moreNote = items.length > limit ? `<p class="small">Showing your latest ${limit} questions on the Free plan. <a href="#pricing">Upgrade to Student Pro</a> for full history across devices.</p>` : "";
  box.innerHTML = moreNote + shown.map((h,i)=>`<button type="button" class="lib-item" data-i="${i}">
    <div class="lt">❓ ${esc(h.question)}${h.noAnswer?'<span class="conf-tag">no answer in doc</span>':`<span class="conf-tag">${h.confidence}% confidence</span>`}</div>
    <div class="la">${esc((h.answer||"").slice(0,180))}${(h.answer||"").length>180?"…":""}</div>
    <div class="lm">${fmtDate(h.createdAt)} · ${h.language==="te"?"Telugu":"English"} · Tap to view</div>
  </button>`).join("");
  box.querySelectorAll(".lib-item").forEach(btn=>btn.addEventListener("click",()=>{
    const h = items[+btn.dataset.i]; if(!h) return;
    $("q").value = h.question;
    const ans = $("answer");
    ans.className = "answer" + (h.noAnswer ? " warn" : "");
    ans.innerHTML = "<b>From your history:</b> " + esc(h.noAnswer ? "This document does not mention that." : h.answer) +
      (h.noAnswer ? "" : `<br><span class="small">Confidence ${h.confidence}% · Asked ${fmtDate(h.createdAt)}. Ask again to see live sources.</span>`);
    document.getElementById("demo").scrollIntoView({behavior:"smooth"});
  }));
}

async function loadHistory(){
  if(window.FirebaseApp && FirebaseApp.isReady()){
    try{
      const items = await FirebaseApp.loadHistory();
      if(items){ setDbStatus(true, "firebase"); renderHistory(items.length ? items : lsGet("campusrag_history", [])); return; }
    } catch(e){ /* fall through to Vercel API */ }
  }
  try{
    const data = await apiFetch("/api/history?clientId=" + encodeURIComponent(Backend.clientId));
    setDbStatus(true);
    renderHistory(data.items && data.items.length ? data.items : lsGet("campusrag_history", []));
  } catch(e){
    setDbStatus(false);
    renderHistory(lsGet("campusrag_history", []));
  }
}

on("saveDocBtn", "click", ()=>saveDocumentToBackend(true));
on("refreshLibBtn", "click", ()=>{ loadLibrary(); loadHistory(); loadCommunityStats(); toast("↻ Library refreshed"); });

/* ---------- Notifications & email controls ---------- */
function refreshNotifyState(){
  const el = $("notifyState"); if(!el) return;
  const perm = window.FirebaseApp ? FirebaseApp.Notify.permission() : "unsupported";
  el.textContent = perm === "granted" ? "✅ Alerts on — deadlines will notify you here and by push."
    : perm === "denied" ? "⚠️ Notifications blocked in browser settings — allow them to get deadline alerts."
    : perm === "unsupported" ? "This browser does not support notifications."
    : "Tap Enable to get deadline alerts on this device.";
  const dg = $("digestOpt"); if(dg) dg.checked = Boolean(lsGet("campusrag_digest_optin", false));
  const em = $("emailInput"); if(em && !em.value) em.value = lsGet("campusrag_email", "") || "";
}
on("notifyBtn", "click", async ()=>{
  if(!window.FirebaseApp){ toast("Notifications unavailable"); return; }
  const r = await FirebaseApp.enablePush();
  refreshNotifyState();
  if(r.ok){
    toast(r.token ? "🔔 Push alerts enabled (Firebase Cloud Messaging)" : "🔔 Browser alerts enabled");
    FirebaseApp.Notify.show("🎓 CampusRAG alerts on", "We will notify you 7 days and 1 day before your deadlines.", "welcome-alert");
  } else {
    toast("Notifications not enabled — allow notifications in browser settings for deadline alerts");
  }
});
on("digestOpt", "change", e=>{
  if(e.target.checked && window.SaaS && !SaaS.guardFeature("emailReminders","Deadline email reminders")){ e.target.checked = false; return; }
  if(window.FirebaseApp) FirebaseApp.setDigestOptIn(e.target.checked);
  toast(e.target.checked ? "✅ Daily digest on (8 AM)" : "Daily digest off");
});
on("emailSaveBtn", "click", async ()=>{
  if(window.SaaS && !SaaS.guardFeature("emailReminders","Deadline email reminders")) return;
  const email = $("emailInput").value.trim();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ toast("Please enter a valid email"); return; }
  if(window.FirebaseApp){
    FirebaseApp.setEmail(email);
    const result = await FirebaseApp.Mailer.welcome("Student");
    toast("✅ Email saved · " + FirebaseApp.Mailer.statusText(result));
  } else { lsSet("campusrag_email", email); toast("✅ Email saved"); }
});
on("emailSummaryBtn", "click", async ()=>{
  if(window.SaaS && !SaaS.guardFeature("emailReminders","Deadline email reminders")) return;
  const text = $("doc").value.trim();
  if(text.length < 20){ toast("Add a document first, then email its summary"); return; }
  const typed = $("emailInput").value.trim();
  if(window.FirebaseApp && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(typed)) FirebaseApp.setEmail(typed);
  if(!window.FirebaseApp){ toast("Email is unavailable right now"); return; }
  toast("📧 Preparing your summary email…");
  const result = await FirebaseApp.Mailer.documentSummary({
    title: docTitle(text), type: detectType(text).primary.replace(/^\S+\s/, ""),
    alerts: deadlineAlerts(text), amounts: extractAmounts(text), chunkCount: chunks.length
  });
  toast(FirebaseApp.Mailer.statusText(result));
});
document.addEventListener("campusrag-auth", ()=>{ loadLibrary(); loadHistory(); loadCommunityStats(); refreshNotifyState(); });
refreshNotifyState();

analyzeDocument();
loadCommunityStats();
loadLibrary();
loadHistory();

// ===== Real-time wiring (CampusRT events) =====
document.addEventListener("campusrag-rt-documents", (e) => {
  const docs = (e.detail && e.detail.documents) || [];
  if (typeof renderLibrary === "function") renderLibrary(docs);
});
document.addEventListener("campusrag-rt-history", (e) => {
  const items = (e.detail && e.detail.history) || [];
  if (typeof renderHistory === "function") renderHistory(items);
});
document.addEventListener("campusrag-rt-stats", (e) => {
  const st = e.detail || {};
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set("statDocs", st.totalDocuments); set("statQuestions", st.totalQuestions); set("statConfidence", (st.avgConfidence || 0) + "%");
});
document.addEventListener("campusrag-rt-recent", (e) => {
  const box = document.getElementById("recentQuestions");
  const items = (e.detail && e.detail.recentQuestions) || [];
  if (box && items.length) box.innerHTML = items.map((q) => '<div class="recent-q">❓ ' + esc(q.question || "") + (q.confidence ? ' <span class="small">· ' + q.confidence + "% confidence</span>" : "") + "</div>").join("");
});
document.addEventListener("campusrag-queue-flushed", () => { if (typeof toast === "function") toast("✅ Offline actions synced"); loadHistory(); loadCommunityStats(); });

// Demo booking → CRM lead intake
(function () {
  const btn = document.getElementById("leadSubmitBtn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    const msg = document.getElementById("leadMsg");
    const body = {
      name: document.getElementById("leadName").value.trim(),
      phone: document.getElementById("leadPhone").value.trim(),
      email: document.getElementById("leadEmail").value.trim(),
      type: document.getElementById("leadType").value,
      keyword: document.getElementById("leadKeyword").value,
      hp: (document.getElementById("leadHp") || {}).value || "",
      formTs: window.__leadFormTs || 0,
      source: "demo-booking-form"
    };
    if (!body.name || (!body.phone && !body.email)) { msg.textContent = "Please add your name and a WhatsApp number or email."; return; }
    btn.disabled = true; msg.textContent = "Booking your demo…";
    try {
      const res = await fetch("/api/crm?action=intake", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json().catch(() => ({}));
      if (d.ok) { document.dispatchEvent(new CustomEvent("campusrag-success")); msg.textContent = "✅ Demo booked! Our team will reply on WhatsApp within one working day."; }
      else if (d.queued) msg.textContent = "📥 You're offline — your demo request is queued and will send automatically when you reconnect.";
      else msg.textContent = "⚠️ " + (d.error || "Could not book right now. WhatsApp us: DEMO to +91 79814 31094.");
    } catch (e) {
      if (window.CampusRT) { CampusRT.queueAction({ type: "api-post", url: "/api/crm?action=intake", body }); msg.textContent = "📥 Offline — demo request queued, will sync automatically."; }
      else msg.textContent = "⚠️ Network issue — WhatsApp us: DEMO to +91 79814 31094.";
    }
    btn.disabled = false;
  });
})();
