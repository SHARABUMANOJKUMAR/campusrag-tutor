// CampusRAG Tutor — Motion system (3D tilt, reveals, counters, ripple)
// 60fps: transform/opacity only, rAF-throttled, reduced-motion safe.
(function () {
  "use strict";
  document.documentElement.classList.add("js");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = window.matchMedia("(pointer: fine)").matches;

  // ---- 3D tilt with glare (desktop pointers only, lazy via IO) ----
  function addTilt(el) {
    if (el.dataset.tiltBound) return;
    el.dataset.tiltBound = "1";
    el.classList.add("tilt");
    const glare = document.createElement("span");
    glare.className = "glare";
    el.appendChild(glare);
    let raf = null;
    el.addEventListener("pointermove", (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.transform = `perspective(900px) rotateX(${((0.5 - y) * 7).toFixed(2)}deg) rotateY(${((x - 0.5) * 9).toFixed(2)}deg) translateY(-3px)`;
        el.style.setProperty("--gx", (x * 100) + "%");
        el.style.setProperty("--gy", (y * 100) + "%");
      });
    });
    el.addEventListener("pointerleave", () => { el.style.transform = ""; });
  }
  if (!reduced && fine) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { addTilt(en.target); io.unobserve(en.target); } });
    }, { rootMargin: "80px" });
    document.querySelectorAll(".stat-card,.intel-card,.plan-card,.step").forEach((el) => io.observe(el));
  }

  // ---- Staggered reveals (existing .reveal/.reveal-zoom only; never
  // auto-add .reveal to cards — nested reveals left content faded) ----
  const revealEls = document.querySelectorAll(".reveal,.reveal-zoom");
  const revealAll = () => revealEls.forEach((el) => el.classList.add("in"));
  if (!("IntersectionObserver" in window) || reduced) {
    revealAll();
  } else {
    const revealIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        const el = en.target;
        const siblings = [...el.parentElement.querySelectorAll(":scope > .reveal, :scope > .reveal-zoom")];
        el.style.setProperty("--reveal-delay", Math.min(360, Math.max(0, siblings.indexOf(el)) * 70) + "ms");
        el.classList.add("in");
        revealIO.unobserve(el);
      });
    }, { threshold: 0.03, rootMargin: "0px 0px 40px 0px" });
    revealEls.forEach((el) => revealIO.observe(el));
    // Safety: nothing may stay invisible if the observer stalls.
    setTimeout(revealAll, 1200);
  }

  // ---- Animated counters ----
  function animateCount(el) {
    const raw = el.textContent.trim();
    const target = parseFloat(raw.replace(/[^0-9.]/g, ""));
    if (isNaN(target) || target === 0) return;
    const suffix = raw.replace(/[0-9.,]/g, "");
    const dur = 900, t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = target * eased;
      el.textContent = (target % 1 ? v.toFixed(1) : Math.round(v).toLocaleString("en-IN")) + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const countIO = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.querySelectorAll(".n,.count-num").forEach((n) => { if (!reduced) animateCount(n); });
      countIO.unobserve(en.target);
    });
  }, { threshold: 0.3 });
  document.querySelectorAll(".stat-card,.stats").forEach((el) => countIO.observe(el));
  // Re-run counters when RT stats update numbers
  document.addEventListener("campusrag-rt-stats", () => {
    if (reduced) return;
    ["statDocs", "statQuestions"].forEach((id) => { const el = document.getElementById(id); if (el) animateCount(el); });
  });

  // ---- Button ripple ----
  document.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest(".btn");
    if (!btn || reduced) return;
    const r = btn.getBoundingClientRect();
    const s = document.createElement("span");
    s.className = "ripple";
    const size = Math.max(r.width, r.height);
    s.style.width = s.style.height = size + "px";
    s.style.left = (e.clientX - r.left - size / 2) + "px";
    s.style.top = (e.clientY - r.top - size / 2) + "px";
    btn.appendChild(s);
    setTimeout(() => s.remove(), 600);
  });

  // ---- Hero parallax (transform only, rAF) ----
  const hero = document.querySelector(".hero");
  if (hero && !reduced) {
    const orbs = hero.querySelectorAll(".orb");
    let ticking = false;
    window.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const y = window.scrollY;
        if (y > hero.offsetHeight) return;
        orbs.forEach((o, i) => { o.style.translate = `0 ${Math.round(y * (0.06 + i * 0.035))}px`; });
      });
    }, { passive: true });
  }

  // ---- Progress rings helper ----
  window.CampusMotion = {
    setRing(el, pct) {
      if (!el) return;
      el.style.setProperty("--pct", Math.max(0, Math.min(100, pct)));
      const label = el.querySelector("span");
      if (label) label.textContent = Math.round(pct) + "%";
    },
    animateCount
  };
})();

// ---- Multi-page nav: active highlight, mobile menu, transitions, share routing ----
(function () {
  var page = document.body.getAttribute("data-page") || "home";
  document.querySelectorAll("[data-nav]").forEach(function (a) { if (a.getAttribute("data-nav") === page) a.classList.add("active"); });
  var toggle = document.getElementById("navToggle"), nav = document.getElementById("mainNav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () { var open = nav.classList.toggle("open"); toggle.setAttribute("aria-expanded", String(open)); toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu"); toggle.textContent = open ? "✕" : "☰"; });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); toggle.textContent = "☰"; } });
    document.addEventListener("click", function (e) { if (nav.classList.contains("open") && !nav.contains(e.target) && !toggle.contains(e.target)) { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); toggle.textContent = "☰"; } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && nav.classList.contains("open")) { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); toggle.textContent = "☰"; } });
  }
  // Share links (#a=...) belong to the Tutor workspace
  if (location.hash.indexOf("#a=") === 0 && page !== "app") { location.replace("/app" + location.hash); return; }
  // Judge Tour lives on Home
  // The Judge Tour demos live Tutor elements (#doc/#demo/#smart) that exist
  // only on /app — route ?tour=1 there (startTour in campusrag-upgrade.js
  // does the same from the home tour button).
  if (location.search.indexOf("tour=1") !== -1 && !/\/app(\.html)?$/.test(location.pathname)) { location.replace("/app?tour=1"); return; }
  // Smooth page transitions (reduced-motion safe)
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.addEventListener("click", function (e) {
      var a = e.target.closest("a[href^='/']");
      if (!a || a.target === "_blank") return;
      var href = a.getAttribute("href");
      if (href.indexOf("#") === 0) return;
      e.preventDefault();
      document.body.classList.add("leaving");
      setTimeout(function () { location.href = href; }, 170);
    });
  }
})();

/* UX: first-visit onboarding coach marks + form validation */
(function(){
  function coach(steps){
    try{ if(localStorage.getItem('campusrag_coach_done')) return; }catch(e){}
    var i=0, box=document.createElement('div'), back=document.createElement('div'), marked=null;
    box.className='coach'; box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-label','Quick tour');
    back.className='coach-backdrop';
    function done(){ box.remove(); back.remove(); if(marked) marked.classList.remove('coach-target'); document.body.classList.remove('coach-open'); try{localStorage.setItem('campusrag_coach_done','1');}catch(e){} }
    function show(){
      if(i>=steps.length){ done(); return; }
      var s=steps[i], el=document.querySelector(s.sel);
      if(marked) marked.classList.remove('coach-target');
      marked=el||null; if(marked) marked.classList.add('coach-target');
      var dots=steps.map(function(_,k){ return '<i class="'+(k===i?'on':'')+'"></i>'; }).join('');
      box.innerHTML='<button class="coach-x" type="button" aria-label="Close tour">✕</button><b>'+s.t+'</b><div style="margin-top:4px">'+s.x+'</div><div class="coach-actions"><button class="coach-next" type="button">'+(i===steps.length-1?'Got it ✓':'Next →')+'</button><button class="coach-skip" type="button">Skip</button><span class="coach-dots">'+dots+'</span></div>';
      document.body.appendChild(back); document.body.appendChild(box); document.body.classList.add('coach-open');
      box.querySelector('.coach-next').addEventListener('click',function(){ i++; show(); });
      box.querySelector('.coach-skip').addEventListener('click',done);
      box.querySelector('.coach-x').addEventListener('click',done);
      back.onclick=done;
    }
    setTimeout(show,900);
  }
  var page=document.body.getAttribute('data-page')||'';
  if(page==='home') coach([{sel:'#askBtn, .btn-primary',t:'Start here',x:'Open the Tutor App, load a document and ask — every answer shows its sources.'},{sel:'a[href="/hub"]',t:'Free Student Hub',x:'Attendance, CGPA, viva and placement tools for every branch — free.'},{sel:'#bellBtn',t:'Never miss a deadline',x:'Alerts arrive here 7 days, 1 day and on the day.'}]);
  if(page==='app') coach([{sel:'#doc',t:'1 · Add your document',x:'Paste text or upload a PDF/notice. Deadlines are detected automatically.'},{sel:'#q',t:'2 · Ask anything',x:'Try a suggested question — answers cite exact source lines.'},{sel:'#askBtn',t:'3 · Get proof',x:'Confidence meter + sources + receipt. Share any answer with a link.'}]);
  /* Inline validation for demo + contact forms */
  document.querySelectorAll('form').forEach(function(f){
    f.querySelectorAll('input[type="email"],input[name="email"]').forEach(function(inp){
      inp.addEventListener('input',function(){
        var ok=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inp.value.trim());
        inp.classList.toggle('invalid',!!inp.value&&!ok); inp.classList.toggle('valid',ok);
        var err=inp.parentElement.querySelector('.field-error');
        if(!err){ err=document.createElement('div'); err.className='field-error'; err.textContent='Please enter a valid email like name@example.com'; inp.parentElement.appendChild(err); }
        err.classList.toggle('show',!!inp.value&&!ok);
      });
    });
  });
})();

/* Lottie animations (lazy CDN load, local JSON, reduced-motion safe) */
window.CRAnim=(function(){
  var loaded=false,loading=null;
  var reduced=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  function loadLib(){
    if(window.lottie){ loaded=true; return Promise.resolve(); }
    if(loaded) return Promise.resolve();
    if(loading) return loading;
    loading=new Promise(function(res,rej){ var s=document.createElement('script'); s.src='https://cdn.jsdelivr.net/npm/lottie-web@5.12.2/build/player/lottie.min.js'; s.onload=function(){loaded=true;res();}; s.onerror=function(){ var c=document.createElement('script'); c.src='https://cdnjs.cloudflare.com/ajax/libs/bodymovin/5.12.2/lottie.min.js'; c.onload=function(){loaded=true;res();}; c.onerror=rej; document.head.appendChild(c); }; document.head.appendChild(s); });
    return loading;
  }
  var SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var FALLBACK={
    success:SVG+'<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>',
    bell:SVG+'<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    thinking:SVG+'<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg>',
    hero:SVG+'<path d="M12 4 2 9l10 5 10-5-10-5Z"/><path d="M6 11.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5"/><path d="M22 9v5"/></svg>',
    'empty-doc':SVG+'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
    'empty-bell':SVG+'<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    calendar:SVG+'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    rocket:SVG+'<path d="M12 15c5-4 6.5-9.5 6.5-12.5C15.5 3 10 4.5 6 8.5L3 21l3-1c1.2 1.5 3.4 2.5 6 2.5Z" transform="scale(.92)"/><circle cx="14.5" cy="9.5" r="1.8"/></svg>',
    chart:SVG+'<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg>',
    timer:SVG+'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>',
    search:SVG+'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
    spark:SVG+'<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>'
  };
  function fallback(el,name){ el.innerHTML='<span class="ic" data-fb="1" aria-hidden="true">'+(FALLBACK[name]||FALLBACK.spark)+'</span>'; el.style.display='grid'; el.style.placeItems='center'; }
  function play(el,name,loop){
    if(!el) return null;
    /* Show a clean icon immediately so the stage is never an empty box,
       even while the Lottie player/JSON is still loading or blocked. */
    fallback(el,name);
    if(reduced){ return null; }
    loadLib().then(function(){
      /* Keep the static fallback visible until the animation is ready,
         so the stage never flashes empty while the JSON loads. */
      var anim=window.lottie.loadAnimation({container:el,renderer:'svg',loop:!!loop,autoplay:true,path:'assets/lottie/'+name+'.json'});
      el._crAnim=anim;
      anim.addEventListener('data_ready',function(){
        Array.prototype.slice.call(el.childNodes).forEach(function(n){ if(n.nodeType!==1||n.tagName.toLowerCase()!=='svg') n.remove(); });
        el.style.fontSize='';
      });
      anim.addEventListener('data_failed',function(){ try{ anim.destroy(); }catch(e){} fallback(el,name); });
    }).catch(function(){ fallback(el,name); });
    return null;
  }
  function success(el){ play(el,'success',false); }
  function thinking(el){ play(el,'thinking',true); }
  function bell(el){ play(el,'bell',false); }
  function init(root){
    var scope=root||document;
    var els=scope.querySelectorAll('[data-lottie]:not([data-lottie-done])');
    if(!els.length) return;
    if(reduced || !('IntersectionObserver' in window)){ els.forEach(function(el){ el.setAttribute('data-lottie-done','1'); play(el,el.getAttribute('data-lottie'),el.getAttribute('data-loop')==='1'); }); return; }
    var io=new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        var el=en.target;
        if(en.isIntersecting){
          if(!el.getAttribute('data-lottie-done')){ el.setAttribute('data-lottie-done','1'); play(el,el.getAttribute('data-lottie'),el.getAttribute('data-loop')==='1'); }
          else if(el._crAnim) el._crAnim.play();
        } else if(el._crAnim) el._crAnim.pause();
      });
    },{rootMargin:'80px'});
    els.forEach(function(el){ io.observe(el); });
  }
  return {play:play,success:success,thinking:thinking,bell:bell,init:init};
})();
/* Bell wiggle + lottie on new notification badge change */
(function(){
  var badge=document.getElementById('bellBadge'), btn=document.getElementById('bellBtn');
  if(!badge||!btn||!window.MutationObserver) return;
  var last=badge.textContent;
  new MutationObserver(function(){
    if(badge.textContent!==last){ last=badge.textContent; btn.classList.remove('bell-wiggle'); void btn.offsetWidth; btn.classList.add('bell-wiggle'); }
  }).observe(badge,{childList:true,characterData:true,subtree:true});
})();
/* Success animation hook: payment/demo success toasts get a check */
document.addEventListener('campusrag-success',function(e){
  var host=document.createElement('div'); host.className='lottie-box'; host.className='lottie-box success-host'; host.style.cssText='position:fixed;inset:0;margin:auto;width:150px;height:150px;z-index:1300;border-radius:24px;box-shadow:0 20px 50px rgba(15,23,42,.25)';
  document.body.appendChild(host); CRAnim.success(host); setTimeout(function(){host.remove();},2200);
});

/* Auto-init Lottie placeholders (hero, section icons, empty states, bell) */
(function(){
  function go(){ if(window.CRAnim){ CRAnim.init(document); var tl=document.getElementById('thinkLot'); if(tl) CRAnim.init(tl); } var hd=document.querySelector('.site-header'); if(hd){ var onScroll=function(){ hd.classList.toggle('scrolled', window.scrollY>8); }; window.addEventListener('scroll', onScroll, {passive:true}); onScroll(); } }
  /* Perf: no eager Lottie warm-up. The player + JSON load only when a
     [data-lottie] element enters the viewport (CRAnim.init IO above),
     so animation code never competes with first paint on 4G. */
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',go); else go();
  var t=null;
  new MutationObserver(function(){ clearTimeout(t); t=setTimeout(go,120); }).observe(document.body,{childList:true,subtree:true});
})();

/* ---------- Site-wide navbar language + sign-in gating ---------- */
(function(){
  var NAV_I18N = {
    home:["Home","హోమ్","होम"], about:["About","గురించి","परिचय"], app:["🎓 Tutor App","🎓 ట్యూటర్ యాప్","🎓 ट्यूटर ऐप"],
    faq:["FAQ","ప్రశ్నలు","सवाल"], hub:["KaizenQ Hub","KaizenQ హబ్","KaizenQ हब"], agents:["🤖 Agents","🤖 ఏజెంట్లు","🤖 एजेंट"],
    pricing:["Pricing","ధరలు","कीमतें"]
  };
  var TEXT_I18N = [
    ["Everything in one place","అన్నీ ఒకే చోట","सब कुछ एक जगह"],
    ["Five modules. One sign-in. Free for students.","ఐదు మాడ్యూళ్లు. ఒక సైన్-ఇన్. విద్యార్థులకు ఉచితం.","पाँच मॉड्यूल। एक साइन-इन। छात्रों के लिए मुफ़्त।"],
    ["Your fee notice knows things.","మీ ఫీజు నోటీసుకు చాలా తెలుసు.","आपके फीस नोटिस को बहुत कुछ पता है।"],
    ["Quick Links","క్విక్ లింక్స్","क्विक लिंक"],["Product","ప్రొడక్ట్","प्रोडक्ट"],["Contact","సంప్రదించండి","संपर्क"],
    ["Book a free demo","ఉచిత డెమో బుక్ చేయండి","मुफ़्त डेमो बुक करें"],
    ["Try the live demo →","లైవ్ డెమో చూడండి →","लाइव डेमो देखें →"],
    ["▶ 60-second tour","▶ 60-సెకన్ల టూర్","▶ 60-सेकंड टूर"]
  ];
  function curLang(){ try{ return localStorage.getItem("campusrag_lang") || "en"; }catch(e){ return "en"; } }
  function applyNavLang(l){
    var idx = l==="te" ? 1 : (l==="hi" ? 2 : 0);
    document.querySelectorAll("[data-nav]").forEach(function(a){ var k=a.getAttribute("data-nav"); if(NAV_I18N[k]) a.textContent = NAV_I18N[k][idx]; });
    document.querySelectorAll("[data-navlang]").forEach(function(b){ b.classList.toggle("active", b.getAttribute("data-navlang")===l); });
    document.querySelectorAll("h2,h4,.sub,.btn,a").forEach(function(el){
      if(el.children.length) return;
      var txt = el.textContent.trim();
      TEXT_I18N.forEach(function(row){ if(row.indexOf(txt)!==-1) el.textContent = row[idx]; });
    });
    document.documentElement.setAttribute("lang", l==="te" ? "te" : (l==="hi" ? "hi" : "en-IN"));
  }
  document.querySelectorAll("[data-navlang]").forEach(function(b){
    b.addEventListener("click", function(){
      var l = b.getAttribute("data-navlang");
      try{ localStorage.setItem("campusrag_lang", l); }catch(e){}
      applyNavLang(l);
      if(window.setLang) window.setLang(l);
      var hubBtn = document.getElementById(l==="te" ? "btechLangTe" : (l==="hi" ? "btechLangHi" : "btechLangEn"));
      if(hubBtn) hubBtn.click();
    });
  });
  applyNavLang(curLang());

  /* ----- gating: guests = landing + sample demo teaser; sign-in unlocks modules ----- */
  var page = location.pathname.replace(/\/+$/,"");
  var isHub = /\/hub(\.html)?$/.test(page), isAgents = /\/agents(\.html)?$/.test(page), isApp = /\/app(\.html)?$/.test(page);
  if(!isHub && !isAgents && !isApp) return;
  var tour = /[?&]tour=1/.test(location.search) || window.__tourDemo;
  if(tour) return;
  var signedIn = false, decided = false;
  function lockHTML(title, sub){
    return '<div class="gate-ico">🔐</div><h2>'+title+'</h2><p class="sub">'+sub+'</p><div class="row" style="justify-content:center"><button class="btn btn-primary gate-open-btn" type="button">Open Access Portal — free</button><a class="btn btn-ghost" href="/app">Try the sample demo</a></div><p class="small">Free for students. No card needed.</p>';
  }
  // CSP forbids inline onclick handlers, so the gate button is wired with
  // addEventListener (the old inline handler was silently blocked live).
  function bindGateButtons(root){
    (root || document).querySelectorAll(".gate-open-btn").forEach(function(b){
      if(b.__gateBound) return; b.__gateBound = true;
      b.addEventListener("click", function(){
        if(window.__openAccessPortal){ window.__openAccessPortal(); return; }
        var ab = document.getElementById("authBtn"); if(ab) ab.click();
      });
    });
  }
  document.addEventListener("click", function(e){
    var t = e.target && e.target.closest ? e.target.closest("[data-open-portal]") : null;
    if(t){ if(window.__openAccessPortal) window.__openAccessPortal(); else { var ab=document.getElementById("authBtn"); if(ab) ab.click(); } }
  });
  function applyGate(){
    if(signedIn) return;
    if(isHub || isAgents){
      var main = document.querySelector("main");
      if(main && !document.getElementById("gateLock")){
        var lock = document.createElement("section");
        lock.id = "gateLock"; lock.className = "card gate-lock";
        lock.innerHTML = lockHTML(isHub ? "Sign in to open the Student Hub" : "Sign in to open Agents & Alerts",
          isHub ? "18 free B.Tech tools — attendance, CGPA, viva prep and more — unlock with a free Google sign-in." : "Deadline alerts, study plans and notifications unlock with a free Google sign-in.");
        main.parentNode.insertBefore(lock, main);
        bindGateButtons(lock);
        main.classList.add("gate-hidden"); document.querySelectorAll(".btech-tabs,.btech-head,.hub-strip,.hub-subnav").forEach(function(el){ el.classList.add("gate-hidden"); });
      }
    }
    if(isApp){
      var doc = document.getElementById("doc");
      if(doc && !document.getElementById("teaserNote")){
        var note = document.createElement("p");
        note.id = "teaserNote"; note.className = "teaser-note";
        note.innerHTML = "👋 <b>Guest demo:</b> try the sample notice below. Sign in with Google to use your own documents, uploads and saved history.";
        var grid = document.querySelector(".grid2");
        if(grid) grid.parentNode.insertBefore(note, grid);
        doc.readOnly = true;
        doc.placeholder = "Sign in to paste your own document… (sample demo works below)";
        ["file","file2"].forEach(function(id){ var f=document.getElementById(id); if(f) f.disabled = true; });
        document.querySelectorAll('label[for="file"],label[for="file2"]').forEach(function(l){ l.style.opacity=".45"; l.style.pointerEvents="none"; });
      }
    }
  }
  function unlock(){
    signedIn = true;
    var lock = document.getElementById("gateLock"); if(lock) lock.remove();
    document.querySelectorAll(".gate-hidden").forEach(function(el){ el.classList.remove("gate-hidden"); });
    var note = document.getElementById("teaserNote"); if(note) note.remove();
    var doc = document.getElementById("doc"); if(doc){ doc.readOnly = false; doc.placeholder = "Paste a fee circular, exam notice, hostel rules…"; }
    ["file","file2"].forEach(function(id){ var f=document.getElementById(id); if(f) f.disabled = false; });
    document.querySelectorAll('label[for="file"],label[for="file2"]').forEach(function(l){ l.style.opacity=""; l.style.pointerEvents=""; });
  }
  document.addEventListener("campusrag-auth", function(e){ decided = true; if(e.detail && e.detail.user) unlock(); else applyGate(); });
  setTimeout(function(){ if(!decided){ var ab = document.getElementById("authBtn"); if(ab && /sign out|@|hi,|hello/i.test(ab.textContent)) unlock(); else applyGate(); } }, 2600);
})();

/* ---------- Access Portal (Sign In / Sign Up bar) ---------- */
(function(){
  var btn = document.getElementById("authBtn");
  if(!btn) return;
  var panel = document.createElement("div");
  panel.id = "accessPortal"; panel.className = "access-portal"; panel.setAttribute("role","dialog"); panel.setAttribute("aria-label","Access Portal");
  panel.innerHTML =
    '<div class="ap-head"><b>🔐 Access Portal</b><button type="button" class="ap-close" aria-label="Close">✕</button></div>' +
    '<div class="ap-guest">' +
      '<div class="ap-tabs" role="tablist"><button type="button" class="ap-tab active" data-ap-tab="in">Sign In</button><button type="button" class="ap-tab" data-ap-tab="up">Sign Up</button></div>' +
      '<button type="button" class="btn btn-primary ap-google">Continue with Google</button>' +
      '<div class="ap-or"><span>or with email</span></div>' +
      '<div class="ap-field ap-name-field" style="display:none"><label for="apName">Your name</label><input id="apName" type="text" autocomplete="name" placeholder="Your name"></div>' +
      '<div class="ap-field"><label for="apEmail">Email</label><input id="apEmail" type="email" autocomplete="email" placeholder="you@example.com"></div>' +
      '<div class="ap-field"><label for="apPass">Password</label><input id="apPass" type="password" autocomplete="current-password" placeholder="••••••••"></div>' +
      '<p class="ap-msg" aria-live="polite"></p>' +
      '<button type="button" class="btn btn-primary ap-submit">Sign In</button>' +
      '<p class="ap-note">Free for students. Signing in unlocks your documents, Hub tools and alerts.</p>' +
    '</div>' +
    '<div class="ap-user" style="display:none">' +
      '<p class="ap-hello"></p>' +
      '<a class="ap-link" href="/app">🎓 My Tutor workspace</a>' +
      '<a class="ap-link" href="/hub">🧮 Student Hub</a>' +
      '<button type="button" class="ap-link ap-notif">🔔 Notifications</button>' +
      '<button type="button" class="ap-link ap-signout">Sign out</button>' +
    '</div>';
  document.body.appendChild(panel);
  var mode = "in";
  function setMode(m){
    mode = m;
    panel.querySelectorAll(".ap-tab").forEach(function(t){ t.classList.toggle("active", t.getAttribute("data-ap-tab")===m); });
    panel.querySelector(".ap-name-field").style.display = m==="up" ? "" : "none";
    panel.querySelector(".ap-submit").textContent = m==="up" ? "Create free account" : "Sign In";
    panel.querySelector(".ap-msg").textContent = "";
  }
  panel.querySelectorAll(".ap-tab").forEach(function(t){ t.addEventListener("click", function(){ setMode(t.getAttribute("data-ap-tab")); }); });
  function open(){
    panel.classList.add("open");
    if(window.FirebaseApp && FirebaseApp.state && FirebaseApp.state.lastAuthError && !FirebaseApp.state.user){
      msg(FirebaseApp.state.lastAuthError); FirebaseApp.state.lastAuthError = null;
    }
  }
  function close(){ panel.classList.remove("open"); }
  window.__openAccessPortal = function(){ panel.classList.contains("open") ? close() : open(); };
  panel.querySelector(".ap-close").addEventListener("click", close);
  document.addEventListener("click", function(e){ if(panel.classList.contains("open") && !panel.contains(e.target) && e.target!==btn && !btn.contains(e.target) && !(e.target.closest && e.target.closest(".gate-open-btn,[data-open-portal],.menu-portal"))) close(); });
  document.addEventListener("keydown", function(e){ if(e.key==="Escape") close(); });
  function msg(t, ok){ var m=panel.querySelector(".ap-msg"); m.textContent=t; m.style.color = ok ? "#0D9488" : "#DC2626"; }
  var googleBtn = panel.querySelector(".ap-google");
  googleBtn.addEventListener("click", async function(){
    if(googleBtn.disabled) return;
    googleBtn.disabled = true;
    var orig = googleBtn.textContent;
    googleBtn.textContent = "Opening Google…";
    msg("Connecting to Google sign-in…", true);
    try {
      if(window.FirebaseApp && FirebaseApp.signInGoogle){
        var r = await FirebaseApp.signInGoogle();
        if(r && !r.ok){
          msg(r.error || "Google sign-in failed. Please try again.");
          googleBtn.textContent = "Try again — Continue with Google";
        } else { msg("Welcome! 🎉", true); setTimeout(close, 400); }
      } else {
        msg("Sign-in is still loading. Please wait a few seconds and tap Try again.");
        googleBtn.textContent = "Try again — Continue with Google";
      }
    } catch(e){
      try{ console.error("[CampusRAG Auth] portal google click", e); }catch(x){}
      msg("Google sign-in failed. Please check your connection and tap Try again.");
      googleBtn.textContent = "Try again — Continue with Google";
    } finally { googleBtn.disabled = false; if(googleBtn.textContent === "Opening Google…") googleBtn.textContent = orig; }
  });
  panel.querySelector(".ap-submit").addEventListener("click", async function(){
    var submitBtn = panel.querySelector(".ap-submit");
    if(submitBtn.disabled) return;
    var email = panel.querySelector("#apEmail").value.trim(), pass = panel.querySelector("#apPass").value, name = panel.querySelector("#apName").value.trim();
    if(!email || !pass){ msg("Please enter your email and password."); return; }
    submitBtn.disabled = true;
    msg(mode==="up" ? "Creating your account…" : "Signing you in…", true);
    try {
      var r = mode==="up" ? await FirebaseApp.signUpEmail(name, email, pass) : await FirebaseApp.signInEmail(email, pass);
      if(r && r.ok){ msg("Welcome! 🎉", true); setTimeout(close, 500); } else msg((r && r.error) || "Something went wrong. Please try again.");
    } catch(e){ msg("Something went wrong. Please check your connection and try again."); }
    finally { submitBtn.disabled = false; }
  });
  panel.querySelector(".ap-signout").addEventListener("click", async function(){ if(window.FirebaseApp) await FirebaseApp.signOutUser(); close(); });
  panel.querySelector(".ap-notif").addEventListener("click", function(){ close(); var b=document.getElementById("bellBtn"); if(b) b.click(); });
  function reflect(user){
    panel.querySelector(".ap-guest").style.display = user ? "none" : "";
    panel.querySelector(".ap-user").style.display = user ? "" : "none";
    if(user) panel.querySelector(".ap-hello").textContent = "👋 " + (user.displayName || user.email || "Student");
  }
  document.addEventListener("campusrag-auth", function(e){ reflect(e.detail && e.detail.user); });
  if(window.FirebaseApp && FirebaseApp.state) reflect(FirebaseApp.state.user);
})();

/* ---------- Navbar final: language dropdown, mobile menu extras, bell gating ---------- */
(function(){
  var dd = document.querySelector(".lang-dd");
  if(dd){
    var btn = dd.querySelector(".lang-dd-btn"), menu = dd.querySelector(".lang-dd-menu");
    var labels = {en:"EN", te:"తెలుగు", hi:"हिन्दी"};
    function setCur(l){ var c = dd.querySelector(".lang-cur"); if(c) c.textContent = labels[l] || "EN"; }
    try{ setCur(localStorage.getItem("campusrag_lang") || "en"); }catch(e){}
    btn.addEventListener("click", function(e){ e.stopPropagation(); var open = dd.classList.toggle("open"); btn.setAttribute("aria-expanded", open ? "true" : "false"); });
    document.addEventListener("click", function(e){ if(!dd.contains(e.target)) dd.classList.remove("open"); });
    dd.querySelectorAll("[data-navlang]").forEach(function(b){ b.addEventListener("click", function(){ setCur(b.getAttribute("data-navlang")); dd.classList.remove("open"); }); });
  }
  document.querySelectorAll(".menu-portal").forEach(function(b){ b.addEventListener("click", function(){ var nav=document.getElementById("mainNav"); if(nav) nav.classList.remove("open"); if(window.__openAccessPortal) window.__openAccessPortal(); }); });
  /* Pages without the app header button (legal pages, admin) still honour
     the saved theme and get a working dark-mode toggle. */
  if(!document.documentElement.getAttribute("data-theme")){
    var savedTheme="light"; try{ savedTheme=localStorage.getItem("campusrag_theme")||"light"; }catch(e){}
    document.documentElement.setAttribute("data-theme", savedTheme==="dark"?"dark":"light");
  }
  document.querySelectorAll(".menu-theme").forEach(function(b){
    var sync=function(){ b.textContent=document.documentElement.getAttribute("data-theme")==="dark"?"☀️ Light mode":"🌙 Dark mode"; };
    sync();
    b.addEventListener("click", function(){
      var t=document.getElementById("themeBtn");
      if(t){ t.click(); setTimeout(sync,0); return; }
      var next=document.documentElement.getAttribute("data-theme")==="dark"?"light":"dark";
      document.documentElement.setAttribute("data-theme", next);
      try{ localStorage.setItem("campusrag_theme", next); }catch(e){}
      sync();
    });
  });
  function bellGate(user){
    var wrap = document.querySelector(".bell-wrap");
    if(wrap) wrap.style.display = user ? "" : "none";
  }
  document.addEventListener("campusrag-auth", function(e){ bellGate(e.detail && e.detail.user); });
  if(window.FirebaseApp && FirebaseApp.state) bellGate(FirebaseApp.state.user);
  setTimeout(function(){ if(!(window.FirebaseApp && FirebaseApp.state && FirebaseApp.state.user)) bellGate(null); }, 2600);
})();

/* ---------- Accessibility pass: label generated inputs ---------- */
(function(){
  function labelInputs(root){
    (root||document).querySelectorAll("input,select,textarea").forEach(function(el){
      if(el.type==="hidden" || el.getAttribute("aria-label")) return;
      var lab = el.closest("label");
      var txt = (lab && lab.textContent.trim()) || el.getAttribute("placeholder") || el.name || "Input";
      el.setAttribute("aria-label", txt.slice(0,80));
    });
  }
  labelInputs(document);
  new MutationObserver(function(muts){ muts.forEach(function(m){ m.addedNodes.forEach(function(n){ if(n.nodeType===1) labelInputs(n); }); }); }).observe(document.body,{childList:true,subtree:true});
})();

/* ---------- Professional SVG icons (emoji-free UI) ---------- */
(function(){
  function ic(paths){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>'; }
  var I = {
    check: ic('<path d="M20 6 9 17l-5-5"/>'),
    bell: ic('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
    cap: ic('<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-3.5"/><path d="M22 10v6"/>'),
    clock: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    book: ic('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'),
    chart: ic('<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>'),
    target: ic('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
    alert: ic('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
    bot: ic('<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="14" r="1"/><path d="M9 18h6"/>'),
    moon: ic('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>'),
    sun: ic('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    file: ic('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 13h6M9 17h6"/>'),
    timer: ic('<path d="M10 2h4"/><path d="M12 14v-4"/><circle cx="12" cy="14" r="8"/>'),
    chat: ic('<path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.4 8.6 8.6 0 0 1-3.7-.8L3 20l1-5.5a8.4 8.4 0 1 1 17-3z"/>'),
    rocket: ic('<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.18 2.18 0 0 0-2.9-.1z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.9A12.7 12.7 0 0 1 22 2c0 2.7-.9 7.5-6.1 11a22.4 22.4 0 0 1-3.9 2z"/><path d="M9 12H4s.6-3.8 2-6c1.6-2.5 6-3 6-3M12 15v5s3.8-.6 6-2c2.5-1.6 3-6 3-6"/>'),
    mic: ic('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 19v3"/>'),
    bulb: ic('<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2z"/>'),
    link: ic('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    brief: ic('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>'),
    cal: ic('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
    globe: ic('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z"/>'),
    menu: ic('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    spark: ic('<path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'),
    phone: ic('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M12 18h.01"/>'),
    ticket: ic('<path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6z"/><path d="M13 5v2M13 11v2M13 17v2"/>'),
    ruler: ic('<path d="M21.3 8.7 15.3 2.7a1 1 0 0 0-1.4 0L2.7 13.9a1 1 0 0 0 0 1.4l6 6a1 1 0 0 0 1.4 0L21.3 10a1 1 0 0 0 0-1.3z"/><path d="m7.5 10.5 2 2M10.5 7.5l2 2M13.5 4.5l2 2"/>'),
    note: ic('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    star: ic('<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1z"/>'),
    receipt: ic('<path d="M5 2h14v20l-2.3-1.6L14.4 22l-2.4-1.6L9.6 22 7.3 20.4 5 22z"/><path d="M9 7h6M9 11h6"/>'),
    heart: ic('<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3.4 1-4.5 2.5C10.9 4 9.3 3 7.5 3A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z"/>'),
    repeat: ic('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
    wrench: ic('<path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3z"/>'),
    flask: ic('<path d="M9 3h6M10 3v6L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V3"/><path d="M7 15h10"/>'),
    help: ic('<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>'),
    flag: ic('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>'),
    clip: ic('<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>'),
    building: ic('<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/>'),
    mega: ic('<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>'),
    print: ic('<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'),
    thumbUp: ic('<path d="M7 10v12"/><path d="M15 5.9 14 10h5.8a2 2 0 0 1 2 2.4l-1.2 7A2 2 0 0 1 18.6 21H7V10l4.2-7.2A2 2 0 0 1 15 5.9z"/>'),
    thumbDown: ic('<path d="M17 14V2"/><path d="M9 18.1 10 14H4.2a2 2 0 0 1-2-2.4l1.2-7A2 2 0 0 1 5.4 3H17v11l-4.2 7.2A2 2 0 0 1 9 18.1z"/>'),
    gear: ic('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    lock: ic('<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
    card: ic('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>'),
    calc: ic('<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01"/>'),
    mail: ic('<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>'),
    shield: ic('<path d="M20 13c0 5-3.5 7.5-7.7 9a.6.6 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>'),
    play: ic('<polygon points="6 3 20 12 6 21 6 3"/>'),
    download: ic('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>'),
    search: ic('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
    user: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>'),
    zap: ic('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'),
    award: ic('<circle cx="12" cy="8" r="6"/><path d="M15.5 13 17 22l-5-3-5 3 1.5-9"/>'),
    db: ic('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>'),
    code: ic('<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>'),
    eye: ic('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'),
    refresh: ic('<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>'),
    x: ic('<path d="M18 6 6 18M6 6l12 12"/>'),
    plus: ic('<path d="M12 5v14M5 12h14"/>'),
    arrow: ic('<path d="M5 12h14M12 5l7 7-7 7"/>'),
    save: ic('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>'),
    layers: ic('<polygon points="12 2 2 7 12 12 22 7 12 2"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>'),
    trend: ic('<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>'),
    home: ic('<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>')
  };
  var MAP = {"✅":"check","✓":"check","☑":"check","🔔":"bell","🎓":"cap","⏰":"clock","🕐":"clock","📚":"book","📖":"book","📊":"chart","📈":"trend","🎯":"target","⚠":"alert","🚨":"alert","🤖":"bot","🌙":"moon","☀":"sun","📄":"file","📃":"file","🍅":"timer","💬":"chat","🚀":"rocket","🎤":"mic","🎙":"mic","💡":"bulb","🔗":"link","💼":"brief","🗓":"cal","📅":"cal","🌐":"globe","☰":"menu","🎉":"spark","✨":"spark","📱":"phone","📲":"phone","🎟":"ticket","📐":"ruler","📝":"note","✏":"note","★":"star","⭐":"star","🧾":"receipt","💚":"heart","❤":"heart","🔁":"repeat","🧰":"wrench","🔬":"flask","❓":"help","🚩":"flag","📋":"clip","🏫":"building","🏢":"building","📣":"mega","📢":"mega","🖨":"print","👍":"thumbUp","👎":"thumbDown","🧠":"spark","⚙":"gear","🔐":"lock","🔒":"lock","💳":"card","🧮":"calc","📬":"mail","📧":"mail","✉":"mail","💎":"spark","🛡":"shield","▶":"play","📥":"download","⬇":"download","🔍":"search","👤":"user","👥":"user","⚡":"zap","🏆":"award","🗄":"db","💻":"code","👀":"eye","↻":"refresh","🔄":"refresh","✕":"x","❌":"x","➕":"plus","➡":"arrow","→":"arrow","💾":"save","🗂":"layers","🏠":"home","👋":"spark","🤔":"help","🟢":"check","🟡":"clock","🔴":"alert","⏳":"timer","📌":"flag","🔥":"zap","🎁":"spark","💰":"card","🧑":"user","👩":"user","👨":"user","🙂":"spark","😊":"spark","🎊":"spark","📍":"target","🧪":"flask","📦":"layers","🛠":"wrench","🔧":"wrench","📞":"phone","☎":"phone","⏱":"timer","⌛":"timer","🔑":"lock","🗝":"lock","💼":"brief","🧑‍💻":"code","👨‍💻":"code","👩‍💻":"code"};
  var EMOJI_RE = /(\u{1F1E6}-\u{1F1FF}\u{1F1E6}-\u{1F1FF})|([\u{1F000}-\u{1FAFF}\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D]+)/gu;
  function iconFor(cluster){
    if(/^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(cluster)) return I.globe;
    var clean = cluster.replace(/[\uFE0F\u200D]/g,"");
    for(var k in MAP){ if(clean.indexOf(k)===0 || clean===k) return I[MAP[k]]; }
    var first = Array.from(clean)[0];
    if(MAP[first]) return I[MAP[first]];
    return I.spark;
  }
  function processText(node){
    if(!node || !node.parentNode) return;
    var text = node.nodeValue;
    if(!EMOJI_RE.test(text)) return;
    EMOJI_RE.lastIndex = 0;
    var frag = document.createDocumentFragment(), last = 0, m;
    while((m = EMOJI_RE.exec(text))){
      if(m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      var span = document.createElement("span"); span.className = "ic"; span.innerHTML = iconFor(m[0]);
      frag.appendChild(span);
      last = m.index + m[0].length;
    }
    if(last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
  function process(root){
    if(!root || root.nodeType!==1 && root!==document) return;
    var walker = document.createTreeWalker(root===document?document.body:root, NodeFilter.SHOW_TEXT, {acceptNode:function(n){
      var p = n.parentElement; if(!p) return NodeFilter.FILTER_REJECT;
      var tag = p.tagName; if(tag==="SCRIPT"||tag==="STYLE"||tag==="TEXTAREA"||tag==="OPTION") return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }});
    var nodes=[]; while(walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function(n){ try{ processText(n); }catch(e){} });
    (root===document?document:root).querySelectorAll && (root===document?document:root).querySelectorAll("[placeholder],[title],[aria-label]").forEach(function(el){
      ["placeholder","title","aria-label"].forEach(function(a){ var v=el.getAttribute(a); if(v && EMOJI_RE.test(v)){ EMOJI_RE.lastIndex=0; el.setAttribute(a, v.replace(EMOJI_RE,"").replace(/\s{2,}/g," ").trim()); } });
    });
  }
  function run(){ process(document); }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", run); else run();
  new MutationObserver(function(muts){ muts.forEach(function(m){ if(m.type==="characterData" && m.target.nodeType===3) processText(m.target); m.addedNodes.forEach(function(n){ if(n.nodeType===1) process(n); else if(n.nodeType===3) processText(n); }); }); }).observe(document.body,{childList:true,subtree:true,characterData:true});
})();

/* ---------- Shell: dark-mode toggle + PWA install (perf split) ----------
   Pages that no longer load campusrag-upgrade.js (home/about/faq/pricing/
   agents/hub) still need the theme toggle and install prompt. upgrade.js
   sets window.__crShellBound when it binds these itself (on /app), and
   this block then stays out of the way — no double toggling. */
(function () {
  if (window.__crShellBound) return;
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("campusrag_theme", t); } catch (e) {}
    var b = document.getElementById("themeBtn");
    if (b) b.textContent = t === "dark" ? "☀️ Light" : "🌙 Dark";
    var mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.setAttribute("content", t === "dark" ? "#0b1020" : "#6d28d9");
  }
  var themeBtn = document.getElementById("themeBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
    });
    // Sync the label with the theme campusrag-boot.js already applied.
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light");
  }
  var installPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); installPrompt = e;
    var b = document.getElementById("installBtn"); if (b) b.style.display = "";
  });
  var installBtn = document.getElementById("installBtn");
  if (installBtn) installBtn.addEventListener("click", async function () {
    if (!installPrompt) return;
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch (e) {}
    installPrompt = null; installBtn.style.display = "none";
  });
})();
