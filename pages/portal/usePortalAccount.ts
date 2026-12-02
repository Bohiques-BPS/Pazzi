import { useEffect, useState } from 'react';
import { portalService, type PortalAccount } from '../../services/portal';

/** Cuenta del cliente (facturas, pagos, resumen) del negocio elegido o de todos. */
export function usePortalAccount(store: string | null) {
  const [data, setData] = useState<PortalAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    portalService.account(store)
      .then(r => { if (!cancelled) setData(r); })
      .catch((e: any) => { if (!cancelled) setError(e?.message || 'No se pudo cargar tu cuenta'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [store, tick]);
  return { data, loading, error, reload: () => setTick(t => t + 1) };
}
