const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/JsBarcode-XYKXkY0Q.js","assets/index-Cx2R6YD9.js","assets/index-BOBuaCqn.css","assets/jspdf.es.min-DOQ2jD78.js"])))=>i.map(i=>d[i]);
import{_ as B,e as tt,r as z,j as T,aa as et,aJ as ot,B as it,c as nt,bp as O,az as rt}from"./index-Cx2R6YD9.js";import{l as at,d as st,a as dt}from"./logoScale-C_cDLbks.js";import{s as K}from"./shortRef-CiKciNvu.js";import{g as V,r as F,a as lt,f as ct,i as ut,h as pt,j as Q}from"./webusbPrinter-U0rwdgix.js";import{f as A}from"./units-C2TI3Uca.js";async function mt(t){if(!t)return"";try{const e=await B(()=>import("./JsBarcode-XYKXkY0Q.js").then(c=>c.J),__vite__mapDeps([0,1,2])),r=e.default||e,a=document.createElementNS("http://www.w3.org/2000/svg","svg");a.setAttribute("style","position:fixed;left:-9999px;top:-9999px;"),document.body.appendChild(a);try{r(a,t,{format:"CODE128",width:2,height:50,displayValue:!1,margin:0});const c=parseFloat(a.getAttribute("width")||"0"),o=parseFloat(a.getAttribute("height")||"0");return c>0&&o>0&&a.setAttribute("viewBox",`0 0 ${c} ${o}`),a.setAttribute("preserveAspectRatio","none"),a.setAttribute("style","width:70%;height:50px;"),a.removeAttribute("width"),a.removeAttribute("height"),new XMLSerializer().serializeToString(a)}finally{document.body.removeChild(a)}}catch{return""}}const i=t=>String(t??"").replace(/[&<>"]/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[e]||e),d=t=>`$${rt(Number(t)||0)}`;function xt(t,e){const r=e.invoiceDesign||{},a=(v,C)=>r.labels&&r.labels[v]||C,c=r.headerColor||"#4CAF50",o=r.accentColor||"#7E57C2",p=t.docLabel||r.title||"FACTURA",s=r.footerText!=null?r.footerText:"¡Gracias por su preferencia!",n=r.showLogo!==!1,y=r.showBusiness!==!1,h=r.showClient!==!1,N=r.showPaymentMethod!==!1,R=r.showNotes!==!1,_=!!r.showLineDescription,u=r.template||"modern",m=[y&&e.showAddress&&e.address?i(e.address):"",y&&e.showPhone&&e.phone?i(e.phone):"",y&&e.showEmail&&e.email?i(e.email):"",y&&e.showRnc&&e.rnc?`RNC/Reg: ${i(e.rnc)}`:""].filter(Boolean).join("<br/>"),x=dt(r),$=n&&e.logoUrl?`<img src="${i(e.logoUrl)}" style="max-width:${Math.round(150*x)}px;max-height:${Math.round(70*x)}px;object-fit:contain;"/>`:"",l=u==="banner"?`<div style="background:${c};color:#fff;margin:-16mm -14mm 14px;padding:14mm 14mm 10px;display:flex;justify-content:space-between;align-items:flex-start;">
                <div>${$?`<img src="${i(e.logoUrl)}" style="max-width:${Math.round(140*x)}px;max-height:${Math.round(60*x)}px;object-fit:contain;"/>`:""}</div>
                <div style="text-align:right;">
                    ${e.businessName?`<div style="font-size:17px;font-weight:800;">${i(e.businessName)}</div>`:""}
                    <div style="font-size:12px;line-height:1.5;opacity:.92;">${m}</div>
                </div>
           </div>
           <div style="font-size:26px;font-weight:800;color:${o};margin:0 0 12px;">${i(p)}</div>`:u==="classic"?`<div style="text-align:center;margin-bottom:6px;">
                ${$}
                ${e.businessName?`<div style="font-size:17px;font-weight:700;margin-top:4px;">${i(e.businessName)}</div>`:""}
                <div style="color:#555;font-size:12px;line-height:1.5;">${m}</div>
           </div>
           <div style="text-align:center;font-size:22px;font-weight:800;letter-spacing:1px;border-bottom:2px solid #111;padding-bottom:6px;margin:8px 0 12px;">${i(p).toUpperCase()}</div>`:`<div style="display:flex;justify-content:space-between;align-items:flex-start;">
                <div>${$}</div>
                <div style="text-align:right;">
                    ${e.businessName?`<div style="font-size:16px;font-weight:700;">${i(e.businessName)}</div>`:""}
                    <div style="color:#555;font-size:12px;line-height:1.5;">${m}</div>
                </div>
           </div>
           <div style="font-size:28px;font-weight:800;color:${o};margin:18px 0 12px;">${i(p)}</div>`,S=u==="classic"?"background:#e5e7eb;color:#111;":`background:${c};color:#fff;`,D=t.items.map(v=>`
        <tr>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;">
                <div style="font-weight:600;">${i(v.name)}</div>
                ${_&&Q(v.description)?`<div style="color:#666;font-size:11px;margin-top:2px;">${i(Q(v.description))}</div>`:""}
                ${R&&v.note?`<div style="color:#666;font-size:11px;margin-top:2px;">${i(v.note)}</div>`:""}
            </td>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:center;">${A(v.quantity,v.unit)}</td>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:right;">${d(v.unitPrice)}</td>
            <td style="padding:8px 6px;border-bottom:1px solid #eee;text-align:right;font-weight:600;">${d(v.quantity*v.unitPrice)}</td>
        </tr>`).join(""),f=O(t.tax||0,t,void 0,a("tax","IVU")).map(v=>`<tr><td style="text-align:right;padding:2px 8px;color:#555;">${i(v.label)}:</td><td style="text-align:right;padding:2px 0;width:110px;">${d(v.amount)}</td></tr>`).join(""),I=t.changeDue&&t.changeDue>0?`<tr><td style="text-align:right;padding:2px 8px;color:#555;">${i(a("change","Cambio"))}:</td><td style="text-align:right;padding:2px 0;">${d(t.changeDue)}</td></tr>`:"";return`
    <div style="width:210mm;min-height:auto;margin:0 auto;padding:16mm 14mm;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:#222;box-sizing:border-box;font-size:13px;">
        ${l}
        <!-- Cliente + meta -->
        <div style="display:flex;justify-content:space-between;gap:20px;margin-bottom:14px;">
            <div style="max-width:50%;">
                ${h&&t.clientName?`<div style="font-weight:700;margin-bottom:2px;">${i(a("clientHeading","Datos del Cliente"))}</div><div>${i(t.clientName)}</div>`:""}
            </div>
            <div style="text-align:right;font-size:13px;">
                <div><strong>${i(a("number","Número"))}:</strong> ${t.saleNumber?"#"+i(String(t.saleNumber)):"—"}</div>
                <div><strong>${i(a("date","Fecha"))}:</strong> ${i(new Date(t.date).toLocaleDateString())}</div>
                ${N&&t.payments&&t.payments.length?`<div><strong>${i(a("paymentMethod","Método de pago"))}:</strong> ${i(t.payments.map(v=>v.method).join(", "))}</div>`:""}
            </div>
        </div>
        <!-- Tabla -->
        <table style="width:100%;border-collapse:collapse;margin-top:4px;">
            <thead>
                <tr style="${S}">
                    <th style="padding:9px 6px;text-align:left;">${i(a("colProduct","Producto"))}</th>
                    <th style="padding:9px 6px;text-align:center;width:60px;">${i(a("colQty","Cant"))}</th>
                    <th style="padding:9px 6px;text-align:right;width:110px;">${i(a("colPrice","Precio Unit."))}</th>
                    <th style="padding:9px 6px;text-align:right;width:110px;">${i(a("colTotal","Total"))}</th>
                </tr>
            </thead>
            <tbody>${D}</tbody>
        </table>
        <!-- Totales -->
        <table style="margin-left:auto;margin-top:14px;border-collapse:collapse;">
            <tr><td style="text-align:right;padding:2px 8px;color:#555;">${i(a("subtotal","Subtotal"))}:</td><td style="text-align:right;padding:2px 0;width:110px;">${d(t.subtotal)}</td></tr>
            ${t.discount>0?`<tr><td style="text-align:right;padding:2px 8px;color:#555;">${i(a("discount","Descuento"))}:</td><td style="text-align:right;padding:2px 0;">-${d(t.discount)}</td></tr>`:""}
            ${f}
            <tr><td style="text-align:right;padding:6px 8px;font-size:18px;font-weight:800;color:${o};">${i(a("total","Total"))}:</td><td style="text-align:right;padding:6px 0;font-size:18px;font-weight:800;color:${o};">${d(t.total)}</td></tr>
            ${I}
        </table>
        ${s?`<div style="text-align:center;color:#999;font-size:11px;margin-top:34px;">${i(s)}</div>`:""}
    </div>`}function W(t,e,r){var m,x,$;const a=e.paperSize==="80mm";if(!a)return xt(t,e);const c=a?"72mm":"210mm",o=a?"4mm":"14mm",p=a?"11px":"13px";if((e.design??"modern")==="classic"){const l=`${e.receiptPrefix||""}${t.saleNumber}`,S=new Date(t.date),D='<div style="border-top:1px solid #000;margin:4px 0;"></div>',f=(b,L,P=!1)=>`<div style="display:flex;justify-content:space-between;${P?"font-weight:700;":""}"><span>${i(b)}</span><span>${i(L)}</span></div>`,I=t.items.reduce((b,L)=>b+L.quantity,0),v=(t.tax||0)>0?t.taxState||t.taxMunicipal||t.taxReduced?`${t.taxState?f("+ Estatal",d(t.taxState)):""}${t.taxReduced?f("+ Reducido",d(t.taxReduced)):""}${t.taxMunicipal?f("+ Municipal",d(t.taxMunicipal)):""}`:e.showTaxBreakdown?f("+ IVU",d(t.tax)):"":"",C=t.isReprint&&e.reprintLabel?`<div style="text-align:center;font-weight:700;">${i(e.reprintLabel)}</div>`:"",w=[e.returnPolicyText,e.thankYouText,e.paymentTermsText].filter(Boolean).map(b=>`<div style="text-align:center;margin-top:6px;">${i(b)}</div>`).join(""),j=e.showBarcode?`<div style="text-align:center;margin-top:10px;">${r?`<div style="height:50px;">${r}</div>`:""}<div style="letter-spacing:2px;">${i(l)}</div></div>`:"";return`
            <div style="width:${c};margin:0 auto;padding:${o};font-family:'Courier New',monospace;font-size:${p};color:#000;box-sizing:border-box;">
                <div style="text-align:center;">
                    ${e.showLogo&&e.logoUrl?`<img src="${i(e.logoUrl)}" style="max-width:${a?"120px":"160px"};max-height:70px;object-fit:contain;margin:0 auto 4px;display:block;"/>`:""}
                    ${e.businessName?`<div style="font-weight:700;font-size:${a?"15px":"20px"};letter-spacing:1px;">${i(e.businessName)}</div>`:""}
                    ${e.showAddress&&e.address?`<div>${i(e.address)}</div>`:""}
                    ${e.showPhone&&e.phone?`<div>Tel: ${i(e.phone)}</div>`:""}
                    ${e.showRnc&&e.rnc?`<div>${i(e.rnc)}</div>`:""}
                </div>
                <div style="display:flex;justify-content:space-between;margin-top:6px;"><span>${i(S.toLocaleDateString())}</span><span>${i(S.toLocaleTimeString())}</span></div>
                ${t.returnInfo?`<div style="text-align:center;font-weight:700;margin:4px 0;font-size:${a?"14px":"16px"};">Devolución - Void</div><div style="text-align:center;">Recibo : ${i(l)}</div>${t.cashierName?`<div>CAJERO: ${i(t.cashierName)}</div>`:""}`:`<div style="text-align:center;font-weight:700;margin:4px 0;font-size:${a?"13px":"15px"};">Recibo : ${i(l)}</div>
                ${t.docLabel?`<div style="text-align:center;font-weight:700;">${i(t.docLabel)}</div>`:""}`}
                ${C}
                ${D}
                ${t.items.map(b=>`
                    <div>${i(b.name)}</div>
                    <div style="display:flex;justify-content:space-between;"><span style="padding-left:10px;">${A(b.quantity,b.unit)}@ ${d(b.unitPrice)}</span><span>${d(b.quantity*b.unitPrice)}</span></div>
                    ${F(b,e)?`<div style="padding-left:10px;font-size:0.9em;">${i(F(b,e))}</div>`:""}
                    ${b.note?`<div style="font-style:italic;padding-left:10px;">* ${i(b.note)}</div>`:""}
                `).join("")}
                ${D}
                ${t.returnInfo?`${t.returnInfo.originalNumber?f("Factura",`${e.receiptPrefix||""}${t.returnInfo.originalNumber}`):""}${t.returnInfo.originalDate?f("Fecha",new Date(t.returnInfo.originalDate).toLocaleDateString()):""}${t.returnInfo.reason?`<div>Motivo: ${i(t.returnInfo.reason)}</div>`:""}${D}`:""}
                ${f(`${I}  Artículos      SUBTOTAL`,d(t.subtotal),!0)}
                ${t.discount>0?f("Descuento",`-${d(t.discount)}`):""}
                ${v}
                <div style="font-size:${a?"14px":"16px"};margin-top:2px;">${f(t.returnInfo?"TOTAL DEVUELTO":"TOTAL",d(t.total),!0)}</div>
                ${t.payments.map(b=>f(t.returnInfo?`Reembolso ${b.method}`:b.method,d(b.amount))).join("")}
                ${t.changeDue&&t.changeDue>0?f("Cambio",d(t.changeDue),!0):""}
                ${D}
                ${t.returnInfo?'<div style="margin-top:14px;">Firma cliente: ____________________</div>':w}
                ${C}
                ${t.returnInfo?"":j}
            </div>`}const s=(l,S,D=!1)=>`<div style="display:flex;justify-content:space-between;${D?"font-weight:700;":""}"><span>${i(l)}</span><span>${i(S)}</span></div>`,n=`
        <div style="text-align:center;margin-bottom:8px;">
            ${e.showLogo&&e.logoUrl?`<img src="${i(e.logoUrl)}" style="max-width:${a?"120px":"160px"};max-height:80px;object-fit:contain;margin:0 auto 6px;display:block;"/>`:""}
            ${e.businessName?`<div style="font-size:${a?"14px":"18px"};font-weight:700;">${i(e.businessName)}</div>`:""}
            ${e.showRnc&&e.rnc?`<div>RNC/Reg: ${i(e.rnc)}</div>`:""}
            ${e.showAddress&&e.address?`<div>${i(e.address)}</div>`:""}
            ${e.showPhone&&e.phone?`<div>Tel: ${i(e.phone)}</div>`:""}
            ${e.showEmail&&e.email?`<div>${i(e.email)}</div>`:""}
        </div>`,y=`
        <div style="border-top:1px dashed #999;border-bottom:1px dashed #999;padding:6px 0;margin-bottom:6px;">
            ${s(t.returnInfo?"Devolución #":"Factura #",t.saleNumber)}
            ${s("Fecha",new Date(t.date).toLocaleString())}
            ${(m=t.returnInfo)!=null&&m.originalNumber?s("Factura devuelta",`${e.receiptPrefix||""}${t.returnInfo.originalNumber}`):""}
            ${(x=t.returnInfo)!=null&&x.originalDate?s("Fecha factura",new Date(t.returnInfo.originalDate).toLocaleDateString()):""}
            ${($=t.returnInfo)!=null&&$.reason?s("Motivo",t.returnInfo.reason):""}
            ${e.showClient&&t.clientName?s("Cliente",t.clientName):""}
            ${e.showCashier&&t.cashierName?s("Cajero",t.cashierName):""}
        </div>`,h=t.items.map(l=>`
        <tr>
            <td style="padding:2px 0;">${i(l.name)}<br/><span style="color:#666;">${A(l.quantity,l.unit)} x ${d(l.unitPrice)}</span>${F(l,e)?`<br/><span style="color:#666;font-size:0.9em;">${i(F(l,e))}</span>`:""}${l.note?`<br/><span style="color:#555;font-style:italic;">* ${i(l.note)}</span>`:""}</td>
            <td style="padding:2px 0;text-align:right;vertical-align:top;">${d(l.quantity*l.unitPrice)}</td>
        </tr>`).join(""),N=`
        <div style="border-top:1px dashed #999;padding-top:6px;margin-top:4px;">
            ${s("Subtotal",d(t.subtotal))}
            ${t.discount>0?s("Descuento",`-${d(t.discount)}`):""}
            ${(t.tax||0)>0?t.taxState||t.taxMunicipal||t.taxReduced?`${t.taxState?s("IVU Estatal",d(t.taxState)):""}${t.taxMunicipal?s("IVU Municipal",d(t.taxMunicipal)):""}${t.taxReduced?s("IVU Reducido",d(t.taxReduced)):""}`:e.showTaxBreakdown?s("IVU",d(t.tax)):"":""}
            <div style="font-size:${a?"14px":"16px"};margin-top:4px;">${s(t.returnInfo?"TOTAL DEVUELTO":"TOTAL",d(t.total),!0)}</div>
        </div>`,R=`
        <div style="border-top:1px dashed #999;padding-top:6px;margin-top:6px;">
            ${t.payments.map(l=>`
                ${s(t.returnInfo?`Reembolso ${l.method}`:l.method,d(l.amount))}
                ${l.reference?`<div style="color:#555;font-size:${a?"10px":"11px"};margin-left:8px;">Ref: ${i(K(l.reference))}</div>`:""}
            `).join("")}
            ${t.changeDue&&t.changeDue>0?s("Cambio",d(t.changeDue),!0):""}
        </div>`,_=e.showFooter&&e.footerNote?`<div style="text-align:center;margin-top:10px;white-space:pre-wrap;color:#333;">${i(e.footerNote)}</div>`:"",u=e.headerNote?`<div style="text-align:center;margin-bottom:6px;white-space:pre-wrap;">${i(e.headerNote)}</div>`:"";return`
        <div style="width:${c};margin:0 auto;padding:${o};font-family:'Courier New',monospace;font-size:${p};color:#111;box-sizing:border-box;">
            ${n}
            ${u}
            ${t.docLabel?`<div style="text-align:center;font-weight:700;margin-bottom:6px;">${i(t.docLabel)}</div>`:""}
            ${y}
            <table style="width:100%;border-collapse:collapse;">${h}</table>
            ${N}
            ${R}
            ${_}
        </div>`}const G=t=>{const e=/^#?([0-9a-f]{6})$/i.exec((t||"").trim());if(!e)return[76,175,80];const r=parseInt(e[1],16);return[r>>16&255,r>>8&255,r&255]};function J(t,e,r,a,c){if(!e)return c;t.setFontSize(7.5),t.setTextColor(90);const o=t.splitTextToSize(e,a-2*r-3).slice(0,3);for(const p of o)t.text(p,r+3,c),c+=3.2;return t.setTextColor(0),t.setFontSize(9),c+1}async function q(t,e,r){var N,R,_;const{jsPDF:a}=await B(async()=>{const{jsPDF:u}=await import("./jspdf.es.min-DOQ2jD78.js").then(m=>m.j);return{jsPDF:u}},__vite__mapDeps([3,1,2])),c=e.paperSize==="letter",o=new a({unit:"mm",format:c?"letter":[80,200]}),p=o.internal.pageSize.getWidth(),s=c?14:4;let n=10;if(c){const{default:u}=await B(async()=>{const{default:g}=await import("./jspdf.plugin.autotable-Cz_YoQo_.js");return{default:g}},[]),m=e.invoiceDesign||{},x=(g,k)=>m.labels&&m.labels[g]||k,$=G(m.headerColor||"#4CAF50"),l=G(m.accentColor||"#7E57C2"),S=m.showLogo!==!1,D=m.showBusiness!==!1,f=m.showClient!==!1,I=m.showPaymentMethod!==!1,v=m.showNotes!==!1,C=p-s;let w=16;if(S&&e.logoUrl){const g=await at(e.logoUrl);if(g)try{o.addImage(g,st(g),s,w,34,17)}catch{}}o.setFont("helvetica","bold").setFontSize(14).setTextColor(20),e.businessName&&o.text(e.businessName,C,w+4,{align:"right"}),o.setFont("helvetica","normal").setFontSize(9).setTextColor(90);let j=w+9;D&&[e.showAddress&&e.address,e.showPhone&&e.phone,e.showEmail&&e.email,e.showRnc&&e.rnc?`RNC/Reg: ${e.rnc}`:""].filter(Boolean).forEach(g=>{o.text(String(g),C,j,{align:"right"}),j+=4.5}),w=Math.max(w+20,j)+6,o.setFont("helvetica","bold").setFontSize(24).setTextColor(l[0],l[1],l[2]),o.text(m.title||"FACTURA",s,w),w+=8,o.setFontSize(10),o.setTextColor(40);const b=w;f&&t.clientName&&(o.setFont("helvetica","bold").text(x("clientHeading","Datos del Cliente"),s,w),o.setFont("helvetica","normal").text(t.clientName,s,w+5)),o.setFont("helvetica","normal").setFontSize(10).setTextColor(40),o.text(`${x("number","Número")}: ${t.saleNumber?"#"+t.saleNumber:"—"}`,C,b,{align:"right"}),o.text(`${x("date","Fecha")}: ${new Date(t.date).toLocaleDateString()}`,C,b+5,{align:"right"}),I&&((N=t.payments)!=null&&N.length)&&o.text(`${x("paymentMethod","Método de pago")}: ${t.payments.map(g=>g.method).join(", ")}`,C,b+10,{align:"right"}),w=b+18,u(o,{startY:w,head:[[x("colProduct","Producto"),x("colQty","Cant"),x("colPrice","Precio Unit."),x("colTotal","Total")]],body:t.items.map(g=>[g.name+(v&&g.note?`
${g.note}`:""),A(g.quantity,g.unit),d(g.unitPrice),d(g.quantity*g.unitPrice)]),theme:"grid",headStyles:{fillColor:$,textColor:255,halign:"center"},columnStyles:{0:{halign:"left"},1:{halign:"center"},2:{halign:"right"},3:{halign:"right"}},styles:{fontSize:9,cellPadding:2.5},margin:{left:s,right:s}});let L=o.lastAutoTable.finalY+8;const P=(g,k,E=!1)=>{o.setFont("helvetica",E?"bold":"normal").setFontSize(E?14:10),E?o.setTextColor(l[0],l[1],l[2]):o.setTextColor(70),o.text(g,C-40,L,{align:"right"}),o.text(k,C,L,{align:"right"}),L+=E?8:6};P(`${x("subtotal","Subtotal")}:`,d(t.subtotal)),t.discount>0&&P(`${x("discount","Descuento")}:`,`-${d(t.discount)}`);for(const g of O(t.tax||0,t,void 0,x("tax","IVU")))P(`${g.label}:`,d(g.amount));P(`${x("total","Total")}:`,d(t.total),!0),t.changeDue&&t.changeDue>0&&P(`${x("change","Cambio")}:`,d(t.changeDue));const Y=m.footerText!=null?m.footerText:"¡Gracias por su preferencia!";if(Y&&(o.setFont("helvetica","normal").setFontSize(9).setTextColor(150),o.text(Y,p/2,o.internal.pageSize.getHeight()-20,{align:"center"})),r!=null&&r.returnBlob)return o.output("blob");o.save(`factura-${t.saleNumber}.pdf`);return}const y=(u,m,x=!1)=>{o.setFontSize(m),o.setFont("courier",x?"bold":"normal"),o.text(u,p/2,n,{align:"center"}),n+=m*.5},h=(u,m,x=!1)=>{o.setFontSize(9),o.setFont("courier",x?"bold":"normal"),o.text(u,s,n),o.text(m,p-s,n,{align:"right"}),n+=4.5};if((e.design??"modern")==="classic"){const u=`${e.receiptPrefix||""}${t.saleNumber}`,m=new Date(t.date);if(e.showLogo&&((R=e.logoUrl)!=null&&R.startsWith("data:image")))try{o.addImage(e.logoUrl,"PNG",p/2-15,n,30,15),n+=18}catch{}e.businessName&&y(e.businessName,14,!0),e.showAddress&&e.address&&y(e.address,8),e.showPhone&&e.phone&&y(`Tel: ${e.phone}`,8),e.showRnc&&e.rnc&&y(e.rnc,8),n+=2,h(m.toLocaleDateString(),m.toLocaleTimeString()),y(`Recibo : ${u}`,11,!0),t.isReprint&&e.reprintLabel&&y(e.reprintLabel,9,!0),n+=1,o.line(s,n,p-s,n),n+=4,t.items.forEach($=>{o.setFontSize(9),o.setFont("courier","normal"),o.text($.name.slice(0,c?60:22),s,n),o.text(d($.quantity*$.unitPrice),p-s,n,{align:"right"}),n+=4,o.setTextColor(120),o.text(`  ${A($.quantity,$.unit)}@ ${d($.unitPrice)}`,s,n),o.setTextColor(0),n+=4.5,n=J(o,F($,e),s,p,n)}),o.line(s,n,p-s,n),n+=4;const x=t.items.reduce(($,l)=>$+l.quantity,0);if(h(`${x} Articulos  SUBTOTAL`,d(t.subtotal),!0),t.discount>0&&h("Descuento",`-${d(t.discount)}`),(t.tax||0)>0&&(t.taxState||t.taxMunicipal||t.taxReduced?(t.taxState&&h("+ Estatal",d(t.taxState)),t.taxReduced&&h("+ Reducido",d(t.taxReduced)),t.taxMunicipal&&h("+ Municipal",d(t.taxMunicipal))):e.showTaxBreakdown&&h("+ IVU",d(t.tax))),h("TOTAL",d(t.total),!0),t.payments.forEach($=>h($.method,d($.amount))),t.changeDue&&t.changeDue>0&&h("Cambio",d(t.changeDue),!0),n+=3,o.line(s,n,p-s,n),n+=4,[e.returnPolicyText,e.thankYouText,e.paymentTermsText].forEach($=>{$&&y($,8)}),e.showBarcode&&(n+=2,y(u,12,!0)),r!=null&&r.returnBlob)return o.output("blob");o.save(`factura-${u}.pdf`);return}if(e.showLogo&&((_=e.logoUrl)!=null&&_.startsWith("data:image")))try{o.addImage(e.logoUrl,"PNG",p/2-15,n,30,15),n+=18}catch{}if(e.businessName&&y(e.businessName,13,!0),e.showRnc&&e.rnc&&y(`RNC/Reg: ${e.rnc}`,8),e.showAddress&&e.address&&y(e.address,8),e.showPhone&&e.phone&&y(`Tel: ${e.phone}`,8),e.showEmail&&e.email&&y(e.email,8),n+=2,h(`Factura #${t.saleNumber}`,""),h("Fecha",new Date(t.date).toLocaleString()),e.showClient&&t.clientName&&h("Cliente",t.clientName),e.showCashier&&t.cashierName&&h("Cajero",t.cashierName),n+=1,o.line(s,n,p-s,n),n+=4,t.items.forEach(u=>{o.setFontSize(9),o.setFont("courier","normal"),o.text(u.name.slice(0,c?60:22),s,n),o.text(d(u.quantity*u.unitPrice),p-s,n,{align:"right"}),n+=4,o.setTextColor(120),o.text(`  ${A(u.quantity,u.unit)} x ${d(u.unitPrice)}`,s,n),o.setTextColor(0),n+=4.5,n=J(o,F(u,e),s,p,n)}),o.line(s,n,p-s,n),n+=4,h("Subtotal",d(t.subtotal)),t.discount>0&&h("Descuento",`-${d(t.discount)}`),e.showTaxBreakdown)for(const u of O(t.tax||0,t))h(u.label,d(u.amount));if(h("TOTAL",d(t.total),!0),n+=1,o.line(s,n,p-s,n),n+=4,t.payments.forEach(u=>h(u.method+(u.reference?` (${K(u.reference)})`:""),d(u.amount))),t.changeDue&&t.changeDue>0&&h("Cambio",d(t.changeDue),!0),e.showFooter&&e.footerNote&&(n+=4,y(e.footerNote,8)),r!=null&&r.returnBlob)return o.output("blob");o.save(`factura-${t.saleNumber}.pdf`)}function M(t,e="80mm"){const a=`<!doctype html><html><head><meta charset="utf-8"><title>Factura</title>
<style>
  ${e==="80mm"?"@page { size: 80mm auto; margin: 0; }":"@page { size: letter; margin: 12mm; }"}
  html, body { margin: 0; padding: 0; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body>${t}</body></html>`,c=document.createElement("iframe");c.setAttribute("aria-hidden","true"),c.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0;",document.body.appendChild(c);const o=c.contentWindow;if(!o)return document.body.removeChild(c),Promise.resolve();o.document.open(),o.document.write(a),o.document.close();const p=()=>{setTimeout(()=>{try{document.body.removeChild(c)}catch{}},1500)};return new Promise(s=>{const n=()=>{try{o.focus(),o.print()}catch{}p(),s()};o.document.readyState==="complete"?setTimeout(n,250):o.onload=()=>setTimeout(n,250)})}function U(t,e,r,a){const c=a||V(),o=c==="factura"?"letter":"80mm",p=W(e,{...r,paperSize:o});if(c!=="factura"&&lt()){ct(e,r).catch(s=>{console.error("Impresión por WebUSB falló, uso el diálogo del navegador:",s),M(p,o)});return}if(ut()){pt(e,r,c,c==="factura"?p:void 0).catch(s=>{console.error("Impresión por QZ falló, uso el diálogo del navegador:",s),M(p,o)});return}M(p,o)}const H="pazzi_receipt_action";function X(){try{const t=localStorage.getItem(H);return t==="print"||t==="download"?t:"ask"}catch{return"ask"}}function Z(t){try{t==="ask"?localStorage.removeItem(H):localStorage.setItem(H,t)}catch{}}const ht=({isOpen:t,onClose:e,sale:r,config:a,forceChoose:c})=>{const{t:o}=tt(),[p,s]=z.useState(""),[n,y]=z.useState(()=>V()==="factura"?"factura":"recibo");z.useEffect(()=>{t&&y(V()==="factura"?"factura":"recibo")},[t]);const h=z.useMemo(()=>({...a,paperSize:n==="factura"?"letter":"80mm"}),[a,n]);z.useEffect(()=>{let l=!0;return r&&(a.design??"modern")==="classic"&&a.showBarcode?mt(`${a.receiptPrefix||""}${r.saleNumber}`).then(S=>{l&&s(S)}):s(""),()=>{l=!1}},[r,a]);const N=z.useMemo(()=>r?W(r,h,p):"",[r,h,p]),[R,_]=z.useState(!1),u=z.useRef(null),m=X();if(z.useEffect(()=>{if(!c&&t&&r&&N&&u.current!==r.saleNumber){if(m==="print"){u.current=r.saleNumber,U(N,r,a),e();return}if(m==="download"){u.current=r.saleNumber,q(r,a),e();return}if(a.autoPrint){u.current=r.saleNumber;const l=setTimeout(()=>U(N,r,a),150);return()=>clearTimeout(l)}}},[t,r,N,c]),z.useEffect(()=>{t||(u.current=null)},[t]),!r||!c&&m!=="ask")return null;const x=l=>{R&&!c&&Z(l),l==="print"?U(N,r,h,n):q(r,h),(R||c)&&e()},$=(l,S)=>T.jsx("button",{type:"button",onClick:()=>y(l),className:`flex-1 py-2 px-3 rounded-md text-sm font-medium border transition-colors ${n===l?"border-primary bg-primary/10 text-primary ring-1 ring-primary":"border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700"}`,children:S});return T.jsx(et,{isOpen:t,onClose:e,title:"Factura / Recibo",size:n==="factura"?"3xl":"md",children:T.jsxs("div",{className:"space-y-4",children:[T.jsxs("div",{children:[T.jsx("p",{className:"text-xs text-neutral-500 dark:text-neutral-400 mb-1",children:o("posx.receipt.format")}),T.jsxs("div",{className:"flex gap-2",children:[$("recibo",o("posx.receipt.format_receipt")),$("factura",o("posx.receipt.format_invoice"))]})]}),T.jsx("div",{className:"bg-neutral-100 dark:bg-neutral-900 rounded-md p-3 max-h-[65vh] overflow-auto",children:T.jsx("div",{className:"pazzi-paper bg-white shadow-sm mx-auto w-max max-w-full",dangerouslySetInnerHTML:{__html:N}})}),!c&&T.jsxs("label",{className:"flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 select-none",children:[T.jsx("input",{type:"checkbox",checked:R,onChange:l=>_(l.target.checked),className:"h-4 w-4"}),"No volver a preguntar (usar siempre la acción que elija ahora)"]}),T.jsxs("div",{className:"flex justify-end gap-2",children:[T.jsx("button",{onClick:e,className:ot,children:"Cerrar"}),T.jsx("button",{onClick:()=>x("download"),className:it,children:"📄 Descargar PDF"}),T.jsx("button",{onClick:()=>x("print"),className:nt,children:"🖨️ Imprimir"})]})]})})},ft=Object.freeze(Object.defineProperty({__proto__:null,ReceiptModal:ht,buildReceiptHTML:W,generatePDF:q,getReceiptAction:X,printReceipt:M,printReceiptSmart:U,setReceiptAction:Z},Symbol.toStringTag,{value:"Module"}));export{ht as R,W as a,mt as b,q as c,ft as d,X as g,U as p,Z as s};
