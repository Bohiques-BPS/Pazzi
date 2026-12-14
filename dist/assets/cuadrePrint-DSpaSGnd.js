const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/ReceiptModal-MvEMSh-z.js","assets/index-CqrPSOwD.js","assets/index-BOBuaCqn.css","assets/shortRef-CiKciNvu.js","assets/logoScale-C_cDLbks.js","assets/webusbPrinter-qQLducDh.js","assets/cashDrawer-z7UEp_tw.js","assets/units-BCKV1htB.js","assets/invoiceTemplates-uv87a77j.js"])))=>i.map(i=>d[i]);
import{_ as F,az as A}from"./index-CqrPSOwD.js";import{a as j,p as R,b as T,i as I,c as L,d as O,e as P}from"./webusbPrinter-qQLducDh.js";const n=e=>`$${A(Number(e)||0)}`;function E(e,a,r){const u=r!=null&&Number.isFinite(Number(r))?Number(r):Number(a)||0,f=Math.round((u-(Number(e)||0))*100)/100;return{toWithdraw:Math.max(0,f),floatShort:Math.max(0,-f),basedOnCount:r!=null}}const C=e=>`${e>=0?"+":"-"}${n(Math.abs(e))}`,p=e=>Math.round((Number(e)||0)*100)/100,$=e=>String(e??"").replace(/[&<>"]/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[a]),S=e=>new Date(e).toLocaleString();function D(e,a=48){const{INIT:r,ALIGN_C:u,ALIGN_L:f,BOLD_ON:d,BOLD_OFF:l,TALL_ON:g,DBL_OFF:w,CUT:i,two:s,center:v,rule:m,leftLine:h}=P,o=a||48,_=e.rows.filter(c=>c.counted!=null),x=p(_.reduce((c,y)=>c+y.expected,0)),N=p(_.reduce((c,y)=>c+(y.counted||0),0));let t=r+u;e.businessName&&(t+=d+g+v(e.businessName,o)+w+l),t+=d+v("CUADRE DE CAJA",o)+l,e.closed&&(t+=v("(turno cerrado)",o)),t+=f+m(o),e.cajaName&&(t+=s("Caja",e.cajaName,o)),t+=s("Fecha",S(e.date),o),e.cashier&&(t+=s("Cajero",e.cashier,o)),e.sessionId&&(t+=s("Turno #",e.sessionId.slice(0,8),o)),t+=m(o);for(const c of e.rows){if(t+=d+h(c.label)+l,t+=s("  Sistema",n(c.expected),o),c.counted==null){t+=h("  (informativo, no se cuenta)");continue}t+=s("  Contado",n(c.counted),o),t+=s("  Diferencia",C(p(c.counted-c.expected)),o)}t+=m(o),t+=s("Total sistema",n(x),o),t+=s("Total contado",n(N),o),t+=d+s("Diferencia",C(p(N-x)),o)+l,t+=m(o),t+=d+h("Efectivo en gaveta")+l,t+=s("  Fondo inicial",n(e.cash.openingFloat),o),t+=s("  + Ventas efectivo",n(e.cash.cashSales),o),t+=s("  + Entradas",n(e.cash.cashIn),o),t+=s("  - Payouts",n(e.cash.payouts),o),t+=s("  - Devoluciones",n(e.cash.cashRefunds),o),t+=d+s("  = Esperado",n(e.cash.expectedCash),o)+l;const b=E(e.cash.openingFloat,e.cash.expectedCash,e.cash.countedCash);if(b.basedOnCount&&(t+=s("  Contado en gaveta",n(e.cash.countedCash),o)),t+=d+s("  A retirar (sin fondo)",n(b.toWithdraw),o)+l,b.floatShort>0&&(t+=d+s("  DESCUADRE: falta del fondo","-"+n(b.floatShort),o)+l),e.denominations&&e.denominations.some(c=>c.qty>0)){t+=m(o)+d+h("Conteo por denominacion")+l;for(const c of e.denominations)c.qty>0&&(t+=s(`  ${c.label} x ${c.qty}`,n(c.subtotal),o))}if(t+=m(o),t+=s("Ventas del turno",n(e.totalSales),o),t+=s("Transacciones",String(e.salesCount),o),t+=s("Devoluciones",String(e.returnsCount),o),e.notes&&e.notes.trim()){t+=m(o)+h("Notas:");for(const c of e.notes.split(`
`))t+=h(c)}return t+=`

`+h("Firma: "+"_".repeat(Math.max(10,o-8))),t+=i,t}function U(e){const a=(i,s,v=!1)=>`<div style="display:flex;justify-content:space-between;${v?"font-weight:700;":""}"><span>${$(i)}</span><span>${$(s)}</span></div>`,r='<div style="border-top:1px dashed #999;margin:6px 0;"></div>',u=e.rows.filter(i=>i.counted!=null),f=p(u.reduce((i,s)=>i+s.expected,0)),d=p(u.reduce((i,s)=>i+(s.counted||0),0)),l=E(e.cash.openingFloat,e.cash.expectedCash,e.cash.countedCash),g=e.rows.map(i=>`
        <div style="font-weight:700;margin-top:4px;">${$(i.label)}</div>
        ${a("  Sistema",n(i.expected))}
        ${i.counted==null?'<div style="color:#666;">(informativo, no se cuenta)</div>':`${a("  Contado",n(i.counted))}${a("  Diferencia",C(p(i.counted-i.expected)))}`}`).join(""),w=e.denominations&&e.denominations.some(i=>i.qty>0)?`${r}<div style="font-weight:700;">Conteo por denominación</div>${e.denominations.filter(i=>i.qty>0).map(i=>a(`${i.label} × ${i.qty}`,n(i.subtotal))).join("")}`:"";return`
        <div style="width:72mm;margin:0 auto;padding:4mm;font-family:'Courier New',monospace;font-size:11px;color:#111;box-sizing:border-box;">
            <div style="text-align:center;">
                ${e.businessName?`<div style="font-size:14px;font-weight:700;">${$(e.businessName)}</div>`:""}
                <div style="font-weight:700;">CUADRE DE CAJA</div>
                ${e.closed?"<div>(turno cerrado)</div>":""}
            </div>
            ${r}
            ${e.cajaName?a("Caja",e.cajaName):""}
            ${a("Fecha",S(e.date))}
            ${e.cashier?a("Cajero",e.cashier):""}
            ${e.sessionId?a("Turno #",e.sessionId.slice(0,8)):""}
            ${r}${g}${r}
            ${a("Total sistema",n(f))}
            ${a("Total contado",n(d))}
            ${a("Diferencia",C(p(d-f)),!0)}
            ${r}
            <div style="font-weight:700;">Efectivo en gaveta</div>
            ${a("Fondo inicial",n(e.cash.openingFloat))}
            ${a("+ Ventas efectivo",n(e.cash.cashSales))}
            ${a("+ Entradas",n(e.cash.cashIn))}
            ${a("- Payouts",n(e.cash.payouts))}
            ${a("- Devoluciones",n(e.cash.cashRefunds))}
            ${a("= Esperado",n(e.cash.expectedCash),!0)}
            ${l.basedOnCount?a("Contado en gaveta",n(e.cash.countedCash)):""}
            ${a("A retirar (sin fondo)",n(l.toWithdraw),!0)}
            ${l.floatShort>0?`<div style="display:flex;justify-content:space-between;font-weight:700;border:1px solid #111;padding:2px 4px;margin-top:2px;"><span>DESCUADRE: falta del fondo</span><span>-${$(n(l.floatShort))}</span></div>`:""}
            ${w}
            ${r}
            ${a("Ventas del turno",n(e.totalSales))}
            ${a("Transacciones",String(e.salesCount))}
            ${a("Devoluciones",String(e.returnsCount))}
            ${e.notes&&e.notes.trim()?`${r}<div>Notas:</div><div style="white-space:pre-wrap;">${$(e.notes)}</div>`:""}
            <div style="margin-top:24px;">Firma: ____________________</div>
        </div>`}async function W(e){if(j())try{await R(D(e,T().width||48));return}catch(r){console.error("Cuadre por WebUSB falló, uso el navegador:",r)}else if(I())try{await L(D(e,O().width||48));return}catch(r){console.error("Cuadre por QZ falló, uso el navegador:",r)}const{printReceipt:a}=await F(async()=>{const{printReceipt:r}=await import("./ReceiptModal-MvEMSh-z.js").then(u=>u.d);return{printReceipt:r}},__vite__mapDeps([0,1,2,3,4,5,6,7,8]));await a(U(e),"80mm")}async function M(e,a){const r=new Promise(u=>{setTimeout(u,8e3)});try{await Promise.race([W({...e,closed:!0}),r])}catch(u){console.error("No se pudo imprimir el cuadre al cerrar:",u),a("El turno se cerró, pero no se pudo imprimir el cuadre. Puedes reimprimirlo desde el historial de la caja.")}}export{M as a,E as c,W as p};
