import React, { useState, createContext, useContext, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { 
  Product, Client, Employee, Project, Sale, Order, Visit, Category, 
  ChatMessage, User, Supplier, SupplierOrder, SupplierOrderStatus, 
  Branch, ProductStockInfo, 
  Notification, NotificationType, Caja, ProjectStatus, HeldCart, 
  CartItem, SalePayment, Estimate, 
  Department, Layaway, LayawayStatus, ProjectFormData, Task,
  TaskComment, TaskStatus, UserRole
} from '../types';
import { useAuth } from './AuthContext'; 
import { API_URL } from '../services/api';
import { getSocket } from '../services/socket';
import { chatService } from '../services/chat';
import { isChatOpen } from '../hooks/useChatUnread';
import { toast } from 'react-hot-toast';
import { ShoppingCartIcon, ChatBubbleLeftRightIcon as ChatIcon } from '../components/icons';
import { posService } from '../services/pos';
import { normalizeTaskFromApi, TASK_SPAWNED_EVENT } from '../services/tasks';
import { SUPPLIER_READ_PERMS, SUPPLIER_ORDER_READ_PERMS } from '../utils/supplierPermissions';
import { formatNumber } from '../utils/numberFormat';

/** ¿El usuario tiene alguno de los permisos? MANAGER siempre; EMPLOYEE según su objeto de permisos. */
const canReadAny = (user: User | null | undefined, keys: string[]): boolean => {
    if (!user) return false;
    if (user.role === UserRole.MANAGER) return true;
    if (user.role !== UserRole.EMPLOYEE) return false;
    const perms = (user as any).permissions || {};
    return keys.some(k => perms[k] === true);
};

export interface DataContextType {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  getProductsByStoreOwner: (ownerId: string) => Product[];
  getProductStockForBranch: (productId: string, branchId: string) => number;
  getProductsWithStockForBranch: (branchId: string) => ProductStockInfo[];
  
  clients: Client[];
  setClients: React.Dispatch<React.SetStateAction<Client[]>>;
  employees: Employee[];
  setEmployees: React.Dispatch<React.SetStateAction<Employee[]>>;
  projects: Project[];
  projectsLoading: boolean;
  /** true cuando terminó la carga de cajas (aunque la tienda no tenga ninguna). */
  cajasLoaded: boolean;
  setProjects: React.Dispatch<React.SetStateAction<Project[]>>;
  addProject: (projectData: ProjectFormData) => Project;
  generateInvoiceForProject: (projectId: string, invoiceDetails?: { amount?: number; dueDate?: string }) => Promise<boolean>;
  
  sales: Sale[]; 
  setSales: React.Dispatch<React.SetStateAction<Sale[]>>; // Added setSales
  addSale: (saleData: Omit<Sale, 'id' | 'date' | 'branchId'> & {cajaId: string, employeeId: string, clientId?: string, projectId?: string, isExternal?: boolean, payments?: { method: string; amount: number }[]}, branchId: string) => Promise<Sale | undefined>;
  recordSalePayment: (saleId: string) => void; 
  lastCompletedSale: Sale | null; 
  
  salePayments: SalePayment[]; // New: For partial payments
  addSalePayment: (paymentData: Omit<SalePayment, 'id'>) => void; // New

  estimates: Estimate[];
  setEstimates: React.Dispatch<React.SetStateAction<Estimate[]>>;
  addEstimate: (estimateData: Omit<Estimate, 'id'>) => Promise<Estimate>;

  orders: Order[]; 
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  updateOrderStatus: (orderId: string, newStatus: Order['status']) => void;
  getOrdersByStoreOwner: (ownerId: string) => Order[];
  getOrderById: (id: string) => Order | undefined;

  visits: Visit[];
  setVisits: React.Dispatch<React.SetStateAction<Visit[]>>;
  
  categories: Category[];
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>;
  getCategoriesByStoreOwner: (ownerId: string) => Category[];

  departments: Department[];
  setDepartments: React.Dispatch<React.SetStateAction<Department[]>>;

  chatMessages: ChatMessage[];
  setChatMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  addChatMessage: (messageData: Omit<ChatMessage, 'id' | 'timestamp' | 'senderName'>) => void;
  getChatMessagesForProject: (projectId: string) => ChatMessage[];
  
  suppliers: Supplier[];
  setSuppliers: React.Dispatch<React.SetStateAction<Supplier[]>>;
  getSupplierById: (id: string) => Supplier | undefined;
  getSuppliersByStoreOwner: (ownerId: string) => Supplier[];
  
  supplierOrders: SupplierOrder[];
  setSupplierOrders: React.Dispatch<React.SetStateAction<SupplierOrder[]>>;
  /** Solo refleja en el estado local un cambio de estado YA persistido en el backend. */
  updateSupplierOrderStatus: (orderId: string, newStatus: SupplierOrderStatus) => void; 
  getSupplierOrderById: (id: string) => SupplierOrder | undefined;
  getSupplierOrdersByStoreOwner: (ownerId: string) => SupplierOrder[];

  getProductById: (id: string) => Product | undefined;
  getClientById: (id: string) => Client | undefined;
  getEmployeeById: (id: string) => Employee | undefined;
  getAllEmployees: () => Employee[];
  getProjectById: (id: string) => Project | undefined;
  getVisitsForDate: (date: Date) => Visit[];
  getUpcomingVisits: (count?: number) => Visit[];

  branches: Branch[];
  setBranches: React.Dispatch<React.SetStateAction<Branch[]>>;
  getBranchById: (branchId: string) => Branch | undefined;
  getAllBranches: () => Branch[];

  cajas: Caja[];
  setCajas: React.Dispatch<React.SetStateAction<Caja[]>>;
  getCajaById: (cajaId: string) => Caja | undefined;

  notifications: Notification[];
  addNotification: (notificationData: Omit<Notification, 'id' | 'timestamp' | 'read' | 'icon'>) => void;
  markNotificationAsRead: (notificationId: string) => void;
  getUnreadNotificationsCount: () => number;
  markAllNotificationsAsRead: () => void;

  heldCarts: HeldCart[];
  holdCurrentCart: (items: CartItem[], name?: string, clientId?: string) => string; 
  recallCart: (cartId: string) => HeldCart | null;
  deleteHeldCart: (cartId: string) => void;

  layaways: Layaway[];
  setLayaways: React.Dispatch<React.SetStateAction<Layaway[]>>;
  addLayaway: (layawayData: Omit<Layaway, 'id' | 'date'>, initialPayment: { amount: number; method: string }) => void;

  tasks: Task[];
  setTasks: React.Dispatch<React.SetStateAction<Task[]>>;
  updateTask: (taskId: string, updates: Partial<Omit<Task, 'id'>>) => void;
  addTask: (taskData: Omit<Task, 'id' | 'archived' | 'order'>) => Task;
  taskComments: TaskComment[];
  setTaskComments: React.Dispatch<React.SetStateAction<TaskComment[]>>;
  addTaskComment: (commentData: Omit<TaskComment, 'id' | 'timestamp' | 'senderName'>) => void;
}

export const DataContext = createContext<DataContextType | null>(null);

export const DataProvider: React.FC<{children: React.ReactNode}> = ({ children }) => {
    const { currentUser: authUser } = useAuth();
    // El super-administrador no pertenece a ningún negocio: no hay datos de tienda que cargar.
    const currentUser = authUser?.role === UserRole.SUPER_ADMIN ? null : authUser;
    // En el POS no se usan los datos de Gestión de Proyectos (proyectos de gestión, tareas, visitas):
    // evitamos cargarlos mientras se esté en /pos/* para no disparar ~20 llamadas lentas en Render
    // (USO-3). Se cargan al entrar a su módulo (una vez por usuario). Las órdenes de proveedor SÍ se
    // cargan también en /pos (Cuentas por Pagar e historial las necesitan tras recargar).
    const { pathname } = useLocation();
    const inPos = pathname.startsWith('/pos');
    const pmLoadedForRef = useRef<{ projects?: string; visits?: string; tasks?: string; supplierOrders?: string }>({});
    // Datos de dominio: inicializados vacíos. Se llenan vía useEffect contra el backend.
    // Antes había fallback a INITIAL_* + localStorage, lo cual mostraba dummy en producción.
    const [products, setProducts] = useState<Product[]>([]);
    const [clients, setClients] = useState<Client[]>([]);
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    // Flag de carga inicial de proyectos (para mostrar skeleton en vez del estado "vacío").
    const [projectsLoading, setProjectsLoading] = useState(true);
    const [cajasLoaded, setCajasLoaded] = useState(false);
    const [sales, setSalesInternal] = useState<Sale[]>([]);
    const [salePayments, setSalePayments] = useState<SalePayment[]>([]);
    const [estimates, setEstimates] = useState<Estimate[]>([]);
    const [orders, setOrders] = useState<Order[]>([]);
    const [visits, setVisits] = useState<Visit[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [suppliers, setSuppliers] = useState<Supplier[]>([]);
    const [supplierOrders, setSupplierOrders] = useState<SupplierOrder[]>([]);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [cajas, setCajas] = useState<Caja[]>([]);
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [layaways, setLayaways] = useState<Layaway[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    // Tarea que se repite: al completarla el servidor crea la siguiente; se suma al tablero sin recargar.
    useEffect(() => {
        const onSpawned = (e: Event) => {
            const nt = (e as CustomEvent).detail;
            if (!nt?.id) return;
            setTasks(prev => prev.some(x => x.id === nt.id) ? prev : [...prev, nt]);
        };
        window.addEventListener(TASK_SPAWNED_EVENT, onSpawned);
        return () => window.removeEventListener(TASK_SPAWNED_EVENT, onSpawned);
    }, []);
    const [taskComments, setTaskComments] = useState<TaskComment[]>([]);
    // Estado UI session-local: legítimo persistir en localStorage (carrito en espera, último recibo)
    const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(() => JSON.parse(localStorage.getItem('pazziLastSale') || 'null'));
    const [heldCarts, setHeldCarts] = useState<HeldCart[]>(() => JSON.parse(localStorage.getItem('pazziHeldCarts') || '[]'));


    // Carga de categorías real desde el backend
    useEffect(() => {
        const fetchCategories = async () => {
            try {
                const response = await fetch(`${API_URL}/categories`, {
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}`
                    }
                });
                const data = await response.json();
                // El backend de Pazzi devuelve directamente el array de categorías
                if (Array.isArray(data)) {
                    setCategories(data);
                }
            } catch (error) {
                console.error("Error al cargar categorías desde el servidor:", error);
            }
        };
        if (currentUser) fetchCategories();
    }, [currentUser]);

    // Carga de departamentos real desde el backend
    useEffect(() => {
        const fetchDepartments = async () => {
            try {
                const response = await fetch(`${API_URL}/departments`, {
                    headers: {
                        'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}`
                    }
                });
                const data = await response.json();
                if (Array.isArray(data)) {
                    setDepartments(data);
                }
            } catch (error) {
                console.error("Error al cargar departamentos desde el servidor:", error);
            }
        };
        if (currentUser) fetchDepartments();
    }, [currentUser]);

    // Carga de sucursales desde el backend
    useEffect(() => {
        const fetchBranches = async () => {
            try {
                const res = await fetch(`${API_URL}/branches`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setBranches(data);
            } catch (e) {
                console.error("Error al cargar sucursales del servidor:", e);
            }
        };
        if (currentUser) fetchBranches();
    }, [currentUser]);

    // Carga de cajas desde el backend.
    // Normaliza applyIVA (BE) → applyIVU (FE) para que el resto del código no se rompa.
    useEffect(() => {
        const fetchCajas = async () => {
            try {
                const res = await fetch(`${API_URL}/cajas`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) {
                    const normalized = data.map((c: any) => ({
                        ...c,
                        applyIVU: c.applyIVA ?? c.applyIVU ?? true,
                    }));
                    setCajas(normalized);
                }
            } catch (e) {
                console.error("Error al cargar cajas del servidor:", e);
            } finally {
                setCajasLoaded(true);
            }
        };
        if (currentUser) { setCajasLoaded(false); fetchCajas(); }
    }, [currentUser]);

    // Carga de clientes desde el backend
    useEffect(() => {
        const fetchClients = async () => {
            try {
                const res = await fetch(`${API_URL}/clients`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setClients(data);
            } catch (e) {
                console.error("Error al cargar clientes del servidor:", e);
            }
        };
        if (currentUser) fetchClients();
    }, [currentUser]);

    // Carga de empleados desde el backend
    useEffect(() => {
        const fetchEmployees = async () => {
            const auth = { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` };
            try {
                const res = await fetch(`${API_URL}/employees`, { headers: auth });
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data)) setEmployees(data);
                    return;
                }
                // Sin permiso de RRHH (employees.view): usar la lista mínima asignable a proyectos.
                // Así un colaborador con "Asignar empleados a proyectos" sí puede verlos.
                const fb = await fetch(`${API_URL}/employees/assignable`, { headers: auth });
                if (fb.ok) {
                    const data = await fb.json();
                    if (Array.isArray(data)) setEmployees(data);
                }
            } catch (e) {
                console.error("Error al cargar empleados del servidor:", e);
            }
        };
        if (currentUser) fetchEmployees();
    }, [currentUser]);

    // Carga de proveedores desde el backend
    useEffect(() => {
        const fetchSuppliers = async () => {
            try {
                const res = await fetch(`${API_URL}/suppliers`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setSuppliers(data);
            } catch (e) {
                console.error("Error al cargar proveedores del servidor:", e);
            }
        };
        // Solo si el usuario puede leerlos (mismo criterio que GET /suppliers): evita 403 ruidosos.
        if (canReadAny(currentUser, SUPPLIER_READ_PERMS)) fetchSuppliers();
    }, [currentUser]);

    // Carga de ventas desde el backend (últimas 200)
    useEffect(() => {
        const fetchSales = async () => {
            try {
                const res = await fetch(`${API_URL}/sales?limit=200`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setSalesInternal(data);
            } catch (e) {
                console.error("Error al cargar ventas del servidor:", e);
            }
        };
        if (currentUser) fetchSales();
    }, [currentUser]);

    // Carga de productos desde el backend
    useEffect(() => {
        const fetchProducts = async () => {
            try {
                const res = await fetch(`${API_URL}/products?limit=200`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setProducts(data.map((p: any) => ({
                    ...p,
                    category: typeof p.category === 'object' && p.category !== null
                        ? p.category.name
                        : p.category,
                    skus: Array.isArray(p.skus)
                        ? p.skus.map((s: any) => typeof s === 'string' ? s : s.sku)
                        : p.skus,
                })));
            } catch (e) {
                console.error("Error al cargar productos del servidor:", e);
            }
        };
        if (currentUser) fetchProducts();
    }, [currentUser]);

    // Carga de proyectos
    useEffect(() => {
        const fetchProjects = async () => {
            try {
                const res = await fetch(`${API_URL}/projects?limit=300`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setProjects(data.map((p: any) => ({
                    ...p,
                    assignedEmployeeIds: Array.isArray(p.employees)
                        ? p.employees.map((e: any) => e.userId)
                        : (Array.isArray(p.assignedEmployeeIds) ? p.assignedEmployeeIds : []),
                    assignedProducts: Array.isArray(p.resources)
                        ? p.resources.map((r: any) => ({ productId: r.productId, quantity: r.quantity }))
                        : (Array.isArray(p.assignedProducts) ? p.assignedProducts : []),
                    customProducts: Array.isArray(p.customResources) ? p.customResources : (Array.isArray(p.customProducts) ? p.customProducts : []),
                    workDays: Array.isArray(p.workDays) ? p.workDays.map((w: any) => typeof w === 'string' ? w : new Date(w.date).toISOString().split('T')[0]) : [],
                    workDayTimeRanges: Array.isArray(p.workDayRanges) ? p.workDayRanges.map((r: any) => ({ date: new Date(r.date).toISOString().split('T')[0], startTime: r.startTime, endTime: r.endTime })) : (Array.isArray(p.workDayTimeRanges) ? p.workDayTimeRanges : []),
                    visitDate: p.visitDate ? (typeof p.visitDate === 'string' ? p.visitDate.split('T')[0] : new Date(p.visitDate).toISOString().split('T')[0]) : '',
                    workStartDate: p.workStartDate ? (typeof p.workStartDate === 'string' ? p.workStartDate.split('T')[0] : new Date(p.workStartDate).toISOString().split('T')[0]) : '',
                    workEndDate: p.workEndDate ? (typeof p.workEndDate === 'string' ? p.workEndDate.split('T')[0] : new Date(p.workEndDate).toISOString().split('T')[0]) : '',
                })));
            } catch (e) {
                console.error("Error al cargar proyectos del servidor:", e);
            } finally {
                setProjectsLoading(false);
            }
        };
        // Las cuentas de cliente usan /api/portal/* (la API del personal les responde 403).
        const isClientRole = currentUser?.role === UserRole.CLIENT_PROJECT || currentUser?.role === UserRole.CLIENT_ECOMMERCE;
        if (currentUser && !inPos && !isClientRole && pmLoadedForRef.current.projects !== currentUser.id) {
            pmLoadedForRef.current.projects = currentUser.id;
            setProjectsLoading(true);
            fetchProjects();
        } else {
            // Ya cargados (o contexto sin PM): no estamos esperando una carga.
            setProjectsLoading(false);
        }
    }, [currentUser, inPos]);

    // Carga de visitas
    useEffect(() => {
        const fetchVisits = async () => {
            try {
                const res = await fetch(`${API_URL}/visits?limit=300`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setVisits(data.map((v: any) => ({
                    ...v,
                    date: typeof v.date === 'string' ? v.date.split('T')[0] : v.date,
                    // Backend returns employees:[{userId}] relation; flatten to the expected string array
                    assignedEmployeeIds: Array.isArray(v.employees)
                        ? v.employees.map((e: any) => e.userId)
                        : (Array.isArray(v.assignedEmployeeIds) ? v.assignedEmployeeIds : []),
                })));
            } catch (e) {
                console.error("Error al cargar visitas del servidor:", e);
            }
        };
        const isClientRole = currentUser?.role === UserRole.CLIENT_PROJECT || currentUser?.role === UserRole.CLIENT_ECOMMERCE;
        if (currentUser && !inPos && !isClientRole && pmLoadedForRef.current.visits !== currentUser.id) {
            pmLoadedForRef.current.visits = currentUser.id;
            fetchVisits();
        }
    }, [currentUser, inPos]);

    // Carga de tareas
    useEffect(() => {
        const fetchTasks = async () => {
            try {
                const res = await fetch(`${API_URL}/tasks?limit=500`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setTasks(data.map(normalizeTaskFromApi) as any);
            } catch (e) {
                console.error("Error al cargar tareas del servidor:", e);
            }
        };
        // Solo pedir tareas si el usuario tiene acceso (evita 403 ruidosos para empleados
        // sin permiso). Refleja el criterio del backend: MANAGER o
        // EMPLOYEE con tasks.manage / projects.view.
        const perms = (currentUser as any)?.permissions || {};
        const canAccessTasks = !!currentUser && (
            currentUser.role === UserRole.MANAGER ||
            (currentUser.role === UserRole.EMPLOYEE && (perms['tasks.manage'] === true || perms['projects.view'] === true))
        );
        if (canAccessTasks && !inPos && pmLoadedForRef.current.tasks !== currentUser!.id) {
            pmLoadedForRef.current.tasks = currentUser!.id;
            fetchTasks();
        }
    }, [currentUser, inPos]);

    // Carga de estimates
    useEffect(() => {
        const fetchEstimates = async () => {
            try {
                const res = await fetch(`${API_URL}/estimates?limit=200`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setEstimates(data);
            } catch (e) {
                console.error("Error al cargar cotizaciones del servidor:", e);
            }
        };
        if (currentUser) fetchEstimates();
    }, [currentUser]);

    // Carga de layaways
    useEffect(() => {
        const fetchLayaways = async () => {
            try {
                const res = await fetch(`${API_URL}/layaways?limit=200`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setLayaways(data);
            } catch (e) {
                console.error("Error al cargar apartados del servidor:", e);
            }
        };
        if (currentUser) fetchLayaways();
    }, [currentUser]);

    // Carga de órdenes de proveedor
    useEffect(() => {
        const fetchSupplierOrders = async () => {
            try {
                const res = await fetch(`${API_URL}/supplier-orders?limit=300`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setSupplierOrders(data);
            } catch (e) {
                console.error("Error al cargar órdenes de proveedor del servidor:", e);
            }
        };
        // Se cargan en cualquier ruta (incl. /pos/accounts-payable), una vez por usuario y acotadas a 300.
        // Solo con permiso de lectura (mismo criterio que GET /supplier-orders).
        if (currentUser && canReadAny(currentUser, SUPPLIER_ORDER_READ_PERMS) && pmLoadedForRef.current.supplierOrders !== currentUser.id) {
            pmLoadedForRef.current.supplierOrders = currentUser.id;
            fetchSupplierOrders();
        }
    }, [currentUser]);

    // Carga de notificaciones
    const fetchNotifications = useCallback(async () => {
        try {
            const res = await fetch(`${API_URL}/notifications`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
            });
            const data = await res.json();
            if (Array.isArray(data)) setNotifications(data);
        } catch (e) {
            console.error("Error al cargar notificaciones del servidor:", e);
        }
    }, []);

    useEffect(() => {
        if (!currentUser) return;
        fetchNotifications();
        // Poll cada 60s como respaldo (ej. avisos del servidor por AgilPay/ATH Móvil). El push por
        // socket (abajo) da la actualización inmediata.
        const id = window.setInterval(fetchNotifications, 60000);
        return () => window.clearInterval(id);
    }, [currentUser, fetchNotifications]);

    // Push en vivo: al conectarse el socket, el servidor mete a este usuario en su sala `user:<id>`
    // y le emite `notification:new`. Actualizamos la campanita al instante, mostramos un toast y,
    // si el usuario dio permiso, un popup de escritorio (Notification API).
    useEffect(() => {
        if (!currentUser) return;
        // `window.Notification` (no `Notification`) para no chocar con el tipo importado del dominio.
        const Notif = typeof window !== 'undefined' ? window.Notification : undefined;
        try { if (Notif && Notif.permission === 'default') Notif.requestPermission().catch(() => {}); } catch { /* noop */ }
        const socket = getSocket();
        const onNotif = (n: any) => {
            // Mensaje del chat que el usuario ESTÁ viendo: no es "sin leer". Se marca leído (y se
            // borra de la campanita) sin toast ni popup.
            if (n?.type === 'chat_message' && isChatOpen(n?.projectId)) {
                chatService.markRead(n.projectId).catch(() => { /* noop */ }).finally(() => fetchNotifications());
                return;
            }
            fetchNotifications();
            const body = String(n?.message || '').slice(0, 120);
            try { toast(`${n?.title || 'Nueva notificación'}${body ? `\n${body}` : ''}`, { icon: '🔔' }); } catch { /* noop */ }
            try {
                if (Notif && Notif.permission === 'granted') {
                    const dn = new Notif(n?.title || 'ppazi', { body, tag: n?.link || undefined });
                    dn.onclick = () => { try { window.focus(); if (n?.link) window.location.href = n.link; } catch { /* noop */ } };
                }
            } catch { /* noop */ }
        };
        socket.on('notification:new', onNotif);
        return () => { socket.off('notification:new', onNotif); };
    }, [currentUser, fetchNotifications]);

    // Los logs de inventario ya no se precargan aquí: InventoryHistoryModal y POSInventoryPage los
    // piden al backend filtrados (antes: últimos 200 de toda la tienda → historial vacío/obsoleto).

    // Carga de órdenes (e-commerce)
    useEffect(() => {
        const fetchOrders = async () => {
            try {
                const res = await fetch(`${API_URL}/orders?limit=200`, {
                    headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` }
                });
                const data = await res.json();
                if (Array.isArray(data)) setOrders(data);
            } catch (e) {
                console.error("Error al cargar órdenes del servidor:", e);
            }
        };
        if (currentUser) fetchOrders();
    }, [currentUser]);

    // Persistencia local de estado UI session-local (no datos de dominio).
    // El resto de entidades viven en el backend y se recargan en cada sesión.
    useEffect(() => { localStorage.setItem('pazziLastSale', JSON.stringify(lastCompletedSale)); }, [lastCompletedSale]);
    useEffect(() => { localStorage.setItem('pazziHeldCarts', JSON.stringify(heldCarts)); }, [heldCarts]);

    const setSales = useCallback((updater: React.SetStateAction<Sale[]>) => {
        setSalesInternal(updater);
    }, [setSalesInternal]);

    const getProductById = useCallback((id: string) => products.find(p => p.id === id), [products]);
    
    const addNotification = useCallback((notificationData: Omit<Notification, 'id' | 'timestamp' | 'read' | 'icon'>) => {
        let icon: React.ComponentType<any> | undefined;
        switch (notificationData.type) {
            case 'new_order': icon = ShoppingCartIcon; break;
            case 'chat_message': icon = ChatIcon; break;
            default: icon = undefined;
        }
        const newNotification: Notification = {
            ...notificationData,
            id: `notif-${Date.now()}`,
            timestamp: new Date().toISOString(),
            read: false,
            icon: icon,
        };
        setNotifications(prev => [newNotification, ...prev]); 
    }, []);

    const addEstimate = useCallback(async (estimateData: Omit<Estimate, 'id'>): Promise<Estimate> => {
        try {
            const apiEstimate = await posService.createEstimate({
                clientId: estimateData.clientId,
                branchId: estimateData.branchId,
                status: estimateData.status || 'Borrador',
                notes: estimateData.notes,
                items: estimateData.items.map(item => ({
                    productId: (item as any).productId || item.id,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    discountType: (item as any).discount?.type,
                    discountValue: (item as any).discount?.value,
                })),
            });
            const newEstimate: Estimate = {
                ...apiEstimate,
                id: apiEstimate.id,
                date: apiEstimate.date || new Date().toISOString(),
                clientId: apiEstimate.clientId,
                items: estimateData.items,
                totalAmount: apiEstimate.totalAmount || estimateData.totalAmount,
                status: apiEstimate.status || estimateData.status,
                employeeId: apiEstimate.employeeId || estimateData.employeeId,
                branchId: apiEstimate.branchId || estimateData.branchId,
            };
            setEstimates(prev => [newEstimate, ...prev]);
            addNotification({
                title: `Nuevo Estimado #${newEstimate.id.slice(-6)}`,
                message: `Creado. Total: $${formatNumber(newEstimate.totalAmount)}`,
                type: 'generic',
                link: '/pos/estimates'
            });
            return newEstimate;
        } catch (err) {
            // NO fabricar un estimado local: si el backend falló, el estimado NO existe.
            // Propagar el error para que el formulario muestre el fallo y no dé un falso "creado".
            console.error('Error creando estimado via API:', err);
            throw err;
        }
    }, [addNotification]);
    
    const addProject = useCallback((projectData: ProjectFormData): Project => {
        const newProject: Project = {
            id: `proj-${Date.now()}`,
            ...projectData,
            invoiceGenerated: false, // Ensure defaults are set
        };
        setProjects(prev => [...prev, newProject]);
        addNotification({
            title: `Nuevo Proyecto Creado: ${newProject.name}`,
            message: `El proyecto ha sido creado y asignado al cliente.`,
            type: 'generic',
            link: '/pm/projects'
        });
        return newProject;
    }, [setProjects, addNotification]);


    const generateInvoiceForProject = useCallback(async (projectId: string, invoiceDetails?: { amount?: number; dueDate?: string }): Promise<boolean> => {
        const project = projects.find(p => p.id === projectId);
        if (!project) { console.error("Proyecto no encontrado para generar factura."); return false; }
        if (project.status !== ProjectStatus.COMPLETED) {
            addNotification({ title: "Error de Facturación", message: `Proyecto "${project.name}" no está completado.`, type: 'generic' });
            return false;
        }
        if (project.invoiceGenerated) {
            addNotification({ title: "Factura Duplicada", message: `Factura ya generada para "${project.name}".`, type: 'generic' });
            return false;
        }

        const today = new Date();
        const invoiceNumber = `INV-${project.id.slice(-4)}-${today.getFullYear()}${(today.getMonth() + 1).toString().padStart(2, '0')}${today.getDate().toString().padStart(2, '0')}`;
        let invoiceAmount: number;
        if (invoiceDetails?.amount !== undefined) {
            invoiceAmount = invoiceDetails.amount;
        } else {
            let calculatedAmount = 0;
            project.assignedProducts.forEach(ap => {
                const productInfo = getProductById(ap.productId);
                if (productInfo) calculatedAmount += productInfo.unitPrice * ap.quantity;
            });
            invoiceAmount = calculatedAmount * (1 + 0.16);
        }
        let paymentDueDate = invoiceDetails?.dueDate;
        if (!paymentDueDate) {
            const d = new Date(today); d.setDate(today.getDate() + 30);
            paymentDueDate = d.toISOString().split('T')[0];
        }

        try {
            // Persistir en el backend (antes solo mutaba estado local: al recargar se perdía el
            // número/estado de factura y se podía regenerar/duplicar).
            const res = await fetch(`${API_URL}/projects/${projectId}/invoice`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ invoiceNumber, invoiceAmount, paymentDueDate }),
            });
            if (!res.ok) throw new Error('No se pudo generar la factura');
            setProjects(prev => prev.map(p => p.id === projectId
                ? { ...p, invoiceGenerated: true, invoiceDate: today.toISOString().split('T')[0], invoiceNumber, invoiceAmount, paymentDueDate }
                : p));
            addNotification({
                title: `Factura Generada para ${project.name}`,
                message: `Factura #${invoiceNumber} por $${formatNumber(invoiceAmount)}`,
                type: 'generic',
                link: `/pm/projects`,
            });
            return true;
        } catch (e) {
            addNotification({ title: "Error de Facturación", message: `No se pudo generar la factura de "${project.name}".`, type: 'generic' });
            return false;
        }
    }, [projects, getProductById, addNotification]);


    const markNotificationAsRead = useCallback((notificationId: string) => {
        setNotifications(prev => prev.map(n => n.id === notificationId ? { ...n, read: true } : n));
        // Persistir en el backend; sin esto el polling (cada 60s) revertía la notificación a "no leída".
        fetch(`${API_URL}/notifications/${notificationId}/read`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` },
        }).catch(() => { /* si falla, el próximo poll la vuelve a mostrar como no leída */ });
    }, []);

    const getUnreadNotificationsCount = useCallback(() => {
        return notifications.filter(n => !n.read).length;
    }, [notifications]);

    const markAllNotificationsAsRead = useCallback(() => {
        setNotifications(prev => prev.map(n => ({ ...n, read: true })));
        fetch(`${API_URL}/notifications/read-all`, {
            method: 'PUT',
            headers: { 'Authorization': `Bearer ${localStorage.getItem('pazzi_token')}` },
        }).catch(() => { /* idem */ });
    }, []);


    const getAllBranches = useCallback(() => branches, [branches]);
    const getBranchById = useCallback((branchId: string) => branches.find(b => b.id === branchId), [branches]);
    const getCajaById = useCallback((cajaId: string) => cajas.find(c => c.id === cajaId), [cajas]);


    const getProductStockForBranch = useCallback((productId: string, branchId: string): number => {
        const product = products.find(p => p.id === productId);
        if (product && product.stockByBranch) {
            const stockEntry = product.stockByBranch.find(sb => sb.branchId === branchId);
            return stockEntry ? stockEntry.quantity : 0;
        }
        return 0;
    }, [products]);

    const getProductsByStoreOwner = useCallback((ownerId: string): Product[] => {
        return products.filter(p => p.storeOwnerId === ownerId);
    }, [products]);

    const getCategoriesByStoreOwner = useCallback((ownerId: string): Category[] => {
        return categories.filter(c => !c.storeOwnerId || c.storeOwnerId === ownerId);
    }, [categories]);
    
    // El backend ya devuelve SOLO los proveedores/pedidos del negocio (storeOwnerId resuelto en el
    // servidor, también para colaboradores). Filtrar otra vez aquí por un id del cliente (ADMIN_USER_ID
    // del modo demo o currentUser.id de un empleado) escondía proveedores recién creados al recargar.
    const getSuppliersByStoreOwner = useCallback((_ownerId?: string): Supplier[] => suppliers, [suppliers]);

    const getSupplierOrdersByStoreOwner = useCallback((_ownerId?: string): SupplierOrder[] => supplierOrders, [supplierOrders]);

    const addSale = useCallback(async (saleData: Omit<Sale, 'id' | 'date' | 'branchId'> & {cajaId: string, employeeId: string, clientId?: string, projectId?: string, isExternal?: boolean, subtotal?: number, taxAmount?: number, taxState?: number, taxMunicipal?: number, taxReduced?: number, discountAmount?: number, allowOversell?: boolean, payments?: { method: string; amount: number; reference?: string }[]}, branchId: string) => {
        try {
            const hasCreditPayment = saleData.paymentMethod === 'Crédito C.' || 
                                    (saleData.payments && saleData.payments.some(p => p.method === 'Crédito C.'));

            const items = saleData.items.map(item => ({
                productId: (item as any).productId || item.id,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                discountType: (item as any).discount?.type || undefined,
                discountValue: (item as any).discount?.value || undefined,
                variationId: (item as any).variationId || undefined,
                variationName: (item as any).variationName || undefined,
                note: (item as any).note || undefined,
                discountReason: (item as any).discount?.reason || undefined,
                discountAuthorizedBy: (item as any).discount?.authorizedBy || undefined,
                bundleId: (item as any).bundleId || undefined,
                bundleName: (item as any).bundleName || undefined,
                bundleKey: (item as any).bundleKey || undefined,
            }));

            // Desglose de pagos: si el modal envió varios, se mandan tal cual; si no, se sintetiza
            // un pago único con el método de la venta. El BE los persiste como SalePayment dentro
            // de la misma transacción (excluye crédito) — fuente única para el arqueo de caja.
            const paymentsPayload = (saleData.payments && saleData.payments.length > 0)
                ? saleData.payments.map(p => ({ method: p.method, amount: p.amount, reference: (p as any).reference }))
                : (saleData.paymentMethod !== 'Crédito C.'
                    ? [{ method: saleData.paymentMethod, amount: saleData.totalAmount }]
                    : []);

            const apiSale = await posService.createSale({
                totalAmount: saleData.totalAmount,
                subtotal: saleData.subtotal,
                taxAmount: saleData.taxAmount,
                taxState: saleData.taxState,
                taxMunicipal: saleData.taxMunicipal,
                taxReduced: saleData.taxReduced,
                discountAmount: saleData.discountAmount,
                discountReason: (saleData as any).discountReason || undefined,
                discountAuthorizedBy: (saleData as any).discountAuthorizedBy || undefined,
                paymentMethod: saleData.paymentMethod,
                paymentStatus: hasCreditPayment ? 'Pendiente' : 'Pagado',
                cajaId: saleData.cajaId,
                branchId,
                clientId: saleData.clientId,
                projectId: saleData.projectId,
                cashierName: (saleData as any).cashierName,
                operatorUserId: (saleData as any).operatorUserId,
                isExternal: saleData.isExternal || false,
                allowOversell: saleData.allowOversell || false,
                payments: paymentsPayload,
                items,
                // Estimados cobrados en esta venta: el BE los enlaza y los marca "Convertido".
                relatedEstimateIds: (saleData as any).relatedEstimateIds || [],
                // Vuelto entregado: la reimpresión lo necesita para mostrar entregado y cambio.
                changeDue: (saleData as any).changeDue || 0,
                // Venta "para entrega": el BE crea la entrega en Control de Entregas.
                ...((saleData as any).delivery ? { delivery: (saleData as any).delivery } : {}),
            } as any);

            const newSale: Sale = {
                ...apiSale,
                id: apiSale.id,
                date: apiSale.date || new Date().toISOString(),
                items: saleData.items,
                paymentMethod: saleData.paymentMethod,
                clientId: saleData.clientId,
                projectId: saleData.projectId,
                cajaId: saleData.cajaId,
                branchId: apiSale.branchId || branchId, // el BE fuerza la sucursal de la caja
                paymentStatus: apiSale.paymentStatus || (hasCreditPayment ? 'Pendiente de Pago' : 'Pagado'),
            };
            setSalesInternal(prev => [newSale, ...prev]);
            setLastCompletedSale(newSale);
            return newSale;
        } catch (err) {
            // NO fabricar una venta local: si el backend rechazó la venta, la venta NO existe.
            // Antes se creaba una venta "fallback" en memoria y se devolvía como éxito → el POS
            // mostraba un recibo con número falso y limpiaba el carrito, pero nada se guardaba
            // (y el cuadre salía en $0). Ahora propagamos el error para que el POS muestre el
            // modal "La venta no se guardó" con el motivo real y el cajero pueda reintentar.
            console.error('Error creando venta via API:', err);
            throw err;
        }
    }, [currentUser, setSalesInternal, setLastCompletedSale]);

    const addSalePayment = useCallback((paymentData: Omit<SalePayment, 'id'>) => {
        const newPayment: SalePayment = {
            ...paymentData,
            id: `sp-${Date.now()}`
        };
        setSalePayments(prev => [...prev, newPayment]);
        
        // Potentially update Sale's paymentStatus if fully paid
        const targetSale = sales.find(s => s.id === paymentData.saleId);
        if (targetSale) {
            const totalPaidForSale = [...salePayments, newPayment]
                .filter(p => p.saleId === paymentData.saleId)
                .reduce((sum, p) => sum + p.amountPaid, 0);
            
            if (totalPaidForSale >= targetSale.totalAmount) {
                setSalesInternal(prevSales => prevSales.map(s => 
                    s.id === paymentData.saleId ? { ...s, paymentStatus: 'Pagado' } : s
                ));
            }
        }
    }, [sales, salePayments]);

    const getClientById = useCallback((id: string) => clients.find(c => c.id === id), [clients]);

    const addLayaway = useCallback(async (layawayData: Omit<Layaway, 'id' | 'date'>, initialPayment: { amount: number; method: string }) => {
        try {
            const apiLayaway = await posService.createLayaway({
                clientId: layawayData.clientId,
                branchId: layawayData.branchId,
                totalAmount: layawayData.totalAmount,
                notes: layawayData.notes,
                items: layawayData.items.map(item => ({
                    productId: (item as any).productId || item.id,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                })),
            });

            if (initialPayment.amount > 0) {
                try {
                    await posService.addLayawayPayment(apiLayaway.id, {
                        amountPaid: initialPayment.amount,
                        paymentMethodUsed: initialPayment.method,
                        notes: 'Abono inicial de apartado.',
                    });
                } catch (e) {
                    console.error('Error registrando pago inicial del apartado:', e);
                }
            }

            const newLayaway: Layaway = {
                ...layawayData,
                id: apiLayaway.id,
                date: apiLayaway.date || new Date().toISOString(),
            } as Layaway;
            setLayaways(prev => [...prev, newLayaway]);
            addNotification({
                title: `Nuevo Apartado #${newLayaway.id.slice(-6)}`,
                message: `Total: $${formatNumber(newLayaway.totalAmount)}, Cliente: ${getClientById(newLayaway.clientId)?.name}`,
                type: 'generic',
                link: '/pos/layaways'
            });
        } catch (err) {
            console.error('Error creando apartado via API, usando localStorage:', err);
            const newLayaway: Layaway = {
                ...layawayData,
                id: `lay-${Date.now()}`,
                date: new Date().toISOString(),
            } as Layaway;
            setLayaways(prev => [...prev, newLayaway]);
            addSalePayment({
                layawayId: newLayaway.id,
                paymentDate: newLayaway.date,
                amountPaid: initialPayment.amount,
                paymentMethodUsed: initialPayment.method,
                notes: 'Abono inicial de apartado.'
            });
            addNotification({
                title: `Nuevo Apartado #${newLayaway.id.slice(-6)}`,
                message: `Total: $${formatNumber(newLayaway.totalAmount)}, Cliente: ${getClientById(newLayaway.clientId)?.name}`,
                type: 'generic',
                link: '/pos/layaways'
            });
        }
    }, [addSalePayment, getClientById, addNotification]);


    
    const updateOrderStatus = useCallback((orderId: string, newStatus: Order['status']) => {
        setOrders(prevOrders => prevOrders.map(order => order.id === orderId ? { ...order, status: newStatus } : order));
    }, []);

    const getOrdersByStoreOwner = useCallback((ownerId: string): Order[] => {
        return orders.filter(o => o.storeOwnerId === ownerId);
    }, [orders]);
    
    const getOrderById = useCallback((id: string) => orders.find(o => o.id === id), [orders]); 

    const getProjectById = useCallback((id: string) => projects.find(p => p.id === id), [projects]);

    const addChatMessage = useCallback((messageData: Omit<ChatMessage, 'id' | 'timestamp' | 'senderName'>) => {
        if (!currentUser) { console.error("Cannot send message: no current user."); return; }
        const newMessage: ChatMessage = { 
            ...messageData, 
            id: `msg-${Date.now()}`, 
            timestamp: new Date().toISOString(), 
            senderName: currentUser.name || currentUser.email || 'Usuario Desconocido', 
        };
        setChatMessages(prev => [...prev, newMessage]);
        
        const projectForNotification = projects.find(p => p.id === messageData.projectId);
        if (projectForNotification) {
             addNotification({
                title: `Nuevo mensaje en "${projectForNotification.name}"`,
                message: `${newMessage.senderName}: ${newMessage.text.substring(0, 50)}${newMessage.text.length > 50 ? '...' : ''}`,
                type: 'chat_message',
                link: `/pm/chat` 
            });
        }
    }, [currentUser, addNotification, projects]);

    const getChatMessagesForProject = useCallback((projectId: string): ChatMessage[] => {
        return chatMessages.filter(msg => msg.projectId === projectId).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    }, [chatMessages]);

    const getSupplierById = useCallback((id: string) => suppliers.find(s => s.id === id), [suppliers]);
    
    // Refleja localmente un cambio de estado que el modal ya persistió en el backend. Antes tenía una
    // rama ADMIN_USER_ID que fabricaba stock y logs en memoria (nunca persistían); la recepción real
    // de inventario la hace el backend (ReceiveSupplierOrderModal → SUPPLIER_RECEPTION).
    const updateSupplierOrderStatus = useCallback((orderId: string, newStatus: SupplierOrderStatus) => {
        setSupplierOrders(prev => prev.map(order => order.id === orderId ? { ...order, status: newStatus } : order));
    }, []);

    const getSupplierOrderById = useCallback((id: string) => supplierOrders.find(so => so.id === id), [supplierOrders]);
    
    const getEmployeeById = useCallback((id: string) => employees.find(e => e.id === id), [employees]);
    const getAllEmployees = useCallback(() => employees, [employees]);
    

    const getVisitsForDate = useCallback((date: Date): Visit[] => {
        const dateString = date.toISOString().split('T')[0];
        return visits.filter(v => v.date === dateString).sort((a,b) => a.startTime.localeCompare(b.startTime));
    }, [visits]);

    const getUpcomingVisits = useCallback((count: number = 5): Visit[] => {
        const today = new Date().toISOString().split('T')[0];
        const _n = new Date();
        const nowTime = `${String(_n.getHours()).padStart(2, '0')}:${String(_n.getMinutes()).padStart(2, '0')}`; // HH:mm interno
        return visits.filter(v => v.date >= today).sort((a, b) => a.date === b.date ? a.startTime.localeCompare(b.startTime) : a.date.localeCompare(b.date)).filter(v => v.date === today ? v.startTime >= nowTime : true).slice(0, count);
    }, [visits]);

    const recordSalePayment = useCallback((saleId: string) => {
        setSalesInternal(prevSales => prevSales.map(sale => 
            sale.id === saleId ? { ...sale, paymentStatus: 'Pagado' } : sale
        ));
    }, []);

    const getProductsWithStockForBranch = useCallback((branchId: string): ProductStockInfo[] => {
        return products.map(p => {
            const stockEntry = p.stockByBranch.find(sb => sb.branchId === branchId);
            const totalStock = p.stockByBranch.reduce((sum, sb) => sum + sb.quantity, 0);
            return {
                ...p,
                stockAtBranch: stockEntry ? stockEntry.quantity : 0,
                totalStockAcrossAllBranches: totalStock,
            };
        });
    }, [products]);

    const holdCurrentCart = useCallback((items: CartItem[], name?: string, clientId?: string): string => {
        const newHeldCart: HeldCart = {
            id: `held-${Date.now()}`,
            name: name || `Carrito #${heldCarts.length + 1}`,
            items,
            totalAmount: items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
            date: new Date().toISOString(),
            clientId,
        };
        setHeldCarts(prev => [...prev, newHeldCart]);
        return newHeldCart.id;
    }, [heldCarts]);

    const recallCart = useCallback((cartId: string): HeldCart | null => {
        const cartToRecall = heldCarts.find(hc => hc.id === cartId);
        if (cartToRecall) {
            setHeldCarts(prev => prev.filter(hc => hc.id !== cartId)); 
            return cartToRecall;
        }
        return null;
    }, [heldCarts]);

    const deleteHeldCart = useCallback((cartId: string) => {
        setHeldCarts(prev => prev.filter(hc => hc.id !== cartId));
    }, []);

    const updateTask = useCallback((taskId: string, updates: Partial<Omit<Task, 'id'>>) => {
        setTasks(prevTasks => prevTasks.map(task =>
            task.id === taskId ? { ...task, ...updates } : task
        ));
    }, [setTasks]);

    const addTask = useCallback((taskData: Omit<Task, 'id' | 'archived' | 'order'>): Task => {
        const newOrder = tasks.filter(t => t.projectId === taskData.projectId && t.status === taskData.status).length;
        const newTask: Task = {
            ...taskData,
            id: `task-${Date.now()}`,
            archived: false,
            order: newOrder,
        };
        setTasks(prev => [...prev, newTask]);
        return newTask;
    }, [tasks, setTasks]);

    const addTaskComment = useCallback((commentData: Omit<TaskComment, 'id' | 'timestamp' | 'senderName'>) => {
        if (!currentUser) return;
        const newComment: TaskComment = {
            ...commentData,
            id: `taskcomment-${Date.now()}`,
            timestamp: new Date().toISOString(),
            senderName: `${currentUser.name} ${currentUser.lastName}`.trim() || currentUser.email,
        };
        setTaskComments(prev => [...prev, newComment]);
    }, [currentUser, setTaskComments]);


    return (
        <DataContext.Provider value={{ 
            products, setProducts, getProductsByStoreOwner, getProductStockForBranch, getProductsWithStockForBranch,
            clients, setClients, employees, setEmployees, projects, projectsLoading, cajasLoaded, setProjects, addProject, generateInvoiceForProject,
            sales, setSales, addSale, recordSalePayment, lastCompletedSale,
            salePayments, addSalePayment,
            estimates, setEstimates, addEstimate,
            orders, setOrders, updateOrderStatus, getOrdersByStoreOwner, getOrderById, 
            visits, setVisits, 
            categories, setCategories, getCategoriesByStoreOwner,
            departments, setDepartments,
            chatMessages, setChatMessages, addChatMessage, getChatMessagesForProject,
            suppliers, setSuppliers, getSupplierById, getSuppliersByStoreOwner,
            supplierOrders, setSupplierOrders, updateSupplierOrderStatus, getSupplierOrderById, getSupplierOrdersByStoreOwner,
            getProductById, getClientById, getEmployeeById, getAllEmployees, getProjectById,
            getVisitsForDate, getUpcomingVisits,
            branches, setBranches, getBranchById, getAllBranches,
            cajas, setCajas, getCajaById,
            notifications, addNotification, markNotificationAsRead, getUnreadNotificationsCount, markAllNotificationsAsRead,
            heldCarts, holdCurrentCart, recallCart, deleteHeldCart,
            layaways, setLayaways, addLayaway,
            tasks, setTasks, updateTask, addTask,
            taskComments, setTaskComments, addTaskComment
        }}>
            {children}
        </DataContext.Provider>
    );
};

export const useData = () => {
    const context = useContext(DataContext);
    if (!context) throw new Error('useData must be used within a DataProvider');
    return context;
};