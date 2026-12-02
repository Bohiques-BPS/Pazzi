import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePortal } from './PortalLayout';
import {
  portalService,
  type PortalPurchase, type PortalPurchaseDetail, type PortalLayaway, type PortalDelivery, type PortalOrder, type PortalLine,
} from '../../services/portal';
import { day, money, when } from './portalUi';
import { Modal } from '../../components/Modal';
import { BUTTON_SECONDARY_SM_CLASSES } from '../../constants';

type Tab = 'compras' | 'apartados' | 'entregas' | 'pedidos';
const TAB_LABEL: Record<Tab, string> = { compras: 'Compras', apartados: 'Apartados', entregas: 'Entregas', pedidos: 'Pedidos en línea' };

const pill = (cls: string, label: string) => <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${cls}`}>{label}</span>;
const GREEN = 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300';
const AMBER = 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300';
const SKY = 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300';
const RED = 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
const GRAY = 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200';

const DELIVERY: Record<string, [string, string]> = {
  pending: ['Por entregar', SKY], in_route: ['En camino', AMBER], partial: ['Entrega parcial', AMBER], delivered: ['Entregada', GREEN], cancelled: ['Cancelada', GRAY],
};
export const deliveryPill = (s: string) => { const [l, c] = DELIVERY[s] || [s, GRAY]; return pill(c, l); };
const orderPill = (s: string) => pill(s === 'Completado' ? GREEN : s === 'Enviado' ? SKY : s === 'Cancelado' ? GRAY : AMBER, s);
const layawayPill = (s: string) => pill(s === 'Completado' ? GREEN : s === 'Cancelado' ? GRAY : SKY, s);
const purchasePill = (p: PortalPurchase | PortalPurchaseDetail) =>
  p.isReturn ? pill(GRAY, 'Devolución') : !p.credit ? pill(GREEN, 'Pagada') : p.balance <= 0.009 ? pill(GREEN, 'Pagada') : pill(p.paymentStatus === 'Pago Parcial' ? AMBER : RED, p.paymentStatus === 'Pago Parcial' ? 'Pago parcial' : 'A crédito');

const Lines: React.FC<{ items: PortalLine[] }> = ({ items }) => (
  <table className="w-full text-sm">
    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
      {items.map((i, idx) => (
        <tr key={idx} className="align-top">
          <td className="py-1.5 pr-2">
            {i.name}{i.variationName ? ` · ${i.variationName}` : ''}
            {i.bundleName && <span className="block text-xs text-neutral-500 dark:text-neutral-400">Paquete: {i.bundleName}</span>}
            {!!i.discount && i.discount > 0.009 && <span className="block text-xs text-green-700 dark:text-green-400">Descuento −{money(i.discount)}</span>}
          </td>
          <td className="py-1.5 px-2 text-right tabular-nums whitespace-nowrap text-neutral-500 dark:text-neutral-400">{i.quantity} × {money(i.unitPrice)}</td>
          <td className="py-1.5 pl-2 text-right tabular-nums whitespace-nowrap">{money(i.lineTotal)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center text-neutral-500 dark:text-neutral-400">{text}</div>
);

/** Todo lo comprado al negocio: compras en tienda, apartados, entregas y pedidos de la tienda en línea. */
export const PortalPurchasesPage: React.FC = () => {
  const { store, businesses } = usePortal();
  const many = businesses.length > 1 && !store;
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<{ compras: PortalPurchase[]; apartados: PortalLayaway[]; entregas: PortalDelivery[]; pedidos: PortalOrder[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PortalPurchaseDetail | null>(null);

  useEffect(() => {
    setData(null); setError(null);
    Promise.all([portalService.purchases(store), portalService.layaways(store), portalService.deliveries(store), portalService.orders(store)])
      .then(([compras, apartados, entregas, pedidos]) => setData({ compras, apartados, entregas, pedidos }))
      .catch((e: any) => setError(e?.message || 'No se pudieron cargar tus compras'));
  }, [store]);

  useEffect(() => {
    setDetail(null);
    if (detailId) portalService.purchase(detailId).then(setDetail).catch(() => setDetailId(null));
  }, [detailId]);

  // Pestañas con contenido (Compras siempre); la de la URL si existe.
  const tabs = useMemo<Tab[]>(() => {
    if (!data) return ['compras'];
    return (['compras', 'apartados', 'entregas', 'pedidos'] as Tab[]).filter(t => t === 'compras' || data[t].length > 0);
  }, [data]);
  const asked = params.get('tab') as Tab | null;
  const tab: Tab = asked && tabs.includes(asked) ? asked : tabs[0];
  const setTab = (t: Tab) => setParams(t === 'compras' ? {} : { tab: t }, { replace: true });
  const biz = (n: string) => (many && n ? `${n} · ` : '');

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Mis compras</h1>
      {tabs.length > 1 && (
        <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-b border-neutral-200 dark:border-neutral-700">
          {tabs.map(t => (
            <button key={t} type="button" onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${tab === t ? 'border-primary text-primary' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'}`}>
              {TAB_LABEL[t]} <span className="text-neutral-400">({data?.[t].length ?? 0})</span>
            </button>
          ))}
        </div>
      )}

      {error ? <p className="text-red-600">{error}</p> : !data ? <p className="text-center text-neutral-500 py-10">Cargando…</p> : (
        <>
          {tab === 'compras' && (data.compras.length === 0 ? <Empty text="Aún no tienes compras registradas." /> : (
            <ul className="bg-white dark:bg-neutral-800 rounded-lg shadow divide-y divide-neutral-100 dark:divide-neutral-700">
              {data.compras.map(p => (
                <li key={p.id}>
                  <button type="button" onClick={() => setDetailId(p.id)} className="w-full text-left p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 hover:bg-neutral-50 dark:hover:bg-neutral-700/40">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium flex flex-wrap items-center gap-2">{p.label} {purchasePill(p)} {p.deliveryStatus && deliveryPill(p.deliveryStatus)}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {biz(p.businessName)}{when(p.date)} · {p.itemsCount} artículo{p.itemsCount === 1 ? '' : 's'} · {p.paymentMethod}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{money(p.total)}</p>
                      {p.balance > 0.009 && <p className="text-xs text-red-600">Debe {money(p.balance)}</p>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ))}

          {tab === 'apartados' && (data.apartados.length === 0 ? <Empty text="No tienes apartados." /> : (
            <div className="space-y-4">
              {data.apartados.map(l => (
                <section key={l.id} className="bg-white dark:bg-neutral-800 rounded-lg shadow p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium flex flex-wrap items-center gap-2">{l.label} {layawayPill(l.status)}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">{biz(l.businessName)}{when(l.date)}{l.branchName ? ` · ${l.branchName}` : ''}</p>
                    </div>
                    <div className="text-right text-sm">
                      <p className="font-semibold tabular-nums">{money(l.total)}</p>
                      <p className={`text-xs ${l.balance > 0.009 ? 'text-red-600' : 'text-green-600'}`}>{l.balance > 0.009 ? `Falta ${money(l.balance)}` : 'Pagado completo'}</p>
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-neutral-500 dark:text-neutral-400 mb-1"><span>Abonado {money(l.paid)}</span><span>{l.pct}%</span></div>
                    <div className="h-2 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: `${l.pct}%` }} /></div>
                  </div>
                  <Lines items={l.items} />
                  {l.payments.length > 0 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-primary">Abonos ({l.payments.length})</summary>
                      <ul className="mt-2 space-y-1">
                        {l.payments.map((p, i) => <li key={i} className="flex justify-between text-neutral-600 dark:text-neutral-300"><span>{when(p.date)} · {p.method}</span><span className="tabular-nums">{money(p.amount)}</span></li>)}
                      </ul>
                    </details>
                  )}
                  {l.balance > 0.009 && l.status !== 'Cancelado' && <p className="text-xs text-neutral-500 dark:text-neutral-400">Los abonos se hacen en el negocio.</p>}
                </section>
              ))}
            </div>
          ))}

          {tab === 'entregas' && (data.entregas.length === 0 ? <Empty text="No tienes entregas." /> : (
            <ul className="bg-white dark:bg-neutral-800 rounded-lg shadow divide-y divide-neutral-100 dark:divide-neutral-700">
              {data.entregas.map(d => {
                const pending = d.items.reduce((a, i) => a + Math.max(0, i.quantity - i.delivered), 0);
                return (
                  <li key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium flex flex-wrap items-center gap-2">{d.label} {deliveryPill(d.status)}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        {biz(d.businessName)}{d.saleLabel ? `${d.saleLabel} · ` : ''}
                        {d.status === 'delivered' && d.deliveredAt ? `Entregada ${when(d.deliveredAt)}` : d.scheduledDate ? `Programada ${day(d.scheduledDate)}${d.timeWindow ? ` · ${d.timeWindow}` : ''}` : 'Sin fecha todavía'}
                        {d.address ? ` · ${d.address}` : ''}
                      </p>
                      {pending > 0 && d.status !== 'cancelled' && d.status !== 'pending' && <p className="text-xs text-amber-600">Faltan {pending} artículo{pending === 1 ? '' : 's'} por entregar</p>}
                    </div>
                    <a href={`/entrega/${d.trackingToken}`} target="_blank" rel="noopener noreferrer" className={`${BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-sm whitespace-nowrap`}>Seguimiento</a>
                  </li>
                );
              })}
            </ul>
          ))}

          {tab === 'pedidos' && (data.pedidos.length === 0 ? <Empty text="No tienes pedidos en línea." /> : (
            <div className="space-y-4">
              {data.pedidos.map(o => (
                <section key={o.id} className="bg-white dark:bg-neutral-800 rounded-lg shadow p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium flex flex-wrap items-center gap-2">{o.label} {orderPill(o.status)}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">{biz(o.businessName)}{when(o.date)} · {o.paymentMethod}{o.address ? ` · Enviar a: ${o.address}` : ''}</p>
                    </div>
                    <p className="font-semibold tabular-nums">{money(o.total)}</p>
                  </div>
                  <Lines items={o.items} />
                </section>
              ))}
            </div>
          ))}
        </>
      )}

      <Modal isOpen={!!detailId} onClose={() => setDetailId(null)} title={detail?.label || 'Compra'} size="lg">
        {!detail ? <p className="text-center text-neutral-500 py-8">Cargando…</p> : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-neutral-500 dark:text-neutral-400">{when(detail.date)}{detail.branchName ? ` · ${detail.branchName}` : ''}{detail.business?.businessName ? ` · ${detail.business.businessName}` : ''}</p>
              {purchasePill(detail)}
            </div>
            {detail.isReturn && detail.originalSaleNumber && <p className="text-neutral-600 dark:text-neutral-300">Devolución de la compra #{detail.originalSaleNumber}.</p>}
            <Lines items={detail.items} />
            <dl className="ml-auto w-full sm:w-64 space-y-1">
              <div className="flex justify-between"><dt className="text-neutral-500 dark:text-neutral-400">Subtotal</dt><dd className="tabular-nums">{money(detail.subtotal)}</dd></div>
              {detail.discount > 0.009 && <div className="flex justify-between"><dt className="text-neutral-500 dark:text-neutral-400">Descuento</dt><dd className="tabular-nums">−{money(detail.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-neutral-500 dark:text-neutral-400">Impuesto</dt><dd className="tabular-nums">{money(detail.tax)}</dd></div>
              <div className="flex justify-between border-t border-neutral-200 dark:border-neutral-700 pt-1 font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(detail.total)}</dd></div>
              {detail.credit && <div className="flex justify-between"><dt className="text-neutral-500 dark:text-neutral-400">Pagado</dt><dd className="tabular-nums">{money(detail.paid)}</dd></div>}
              {detail.balance > 0.009 && <div className="flex justify-between text-red-600 font-medium"><dt>Saldo</dt><dd className="tabular-nums">{money(detail.balance)}</dd></div>}
            </dl>
            {detail.credit && detail.dueDate && detail.balance > 0.009 && <p className="text-neutral-600 dark:text-neutral-300">Vence el {day(detail.dueDate)}. Las compras a crédito se pagan en el negocio.</p>}
            {detail.payments.length > 0 && (
              <div>
                <p className="font-medium mb-1">Pagos</p>
                <ul className="space-y-1">{detail.payments.map((p, i) => <li key={i} className="flex justify-between text-neutral-600 dark:text-neutral-300"><span>{when(p.date)} · {p.method}</span><span className="tabular-nums">{money(p.amount)}</span></li>)}</ul>
              </div>
            )}
            {detail.delivery && (
              <div className="rounded-md border border-neutral-200 dark:border-neutral-700 p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">Entrega {deliveryPill(detail.delivery.status)} {detail.delivery.scheduledDate && <span className="text-neutral-500 dark:text-neutral-400">{day(detail.delivery.scheduledDate)}{detail.delivery.timeWindow ? ` · ${detail.delivery.timeWindow}` : ''}</span>}</span>
                <a href={`/entrega/${detail.delivery.trackingToken}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Ver seguimiento</a>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
