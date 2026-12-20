/* Pending shared-document handoff (externalised for CSP). */
(function(){try{var t=localStorage.getItem("campusrag_pending_doc");if(t){var d=document.getElementById("doc");if(d){localStorage.removeItem("campusrag_pending_doc");d.value=t;d.dispatchEvent(new Event("input",{bubbles:true}));if(typeof analyzeDocument==="function")analyzeDocument();}}}catch(e){}})();
window.__leadFormTs = Date.now();
