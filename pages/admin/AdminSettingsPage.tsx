import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useGlobalSettings, useTranslation } from '../../contexts/GlobalSettingsContext';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { inputFormStyle } from '../../constants';
import { ClockIcon, ExclamationTriangleIcon } from '../../components/icons';
import { toast } from '../../hooks/useToast';
import { timezoneOptions } from '../../utils/timezones';
import { DATE_FORMATS } from '../../utils/dateFormat';
import { NUMBER_FORMATS, formatMoney } from '../../utils/numberFormat';
import { TaxClassesSettings } from '../../components/admin/TaxClassesSettings';
import { TaxRatesSettings } from '../../components/admin/TaxRatesSettings';
import { MeasurementUnitsSettings } from '../../components/admin/MeasurementUnitsSettings';

/**
 * Administración › Configuración: ajustes del NEGOCIO que heredan el gerente y todos sus empleados
 * (zona horaria, formatos de fecha y números, IVU, lealtad, recordatorios de cobro, Modo Emergencia).
 * Lo personal (idioma, tema, tamaño de letra) queda en /configuration.
 */
export const AdminSettingsPage: React.FC = () => {
    const { settings, updateSettings } = useGlobalSettings();
    const { t } = useTranslation();
    const { isManager } = usePermissions();
    const { currentUser, toggleUserEmergencyOrderMode } = useAuth();
    const emergencyActive = !!currentUser?.isEmergencyOrderActive;
    const [emergencyBusy, setEmergencyBusy] = useState(false);

    const handleToggleEmergency = async () => {
        if (emergencyBusy) return;
        setEmergencyBusy(true);
        const ok = await toggleUserEmergencyOrderMode(currentUser?.id || '');
        if (ok) toast.success(emergencyActive ? 'Modo Emergencia desactivado.' : 'Modo Emergencia activado.');
        else toast.error('No se pudo cambiar el Modo Emergencia.');
        setEmergencyBusy(false);
    };

    const handleTimezoneChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        updateSettings({ timezone: e.target.value });
    };

    const timezones = timezoneOptions(settings.timezone);

    // Una pestaña por sección (se recuerda en la URL: ?sec=impuestos).
    const SECTIONS = [
        { id: 'region', label: 'Región y formatos' },
        { id: 'impuestos', label: 'Impuestos (IVU)' },
        { id: 'unidades', label: 'Unidades de medida' },
        { id: 'ponche', label: 'Ponche y propinas' },
        { id: 'lealtad', label: 'Programa de lealtad' },
        { id: 'recordatorios', label: 'Recordatorios de cobro' },
        { id: 'emergencia', label: 'Modo Emergencia' },
    ] as const;
    const [searchParams, setSearchParams] = useSearchParams();
    const rawSec = searchParams.get('sec') || '';
    const sec = (SECTIONS.some(x => x.id === rawSec) ? rawSec : 'region') as typeof SECTIONS[number]['id'];
    const goSec = (id: string) => { const n = new URLSearchParams(searchParams); n.set('sec', id); setSearchParams(n, { replace: true }); };

    if (!isManager) {
        return <p className="p-6 text-neutral-500 dark:text-neutral-400">Solo el gerente puede cambiar la configuración del negocio.</p>;
    }

    return (
        <div className="w-full p-2 sm:p-4">
            <div className="flex flex-wrap gap-2 mb-5" role="tablist" aria-label="Secciones de la configuración del negocio">
                {SECTIONS.map(x => (
                    <button key={x.id} type="button" role="tab" aria-selected={sec === x.id} onClick={() => goSec(x.id)}
                        className={`px-4 py-2 rounded-full text-sm font-semibold border transition-colors ${sec === x.id
                            ? 'bg-primary text-white border-primary'
                            : 'bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border-neutral-300 dark:border-neutral-600 hover:border-primary hover:text-primary'}`}>
                        {x.label}
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-1 gap-6">
                {/* Preferencias regionales del negocio */}
                {sec === 'region' && (
                <section className="bg-white dark:bg-neutral-800 p-6 rounded-lg shadow-md">
                    <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200 mb-4 flex items-center border-b pb-2 dark:border-neutral-700">
                        <ClockIcon className="w-5 h-5 mr-2 text-blue-500" />
                        {t('config.regional')}
                    </h2>
                    <div className="space-y-5">
                        <div>
                            <label htmlFor="timezone" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('config.timezone')}</label>
                            <select
                                id="timezone"
                                value={settings.timezone}
                                onChange={handleTimezoneChange}
                                className={inputFormStyle}
                            >
                                {timezones.map(tz => (
                                    <option key={tz.value} value={tz.value}>{tz.label}</option>
                                ))}
                            </select>
                            <p className="text-xs text-neutral-500 mt-1">{t('config.timezone_help')}</p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('config.date_format')}</label>
                            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
                                {DATE_FORMATS.map(f => (
                                    <button
                                        key={f.key}
                                        type="button"
                                        onClick={() => updateSettings({ dateFormat: f.key } as any)}
                                        className={`py-2 px-3 rounded-md border text-sm transition-all text-left ${
                                            (settings.dateFormat || 'DD/MM/YYYY') === f.key
                                                ? 'bg-primary text-white border-primary ring-2 ring-offset-1 ring-primary dark:ring-offset-neutral-800'
                                                : 'bg-white dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-600'
                                        }`}
                                    >
                                        <span className="block font-semibold tabular-nums">{f.example}</span>
                                        <span className="block text-[11px] opacity-75">{f.key}</span>
                                    </button>
                                ))}
                            </div>
                            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">{t('config.date_format_hint')}</p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Formato de Hora</label>
                            <div className="flex space-x-3">
                                {([['12h', '4:30 p. m.', '12 horas (am/pm)'], ['24h', '16:30', '24 horas (militar)']] as const).map(([key, example, desc]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => updateSettings({ timeFormat: key } as any)}
                                        className={`flex-1 py-2 px-4 rounded-md border text-sm transition-all ${
                                            ((settings as any).timeFormat || '12h') === key
                                                ? 'bg-primary text-white border-primary ring-2 ring-offset-1 ring-primary dark:ring-offset-neutral-800'
                                                : 'bg-white dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-600'
                                        }`}
                                    >
                                        <span className="block font-semibold tabular-nums">{example}</span>
                                        <span className="block text-[11px] opacity-75">{desc}</span>
                                    </button>
                                ))}
                            </div>
                            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Se aplica en toda la web para todos los usuarios, sin importar el idioma del navegador. Los campos para escoger hora usan el formato del navegador.</p>
                        </div>

                        <div>
                             <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('config.number_format')}</label>
                             <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {NUMBER_FORMATS.map(f => (
                                    <button
                                        key={f.key}
                                        type="button"
                                        onClick={() => updateSettings({ numberFormat: f.key })}
                                        className={`py-2 px-3 rounded-md border text-sm transition-all ${
                                            (settings.numberFormat || 'comma_decimal') === f.key
                                                ? 'bg-primary text-white border-primary ring-2 ring-offset-1 ring-primary dark:ring-offset-neutral-800'
                                                : 'bg-white dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200 border-neutral-300 dark:border-neutral-600 hover:bg-neutral-50 dark:hover:bg-neutral-600'
                                        }`}
                                    >
                                        <span className="block font-semibold tabular-nums">{f.example}</span>
                                        <span className="block text-[11px] opacity-75">{f.label}</span>
                                    </button>
                                ))}
                            </div>
                            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                                Separador de miles y de decimales en montos de toda la web, recibos, facturas y PDF. Ejemplo: {formatMoney(1338)} · {formatMoney(1250000)}
                            </p>
                        </div>

                    </div>
                </section>
                )}

                {/* Unidades de medida */}
                {sec === 'unidades' && (
                <section className="bg-white dark:bg-neutral-800 p-6 rounded-lg shadow-md">
                    <MeasurementUnitsSettings />
                </section>
                )}

                {/* Modo Emergencia (huracán) */}
                {sec === 'emergencia' && (
                <section className="bg-white dark:bg-neutral-800 p-6 rounded-lg shadow-md">
                    <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200 mb-4 flex items-center border-b pb-2 dark:border-neutral-700">
                        <ExclamationTriangleIcon className="w-5 h-5 mr-2 text-amber-500" />
                        <span>Modo Emergencia (huracán)</span>
                    </h2>
                    <div className={`flex items-center justify-between gap-4 p-4 rounded-lg border ${emergencyActive ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700' : 'bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700'}`}>
                        <div>
                            <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                                {emergencyActive ? '🟠 Modo Emergencia ACTIVO' : 'Modo Emergencia apagado'}
                            </p>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                                Con el modo activo, los productos marcados como <strong>“Exención de impuestos en emergencia”</strong> se venden <strong>sin IVU</strong> en toda la tienda (aplica a todas las cajas y colaboradores). Úsalo en periodos de emergencia declarada (ej. huracán).
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleToggleEmergency}
                            disabled={emergencyBusy}
                            className={`shrink-0 py-2 px-4 rounded-md text-sm font-bold text-white transition-all disabled:opacity-50 ${emergencyActive ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-500 hover:bg-amber-600'}`}
                        >
                            {emergencyBusy ? '...' : (emergencyActive ? 'Desactivar' : 'Activar')}
                        </button>
                    </div>
                    <p className="text-xs text-neutral-400 mt-2">
                        Marca qué productos aplican para la exención desde <strong>Productos → editar producto → “Aplicar Exención de Impuestos en Modo Emergencia”</strong>.
                    </p>
                </section>
                )}

                {/* Programa de lealtad */}
                {sec === 'lealtad' && (
                <section className="bg-white dark:bg-neutral-800 p-6 rounded-lg shadow-md">
                    <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200 mb-4 flex items-center border-b pb-2 dark:border-neutral-700">
                        ⭐ <span className="ml-2">Programa de Lealtad</span>
                    </h2>
                    <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer mb-3">
                        <input
                            type="checkbox"
                            checked={(settings.loyaltyPointsPerDollar ?? 0) > 0}
                            onChange={(e) => updateSettings({ loyaltyPointsPerDollar: e.target.checked ? ((settings.loyaltyPointsPerDollar ?? 0) > 0 ? settings.loyaltyPointsPerDollar : 1) : 0 })}
                            className="h-4 w-4"
                        />
                        Activar programa de lealtad
                    </label>
                    {(settings.loyaltyPointsPerDollar ?? 0) > 0 && (
                        <>
                            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Puntos por cada $1 de venta</label>
                            <input
                                type="number" min="0.1" step="0.1"
                                value={settings.loyaltyPointsPerDollar ?? 1}
                                onChange={(e) => updateSettings({ loyaltyPointsPerDollar: Math.max(0, parseFloat(e.target.value) || 0) })}
                                className={`${inputFormStyle} max-w-xs`}
                            />
                            <p className="text-xs text-neutral-500 mt-1">
                                Los puntos se acumulan al cliente al finalizar cada venta.
                                {' '}Ej. 1 = el cliente gana 1 punto por dólar; en una venta de $40 gana 40 puntos.
                            </p>
                        </>
                    )}
                </section>
                )}

                {/* Ponche y propinas */}
                {sec === 'ponche' && (
                <section className="bg-white dark:bg-neutral-800 p-6 rounded-lg shadow-md">
                    <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200 mb-4 flex items-center border-b pb-2 dark:border-neutral-700">
                        <ClockIcon className="w-6 h-6 mr-2 text-primary" /> <span>Ponche y propinas</span>
                    </h2>
                    <label className="flex items-start gap-3 text-sm text-neutral-700 dark:text-neutral-200 cursor-pointer">
                        <input type="checkbox" checked={!!settings.tipsOnClockOut} onChange={e => updateSettings({ tipsOnClockOut: e.target.checked } as any)} className="h-4 w-4 mt-0.5" />
                        <span>
                            <strong>Pedir propinas al ponchar la salida</strong>
                            <span className="block text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                                Al registrar la salida, meseros y colaboradores escriben las propinas del turno (en efectivo y en tarjeta). Se pueden dejar en blanco. Se ven por empleado y por día en Punto de Venta › Asistencia y en su PDF.
                            </span>
                        </span>
                    </label>
                </section>
                )}

                {/* Impuestos (IVU) */}
                {sec === 'impuestos' && (
                <section className="bg-white dark:bg-neutral-800 p-6 rounded-lg shadow-md">
                    <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200 mb-4 flex items-center border-b pb-2 dark:border-neutral-700">
                        🧾 <span className="ml-2">Impuestos (IVU)</span>
                    </h2>
                    {/* Activar impuestos (como WooCommerce). Desmarcado = negocio exento (taxExempt): apaga el IVU
                        en todo; las clases quedan guardadas para cuando se vuelva a activar. */}
                    <div className={`grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-x-6 gap-y-1 p-4 mb-4 rounded-lg border ${settings.taxExempt ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700' : 'border-neutral-200 dark:border-neutral-700'}`}>
                        <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-100 pt-0.5">Activar impuestos</span>
                        <div>
                            <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={!settings.taxExempt}
                                    onChange={(e) => updateSettings({ taxExempt: !e.target.checked } as any)}
                                    className="h-4 w-4"
                                />
                                Activar tasas de impuestos y sus cálculos
                            </label>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                                {settings.taxExempt
                                    ? 'Impuestos desactivados (negocio exento): no se suma IVU en ninguna factura, cobro de caja, pago recurrente ni estimado. Las clases de abajo quedan guardadas y vuelven a aplicar si los activa. No cambia facturas ni ventas ya hechas.'
                                    : 'Las tasas se configuran abajo y los impuestos se calculan en facturas, caja, pagos recurrentes y estimados. Desmárquelo si el negocio está exento de cobrar impuestos.'}
                            </p>
                        </div>
                    </div>
                    <div className={settings.taxExempt ? 'opacity-50 pointer-events-none select-none' : ''} aria-disabled={!!settings.taxExempt}>
                    <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200 mb-3">
                        <input
                            type="checkbox"
                            checked={!!settings.taxBreakdownEnabled}
                            onChange={(e) => {
                                // Al activar, persistir también las tasas efectivas (estándar PR si no había),
                                // para que el desglose no salga con municipal en $0 por tasas null en la BD.
                                if (e.target.checked) {
                                    updateSettings({
                                        taxBreakdownEnabled: true,
                                        taxStateRate: settings.taxStateRate ?? 0.105,
                                        taxMunicipalRate: settings.taxMunicipalRate ?? 0.01,
                                        taxReducedRate: settings.taxReducedRate ?? 0.06,
                                    });
                                } else {
                                    updateSettings({ taxBreakdownEnabled: false });
                                }
                            }}
                            className="h-4 w-4"
                        />
                        Desglosar IVU en <strong>Estatal / Municipal / Reducido</strong> (Puerto Rico)
                    </label>
                    <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200 mt-2 mb-2">Clases de impuesto</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
                        Como en WooCommerce: cada clase tiene su tasa (Estatal + Municipal) y cada producto escoge la suya. Las tres básicas siempre existen; puede agregar las que necesite.
                        {settings.taxBreakdownEnabled ? ' Con el desglose activo, el recibo muestra IVU Estatal, Municipal y Reducido según la clase de cada producto.' : ' Sin el desglose, el recibo muestra un solo IVU con la tasa total de cada producto.'}
                    </p>
                    <TaxClassesSettings />
                    <TaxRatesSettings />
                    </div>
                </section>
                )}

                {/* Recordatorios de cobro (clientes con crédito vencido) */}
                {sec === 'recordatorios' && (
                <section className="bg-white dark:bg-neutral-800 p-6 rounded-lg shadow-md">
                    <h2 className="text-xl font-semibold text-neutral-700 dark:text-neutral-200 mb-4 flex items-center border-b pb-2 dark:border-neutral-700">
                        📨 <span className="ml-2">Recordatorios de cobro</span>
                    </h2>
                    <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200 mb-3">
                        <input
                            type="checkbox"
                            checked={!!settings.creditReminderEnabled}
                            onChange={(e) => updateSettings({ creditReminderEnabled: e.target.checked })}
                            className="h-4 w-4"
                        />
                        Enviar avisos automáticos por correo a clientes con crédito vencido
                    </label>
                    {settings.creditReminderEnabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                            <div>
                                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Días de gracia tras el vencimiento</label>
                                <input type="number" min="0" step="1" value={settings.creditReminderDaysAfterDue ?? 0}
                                    onChange={(e) => updateSettings({ creditReminderDaysAfterDue: Math.max(0, parseInt(e.target.value) || 0) })}
                                    className={inputFormStyle} />
                                <p className="text-xs text-neutral-400 mt-1">Espera estos días después de la fecha de vencimiento antes del primer aviso.</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">Reenviar cada (días)</label>
                                <input type="number" min="1" step="1" value={settings.creditReminderRepeatDays ?? 7}
                                    onChange={(e) => updateSettings({ creditReminderRepeatDays: Math.max(1, parseInt(e.target.value) || 1) })}
                                    className={inputFormStyle} />
                                <p className="text-xs text-neutral-400 mt-1">Si sigue sin pagar, se vuelve a enviar cada tantos días.</p>
                            </div>
                        </div>
                    )}
                    <p className="text-xs text-neutral-500 mt-3">
                        Se envía un correo al cliente con el detalle de sus facturas a crédito vencidas y el saldo total. El envío corre automáticamente en segundo plano. <strong>WhatsApp</strong> requiere conectar un proveedor de mensajería (pendiente).
                    </p>
                </section>
                )}
            </div>
        </div>
    );
};
