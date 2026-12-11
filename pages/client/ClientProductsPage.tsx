import React, { useState, useMemo, useEffect } from 'react';
import { Product, ProductFormData, Category as CategoryType, UserRole } from '../../types';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { DataTable, TableColumn } from '../../components/DataTable';
import { ProductFormModal } from '../pm/ProductFormModal'; 
import { ConfirmationModal } from '../../components/Modal';
import { ProductCard } from '../../components/cards/ProductCard';
import { PlusIcon, EditIcon, DeleteIcon, Squares2X2Icon, ListBulletIcon } from '../../components/icons';
import { INPUT_SM_CLASSES, BUTTON_PRIMARY_SM_CLASSES, BUTTON_SECONDARY_SM_CLASSES } from '../../constants';
import { toast } from 'react-hot-toast';
import { productsService } from '../../services/products';
import { ApiError } from '../../services/api';
import { StockAdjustmentModal } from '../../components/forms/StockAdjustmentModal';
import { formatNumber } from '../../utils/numberFormat';
import { thumbUrl } from '../../utils/imageThumb';

export const ClientProductsPage: React.FC = () => {
    const { currentUser } = useAuth();
    const { products, setProducts, getCategoriesByStoreOwner, getProductsByStoreOwner } = useData();
    
    const [clientProducts, setClientProducts] = useState<Product[]>([]);
    const [clientCategories, setClientCategories] = useState<CategoryType[]>([]);

    useEffect(() => {
        if (currentUser) {
            setClientProducts(getProductsByStoreOwner(currentUser.id));
            setClientCategories(getCategoriesByStoreOwner(currentUser.id));
        }
    }, [currentUser, products, getProductsByStoreOwner, getCategoriesByStoreOwner]);


    const [showFormModal, setShowFormModal] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    
    const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false);
    const [itemToDeleteId, setItemToDeleteId] = useState<string | null>(null);

    const [showAdjustmentModal, setShowAdjustmentModal] = useState(false);
    const [productToAdjust, setProductToAdjust] = useState<Product | null>(null);
    const [branchForAdjustment, setBranchForAdjustment] = useState<string | null>(null);

    const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
    const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('Todos');
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE_CARD_VIEW = 5;

    const openModalForCreate = () => {
        if (!currentUser) return;
        setEditingProduct(null);
        setShowFormModal(true);
    };

    const openModalForEdit = (product: Product) => {
        if (!currentUser || product.storeOwnerId !== currentUser.id) return; 
        setEditingProduct(product);
        setShowFormModal(true);
    };

    const requestDelete = (productId: string) => {
        setItemToDeleteId(productId);
        setShowDeleteConfirmModal(true);
    };

    const handleOpenAdjustmentModal = (product: Product, branchId: string) => {
        if (currentUser && product.storeOwnerId === currentUser.id) {
            setProductToAdjust(product);
            setBranchForAdjustment(branchId);
            setShowAdjustmentModal(true);
        } else {
            toast.error("No tienes permiso para ajustar el stock de este producto.");
        }
    };

    const confirmDelete = async () => {
        const id = itemToDeleteId;
        setShowDeleteConfirmModal(false);
        setItemToDeleteId(null);
        if (!id || !currentUser) return;
        const productToDelete = clientProducts.find(p => p.id === id);
        if (!productToDelete || productToDelete.storeOwnerId !== currentUser.id) return;
        try {
            // Borrar en el backend (antes solo se quitaba del estado local y reaparecía al recargar).
            await productsService.delete(id);
            setProducts(prev => prev.filter(p => p.id !== id));
            toast.success('Producto eliminado.');
        } catch (err) {
            toast.error(err instanceof ApiError ? err.message : 'No se pudo eliminar el producto.');
        }
    };

    const filteredClientProducts = useMemo(() => {
        return clientProducts
            .filter(p =>
                (selectedCategoryFilter === 'Todos' || p.category === selectedCategoryFilter)
            );
    }, [clientProducts, selectedCategoryFilter]);

    const paginatedCardProducts = useMemo(() => {
        const startIndex = (currentPage - 1) * ITEMS_PER_PAGE_CARD_VIEW;
        return filteredClientProducts.slice(startIndex, startIndex + ITEMS_PER_PAGE_CARD_VIEW);
    }, [filteredClientProducts, currentPage]);
    
    const totalCardPages = Math.ceil(filteredClientProducts.length / ITEMS_PER_PAGE_CARD_VIEW);

    const tableColumns: TableColumn<Product>[] = [
        { header: 'Imagen', accessor: (p) => p.imageUrl ? <img src={thumbUrl(p.imageUrl, 40)} loading="lazy" decoding="async" alt={p.name} className="w-10 h-10 object-cover rounded"/> : 'N/A' },
        { header: 'Nombre', accessor: 'name' },
        { header: 'SKUs', accessor: (p) => p.skus?.join(', ') || 'N/A' },
        { header: 'Categoría', accessor: 'category' },
        { header: 'Precio', accessor: (p) => `$${formatNumber(p.unitPrice)}` },
        // { header: 'Stock', accessor: 'stock' }, // Removed stock
        { header: 'IVU', accessor: (p) => p.ivuRate ? `${(p.ivuRate * 100).toFixed(0)}%` : 'N/A' },
    ];

    if (!currentUser) {
        return <p className="p-6 text-center">Inicia sesión para administrar tus productos.</p>;
    }

    return (
        <div>
            <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-3">
                <h1 className="text-2xl font-semibold text-neutral-700 dark:text-neutral-200">Mis Productos de Tienda</h1>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end min-w-0">
                    <select
                        value={selectedCategoryFilter} 
                        onChange={(e) => { setSelectedCategoryFilter(e.target.value); setCurrentPage(1);}}
                        className={`${INPUT_SM_CLASSES} flex-shrink-0`}
                    >
                        <option value="Todos">Todas mis categorías</option>
                        {clientCategories.map(cat => <option key={cat.id} value={cat.name}>{cat.name}</option>)}
                    </select>
                    <div className="flex items-center bg-neutral-200 dark:bg-neutral-700 p-0.5 rounded-md">
                        <button onClick={() => setViewMode('card')} className={`p-1.5 rounded-md ${viewMode === 'card' ? 'bg-primary text-white shadow' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-600'}`}><Squares2X2Icon/></button>
                        <button onClick={() => setViewMode('table')} className={`p-1.5 rounded-md ${viewMode === 'table' ? 'bg-primary text-white shadow' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300 dark:hover:bg-neutral-600'}`}><ListBulletIcon/></button>
                    </div>
                    <button onClick={openModalForCreate} className={`${BUTTON_PRIMARY_SM_CLASSES} flex items-center flex-shrink-0`}>
                       <PlusIcon /> Añadir Producto
                    </button>
                </div>
            </div>

            {viewMode === 'card' ? (
                <>
                    {paginatedCardProducts.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 gap-5">
                            {paginatedCardProducts.map(product => (
                                <ProductCard 
                                    key={product.id} 
                                    product={product} 
                                    onEdit={() => openModalForEdit(product)} 
                                    onRequestDelete={requestDelete} 
                                    onAdjustStock={handleOpenAdjustmentModal}
                                />
                            ))}
                        </div>
                    ) : (
                        <p className="text-center text-neutral-500 dark:text-neutral-400 py-8">No tienes productos con los filtros actuales.</p>
                    )}
                     {totalCardPages > 1 && (
                        <div className="mt-6 flex justify-center items-center space-x-2">
                            <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className={BUTTON_SECONDARY_SM_CLASSES}>Anterior</button>
                            <span className="text-sm text-neutral-600 dark:text-neutral-300">Página {currentPage} de {totalCardPages}</span>
                            <button onClick={() => setCurrentPage(p => Math.min(totalCardPages, p + 1))} disabled={currentPage === totalCardPages} className={BUTTON_SECONDARY_SM_CLASSES}>Siguiente</button>
                        </div>
                    )}
                </>
            ) : (
                 <DataTable<Product> onRowClick={openModalForEdit}
                    data={filteredClientProducts}
                    columns={tableColumns}
                    actions={(product) => (
                        <>
                            <button onClick={() => openModalForEdit(product)} className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 p-1"><EditIcon className="w-5 h-5" /></button>
                            <button onClick={() => requestDelete(product.id)} className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 p-1"><DeleteIcon className="w-5 h-5" /></button>
                        </>
                    )}
                />
            )}
            <ProductFormModal 
                isOpen={showFormModal} 
                onClose={() => setShowFormModal(false)} 
                productToEdit={editingProduct}
                storeOwnerIdForNewProduct={currentUser.id} // Pass current client's ID for new products
            />
            <ConfirmationModal 
                isOpen={showDeleteConfirmModal}
                onClose={() => setShowDeleteConfirmModal(false)}
                onConfirm={confirmDelete}
                title="Confirmar Eliminación"
                message={`¿Estás seguro de que quieres eliminar este producto de tu tienda?`}
                confirmButtonText="Sí, Eliminar"
            />
             <StockAdjustmentModal
                isOpen={showAdjustmentModal}
                onClose={() => setShowAdjustmentModal(false)}
                product={productToAdjust}
                branchId={branchForAdjustment}
            />
        </div>
    );
};
