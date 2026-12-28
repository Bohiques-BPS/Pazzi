
import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { deleteWithUndo } from '../../utils/deleteWithUndo';
import { Product, ProductFormData, Category, UserRole } from '../../types'; 
import { useData } from '../../contexts/DataContext'; 
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation } from '../../contexts/GlobalSettingsContext'; // Imported useTranslation
import { DataTable, TableColumn } from '../../components/DataTable'; 
import { ProductFormModal } from './ProductFormModal';
import { CameraScanModal } from '../../components/ui/CameraScanModal';
import { ConfirmationModal } from '../../components/Modal'; 
import { ProductCard } from '../../components/cards/ProductCard'; 
import { PlusIcon, EditIcon, DeleteIcon, Squares2X2Icon, ListBulletIcon, Cog6ToothIcon, CameraIcon } from '../../components/icons';
import { INPUT_SM_CLASSES, BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES, inputFormStyle } from '../../constants'; 
import { InventoryHistoryModal } from '../../components/ui/InventoryHistoryModal';
import { StockAdjustmentModal } from '../../components/forms/StockAdjustmentModal';
import { ImportModal, type ImportFieldDef } from '../../components/ui/ImportModal';
import { stripHtml, firstImageUrl, categoryFromPath, departmentFromPath, statusToActive, priceOf } from '../../utils/wpImport';
import { ProductReportsModal } from './ProductReportsModal';
import { ADVANCED_PRODUCT_FIELDS } from '../../config/advancedProductFields';
import { productsService, normalizeProductFromApi } from '../../services/products';
import { usePermissions } from '../../hooks/usePermissions';
import { API_URL } from '../../services/api';
import logo from '../../assets/logo.png';
import { toast } from 'react-hot-toast';
import { printBarcodeLabel } from '../../services/labelPrinter';
import { thumbUrl } from '../../utils/imageThumb';

// Campos importables de producto + alias para el auto-mapeo heurístico de columnas.
// categoryName / departmentName / supplierName se resuelven por NOMBRE en el backend
// (crea la categoría/división/proveedor si no existe y enlaza el id al producto).
const PRODUCT_IMPORT_FIELDS: ImportFieldDef[] = [
    // Alias/transformaciones incluyen columnas de WooCommerce (post_title, tax:product_cat, images, etc.).
    { key: 'name', label: 'Nombre', required: true, aliases: ['descripcion', 'producto', 'articulo', 'item', 'nombre producto', 'post_title', 'title'] },
    { key: 'categoryName', label: 'Categoría (por nombre)', createsByName: true, aliases: ['categoria', 'category', 'rubro', 'tax:product_cat', 'product_cat'], transform: categoryFromPath },
    { key: 'departmentName', label: 'División / Departamento', createsByName: true, aliases: ['division', 'departamento', 'department', 'tax:product_cat', 'product_cat'], transform: departmentFromPath },
    { key: 'supplierName', label: 'Proveedor (por nombre)', createsByName: true, aliases: ['suplidor1', 'suplidor', 'proveedor', 'supplier', 'tax:product_brand', 'product_brand', 'marca'] },
    { key: 'unitPrice', label: 'Precio de venta', type: 'number', aliases: ['precioventa', 'precio venta', 'precio', 'pvp', 'venta', 'price', 'regular_price', 'sale_price'], transform: priceOf },
    { key: 'costPrice', label: 'Costo', type: 'number', aliases: ['costoreal', 'costo real', 'costo', 'cost'] },
    { key: 'initialStock', label: 'Stock inicial', type: 'number', aliases: ['balanceinicial', 'balance inicial', 'stock inicial', 'existencia', 'cantidad', 'stock'] },
    { key: 'sku', label: 'SKU / Referencia', aliases: ['referencia', 'sku', 'codigo interno', 'ref', 'clave'] },
    { key: 'barcode13Digits', label: 'Código de barras', aliases: ['barcode', 'codigo barras', 'ean', 'upc', 'bcde13', 'codigo', 'meta:_global_unique_id', 'global_unique_id'] },
    { key: 'barcode2', label: 'Código de barras 2', aliases: ['barcode2', 'codigo barras 2'] },
    { key: 'chainCode', label: 'Código de cadena', aliases: ['bccadena', 'codigo cadena', 'chain'] },
    { key: 'family', label: 'Familia', aliases: ['familia', 'family'] },
    { key: 'manufacturer', label: 'Marca / Fabricante', aliases: ['marca', 'fabricante', 'manufacturer', 'brand', 'tax:product_brand'] },
    { key: 'physicalLocation', label: 'Localización', aliases: ['localizacion', 'ubicacion', 'location'] },
    { key: 'weight', label: 'Peso', type: 'number', aliases: ['peso', 'weight'] },
    { key: 'imageUrl', label: 'Imagen (URL)', aliases: ['imagen', 'image', 'images', 'thumbnail', 'foto'], transform: firstImageUrl },
    { key: 'description', label: 'Descripción larga', aliases: ['longdesc', 'descripcion larga', 'detalle', 'post_content', 'post_excerpt', 'content'], transform: stripHtml },
    { key: 'isActive', label: 'Activo', type: 'boolean', aliases: ['activo', 'active', 'post_status', 'status', 'stock_status'], transform: statusToActive },
    { key: 'isService', label: 'Es servicio', type: 'boolean', aliases: ['esservicio', 'es servicio', 'servicio', 'service'] },
    { key: 'creationDate', label: 'Fecha de creación', type: 'date', aliases: ['fechacreado', 'fecha creado', 'creado', 'post_date'] },
    // Campos avanzados (config compartido con el formulario).
    ...ADVANCED_PRODUCT_FIELDS.map(f => ({
        key: f.key,
        label: f.label,
        type: (f.type === 'text' ? 'string' : f.type) as 'string' | 'number' | 'boolean' | 'date',
        aliases: f.aliases,
    })),
];

export const ProductsListPage: React.FC = () => {
    const { t } = useTranslation(); // Use hook
    const { setProducts, categories: dynamicCategories, branches, departments, suppliers } = useData();
    const { currentUser } = useAuth();
    const { can } = usePermissions();
    // Página actual del catálogo (paginada en el servidor). Es estado LOCAL: antes se escribía en
    // DataContext.products y reemplazaba el catálogo global por solo 24 productos (POS, proyectos,
    // etc. se quedaban con esa página).
    const [products, setPageProducts] = useState<Product[]>([]);
    
    const [showFormModal, setShowFormModal] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    const [searchParams, setSearchParams] = useSearchParams();
    const [showScanner, setShowScanner] = useState(false);
    const [loadingData, setLoadingData] = useState(false);
    const [showImportModal, setShowImportModal] = useState(false);
    const [showReportsModal, setShowReportsModal] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [migratingImages, setMigratingImages] = useState(false);

    const handleMigrateImages = async () => {
        setMigratingImages(true);
        try {
            const res = await productsService.migrateImagesToCloudinary();
            toast.success(t('pmx.product.migrate_done_all', { p: res.migrated, c: res.categoriesMigrated, logo: res.logoMigrated ? '✓' : '—' }));
            setRefreshKey(k => k + 1); // recargar para ver las imágenes desde Cloudinary
        } catch (err: any) {
            toast.error(err?.message || t('pmx.product.migrate_error'));
        } finally {
            setMigratingImages(false);
        }
    };
    
    const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
    const [itemToDeleteId, setItemToDeleteId] = useState<string | null>(null);

    const [showHistoryModal, setShowHistoryModal] = useState(false);
    const [productForHistory, setProductForHistory] = useState<Product | null>(null);
    
    const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
    const [productToAdjust, setProductToAdjust] = useState<Product | null>(null);
    const [branchForAdjustment, setBranchForAdjustment] = useState<string | null>(null);

    const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
    const [selectedDepartment, setSelectedDepartment] = useState<string>('Todos');
    const [selectedSupplier, setSelectedSupplier] = useState<string>('Todos');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'out'>('all');
    // Solo productos con "pedir precio manual al vender" (para revisar/corregir los marcados por error).
    const [manualOnly, setManualOnly] = useState(false);
    const [bulkManualBusy, setBulkManualBusy] = useState(false);
    const [showClearAllManual, setShowClearAllManual] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const PAGE_SIZE = 24;

    // Selección múltiple (checkbox en las tarjetas) + eliminación en bloque.
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [bulkDeleting, setBulkDeleting] = useState(false);
    const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
    const toggleSelect = (id: string) => setSelectedIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });
    const clearSelection = () => setSelectedIds(new Set());

    // Debounce de la búsqueda para no pegarle al backend en cada tecla.
    useEffect(() => {
        const id = setTimeout(() => setDebouncedSearch(searchTerm), 350);
        return () => clearTimeout(id);
    }, [searchTerm]);

    // Al cambiar cualquier filtro, volver a la página 1 y limpiar la selección.
    useEffect(() => { setCurrentPage(1); setSelectedIds(new Set()); }, [debouncedSearch, selectedCategory, selectedDepartment, selectedSupplier, statusFilter, stockFilter, manualOnly]);

    // Quitar "precio manual" a TODOS los productos que lo tienen (no solo esta página).
    const handleClearAllManual = async () => {
        setBulkManualBusy(true);
        try {
            const res = await productsService.clearAllManualPrice();
            toast.success(`Precio manual quitado a ${res.updated} producto(s)`);
            setShowClearAllManual(false);
            clearSelection();
            setRefreshKey(k => k + 1);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo actualizar');
        } finally {
            setBulkManualBusy(false);
        }
    };

    const handleBulkClearManual = async () => {
        const ids = Array.from(selectedIds);
        if (ids.length === 0) return;
        setBulkManualBusy(true);
        try {
            const res = await productsService.bulkManualPrice(ids, false);
            toast.success(`Precio manual quitado a ${res.updated} producto(s)`);
            clearSelection();
            setRefreshKey(k => k + 1);
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo actualizar');
        } finally {
            setBulkManualBusy(false);
        }
    };
    // Al cambiar de página también se limpia la selección (las tarjetas cambian).
    useEffect(() => { setSelectedIds(new Set()); }, [currentPage]);

    const handleBulkDelete = async () => {
        const ids = Array.from(selectedIds);
        if (ids.length === 0) return;
        setBulkDeleting(true);
        try {
            const res = await productsService.bulkDelete(ids);
            const skippedIds = new Set((res.skipped || []).map(s => s.id));
            setPageProducts(prev => prev.filter(p => skippedIds.has(p.id) || !ids.includes(p.id)));
            setTotalCount(c => Math.max(0, c - (res.deleted || 0)));
            clearSelection();
            setShowBulkDeleteConfirm(false);
            if (res.deleted > 0) toast.success(t('pmx.product.bulk_deleted', { n: res.deleted }));
            if (res.skippedCount > 0) toast.error(t('pmx.product.bulk_skipped', { n: res.skippedCount }));
        } catch (err: any) {
            toast.error(err?.message || t('pmx.product.delete_error'));
        } finally {
            setBulkDeleting(false);
        }
    };

    // Productos de la página actual (estado local, ver arriba).
    const globalProducts = products;

    // Reemplaza/actualiza un producto en la página local (tras guardar o ajustar stock).
    const upsertPageProduct = (updated: Product) => {
        setPageProducts(prev => prev.some(p => p.id === updated.id)
            ? prev.map(p => p.id === updated.id ? { ...p, ...updated } : p)
            : [updated, ...prev]);
    };

    const activeBranches = useMemo(() => branches.filter(b => b.isActive), [branches]);
    // El backend ya devuelve solo las categorías del negocio; filtrar por currentUser.id escondía
    // las categorías (storeOwnerId = gerente) a los colaboradores.
    const availableCategories = dynamicCategories;

    // Carga de datos real desde el backend
    useEffect(() => {
        const fetchProducts = async () => {
            setLoadingData(true);
            try {
                // Paginación + búsqueda + categoría del lado del servidor (soporta catálogos grandes).
                const params = new URLSearchParams();
                params.set('page', String(currentPage));
                params.set('limit', String(PAGE_SIZE));
                if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
                if (selectedCategory !== 'Todos') {
                    const cat = dynamicCategories.find(c => c.name === selectedCategory);
                    if (cat) params.set('categoryId', cat.id);
                }
                if (selectedDepartment !== 'Todos') params.set('departmentId', selectedDepartment);
                if (selectedSupplier !== 'Todos') params.set('supplierId', selectedSupplier);
                if (statusFilter !== 'all') params.set('isActive', statusFilter === 'active' ? 'true' : 'false');
                if (stockFilter !== 'all') params.set('stockStatus', stockFilter);
                if (manualOnly) params.set('manualPrice', 'true');
                const response = await fetch(`${API_URL}/products?${params.toString()}`, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}`
                    }
                });
                const data = await response.json();
                const total = Number(response.headers.get('X-Total-Count'));
                setTotalCount(Number.isFinite(total) ? total : 0);

                if (Array.isArray(data)) {
                    // Normalizamos (categoría como nombre, skus string[], customSpecs → customSpecifications).
                    setPageProducts(data.map(normalizeProductFromApi) as Product[]);
                }
            } catch (error) {
                console.error("Error al cargar productos:", error);
                toast.error(t('pmx.product.load_error'));
            } finally {
                setLoadingData(false);
            }
        };
        fetchProducts();
    }, [refreshKey, currentPage, debouncedSearch, selectedCategory, selectedDepartment, selectedSupplier, statusFilter, stockFilter, manualOnly, dynamicCategories]);


    const openModalForCreate = () => {
        setEditingProduct(null);
        setShowFormModal(true);
    };
    // Apertura directa del formulario de creación desde "+ Nuevo" del navbar (?new=1).
    useEffect(() => {
        if (searchParams.get('new') !== '1') return;
        openModalForCreate();
        searchParams.delete('new');
        setSearchParams(searchParams, { replace: true });
    }, [searchParams]); // eslint-disable-line
    // Abrir un producto para editar desde el buscador global (?edit=<id>).
    // Si el producto no está en la página actual, se pide al backend.
    useEffect(() => {
        const editId = searchParams.get('edit');
        if (!editId) return;
        searchParams.delete('edit');
        setSearchParams(searchParams, { replace: true });
        const p = products.find(x => x.id === editId);
        if (p) { openModalForEdit(p); return; }
        productsService.getByIdNormalized(editId)
            .then(found => { if (found) openModalForEdit(found as Product); })
            .catch(() => toast.error(t('pmx.product.load_error')));
    }, [searchParams]); // eslint-disable-line

    // Permisos por rol (MANAGER siempre; EMPLOYEE según products.edit/products.delete). Antes se exigía
    // product.storeOwnerId === ADMIN_USER_ID || === currentUser.id, lo que bloqueaba a colaboradores.
    const openModalForEdit = (product: Product) => {
        if (can('products.edit')) {
            setEditingProduct(product);
            setShowFormModal(true);
        } else {
            toast.error(t('pmx.product.no_permission_edit'));
        }
    };

    // Escanear un código → buscar el producto (código de barras / SKU / nombre) y abrir su edición.
    const handleScan = (raw: string) => {
        const code = String(raw || '').trim();
        setShowScanner(false);
        if (!code) return;
        const c = code.toLowerCase();
        const found = globalProducts.find(p =>
            (p as any).barcode13Digits === code || (p as any).barcode2 === code ||
            (Array.isArray(p.skus) && p.skus.some((s: any) => String(s).toLowerCase() === c)) ||
            p.name.toLowerCase() === c
        );
        if (found) openModalForEdit(found);
        else toast.error(t('pmx.product.scan_not_found', { code }) || `No se encontró un producto para: ${code}`);
    };

    const requestDelete = (productId: string) => {
        if (can('products.delete')) {
            setItemToDeleteId(productId);
            setShowDeleteConfirmModal(true);
        } else {
            toast.error(t('pmx.product.no_permission_delete'));
        }
    };
    
    const openHistoryModal = (product: Product) => {
        setProductForHistory(product);
        setShowHistoryModal(true);
    };
    
    const openAdjustmentModal = (product: Product, branchId: string) => {
        setProductToAdjust(product);
        setBranchForAdjustment(branchId);
        setShowAdjustmentModal(true);
    };

    const confirmDelete = () => {
        if (!itemToDeleteId) { setShowDeleteConfirmModal(false); return; }
        const id = itemToDeleteId;
        const item = products.find(p => p.id === id);
        setItemToDeleteId(null);
        setShowDeleteConfirmModal(false);
        deleteWithUndo({
            label: t('entity.product'),
            optimisticRemove: () => {
                setPageProducts(prev => prev.filter(p => p.id !== id));
                setProducts(prev => prev.filter(p => p.id !== id));
            },
            restore: () => setPageProducts(prev => (item && !prev.some(p => p.id === id)) ? [item, ...prev] : prev),
            apiDelete: async () => {
                const res = await fetch(`${API_URL}/products/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` } });
                if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || t('pmx.product.delete_error')); }
            },
            errorMessage: t('pmx.product.delete_error'),
        });
    };

    // El backend ya devuelve la página filtrada por búsqueda/categoría → usamos los datos tal cual.
    const filteredProducts = globalProducts;
    const paginatedCardProducts = globalProducts;
    const totalCardPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

    const tableColumns = useMemo((): TableColumn<Product>[] => {
        const staticColumns: TableColumn<Product>[] = [
            { 
                header: t('Image'), 
                accessor: (product) => (
                    <div className="w-10 h-10 rounded overflow-hidden bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center mx-auto">
                        {product.imageUrl ? (
                            <img 
                                src={thumbUrl(product.imageUrl.startsWith('http') 
                                    ? product.imageUrl
                                    : `${API_URL.replace('/api', '')}${product.imageUrl.startsWith('/') ? '' : '/'}${product.imageUrl}`, 40)} loading="lazy" decoding="async" 
                                alt={product.name}
                                className="w-full h-full object-cover"
                                onError={(e) => { const t = e.target as HTMLImageElement; if (!t.dataset.fallback) { t.dataset.fallback = '1'; t.src = logo; t.className = 'w-full h-full object-contain p-1 opacity-60'; } }}
                            />
                        ) : (
                            <img src={logo} alt="" className="w-full h-full object-contain p-1 opacity-50" />
                        )}
                    </div>
                ),
                className: 'w-16 text-center'
            },
            { header: t('product.field.name'), accessor: 'name', className: 'font-medium min-w-[150px]', noWrap: false },
            { header: 'SKU', accessor: (p) => {
                const firstSku = p.skus?.[0];
                return typeof firstSku === 'object' ? (firstSku as any).sku : (firstSku || 'N/A');
            }},
            { header: t('product.field.category'), accessor: (p) => (p.category as any)?.name ?? p.category ?? 'N/A' },
        ];

        const branchColumns: TableColumn<Product>[] = activeBranches.map(branch => ({
            header: branch.name,
            accessor: (product) => {
                const stockQty = product.stockByBranch.find(sb => sb.branchId === branch.id)?.quantity ?? 0;
                return (
                    <div className="flex items-center justify-end space-x-1">
                        <span>{stockQty}</span>
                        <button onClick={() => openAdjustmentModal(product, branch.id)} className="p-0.5 text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300" title={t('pmx.product.adjust_stock_in', { branch: branch.name })}>
                            <Cog6ToothIcon className="w-4 h-4" />
                        </button>
                    </div>
                );
            },
            className: 'text-right',
            sortable: true,
            sortKey: `branch-${branch.id}`,
            sortValue: (product) => product.stockByBranch.find(sb => sb.branchId === branch.id)?.quantity ?? 0,
        }));

        const totalStockColumn: TableColumn<Product>[] = [{
            header: t('product.stock_total'),
            accessor: (product) => product.stockByBranch.reduce((sum, sb) => sum + sb.quantity, 0),
            className: 'text-right font-semibold',
            sortable: true,
            sortKey: 'totalStock',
            sortValue: (product) => product.stockByBranch.reduce((sum, sb) => sum + sb.quantity, 0),
        }];
        
        return [...staticColumns, ...branchColumns, ...totalStockColumn];
    }, [activeBranches, t]); // Added t dependency
    
    return (
        <div>
            <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-3">
                <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">{t('product.list.title')} {totalCount > 0 && <span className="text-base font-normal text-neutral-500">({totalCount})</span>}</h1>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end min-w-0">
                    <input 
                        type="text" 
                        placeholder={t('pmx.product.search_ph')}
                        value={searchTerm}
                        onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1);}}
                        className={`${INPUT_SM_CLASSES} flex-grow`}
                        aria-label={t('pmx.product.search_aria')}
                    />
                     <div className="flex items-center bg-neutral-200 dark:bg-neutral-700 p-0.5 rounded-md">
                        <button onClick={() => setViewMode('card')} className={`p-1.5 rounded-md ${viewMode === 'card' ? 'bg-primary text-white shadow' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-600'}`} aria-label={t('pmx.product.view_cards')}><Squares2X2Icon className="w-5 h-5"/></button>
                        <button onClick={() => setViewMode('table')} className={`p-1.5 rounded-md ${viewMode === 'table' ? 'bg-primary text-white shadow' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-600'}`} aria-label={t('pmx.product.view_table')}><ListBulletIcon className="w-5 h-5"/></button>
                    </div>
                    <button
                        onClick={() => setShowReportsModal(true)}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center flex-shrink-0`}
                        title={t('pmx.product.view_reports_title')}
                    >
                       📊 {t('pmx.product.view_reports')}
                    </button>
                    <button
                        onClick={() => setShowImportModal(true)}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center flex-shrink-0`}
                        title={t('pmx.product.import_title')}
                    >
                       📥 {t('pmx.common.import')}
                    </button>
                    <button
                        onClick={handleMigrateImages}
                        disabled={migratingImages}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center flex-shrink-0 disabled:opacity-50`}
                        title={t('pmx.product.migrate_title')}
                    >
                       {migratingImages ? '…' : `☁️ ${t('pmx.product.migrate_btn')}`}
                    </button>
                    <button
                        onClick={() => setShowScanner(true)}
                        className={`${BUTTON_SECONDARY_SM_CLASSES} flex items-center flex-shrink-0`}
                        title={t('pmx.product.scan_title') || 'Escanear un producto para editarlo'}
                    >
                       <CameraIcon className="w-5 h-5 mr-1" /> {t('pmx.product.scan') || 'Escanear'}
                    </button>
                    <button
                        onClick={openModalForCreate}
                        className={`${BUTTON_PRIMARY_SM_CLASSES} flex items-center flex-shrink-0`}
                    >
                       <PlusIcon className="w-5 h-5"/> {t('product.list.add')}
                    </button>
                </div>
            </div>

            {/* Barra de filtros por columna (server-side) */}
            <div className="flex flex-wrap items-center gap-2 mb-4">
                <span className="text-sm font-medium text-neutral-500 dark:text-neutral-400">{t('pmx.common.filters_label')}</span>
                <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className={INPUT_SM_CLASSES}
                    aria-label={t('pmx.product.filter_category')}
                >
                    <option value="Todos">{t('pmx.product.category_all')}</option>
                    {availableCategories.map(cat => <option key={cat.id} value={cat.name}>{cat.name}</option>)}
                </select>
                <select
                    value={selectedDepartment}
                    onChange={(e) => setSelectedDepartment(e.target.value)}
                    className={INPUT_SM_CLASSES}
                    aria-label={t('pmx.product.filter_department')}
                >
                    <option value="Todos">{t('pmx.product.department_all')}</option>
                    {departments.map(dep => <option key={dep.id} value={dep.id}>{dep.name}</option>)}
                </select>
                <select
                    value={selectedSupplier}
                    onChange={(e) => setSelectedSupplier(e.target.value)}
                    className={INPUT_SM_CLASSES}
                    aria-label={t('pmx.product.filter_supplier')}
                >
                    <option value="Todos">{t('pmx.product.supplier_all')}</option>
                    {suppliers.map(sup => <option key={sup.id} value={sup.id}>{sup.name}</option>)}
                </select>
                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                    className={INPUT_SM_CLASSES}
                    aria-label={t('pmx.product.filter_status')}
                >
                    <option value="all">{t('pmx.product.status_all')}</option>
                    <option value="active">{t('pmx.product.status_active')}</option>
                    <option value="inactive">{t('pmx.product.status_inactive')}</option>
                </select>
                <select
                    value={stockFilter}
                    onChange={(e) => setStockFilter(e.target.value as 'all' | 'in' | 'out')}
                    className={INPUT_SM_CLASSES}
                    aria-label={t('pmx.product.filter_stock')}
                >
                    <option value="all">{t('pmx.product.stock_all')}</option>
                    <option value="in">{t('pmx.product.stock_in')}</option>
                    <option value="out">{t('pmx.product.stock_out')}</option>
                </select>
                <label className="flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-300 cursor-pointer flex-shrink-0">
                    <input type="checkbox" checked={manualOnly} onChange={e => setManualOnly(e.target.checked)} className="h-4 w-4" />
                    Con precio manual
                </label>
                {(selectedCategory !== 'Todos' || selectedDepartment !== 'Todos' || selectedSupplier !== 'Todos' || statusFilter !== 'all' || stockFilter !== 'all' || manualOnly) && (
                    <button
                        onClick={() => { setSelectedCategory('Todos'); setSelectedDepartment('Todos'); setSelectedSupplier('Todos'); setStatusFilter('all'); setStockFilter('all'); setManualOnly(false); }}
                        className="text-sm text-primary hover:underline flex-shrink-0"
                    >
                        {t('pmx.common.clear_filters')}
                    </button>
                )}
            </div>

            {loadingData && (
                <div className="flex justify-center items-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                    <span className="ml-3 text-neutral-600 dark:text-neutral-400">{t('pmx.product.loading')}</span>
                </div>
            )}

            {!loadingData && viewMode === 'card' ? (
                <>
                    {/* Barra superior: conteo, o acciones cuando hay productos seleccionados. */}
                    <div className="flex items-center justify-between gap-2 mb-3 min-h-[2.25rem]">
                        {selectedIds.size > 0 ? (
                            <div className="flex items-center gap-3 flex-wrap">
                                <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{t('pmx.product.selected_count', { n: selectedIds.size })}</span>
                                <button onClick={() => setShowBulkDeleteConfirm(true)} className="inline-flex items-center gap-1 text-sm font-medium text-red-600 dark:text-red-400 hover:text-red-700">
                                    <DeleteIcon className="w-4 h-4" /> {t('pmx.product.delete_selected')}
                                </button>
                                <button onClick={handleBulkClearManual} disabled={bulkManualBusy} className="text-sm font-medium text-primary hover:underline disabled:opacity-50">
                                    Quitar precio manual
                                </button>
                                <button onClick={clearSelection} className="text-sm text-neutral-500 dark:text-neutral-400 hover:underline">{t('pmx.product.clear_selection')}</button>
                            </div>
                        ) : (
                            paginatedCardProducts.length > 0 && (
                                <div className="flex items-center gap-3">
                                    <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('pmx.product.showing_count', { shown: paginatedCardProducts.length, total: totalCount })}</p>
                                    {manualOnly && (
                                        <>
                                            <button onClick={() => setSelectedIds(new Set(paginatedCardProducts.map(p => p.id)))} className="text-sm text-primary hover:underline">
                                                Seleccionar esta página
                                            </button>
                                            <button onClick={() => setShowClearAllManual(true)} className="text-sm font-medium text-red-600 dark:text-red-400 hover:underline">
                                                Quitar precio manual a todos
                                            </button>
                                        </>
                                    )}
                                </div>
                            )
                        )}
                    </div>
                    {paginatedCardProducts.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                            {paginatedCardProducts.map(product => (
                                <ProductCard
                                    key={product.id}
                                    product={product}
                                    onEdit={openModalForEdit}
                                    onRequestDelete={requestDelete}
                                    onAdjustStock={openAdjustmentModal}
                                    onViewHistory={openHistoryModal}
                                    selected={selectedIds.has(product.id)}
                                    onToggleSelect={toggleSelect}
                                />
                            ))}
                        </div>
                    ) : (
                        <p className="text-center text-neutral-500 dark:text-neutral-400 py-8">{t('pmx.product.none_found')}</p>
                    )}
                    {totalCardPages > 1 && (
                        <div className="mt-6 flex justify-center items-center space-x-2">
                            <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.previous')}</button>
                            <span className="text-sm text-neutral-600 dark:text-neutral-300">{t('common.page_of', { current: currentPage, total: totalCardPages })}</span>
                            <button onClick={() => setCurrentPage(p => Math.min(totalCardPages, p + 1))} disabled={currentPage === totalCardPages} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.next')}</button>
                        </div>
                    )}
                </>
            ) : !loadingData && (
                <>
                 <DataTable<Product> searchable={false} onRowClick={openModalForEdit}
                    data={filteredProducts}
                    columns={tableColumns}
                    actions={(product) => (
                        <div className="flex space-x-1">
                            <button onClick={() => openModalForEdit(product)} className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 p-1" aria-label={t('pmx.product.edit_name', { name: product.name })}><EditIcon className="w-5 h-5" /></button>
                            <button
                                onClick={() => printBarcodeLabel(product).then(() => toast.success(t('pmx.product.label_sent_short'))).catch(err => toast.error(err?.message || t('pmx.product.label_print_failed')))}
                                className="text-teal-600 dark:text-teal-400 hover:text-teal-800 dark:hover:text-teal-300 p-1 text-base leading-none"
                                title={t('pmx.product.print_barcode_of', { name: product.name })}
                                aria-label={t('pmx.product.print_barcode_of', { name: product.name })}
                            >🏷️</button>
                            <button onClick={() => openHistoryModal(product)} className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 p-1" aria-label={t('pmx.product.view_movements_of', { name: product.name })}><ListBulletIcon/></button>
                            <button onClick={() => requestDelete(product.id)} className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 p-1" aria-label={t('pmx.product.delete_name', { name: product.name })}><DeleteIcon className="w-5 h-5" /></button>
                        </div>
                    )}
                />
                {totalCardPages > 1 && (
                    <div className="mt-6 flex justify-center items-center space-x-2">
                        <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.previous')}</button>
                        <span className="text-sm text-neutral-600 dark:text-neutral-300">{t('common.page_of', { current: currentPage, total: totalCardPages })}</span>
                        <button onClick={() => setCurrentPage(p => Math.min(totalCardPages, p + 1))} disabled={currentPage === totalCardPages} className={BUTTON_SECONDARY_SM_CLASSES}>{t('common.next')}</button>
                    </div>
                )}
                </>
            )}
            <CameraScanModal
                isOpen={showScanner}
                onClose={() => setShowScanner(false)}
                onDetected={handleScan}
                title={t('pmx.product.scan') || 'Escanear producto'}
            />

            <ProductFormModal
                isOpen={showFormModal}
                onClose={() => setShowFormModal(false)} 
                productToEdit={editingProduct} 
                storeOwnerIdForNewProduct={currentUser?.id || ''} // El backend resuelve el storeOwnerId real
                onSaved={upsertPageProduct}
            />
            <ConfirmationModal 
                isOpen={showDeleteConfirmModal}
                onClose={() => setShowDeleteConfirmModal(false)}
                onConfirm={confirmDelete}
                title={t('pmx.common.confirm_delete_title')}
                message={(() => {
                    const name = globalProducts.find(p => p.id === itemToDeleteId)?.name || '';
                    return name
                        ? t('confirm.delete.named_item', { item: t('confirm.delete.def.product'), name })
                        : t('confirm.delete.named', { item: t('confirm.delete.n.product') });
                })()}
                confirmButtonText={t('pmx.common.yes_delete')}
            />
            <ConfirmationModal
                isOpen={showBulkDeleteConfirm}
                onClose={() => !bulkDeleting && setShowBulkDeleteConfirm(false)}
                onConfirm={handleBulkDelete}
                title={t('pmx.product.bulk_delete_title')}
                message={t('pmx.product.bulk_delete_message', { n: selectedIds.size })}
                confirmButtonText={bulkDeleting ? t('pmx.common.deleting') : t('pmx.common.yes_delete')}
            />
            <ConfirmationModal
                isOpen={showClearAllManual}
                onClose={() => !bulkManualBusy && setShowClearAllManual(false)}
                onConfirm={handleClearAllManual}
                title="Quitar precio manual"
                message="Se apagará “Pedir precio manual al vender” en TODOS los productos que lo tienen activo. No se borra ningún producto ni otro dato. Si algún producto sí lo necesita, después puedes volver a marcarlo en su ficha."
                confirmButtonText={bulkManualBusy ? 'Actualizando…' : 'Sí, quitar a todos'}
            />
            <InventoryHistoryModal
                isOpen={showHistoryModal}
                onClose={() => setShowHistoryModal(false)}
                productId={productForHistory?.id || null}
                product={productForHistory}
            />
             <StockAdjustmentModal
                isOpen={showAdjustmentModal}
                onClose={() => setShowAdjustmentModal(false)}
                product={productToAdjust}
                branchId={branchForAdjustment}
                onAdjusted={(result) => {
                    if (!productToAdjust || !branchForAdjustment) return;
                    const branchId = branchForAdjustment;
                    setPageProducts(prev => prev.map(p => {
                        if (p.id !== productToAdjust.id) return p;
                        const stock = [...(p.stockByBranch || [])];
                        const idx = stock.findIndex(sb => sb.branchId === branchId);
                        if (idx >= 0) stock[idx] = { ...stock[idx], quantity: result.stockAfter };
                        else stock.push({ branchId, quantity: result.stockAfter });
                        return { ...p, stockByBranch: stock };
                    }));
                }}
            />
            {showImportModal && (
                <ImportModal
                    isOpen={showImportModal}
                    onClose={() => setShowImportModal(false)}
                    title={t('pmx.product.import_modal_title')}
                    fields={PRODUCT_IMPORT_FIELDS}
                    onImport={async (rows, opts) => {
                        // Mapear a la forma del backend: sku (columna) -> skus (array).
                        const payloads = rows.map(r => {
                            const { sku, ...rest } = r;
                            return { ...rest, skus: sku ? [String(sku)] : [] };
                        });
                        return productsService.bulkImport(payloads, opts);
                    }}
                    onDone={() => setRefreshKey(k => k + 1)}
                />
            )}
            {showReportsModal && (
                <ProductReportsModal
                    isOpen={showReportsModal}
                    onClose={() => setShowReportsModal(false)}
                    onProductsDeleted={() => setRefreshKey(k => k + 1)}
                />
            )}
        </div>
    );
};
