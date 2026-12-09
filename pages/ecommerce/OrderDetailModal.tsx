

import React from 'react';
import { Order, CartItem } from '../../types'; // Adjusted path
import { Modal } from '../../components/Modal'; // Adjusted path
import { BUTTON_SECONDARY_SM_CLASSES, BUTTON_CLOSE_SM_CLASSES } from '../../constants'; // Adjusted path
import { CreditCardIcon, BanknotesIcon, AthMovilIcon } from '../../components/icons'; // Added icons
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { formatNumber } from '../../utils/numberFormat';

interface OrderDetailModalProps {
    isOpen: boolean;
    onClose: () => void;
    order: Order | null;
}

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({ isOpen, onClose, order }) => {
    const { t } = useTranslation();
    if (!isOpen || !order) return null;

    const formatCurrency = (amount: number) => `$${formatNumber(amount)}`;

    const getPaymentMethodIcon = (method: string) => {
        if (method?.toLowerCase().includes('tarjeta')) return <CreditCardIcon className="inline mr-1.5"/>;
        if (method?.toLowerCase().includes('ath móvil')) return <AthMovilIcon className="inline mr-1.5"/>;
        // Could add more specific icons for PayPal
        return <BanknotesIcon className="inline mr-1.5"/>; // Generic for others
    }

    return (
        <Modal isOpen={isOpen} onClose={onClose} title={t('ecomx.order_detail.title', { id: order.id.substring(0, 8) })} size="xl">
            <div className="space-y-4 text-sm text-neutral-700 dark:text-neutral-200">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <h3 className="font-semibold text-primary mb-1">{t('ecomx.order_detail.client_info')}</h3>
                        <p><strong>{t('common.name')}:</strong> {order.clientName}</p>
                        <p><strong>{t('common.email')}:</strong> {order.clientEmail}</p>
                        <p><strong>{t('ecomx.order_detail.shipping_address')}:</strong> {order.shippingAddress}</p>
                    </div>
                    <div>
                        <h3 className="font-semibold text-primary mb-1">{t('ecomx.order_detail.order_info')}</h3>
                        <p><strong>{t('common.date')}:</strong> {new Date(order.date).toLocaleString('es-ES')}</p>
                        <p><strong>{t('common.status')}:</strong> <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            order.status === 'Pendiente' ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-600 dark:text-yellow-100' :
                            order.status === 'Enviado' ? 'bg-blue-100 text-blue-700 dark:bg-blue-700 dark:text-blue-100' :
                            order.status === 'Completado' ? 'bg-green-100 text-green-700 dark:bg-green-700 dark:text-green-100' :
                            'bg-red-100 text-red-700 dark:bg-red-600 dark:text-red-100'
                        }`}>{order.status}</span></p>
                        <p className="flex items-center">
                            <strong className="mr-1">{t('ecomx.order_detail.payment_method')}:</strong>
                            {getPaymentMethodIcon(order.paymentMethod)}
                            {order.paymentMethod || t('ecomx.common.not_specified')}
                        </p>
                        {(order as any).taxAmount != null && (
                            <p className="text-sm text-neutral-600 dark:text-neutral-300">
                                Subtotal {formatCurrency((order as any).subtotalAmount ?? (order.totalAmount - (order as any).taxAmount))} · Impuesto {formatCurrency((order as any).taxAmount)}
                                {((order as any).state || (order as any).country) && <span className="text-neutral-500"> ({[(order as any).state, (order as any).country].filter(Boolean).join(', ')})</span>}
                            </p>
                        )}
                        <p><strong>{t('ecomx.order_detail.total_amount')}:</strong> <span className="font-bold text-green-600 dark:text-green-400">{formatCurrency(order.totalAmount)}</span></p>
                    </div>
                </div>

                <div>
                    <h3 className="font-semibold text-primary mb-2 pt-3 border-t dark:border-neutral-700">{t('ecommerce.supplier_orders.form.items')}</h3>
                    {order.items.length > 0 ? (
                        <div className="max-h-60 overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-neutral-300 dark:scrollbar-thumb-neutral-600">
                            <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-700">
                                <thead className="bg-neutral-50 dark:bg-neutral-900">
                                    <tr>
                                        <th className="px-3 py-2 text-left text-xs font-medium text-neutral-500 dark:text-neutral-300 uppercase">{t('ecommerce.supplier_orders.form.item_product')}</th>
                                        <th className="px-3 py-2 text-right text-xs font-medium text-neutral-500 dark:text-neutral-300 uppercase">{t('ecommerce.supplier_orders.form.item_quantity')}</th>
                                        <th className="px-3 py-2 text-right text-xs font-medium text-neutral-500 dark:text-neutral-300 uppercase">{t('ecomx.order_detail.unit_price')}</th>
                                        <th className="px-3 py-2 text-right text-xs font-medium text-neutral-500 dark:text-neutral-300 uppercase">{t('ecomx.common.subtotal')}</th>
                                    </tr>
                                </thead>
                                <tbody className="bg-white dark:bg-neutral-800 divide-y divide-neutral-200 dark:divide-neutral-700">
                                    {order.items.map((item: CartItem) => (
                                        <tr key={item.id}>
                                            <td className="px-3 py-2 whitespace-nowrap">{item.name}</td>
                                            <td className="px-3 py-2 whitespace-nowrap text-right">{item.quantity}</td>
                                            <td className="px-3 py-2 whitespace-nowrap text-right">{formatCurrency(item.unitPrice)}</td>
                                            <td className="px-3 py-2 whitespace-nowrap text-right">{formatCurrency(item.quantity * item.unitPrice)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p>{t('ecomx.order_detail.no_items')}</p>
                    )}
                </div>

                <div className="flex justify-end pt-4">
                    <button onClick={onClose} className={BUTTON_CLOSE_SM_CLASSES}>{t('ecomx.common.close')}</button>
                </div>
            </div>
        </Modal>
    );
};