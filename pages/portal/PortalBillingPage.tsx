import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataTable, type TableColumn } from '../../components/DataTable';
import { usePortal } from './PortalLayout';
import { usePortalAccount } from './usePortalAccount';
import { DocAction, DocBadge, docState, dueOf, money, when } from './portalUi';
import type { PortalDocument, PortalPayment } from '../../services/portal';

type Filter = 'open' | 'overdue' | 'paid' | 'all';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'open', label: 'Por pagar' },
  { key: 'overdue', label: 'Vencidas' },
  { key: 'paid', label: 'Pagadas' },
  { key: 'all', label: 'Todas' },
];

export const PortalBillingPage: React.FC = () => {
  const { store, businesses } = usePortal();
  const { data, loading, error, reload } = usePortalAccount(store);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'pagos' ? 'pagos' : 'facturas';
  const [filter, setFilter] = useState<Filter>('open');
  const many = businesses.length > 1 && !store;

  const docs = useMemo(() => {
    const all = data?.documents || [];
    if (filter === 'all') return all;
    return all.filter(d => {
      const st = docState(d);
      if (filter === 'paid') return st === 'paid';
      if (filter === 'overdue') return st === 'overdue';
      return st !== 'paid';
    });
  }, [data, filter]);

  const docCols: TableColumn<PortalDocument & { id: string }>[] = [
    {
      header: 'Documento',
      accessor: d => (<div className="min-w-[160px] max-w-[280px]"><p className="font-medium">{d.label}</p><p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-1">{d.description}</p></div>),
      sortValue: d => d.number ?? 0,
      filterValue: d => `${d.label} ${d.description}`,
    },
    ...(many ? [{ header: 'Negocio', accessor: (d: PortalDocument) => d.businessName, sortValue: (d: PortalDocument) => d.businessName } as TableColumn<any>] : []),
    { header: 'Fecha', accessor: d => when(d.date), sortValue: d => d.date, noWrap: true, filterType: 'none' },
    { header: 'Vence', accessor: d => dueOf(d), sortValue: d => d.dueDate || d.date, noWrap: true, filterType: 'none' },
    { header: 'Total', accessor: d => money(d.total), sortValue: d => d.total, className: 'text-right tabular-nums', noWrap: true, filterType: 'none' },
    { header: 'Saldo', accessor: d => <span className="font-semibold">{money(d.balance)}</span>, sortValue: d => d.balance, className: 'text-right tabular-nums', noWrap: true, filterType: 'none' },
    { header: 'Estado', accessor: d => <DocBadge doc={d} />, sortValue: d => docState(d), filterType: 'none' },
  ];

  const payCols: TableColumn<PortalPayment & { id: string }>[] = [
    { header: 'Fecha', accessor: p => when(p.date), sortValue: p => p.date, noWrap: true, filterType: 'none' },
    { header: 'Documento', accessor: p => p.doc, sortValue: p => p.doc },
    ...(many ? [{ header: 'Negocio', accessor: (p: PortalPayment) => p.businessName, sortValue: (p: PortalPayment) => p.businessName } as TableColumn<any>] : []),
    { header: 'Método', accessor: p => p.method || '—', sortValue: p => p.method || '' },
    { header: 'Referencia', accessor: p => p.reference || '—', filterType: 'none' },
    { header: 'Monto', accessor: p => <span className="font-semibold text-green-700 dark:text-green-400">{money(p.amount)}</span>, sortValue: p => p.amount, className: 'text-right tabular-nums', noWrap: true, filterType: 'none' },
  ];

  const tabBtn = (key: 'facturas' | 'pagos', label: string) => (
    <button
      type="button"
      onClick={() => setParams(key === 'pagos' ? { tab: 'pagos' } : {}, { replace: true })}
      className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === key ? 'border-primary text-primary' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200'}`}
    >{label}</button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">Facturas y pagos</h1>
          {data && <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">Saldo pendiente: <strong className="text-neutral-800 dark:text-neutral-100">{money(data.summary.balance)}</strong></p>}
        </div>
      </div>

      <div className="flex border-b border-neutral-200 dark:border-neutral-700">
        {tabBtn('facturas', 'Facturas')}
        {tabBtn('pagos', 'Pagos realizados')}
      </div>

      {error ? (
        <div className="bg-white dark:bg-neutral-800 rounded-lg shadow p-6 text-center space-y-2">
          <p className="text-red-600">{error}</p>
          <button type="button" onClick={reload} className="text-primary underline">Reintentar</button>
        </div>
      ) : loading && !data ? (
        <p className="text-center text-neutral-500 py-10">Cargando…</p>
      ) : tab === 'facturas' ? (
        <>
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(f => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium border ${filter === f.key
                  ? 'bg-primary text-white border-primary'
                  : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-600 hover:border-primary'}`}
              >{f.label}</button>
            ))}
          </div>
          <div className="bg-white dark:bg-neutral-800 rounded-lg shadow">
            <DataTable
              tableId="portal-docs"
              data={docs.map(d => ({ ...d, id: d.key }))}
              columns={docCols}
              actions={d => <DocAction doc={d} />}
              searchable
              searchPlaceholder="Buscar factura…"
              paginated
              initialPageSize={25}
            />
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            «Pagar» y «Ver» abren la factura, donde puedes descargarla y pagarla con los métodos que tenga el negocio. Las ventas a crédito se pagan en el negocio.
          </p>
        </>
      ) : (
        <div className="bg-white dark:bg-neutral-800 rounded-lg shadow">
          <DataTable
            tableId="portal-payments"
            data={(data?.payments || []).map((p, i) => ({ ...p, id: `${i}` }))}
            columns={payCols}
            searchable
            searchPlaceholder="Buscar pago…"
            paginated
            initialPageSize={25}
          />
        </div>
      )}
    </div>
  );
};
