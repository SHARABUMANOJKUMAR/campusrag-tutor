/* CampusRAG safeguards — scanned/table/conflict/freshness honesty layer.
   Pure helpers are testable in Node; browser-only PDF rendering is guarded. */
(function(root){
"use strict";
const MONTHS={january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11,jan:0,feb:1,mar:2,apr:3,jun:5,jul:6,aug:7,sep:8,sept:8,oct:9,nov:10,dec:11};
function iso(y,m,d){const dt=new Date(Date.UTC(y,m,d));return (dt.getUTCFullYear()===y&&dt.getUTCMonth()===m&&dt.getUTCDate()===d)?dt.toISOString().slice(0,10):null;}
function parseDateText(s){
  if(!s)return null; let m;
  m=String(s).match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/); if(m)return iso(+m[1],+m[2]-1,+m[3]);
  m=String(s).match(/\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{4})\b/i);
  if(m)return iso(+m[3],MONTHS[m[2].toLowerCase()],+m[1]);
  m=String(s).match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+(\d{1,2}),?\s+(\d{4})\b/i);
  if(m)return iso(+m[3],MONTHS[m[1].toLowerCase()],+m[2]);
  m=String(s).match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})\b/); if(m)return iso(+m[3],+m[2]-1,+m[1]);
  return null;
}
/* Issue/freshness date only — never a fee deadline buried in the body. */
function documentDate(text,name){
  const head=String(text||"").slice(0,2500);
  const patterns=[/(?:issued(?:\s+on)?|issue\s+date|date\s+of\s+issue|dated|date)\s*[:\-]?\s*([^\n]{0,40})/i,/circular[^\n]{0,80}?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}|\d{4}-\d{1,2}-\d{1,2})/i];
  for(const re of patterns){const m=head.match(re); if(m){const d=parseDateText(m[1]); if(d)return d;}}
  return parseDateText(name||"");
}
/* Rebuild visual rows from pdf.js text items instead of joining every item
   with a space (which shifts fee-table columns into the wrong row). */
function groupPdfItems(items){
  const clean=(items||[]).filter(i=>i&&String(i.str||"").trim()).map(i=>{
    const t=i.transform||[1,0,0,1,i.x||0,i.y||0];
    return {str:String(i.str).trim(),x:Number(t[4])||0,y:Number(t[5])||0,w:Number(i.width)||0,h:Math.abs(Number(i.height)||Number(t[3])||10),eol:!!i.hasEOL};
  });
  const rows=[];
  clean.sort((a,b)=>b.y-a.y||a.x-b.x).forEach(it=>{
    let row=rows.find(r=>Math.abs(r.y-it.y)<=Math.max(2,it.h*0.55));
    if(!row){row={y:it.y,items:[]};rows.push(row);}
    row.items.push(it);
  });
  return rows.sort((a,b)=>b.y-a.y).map(row=>{
    const its=row.items.sort((a,b)=>a.x-b.x); let out="",prev=null;
    its.forEach(it=>{
      if(prev){
        const gap=it.x-(prev.x+prev.w);
        out += gap>Math.max(16,prev.h*1.6) ? " | " : " ";
      }
      out+=it.str; prev=it;
    });
    return out.replace(/\s+/g," ").trim();
  }).filter(Boolean).join("\n");
}
function assessPages(pages){
  const list=pages||[]; const totalChars=list.reduce((n,p)=>n+(p.chars||0),0);
  const low=list.filter(p=>(p.chars||0)<80).length;
  const imagePages=list.filter(p=>(p.images||0)>0).length;
  const avg=list.length?totalChars/list.length:0;
  let quality="high",warning="";
  if(!list.length||totalChars<20){quality="unreadable";warning="No readable text layer was found. This looks like a scanned/image PDF, and CampusRAG does not run OCR yet — upload a text PDF or paste the text.";}
  else if(avg<160||low/Math.max(1,list.length)>=0.5){quality="low";warning="Low text detected — this may be a scanned or partly scanned PDF. Answers are confidence-capped; verify amounts and dates against the original page preview.";}
  else if(low>0){quality="medium";warning=low+" page(s) had very little readable text and may be scanned images. Verify those pages against the original.";}
  return {quality,warning,totalChars,lowTextPages:low,imagePages,pages:list.length,scannedLikely:quality==="unreadable"||quality==="low"};
}
function amountsIn(text){
  const out=[];const re=/(?:Rs\.?|₹|INR)\s*([\d,]+(?:\.\d{1,2})?)/gi;let m;
  while((m=re.exec(String(text||"")))!=null)out.push({raw:m[0],value:Number(m[1].replace(/,/g,""))});
  return out;
}
const GENERIC=new Set(["fee","pay","amount","cost","charge","price","tuition","year","annual","per","student","college","document","circular","notice","rs","inr","total","last","date"]);
function signature(text,qTokens){
  const words=new Set(String(text||"").toLowerCase().replace(/[^a-z0-9\s]/g," ").split(/\s+/).filter(Boolean));
  return (qTokens||[]).filter(t=>words.has(t)&&!GENERIC.has(t));
}
/* Conflict = same specific subject (e.g. CSE) with different amounts in
   different documents. CSE vs ECE amounts are not a conflict. */
function detectConflicts(ranked,qTokens){
  const entries=[];
  (ranked||[]).forEach(c=>{
    String(c.text||"").replace(/\b(Rs|Mr|Mrs|Ms|Dr|No)\./g,"$1␣").split(/\n|(?<=[.!?])\s+/).map(l=>l.replace(/␣/g,".")).forEach(line=>{
      amountsIn(line).forEach(a=>{
        const sig=signature(line,qTokens);
        if(sig.length)entries.push({doc:c.doc||"Document",page:c.page||null,date:c.docDate||null,amount:a.value,raw:a.raw,line:line.trim(),sig});
      });
    });
  });
  const conflicts=[];
  for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
    const a=entries[i],b=entries[j];
    if(a.doc===b.doc||a.amount===b.amount)continue;
    const shared=a.sig.filter(s=>b.sig.includes(s));
    if(shared.length&&!conflicts.some(c=>c.shared.join()===shared.join()&&c.values.includes(a.amount)&&c.values.includes(b.amount))){
      const pair=[a,b].sort((x,y)=>String(y.date||"").localeCompare(String(x.date||"")));
      conflicts.push({shared,values:[a.amount,b.amount],entries:pair,latest:pair[0].date&&pair[0].date!==pair[1].date?pair[0]:null});
    }
  }
  return conflicts;
}
function freshnessBoost(docDate,allDates){
  const dates=(allDates||[]).filter(Boolean).sort();
  if(!docDate||dates.length<2)return 0;
  if(docDate===dates[dates.length-1])return 0.35;
  if(docDate===dates[0])return -0.1;
  return 0.1;
}
function isTableLine(text){return /\|/.test(String(text||""))&&amountsIn(text).length>0;}
async function renderPreview(page){
  try{
    if(typeof document==="undefined")return null;
    const viewport=page.getViewport({scale:1});
    const scale=Math.min(1.4,440/Math.max(1,viewport.width));
    const vp=page.getViewport({scale});
    const canvas=document.createElement("canvas");canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
    await page.render({canvasContext:canvas.getContext("2d"),viewport:vp}).promise;
    return canvas.toDataURL("image/jpeg",0.72);
  }catch(e){return null;}
}
async function extractPdf(file,pdfjsLib){
  const buf=await file.arrayBuffer();
  const pdf=await pdfjsLib.getDocument({data:buf}).promise;
  const pages=[],parts=[];
  for(let p=1;p<=pdf.numPages;p++){
    const page=await pdf.getPage(p);
    const tc=await page.getTextContent();
    const text=groupPdfItems(tc.items);
    let images=0;
    try{
      const ops=await page.getOperatorList();
      const OPS=pdfjsLib.OPS||{};
      const imageOps=new Set([OPS.paintImageXObject,OPS.paintInlineImageXObject,OPS.paintImageMaskXObject].filter(v=>v!==undefined));
      images=ops.fnArray.filter(fn=>imageOps.has(fn)).length;
    }catch(e){}
    const preview=p<=12?await renderPreview(page):null;
    pages.push({page:p,chars:text.replace(/\s/g,"").length,images,preview});
    parts.push("\n[Page "+p+"]\n"+text+"\n");
  }
  const text=parts.join("");
  const assessment=assessPages(pages);
  return {text,meta:{kind:"pdf",name:file.name,pages:pdf.numPages,quality:assessment.quality,warning:assessment.warning,scannedLikely:assessment.scannedLikely,lowTextPages:assessment.lowTextPages,previews:Object.fromEntries(pages.filter(p=>p.preview).map(p=>[p.page,p.preview])),docDate:documentDate(text,file.name)}};
}
const api={groupPdfItems,assessPages,documentDate,parseDateText,amountsIn,detectConflicts,freshnessBoost,isTableLine,extractPdf};
root.CampusSafeguards=api;
if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
