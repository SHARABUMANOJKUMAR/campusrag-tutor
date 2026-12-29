// CampusRAG feedback safeguards — node tests/safeguards-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(readFileSync(new URL("../campusrag-safeguards.js", import.meta.url), "utf8"), sandbox);
const S = sandbox.CampusSafeguards;
let pass = 0, fail = 0;
const t = (name, cond) => { console.log((cond ? "PASS " : "FAIL ") + name); cond ? pass++ : fail++; };

// Table rows: pdf.js items arrive column-ish; rows must rebuild by y, columns by x gap
const items = [
  { str: "Rs. 85,000", transform: [1,0,0,11,300,700], width: 60, height: 11 },
  { str: "CSE", transform: [1,0,0,11,40,700], width: 30, height: 11 },
  { str: "Tuition fee", transform: [1,0,0,11,120,700], width: 70, height: 11 },
  { str: "ECE", transform: [1,0,0,11,40,680], width: 30, height: 11 },
  { str: "Rs. 78,000", transform: [1,0,0,11,300,680], width: 60, height: 11 },
  { str: "Tuition fee", transform: [1,0,0,11,120,680], width: 70, height: 11 },
];
const grouped = S.groupPdfItems(items);
t("fee table row keeps branch with its own amount", grouped.includes("CSE | Tuition fee | Rs. 85,000"));
t("second row not shifted", grouped.includes("ECE | Tuition fee | Rs. 78,000"));
t("table line detected", S.isTableLine("CSE | Tuition fee | Rs. 85,000"));

// Scanned / low-text assessment
t("image-only PDF unreadable", S.assessPages([{chars:0,images:1},{chars:3,images:1}]).quality === "unreadable");
t("partly scanned PDF low quality + warning", (()=>{const a=S.assessPages([{chars:40,images:1},{chars:60,images:1}]);return a.quality==="low"&&/scanned/i.test(a.warning);})());
t("healthy text PDF high quality", S.assessPages([{chars:2400,images:0},{chars:1800,images:1}]).quality === "high");

// Freshness: issue date, not deadline
t("issue date parsed", S.documentDate("Circular\nIssued on: 12 June 2027\nPay fee before 15 August 2027", "fee.pdf") === "2027-06-12");
t("deadline alone is not freshness", S.documentDate("Pay the tuition fee on or before 15 August 2027.", "fee.pdf") === null);
t("newest doc boosted, oldest penalised", S.freshnessBoost("2027-06-12",["2026-06-10","2027-06-12"]) > 0 && S.freshnessBoost("2026-06-10",["2026-06-10","2027-06-12"]) < 0);

// Conflicts: same branch different amount across docs; different branches fine
const ranked = [
  { doc:"Fee Circular 2026", docDate:"2026-06-10", page:1, text:"CSE tuition fee is Rs. 80,000 per year." },
  { doc:"Fee Circular 2027", docDate:"2027-06-12", page:1, text:"CSE tuition fee is Rs. 85,000 per year.\nECE tuition fee is Rs. 78,000 per year." },
];
const conflicts = S.detectConflicts(ranked, ["cse","tuition","fee"]);
t("CSE conflict detected", conflicts.length === 1);
t("latest dated value wins", conflicts[0] && conflicts[0].latest && conflicts[0].latest.amount === 85000);
t("ECE vs CSE is not a conflict", S.detectConflicts(ranked, ["ece","tuition","fee"]).length === 0);
t("undated conflict has no fake winner", (()=>{const c=S.detectConflicts(ranked.map(r=>({...r,docDate:null})),["cse","fee"]);return c.length===1&&c[0].latest===null;})());

console.log(`\n${pass}/${pass+fail} safeguards tests passed`);
process.exit(fail ? 1 : 0);
