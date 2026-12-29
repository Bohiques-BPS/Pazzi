
import React, { useState, useEffect, useCallback } from 'react';
import { deleteWithUndo } from '../../utils/deleteWithUndo';
import { Supplier } from '../../types';
import { useData } from '../../contexts/DataContext';
import { DataTable, TableColumn } from '../../components/DataTable';
import { SupplierFormModal } from './SupplierFormModal';
import { ConfirmationModal } from '../../components/Modal';
import { PlusIcon, EditIcon, DeleteIcon } from '../../components/icons';
import { BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { ImportModal, ImportFieldDef } from '../../components/ui/ImportModal';
import { suppliersService } from '../../services/suppliers';
import { useTranslation } from '../../contexts/GlobalSettingsContext';
import { toast } from 'react-hot-toast';
import { API_URL } from '../../services/api';
import { usePermissions } from '../../hooks/usePermissions';
import { NumericCatalogBanner, countCodeLike } from '../../components/ui/NumericCatalogBanner';

/** "S"/"N" del sistema anterior, "true"/"false", 1/0. undefined si la columna viene vacía. */
const legacyBool = (raw: any): boolean | undefined => {
    const v = String(raw ?? '').trim().toLowerCase();
    if (!v) return undefined;
    if (['s', 'si', 'sí', 'y', 'yes', 'true', '1', 'x', 'verdadero', 'activo'].includes(v)) return true;
    if (['n', 'no', 'false', '0', 'falso', 'inactivo'].includes(v)) return false;
    return undefined;
};

/** Descarta las máscaras vacías que deja el sistema anterior: "(   )   -     ". */
const legacyPhone = (raw: any): string | undefined => {
    const v = String(raw ?? '').trim();
    if (!v) return undefined;
    return v.replace(/\D/g, '').length >= 7 ? v : undefined;
};

/**
 * Campos de la importación de proveedores. Los `aliases` están puestos para que el archivo del
 * sistema anterior (Numero, ContNombre, RNCSup, TipoDeProds…) se auto-mapee sin tocar nada.
 * La llave del upsert es "Código (Numero)": sin ella el archivo se duplica en cada corrida.
 */
const SUPPLIER_IMPORT_FIELDS: ImportFieldDef[] = [
    { key: 'legacyCode', label: 'Código del proveedor', aliases: ['numero', 'numero de proveedor', 'codigo', 'code', 'supplier_code', 'id'] },
    { key: 'name', label: 'Nombre', required: true, aliases: ['nombre', 'name', 'proveedor', 'suplidor', 'company'] },
    { key: 'contactName', label: 'Persona de contacto', aliases: ['contnombre', 'contacto', 'contact', 'contact_name'] },
    { key: 'contactName2', label: 'Segundo contacto', aliases: ['cont2nombre', 'contacto2', 'contact2'] },
    { key: 'email', label: 'Email', aliases: ['email', 'correo', 'e-mail'] },
    { key: 'phone', label: 'Teléfono', aliases: ['telefono', 'phone', 'tel'], transform: legacyPhone },
    { key: 'phone2', label: 'Teléfono 2', aliases: ['telefono2', 'phone2', 'tel2'], transform: legacyPhone },
    { key: 'fax', label: 'Fax', aliases: ['fax'], transform: legacyPhone },
    { key: 'address', label: 'Dirección', aliases: ['direccion1', 'direccion', 'address', 'address1'] },
    { key: 'address2', label: 'Dirección (línea 2)', aliases: ['direccion2', 'address2'] },
    { key: 'city', label: 'Pueblo / Ciudad', aliases: ['pueblo', 'ciudad', 'city'] },
    { key: 'state', label: 'Estado', aliases: ['estado', 'state', 'provincia'] },
    { key: 'zip', label: 'Código postal', aliases: ['zipcode', 'zip', 'codigo postal', 'postcode'] },
    { key: 'country', label: 'País', aliases: ['pais', 'country'] },
    { key: 'accountNumber', label: 'Nº de cuenta con el proveedor', aliases: ['acc', 'cuenta', 'account', 'account_number'] },
    { key: 'taxId', label: 'RNC / ID fiscal', aliases: ['rncsup', 'rnc', 'taxid', 'ein', 'nif'] },
    { key: 'paymentTerms', label: 'Términos de pago', aliases: ['terminos', 'terms', 'payment_terms'] },
    { key: 'productTypes', label: 'Rubros que surte', aliases: ['tipodeprods', 'tipo de productos', 'rubro', 'categoria de productos'] },
    { key: 'isDistributor', label: 'Es distribuidor', type: 'boolean', aliases: ['distribuidor', 'distributor'], transform: legacyBool },
    { key: 'isActive', label: 'Activo', type: 'boolean', aliases: ['activo', 'active'], transform: legacyBool },
    { key: 'notes', label: 'Notas', aliases: ['notas', 'comentario', 'nota', 'notes', 'memo'] },
    { key: 'legacyBalance', label: 'Balance (histórico)', type: 'number', aliases: ['balance', 'saldo'] },
    { key: 'legacyPurchasesYTD', label: 'Compras del año (histórico)', type: 'number', aliases: ['comprasytd', 'compras', 'purchases_ytd'] },
    { key: 'legacyLastPurchase', label: 'Última compra (histórico)', type: 'date', aliases: ['ultimacompra', 'ultima compra', 'last_purchase'] },
];

export const SuppliersListPage: React.FC = () => {
    const { t } = useTranslation();
    const { suppliers, setSuppliers } = useData();
    // Crear / editar / eliminar requiere suppliers.manage; con solo "ver" la lista es de lectura.
    const { can } = usePermissions();
    const canManage = can('suppliers.manage');
    const [showFormModal, setShowFormModal] = useState(false);
    const [showImportModal, setShowImportModal] = useState(false);
    const [loadingData, setLoadingData] = useState(false);
    const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
    
    const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
    const [itemToDeleteId, setItemToDeleteId] = useState<string | null>(null);

    // Se usa al montar y otra vez al terminar una importación, para ver las filas nuevas.
    const loadSuppliers = useCallback(async () => {
        setLoadingData(true);
        try {
            const data = await suppliersService.getAll();
            if (Array.isArray(data)) setSuppliers(data as any);
        } catch (error) {
            console.error("Error al cargar proveedores:", error);
            toast.error(t('ecomx.suppliers.load_error'));
        } finally {
            setLoadingData(false);
        }
    }, [setSuppliers]);

    useEffect(() => { loadSuppliers(); }, [loadSuppliers]);

    // El backend ya devuelve solo los proveedores de este negocio.
    const filteredSuppliers = suppliers;

    const openModalForCreate = () => {
        setEditingSupplier(null);
        setShowFormModal(true);
    };

    const openModalForEdit = (supplier: Supplier) => {
        setEditingSupplier(supplier);
        setShowFormModal(true);
    };

    const requestDelete = (supplierId: string) => {
        setItemToDeleteId(supplierId);
        setShowDeleteConfirmModal(true);
    };

    const confirmDelete = () => {
        if (!itemToDeleteId) { setShowDeleteConfirmModal(false); return; }
        const id = itemToDeleteId;
        const item = suppliers.find(s => s.id === id);
        setItemToDeleteId(null);
        setShowDeleteConfirmModal(false);
        deleteWithUndo({
            label: t('entity.supplier'),
            optimisticRemove: () => setSuppliers(prev => prev.filter(s => s.id !== id)),
            restore: () => setSuppliers(prev => (item && !prev.some(s => s.id === id)) ? [item, ...prev] : prev),
            apiDelete: async () => {
                const res = await fetch(`${API_URL}/suppliers/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` } });
                if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || t('ecomx.suppliers.delete_error')); }
            },
            errorMessage: t('ecomx.suppliers.delete_error'),
        });
    };

    const columns: TableColumn<Supplier>[] = [
        { header: t('ecommerce.suppliers.col.code'), accessor: (s) => s.legacyCode || '—' },
        { header: t('ecommerce.suppliers.col.name'), accessor: 'name' },
        { header: t('ecommerce.suppliers.col.contact'), accessor: 'contactName' },
        { header: t('ecommerce.suppliers.col.email'), accessor: 'email' },
        { header: t('ecommerce.suppliers.col.phone'), accessor: 'phone' },
        { header: t('ecommerce.suppliers.col.city'), accessor: (s) => s.city || '—' },
        { header: t('ecommerce.suppliers.col.products'), accessor: (s) => s.productTypes || '—' },
    ];

    return (
        <div>
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">{t('ecommerce.suppliers.title')}</h1>
                {canManage && (
                    <div className="flex items-center gap-2">
                        <button onClick={() => setShowImportModal(true)} className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center`}>
                            {t('pmx.common.import')}
                        </button>
                        <button onClick={openModalForCreate} className={`${BUTTON_PRIMARY_SM_CLASSES} flex items-center`}>
                            <PlusIcon /> {t('ecommerce.suppliers.create')}
                        </button>
                    </div>
                )}
            </div>

            <NumericCatalogBanner count={countCodeLike(suppliers)} entity="supplier" />

            {loadingData && (
                <div className="flex justify-center items-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                    <span className="ml-3 text-neutral-600 dark:text-neutral-400">{t('ecomx.suppliers.loading')}</span>
                </div>
            )}

            <DataTable<Supplier> onRowClick={canManage ? openModalForEdit : undefined}
                data={filteredSuppliers}
                columns={columns}
                actions={canManage ? (supplier) => (
                    <>
                        <button onClick={() => openModalForEdit(supplier)} className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 p-1" aria-label={t('common.edit')}>
                            <EditIcon className="w-5 h-5" />
                        </button>
                        <button onClick={() => requestDelete(supplier.id)} className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 p-1" aria-label={t('common.delete')}>
                            <DeleteIcon className="w-5 h-5" />
                        </button>
                    </>
                ) : undefined}
            />
            <SupplierFormModal 
                isOpen={showFormModal} 
                onClose={() => setShowFormModal(false)} 
                supplier={editingSupplier} 
            />
            {showImportModal && (
                <ImportModal
                    isOpen={showImportModal}
                    onClose={() => setShowImportModal(false)}
                    title={t('ecomx.suppliers.import_title')}
                    fields={SUPPLIER_IMPORT_FIELDS}
                    onImport={(rows) => suppliersService.bulkImport(rows)}
                    onDone={loadSuppliers}
                />
            )}
            <ConfirmationModal
                isOpen={showDeleteConfirmModal}
                onClose={() => setShowDeleteConfirmModal(false)}
                onConfirm={confirmDelete}
                title={t('ecomx.confirm.delete_title')}
                message={(() => {
                    const name = suppliers.find(s => s.id === itemToDeleteId)?.name || '';
                    return name
                        ? t('confirm.delete.named_item', { item: t('confirm.delete.def.supplier'), name })
                        : t('confirm.delete.named', { item: t('confirm.delete.n.supplier') });
                })()}
                confirmButtonText={t('ecomx.confirm.delete_yes')}
            />
        </div>
    );
};
