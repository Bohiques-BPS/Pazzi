import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import logo from '../../assets/logo.png';

/** Enlace del correo "Confirma tu correo" (portal de clientes). */
export const VerifyEmailPage: React.FC = () => {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    if (!token) { setState('error'); setMessage('El enlace está incompleto.'); return; }
    api.post<{ ok: boolean }>('/auth/verify-email', { token })
      .then(() => setState('ok'))
      .catch((e: any) => { setState('error'); setMessage(e?.message || 'No se pudo confirmar el correo.'); });
  }, [token]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-neutral-100 dark:bg-neutral-900 p-4">
      <div className="w-full max-w-md bg-white dark:bg-neutral-800 rounded-lg shadow p-8 text-center space-y-4">
        <img src={logo} alt="ppazi" className="h-8 mx-auto" />
        {state === 'loading' && <p className="text-neutral-500">Confirmando tu correo…</p>}
        {state === 'ok' && (
          <>
            <h1 className="text-xl font-semibold text-neutral-800 dark:text-neutral-100">¡Correo confirmado!</h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-300">Ya puedes ver tus facturas, cotizaciones y proyectos en tu portal.</p>
            <Link to="/portal" className="inline-block px-4 py-2 rounded-md bg-primary text-white font-medium">Ir a mi portal</Link>
          </>
        )}
        {state === 'error' && (
          <>
            <h1 className="text-xl font-semibold text-neutral-800 dark:text-neutral-100">No se pudo confirmar</h1>
            <p className="text-sm text-red-600">{message}</p>
            <Link to="/portal" className="inline-block text-primary underline text-sm">Volver al portal</Link>
          </>
        )}
      </div>
    </div>
  );
};
