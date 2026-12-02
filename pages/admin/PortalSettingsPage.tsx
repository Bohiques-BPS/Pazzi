import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { clientsService, type PortalConfig, type PortalAccessRow } from '../../services/clients';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { ConfirmationModal } from '../../components/Modal';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';
import { formatDate } from '../../utils/dateFormat';
import { openPortalPreview } from '../../utils/portalPreview';
import { usePermissions } from '../../hooks/usePermissions';

const SECTIONS: { key: keyof PortalConfig['sections']; label: string; desc: string }[] = [
  { key: 'estimates', label: 'Cotizaciones', desc: 'Ve las cotizaciones que le envías.' },
  { key: 'purchases', label: 'Compras', desc: 'Compras en la tienda, apartados, entregas y pedidos en línea.' },
  { key: 'projects', label: 'Proyectos y calendario', desc: 'Avance (tareas marcadas visibles), agenda, facturas del proyecto y mensajes.' },
  { key: 'documents', label: 'Documentos', desc: 'Archivos que compartes desde la ficha del cliente.' },
  { key: 'account', label: 'Mi cuenta', desc: 'Saldo a favor, puntos de lealtad y pagos recurrentes.' },
];

const STATUS: Record<PortalAccessRow['status'], [string, string]> = {
  active: ['Activo', 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'],
  invited: ['Invitado', 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'],
  blocked: ['Sin acceso', 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'],
  disabled: ['Desactivada', 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200'],
};

/** Administración › Portal de clientes: qué ve el cliente, quién tiene acceso y vista previa. */
export const PortalSettingsPage: React.FC = () => {
  const { can } = usePermissions();
  const canEdit = can('clients.edit');
  const [cfg, setCfg] = useState<PortalConfig | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<PortalAccessRow[] | null>(null);
  const [withEmail, setWithEmail] = useState(0);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [toRevoke, setToRevoke] = useState<PortalAccessRow | null>(null);

  const loadAccesses = useCallback(() => {
    clientsService.portalAccesses()
      .then(r => { setRows(r.rows); setWithEmail(r.clientsWithEmail); })
      .catch((e: any) => { setRows([]); toast.error(e?.message || 'No se pudo leer la lista de accesos'); });
  }, []);

  useEffect(() => {
    clientsService.portalConfig().then(c => { setCfg(c); setSaved(JSON.stringify(c)); }).catch((e: any) => toast.error(e?.message || 'No se pudo leer la configuración'));
    loadAccesses();
  }, [loadAccesses]);

  const dirty = !!cfg && JSON.stringify(cfg) !== saved;
  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      const c = await clientsService.savePortalConfig(cfg);
      setCfg(c); setSaved(JSON.stringify(c));
      toast.success('Portal actualizado.');
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo guardar'); }
    finally { setSaving(false); }
  };

  const invite = async (r: PortalAccessRow) => {
    setBusy(r.clientId);
    try {
      const res = await clientsService.invitePortal(r.clientId);
      toast.success(r.status === 'blocked' ? `Acceso devuelto. Le avisamos a ${res.to}.` : `Enviamos el enlace a ${res.to}.`);
      loadAccesses();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo enviar'); }
    finally { setBusy(null); }
  };

  const revoke = async () => {
    if (!toRevoke) return;
    const r = toRevoke;
    setToRevoke(null);
    setBusy(r.clientId);
    try {
      await clientsService.revokePortal(r.clientId);
      toast.success('Acceso quitado.');
      loadAccesses();
    } catch (e) { toast.error(e instanceof ApiError ? e.message : 'No se pudo quitar el acceso'); }
    finally { setBusy(null); }
  };

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows || []).filter(r => !s || r.name.toLowerCase().includes(s) || (r.email || '').toLowerCase().includes(s));
  }, [rows, q]);
  const counts = useMemo(() => {
    const c = { active: 0, invited: 0, blocked: 0, disabled: 0 };
    (rows || []).forEach(r => { c[r.status]++; });
    return c;
  }, [rows]);

  const card = 'bg-white dark:bg-neutral-800 rounded-lg shadow p-5';

  return (
    <div className="space-y-6">
      <section className={card}>
        <h2 className="text-lg font-semibold mb-1">Qué ve el cliente</h2>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-4">Las facturas, pagos y estado de cuenta siempre se muestran. Apaga lo que tu negocio no usa.</p>
        {!cfg ? <p className="text-sm text-neutral-500">Cargando…</p> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {SECTIONS.map(s => (
                <label key={s.key} className="flex items-start gap-3 rounded-md border border-neutral-200 dark:border-neutral-700 p-3 cursor-pointer">
                  <input type="checkbox" disabled={!canEdit} checked={cfg.sections[s.key]} onChange={e => setCfg({ ...cfg, sections: { ...cfg.sections, [s.key]: e.target.checked } })}
                    className="mt-1 h-4 w-4 rounded border-neutral-300 text-primary focus:ring-primary" />
                  <span><span className="block text-sm font-medium">{s.label}</span><span className="block text-xs text-neutral-500 dark:text-neutral-400">{s.desc}</span></span>
                </label>
              ))}
            </div>
            <label className={`flex items-start gap-3 ${cfg.sections.estimates ? '' : 'opacity-50'}`}>
              <input type="checkbox" disabled={!canEdit || !cfg.sections.estimates} checked={cfg.estimateApproval} onChange={e => setCfg({ ...cfg, estimateApproval: e.target.checked })}
                className="mt-1 h-4 w-4 rounded border-neutral-300 text-primary focus:ring-primary" />
              <span><span className="block text-sm font-medium">El cliente puede aprobar o rechazar cotizaciones desde el portal</span>
                <span className="block text-xs text-neutral-500 dark:text-neutral-400">Si lo apagas, solo las ve y te contacta para responder.</span></span>
            </label>
            <label className="block">
              <span className="block text-sm font-medium mb-1">Mensaje de bienvenida (opcional)</span>
              <textarea value={cfg.welcomeMessage} disabled={!canEdit} maxLength={500} rows={2} onChange={e => setCfg({ ...cfg, welcomeMessage: e.target.value })}
                placeholder="Ej.: ¿Dudas? Escríbenos al 787-555-0000 de lunes a viernes."
                className={`${INPUT_SM_CLASSES} w-full`} />
              <span className="block text-xs text-neutral-500 dark:text-neutral-400 mt-1">Sale en la página de inicio del portal.</span>
            </label>
            {canEdit && <button type="button" onClick={save} disabled={!dirty || saving} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{saving ? 'Guardando…' : 'Guardar'}</button>}
          </div>
        )}
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-semibold">Accesos al portal</h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              {rows ? `${counts.active} activos · ${counts.invited} invitados · ${counts.blocked} sin acceso · ${withEmail} clientes con correo` : 'Cargando…'}. Para invitar a alguien nuevo, usa el avión de papel en Clientes.
            </p>
          </div>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar cliente o correo" className={`${INPUT_SM_CLASSES} w-full sm:w-64`} />
        </div>
        {!rows ? null : shown.length === 0 ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400 py-6 text-center">{rows.length ? 'Nadie coincide con la búsqueda.' : 'Ningún cliente tiene acceso al portal todavía.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-700">
                  <th className="py-2 pr-3">Cliente</th><th className="py-2 pr-3">Estado</th><th className="py-2 pr-3">Último ingreso</th><th className="py-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                {shown.map(r => {
                  const [label, cls] = STATUS[r.status];
                  return (
                    <tr key={r.clientId}>
                      <td className="py-2 pr-3"><p className="font-medium" translate="no">{r.name}</p><p className="text-xs text-neutral-500 dark:text-neutral-400" translate="no">{r.email}</p></td>
                      <td className="py-2 pr-3"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>{label}</span></td>
                      <td className="py-2 pr-3 text-neutral-600 dark:text-neutral-300">{r.lastLoginAt ? formatDate(r.lastLoginAt) : 'Nunca'}</td>
                      <td className="py-2 text-right whitespace-nowrap space-x-2">
                        <button type="button" onClick={() => openPortalPreview(r.clientId)} className={`${BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-xs`}>Ver como cliente</button>
                        {canEdit && r.status === 'invited' && <button type="button" disabled={busy === r.clientId} onClick={() => invite(r)} className={`${BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-xs`}>Reenviar invitación</button>}
                        {canEdit && r.status === 'blocked' && <button type="button" disabled={busy === r.clientId} onClick={() => invite(r)} className={`${BUTTON_SECONDARY_SM_CLASSES} !py-1 !text-xs`}>Devolver acceso</button>}
                        {canEdit && (r.status === 'active' || r.status === 'invited') && <button type="button" disabled={busy === r.clientId} onClick={() => setToRevoke(r)} className="text-xs text-red-600 hover:underline">Quitar acceso</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmationModal
        isOpen={!!toRevoke}
        onClose={() => setToRevoke(null)}
        onConfirm={revoke}
        title="Quitar acceso al portal"
        message={toRevoke ? <>{toRevoke.name} ya no verá en su portal nada de este negocio. No se borra nada, y si es cliente de otros negocios seguirá viendo lo de ellos. Puedes devolverle el acceso desde esta lista.</> : ''}
        confirmButtonText="Quitar acceso"
        cancelButtonText="Cancelar"
      />
    </div>
  );
};
