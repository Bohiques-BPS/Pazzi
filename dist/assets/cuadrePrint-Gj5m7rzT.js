const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/ReceiptModal-B4NkLeT_.js","assets/index-Cx2R6YD9.js","assets/index-BOBuaCqn.css","assets/logoScale-C_cDLbks.js","assets/shortRef-CiKciNvu.js","assets/webusbPrinter-U0rwdgix.js","assets/cashDrawer-i3Jbxj4r.js","assets/units-C2TI3Uca.js"])))=>i.map(i=>d[i]);
import{_ as E,az as F}from"./index-Cx2R6YD9.js";import{a as S,p as T,b as j,i as A,c as I,d as L,e as R}from"./webusbPrinter-U0rwdgix.js";const n=e=>`$${F(Number(e)||0)}`,_=e=>`${e>=0?"+":"-"}${n(Math.abs(e))}`,d=e=>Math.round((Number(e)||0)*100)/100,$=e=>String(e??"").replace(/[&<>"]/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[a]),D=e=>new Date(e).toLocaleString();function N(e,a=48){const{INIT:c,ALIGN_C:u,ALIGN_L:v,BOLD_ON:l,BOLD_OFF:p,TALL_ON:g,DBL_OFF:s,CUT:m,two:i,center:C,rule:f,leftLine:h}=R,o=a||48,y=e.rows.filter(r=>r.counted!=null),w=d(y.reduce((r,b)=>r+b.expected,0)),x=d(y.reduce((r,b)=>r+(b.counted||0),0));let t=c+u;e.businessName&&(t+=l+g+C(e.businessName,o)+s+p),t+=l+C("CUADRE DE CAJA",o)+p,e.closed&&(t+=C("(turno cerrado)",o)),t+=v+f(o),e.cajaName&&(t+=i("Caja",e.cajaName,o)),t+=i("Fecha",D(e.date),o),e.cashier&&(t+=i("Cajero",e.cashier,o)),e.sessionId&&(t+=i("Turno #",e.sessionId.slice(0,8),o)),t+=f(o);for(const r of e.rows){if(t+=l+h(r.label)+p,t+=i("  Sistema",n(r.expected),o),r.counted==null){t+=h("  (informativo, no se cuenta)");continue}t+=i("  Contado",n(r.counted),o),t+=i("  Diferencia",_(d(r.counted-r.expected)),o)}if(t+=f(o),t+=i("Total sistema",n(w),o),t+=i("Total contado",n(x),o),t+=l+i("Diferencia",_(d(x-w)),o)+p,t+=f(o),t+=l+h("Efectivo en gaveta")+p,t+=i("  Fondo inicial",n(e.cash.openingFloat),o),t+=i("  + Ventas efectivo",n(e.cash.cashSales),o),t+=i("  + Entradas",n(e.cash.cashIn),o),t+=i("  - Payouts",n(e.cash.payouts),o),t+=i("  - Devoluciones",n(e.cash.cashRefunds),o),t+=l+i("  = Esperado",n(e.cash.expectedCash),o)+p,t+=l+i("  A retirar (sin fondo)",n(Math.round((e.cash.expectedCash-e.cash.openingFloat)*100)/100),o)+p,e.denominations&&e.denominations.some(r=>r.qty>0)){t+=f(o)+l+h("Conteo por denominacion")+p;for(const r of e.denominations)r.qty>0&&(t+=i(`  ${r.label} x ${r.qty}`,n(r.subtotal),o))}if(t+=f(o),t+=i("Ventas del turno",n(e.totalSales),o),t+=i("Transacciones",String(e.salesCount),o),t+=i("Devoluciones",String(e.returnsCount),o),e.notes&&e.notes.trim()){t+=f(o)+h("Notas:");for(const r of e.notes.split(`
`))t+=h(r)}return t+=`

`+h("Firma: "+"_".repeat(Math.max(10,o-8))),t+=m,t}function P(e){const a=(s,m,i=!1)=>`<div style="display:flex;justify-content:space-between;${i?"font-weight:700;":""}"><span>${$(s)}</span><span>${$(m)}</span></div>`,c='<div style="border-top:1px dashed #999;margin:6px 0;"></div>',u=e.rows.filter(s=>s.counted!=null),v=d(u.reduce((s,m)=>s+m.expected,0)),l=d(u.reduce((s,m)=>s+(m.counted||0),0)),p=e.rows.map(s=>`
        <div style="font-weight:700;margin-top:4px;">${$(s.label)}</div>
        ${a("  Sistema",n(s.expected))}
        ${s.counted==null?'<div style="color:#666;">(informativo, no se cuenta)</div>':`${a("  Contado",n(s.counted))}${a("  Diferencia",_(d(s.counted-s.expected)))}`}`).join(""),g=e.denominations&&e.denominations.some(s=>s.qty>0)?`${c}<div style="font-weight:700;">Conteo por denominación</div>${e.denominations.filter(s=>s.qty>0).map(s=>a(`${s.label} × ${s.qty}`,n(s.subtotal))).join("")}`:"";return`
        <div style="width:72mm;margin:0 auto;padding:4mm;font-family:'Courier New',monospace;font-size:11px;color:#111;box-sizing:border-box;">
            <div style="text-align:center;">
                ${e.businessName?`<div style="font-size:14px;font-weight:700;">${$(e.businessName)}</div>`:""}
                <div style="font-weight:700;">CUADRE DE CAJA</div>
                ${e.closed?"<div>(turno cerrado)</div>":""}
            </div>
            ${c}
            ${e.cajaName?a("Caja",e.cajaName):""}
            ${a("Fecha",D(e.date))}
            ${e.cashier?a("Cajero",e.cashier):""}
            ${e.sessionId?a("Turno #",e.sessionId.slice(0,8)):""}
            ${c}${p}${c}
            ${a("Total sistema",n(v))}
            ${a("Total contado",n(l))}
            ${a("Diferencia",_(d(l-v)),!0)}
            ${c}
            <div style="font-weight:700;">Efectivo en gaveta</div>
            ${a("Fondo inicial",n(e.cash.openingFloat))}
            ${a("+ Ventas efectivo",n(e.cash.cashSales))}
            ${a("+ Entradas",n(e.cash.cashIn))}
            ${a("- Payouts",n(e.cash.payouts))}
            ${a("- Devoluciones",n(e.cash.cashRefunds))}
            ${a("= Esperado",n(e.cash.expectedCash),!0)}
            ${a("A retirar (sin fondo)",n(Math.round((e.cash.expectedCash-e.cash.openingFloat)*100)/100),!0)}
            ${g}
            ${c}
            ${a("Ventas del turno",n(e.totalSales))}
            ${a("Transacciones",String(e.salesCount))}
            ${a("Devoluciones",String(e.returnsCount))}
            ${e.notes&&e.notes.trim()?`${c}<div>Notas:</div><div style="white-space:pre-wrap;">${$(e.notes)}</div>`:""}
            <div style="margin-top:24px;">Firma: ____________________</div>
        </div>`}async function O(e){if(S())try{await T(N(e,j().width||48));return}catch(c){console.error("Cuadre por WebUSB falló, uso el navegador:",c)}else if(A())try{await I(N(e,L().width||48));return}catch(c){console.error("Cuadre por QZ falló, uso el navegador:",c)}const{printReceipt:a}=await E(async()=>{const{printReceipt:c}=await import("./ReceiptModal-B4NkLeT_.js").then(u=>u.d);return{printReceipt:c}},__vite__mapDeps([0,1,2,3,4,5,6,7]));await a(P(e),"80mm")}async function V(e,a){const c=new Promise(u=>{setTimeout(u,8e3)});try{await Promise.race([O({...e,closed:!0}),c])}catch(u){console.error("No se pudo imprimir el cuadre al cerrar:",u),a("El turno se cerró, pero no se pudo imprimir el cuadre. Puedes reimprimirlo desde el historial de la caja.")}}export{V as a,O as p};
