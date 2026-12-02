import React, { useEffect, useState } from 'react';
import { usePortal } from './PortalLayout';
import { portalService } from '../../services/portal';
import { authService } from '../../services/auth';
import { ApiError } from '../../services/api';
import { toast } from '../../hooks/useToast';
import { Card } from './portalUi';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { TwoFactorSettings } from '../../components/auth/TwoFactorSettings';
import { BUTTON_PRIMARY_SM_CLASSES, INPUT_SM_CLASSES } from '../../constants';

/**
 * Perfil de la CUENTA del portal: nombre y contraseña. Los datos que cada negocio tiene en su ficha
 * (dirección, teléfono…) los cambia el negocio.
 */
export const PortalProfilePage: React.FC = () => {
  const { me, reload, businesses } = usePortal();
  const [name, setName] = useState('');
  const [lastName, setLastName] = useState('');
  const [savingData, setSavingData] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [savingPw, setSavingPw] = useState(false);
  const [notices, setNotices] = useState(true);
  const [savingNotices, setSavingNotices] = useState(false);

  useEffect(() => { setName(me?.user?.name || ''); setLastName(me?.user?.lastName || ''); setNotices(me?.user?.portalEmailNotices !== false); }, [me]);
  const dirty = name.trim() !== (me?.user?.name || '') || lastName.trim() !== (me?.user?.lastName || '');

  const saveData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast.error('Escribe tu nombre.'); return; }
    setSavingData(true);
    try {
      await portalService.updateProfile({ name: name.trim(), lastName: lastName.trim() });
      toast.success('Datos guardados.');
      reload();
    } catch (err) { toast.error(err instanceof ApiError ? err.message : 'No se pudieron guardar tus datos'); }
    finally { setSavingData(false); }
  };

  const toggleNotices = async (value: boolean) => {
    setNotices(value);
    setSavingNotices(true);
    try {
      await portalService.updateProfile({ portalEmailNotices: value });
      toast.success(value ? 'Te avisaremos también por correo.' : 'Ya no te enviaremos avisos por correo.');
      reload();
    } catch (err) {
      setNotices(!value);
      toast.error(err instanceof ApiError ? err.message : 'No se pudo guardar');
    } finally { setSavingNotices(false); }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (!current) return setPwError('Escribe tu contraseña actual.');
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) return setPwError('La nueva contraseña debe tener al menos 8 caracteres, con letras y números.');
    if (next !== confirm) return setPwError('Las contraseñas nuevas no coinciden.');
    if (next === current) return setPwError('La nueva contraseña debe ser distinta a la actual.');
    setSavingPw(true);
    try {
      await authService.updatePassword(current, next);
      toast.success('Contraseña actualizada.');
      setCurrent(''); setNext(''); setConfirm('');
    } catch (err) { setPwError(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña'); }
    finally { setSavingPw(false); }
  };

  const label = 'block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1';
  const input = `${INPUT_SM_CLASSES} w-full`;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold">Mi perfil</h1>

      <Card title="Tus datos">
        <form onSubmit={saveData} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className={label}>Nombre</span><input value={name} onChange={e => setName(e.target.value)} maxLength={80} className={input} /></label>
            <label className="block"><span className={label}>Apellidos</span><input value={lastName} onChange={e => setLastName(e.target.value)} maxLength={80} className={input} /></label>
          </div>
          <div>
            <span className={label}>Correo</span>
            <p className="text-sm" translate="no">{me?.user?.email}</p>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {businesses.length > 1 ? 'Cada negocio guarda su propia ficha con tu dirección y teléfono.' : 'El negocio guarda tu dirección y teléfono en su ficha.'} Para cambiarlos, escríbeles.
          </p>
          <button type="submit" disabled={!dirty || savingData} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{savingData ? 'Guardando…' : 'Guardar'}</button>
        </form>
      </Card>

      <Card title="Avisos">
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={notices} disabled={savingNotices} onChange={e => toggleNotices(e.target.checked)} className="mt-1 h-4 w-4 rounded border-neutral-300 text-primary focus:ring-primary" />
          <span>
            <span className="block text-sm font-medium">Recibir avisos por correo</span>
            <span className="block text-xs text-neutral-500 dark:text-neutral-400">Cotizaciones nuevas, documentos, reuniones y mensajes. Siempre los verás en la campanita del portal. Las facturas te llegan aparte.</span>
          </span>
        </label>
      </Card>

      <Card title="Contraseña">
        <form onSubmit={savePassword} className="space-y-3 max-w-sm">
          {pwError && <p className="text-sm text-red-600">{pwError}</p>}
          <label className="block"><span className={label}>Contraseña actual</span><PasswordInput value={current} onChange={e => setCurrent(e.target.value)} className={input} autoComplete="current-password" /></label>
          <label className="block"><span className={label}>Nueva contraseña</span><PasswordInput value={next} onChange={e => setNext(e.target.value)} className={input} autoComplete="new-password" /></label>
          <label className="block"><span className={label}>Confirmar nueva contraseña</span><PasswordInput value={confirm} onChange={e => setConfirm(e.target.value)} className={input} autoComplete="new-password" /></label>
          <button type="submit" disabled={savingPw} className={`${BUTTON_PRIMARY_SM_CLASSES} disabled:opacity-50`}>{savingPw ? 'Guardando…' : 'Cambiar contraseña'}</button>
        </form>
      </Card>

      <TwoFactorSettings />
    </div>
  );
};
