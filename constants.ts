
import React from 'react'; 
import { UserRole, Product, Client, Employee, Project, ProjectStatus, AppModule, User, Visit, VisitStatus, ECommerceSettings, Category, Sale, CartItem, ChatMessage, Order, Supplier, SupplierOrder, SupplierOrderStatus, Branch, Notification, NotificationType, Caja, Estimate, EstimateStatus, InventoryLog, Department, Task, TaskStatus, TaskComment, ProjectPriority, SalePayment } from './types'; // Added Caja, Notification, NotificationType, Estimate, EstimateStatus, InventoryLog, Department, SalePayment
import { 
    BriefcaseIcon,
    Squares2X2Icon,
    BellIcon,
    ClockIcon,
    FoldersIcon,
    ListBulletIcon, 
    UserGroupIcon,
    UsersIcon,
    IdentificationIcon,
    ArrowPathIcon,
    CalendarDaysIcon,
    ChatBubbleLeftRightIcon, 
    ChartBarIcon, 
    HomeIcon,
    ChartPieIcon,
    CashBillIcon,
    Cog6ToothIcon,
    ShoppingCartIcon,
    TruckIcon,
    DocumentArrowUpIcon,
    BanknotesIcon,
    InformationCircleIcon, 
    BuildingStorefrontIcon, 
    CubeIcon, // Placeholder for Caja Icon
    KeyIcon as LoginKeyIcon, // Renamed to avoid conflict
    ArrowLeftOnRectangleIcon as ExitIcon,
    PrinterIcon as PrintIcon,
    FloppyDiskIcon as SaveIcon,
    XMarkIcon as EscKeyIcon,
    ExclamationTriangleIcon as EmergencyIcon,
    CreditCardIcon as CardIcon, // Added
    UserPlusIcon, // Added for client add
    ClipboardDocumentListIcon, // Added for Estimates
    AthMovilIcon, // Added for ATH Movil
    FolderIcon, // Added for Departments
    ArchiveBoxIcon,
    ArrowUturnLeftIcon,
    ShieldCheckIcon,
} from './components/icons'; 

export const ADMIN_EMAIL = 'admin@admin.com';
export const ADMIN_PASSWORD = 'admin';
export const ECOMMERCE_CLIENT_EMAIL = 'cliente.ecommerce@pazzi.com'; // Renamed
export const ECOMMERCE_CLIENT_PASSWORD = 'cliente'; // Renamed
export const PROJECT_CLIENT_EMAIL = 'cliente.proyecto@pazzi.com'; // New
export const PROJECT_CLIENT_PASSWORD = 'cliente'; // New
export const EMPLOYEE_EMAIL = 'empleado@empleado.com';
export const EMPLOYEE_PASSWORD = 'empleado';

export const ECOMMERCE_CLIENT_ID = 'client-ecommerce-user-predefined'; // Renamed
export const PROJECT_CLIENT_ID = 'client-project-user-predefined'; // New
export const ADMIN_USER_ID = 'admin-user'; 
export const DEFAULT_CLIENT_ID = 'client-default-consumidor-final';
export const ANOTHER_ECOMMERCE_CLIENT_ID = 'client-ecommerce-another'; // Renamed for consistency

export const DEFAULT_USERS: (User & { password?: string })[] = [
  { id: ADMIN_USER_ID, email: ADMIN_EMAIL, password: ADMIN_PASSWORD, role: UserRole.MANAGER, name: 'Admin', lastName: 'Pazzi', isEmergencyOrderActive: false, profilePictureUrl: 'https://i.pravatar.cc/150?u=admin-pazzi', permissions: { viewProjectManagement: true, manageProjects: true, accessPOSCashier: true }, alertSettings: {}, pin: '0000' },
  { id: ECOMMERCE_CLIENT_ID, email: ECOMMERCE_CLIENT_EMAIL, password: ECOMMERCE_CLIENT_PASSWORD, role: UserRole.CLIENT_ECOMMERCE, name: 'Cliente', lastName: 'Shopper', isEmergencyOrderActive: false },
  { id: PROJECT_CLIENT_ID, email: PROJECT_CLIENT_EMAIL, password: PROJECT_CLIENT_PASSWORD, role: UserRole.CLIENT_PROJECT, name: 'Roberto', lastName: 'Gómez (Proyecto)', isEmergencyOrderActive: false },
  
  // Employees as Users
  { id: 'emp-1', email: 'ana.juarez@pazzi.com', password: 'empleado', role: UserRole.EMPLOYEE, name: 'Ana', lastName: 'Juárez', isEmergencyOrderActive: false, profilePictureUrl: 'https://i.pravatar.cc/150?u=ana-juarez', permissions: { viewProjectManagement: true, manageProjects: true, accessPOSCashier: true }, pin: '1111' },
  { id: 'emp-2', email: 'carlos.vargas@pazzi.com', password: 'empleado', role: UserRole.EMPLOYEE, name: 'Carlos', lastName: 'Vargas', isEmergencyOrderActive: false, profilePictureUrl: 'https://i.pravatar.cc/150?u=carlos-vargas', permissions: { viewProjectManagement: true, manageProjects: false, accessPOSCashier: false } },
  { id: 'emp-3', email: 'sofia.herrera@pazzi.com', password: 'empleado', role: UserRole.EMPLOYEE, name: 'Sofía', lastName: 'Herrera', isEmergencyOrderActive: false, profilePictureUrl: 'https://i.pravatar.cc/150?u=sofia-herrera', permissions: { viewProjectManagement: true, manageProjects: false, accessPOSCashier: false } },
  { id: 'employee-user-predefined', email: EMPLOYEE_EMAIL, password: EMPLOYEE_PASSWORD, role: UserRole.EMPLOYEE, name: 'Colaborador', lastName: 'Demo', isEmergencyOrderActive: false, profilePictureUrl: 'https://i.pravatar.cc/150?u=colaborador-demo', permissions: { viewProjectManagement: false, manageProjects: false, accessPOSCashier: true }, pin: '1234' },
  
  { id: ANOTHER_ECOMMERCE_CLIENT_ID, email: 'otrocliente.ecommerce@example.com', password: 'otrocliente', role: UserRole.CLIENT_ECOMMERCE, name: 'Otro', lastName: 'Comprador', isEmergencyOrderActive: false },
];

export const INITIAL_BRANCHES: Branch[] = [
    { id: 'branch-central', name: 'Sucursal Central', address: 'Calle Principal 123, Ciudad Capital', phone: '555-0100', isActive: true },
    { id: 'branch-norte', name: 'Sucursal Norte', address: 'Avenida Norte 456, Ciudad Capital', phone: '555-0200', isActive: true },
    { id: 'branch-sur', name: 'Sucursal Sur (Almacén)', address: 'Carretera Sur Km 7, Ciudad Capital', phone: '555-0300', isActive: false }, 
];
const firstActiveBranchId = INITIAL_BRANCHES.find(b => b.isActive)?.id || 'branch-central';

export const INITIAL_CAJAS: Caja[] = [
    { id: '0008', name: 'Caja Principal (0008)', branchId: firstActiveBranchId, isActive: true, applyIVU: true },
    { id: 'caja-02-norte', name: 'Caja Rápida (Norte)', branchId: 'branch-norte', isActive: true, applyIVU: true },
    { id: 'caja-03-central-noiva', name: 'Caja Servicios (Central)', branchId: firstActiveBranchId, isActive: true, applyIVU: false },
];

export const INITIAL_PRODUCTS: Product[] = [
  
  { id: 'prod-tile-ceramic', name: 'Azulejo Cerámico Blanco (Tienda Cliente Ecommerce)', unitPrice: 5, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 1000 }, { branchId: 'branch-central', quantity: 120 }], description: 'Azulejo cerámico blanco brillante (precio por m²). Ideal para baños y cocinas.', imageUrl: 'https://picsum.photos/seed/ceramictile/300/300', skus: ['AZL-CER-BLC-01'], category: 'Revestimientos', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: false, material: 'Cerámica', quality: 'Primera Calidad', width: 30, length: 60, height: 0.8, weight: 1.5 },
  { id: 'prod-counter-granite', name: 'Encimera de Granito Negro (Tienda Cliente Ecommerce)', unitPrice: 180, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 50 }], description: 'Encimera de granito pulido (precio por metro lineal). Resistente y elegante.', imageUrl: 'https://picsum.photos/seed/granitecounter/300/300', skus: ['ENC-GRA-NEG-05'], category: 'Encimeras', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: false },
  { id: 'prod-flooring-wood', name: 'Instalación de Piso de Madera (Tienda Cliente Ecommerce)', unitPrice: 60, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 200 }], description: 'Instalación de piso de ingeniería de roble (precio por m², incluye instalación).', imageUrl: 'https://picsum.photos/seed/woodfloor/300/300', skus: ['PIS-MAD-ROB-02'], category: 'Pisos', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isService: true, isEmergencyTaxExempt: false },
  { id: 'prod-sink-kitchen', name: 'Fregadero Doble Acero Inox. (Tienda Cliente Ecommerce)', unitPrice: 220, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 40 }], description: 'Fregadero de acero inoxidable de alta calidad con dos senos.', imageUrl: 'https://picsum.photos/seed/kitchensink/300/300', skus: ['FRG-COC-DBL-11'], category: 'Fregaderos', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: true },
  { id: 'prod-paint-latex-white-demo', name: 'Pintura Látex Blanca Interior (Tienda Cliente Ecommerce)', unitPrice: 25, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 150 }], description: 'Galón de pintura látex blanca para interiores, lavable and de alta cubrición.', imageUrl: 'https://picsum.photos/seed/whitelatexpaint/300/300', skus: ['PNT-LAT-BLC-GL'], category: 'Pinturas', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: false },
  { id: 'prod-tools-set-basic-demo', name: 'Juego Básico Herramientas (Tienda Cliente Ecommerce)', unitPrice: 45, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 75 }], description: 'Incluye martillo, destornilladores, alicates y cinta métrica.', imageUrl: 'https://picsum.photos/seed/toolsetbasic/300/300', skus: ['TL-SET-BSC-01'], category: 'Herramientas', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: false },
  { id: 'prod-lighting-led-demo', name: 'Bombillo LED Ahorrador (Tienda Cliente Ecommerce)', unitPrice: 8, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 300 }], description: 'Bombillo LED de 9W, luz blanca fría, alta eficiencia.', imageUrl: 'https://picsum.photos/seed/ledbulbdemo/300/300', skus: ['LED-BLB-9W-CW'], category: 'Iluminación', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: true },
  { id: 'prod-cement-bag-demo', name: 'Bolsa de Cemento Gris (Tienda Cliente Ecommerce)', unitPrice: 12, stockByBranch: [{ branchId: ECOMMERCE_CLIENT_ID, quantity: 80 }], description: 'Bolsa de cemento Portland gris de 42.5kg.', imageUrl: 'https://picsum.photos/seed/cementbag/300/300', skus: ['CMT-GRS-42KG'], category: 'Construcción', ivuRate: 0.16, storeOwnerId: ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: true },

  
  { id: 'prod-cabinets-modern', name: 'Juego de Gabinetes Modernos (General)', unitPrice: 2500, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 15 }, { branchId: INITIAL_BRANCHES[1].id, quantity: 5 }], description: 'Set completo de gabinetes de melamina blanca, estilo minimalista.', imageUrl: 'https://picsum.photos/seed/kitchencabinets/300/300', skus: ['GAB-COC-MOD-03'], category: 'Gabinetes', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, supplierId: 'sup-maderas-norte', isEmergencyTaxExempt: false, material: 'Melamina sobre MDF', quality: 'Grado Residencial', width: 240, length: 60, height: 90, weight: 120, compatibility: 'No requiere ensamblaje especializado. Incluye herrajes estándar.' },
  { id: 'prod-paint-interior', name: 'Servicio de Pintura Interior (Global Pazzi)', unitPrice: 300, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 99 }], description: 'Pintura interior de alta calidad (materiales). Precio por habitación estándar.', imageUrl: 'https://picsum.photos/seed/interiorpaint/300/300', skus: ['SRV-PNT-INT-10'], category: 'Servicios de Pintura', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, supplierId: 'sup-pinturas-max', isService: true, isEmergencyTaxExempt: false },
  { id: 'prod-shower-set', name: 'Set de Ducha Lujosa (Global Pazzi)', unitPrice: 450, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 30 }, { branchId: INITIAL_BRANCHES[1].id, quantity: 10 }], description: 'Incluye cabezal de ducha tipo lluvia, teleducha y grifería termostática.', imageUrl: 'https://picsum.photos/seed/showerset/300/300', skus: ['GRI-DUC-LUX-07'], category: 'Grifería y Sanitarios', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, supplierId: 'sup-herrajes-sur', isEmergencyTaxExempt: false },
  { id: 'prod-vanity-bath', name: 'Mueble de Baño con Lavabo (Global Pazzi)', unitPrice: 350, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 25 }], description: 'Mueble de baño suspendido con lavabo de cerámica y espejo.', imageUrl: 'https://picsum.photos/seed/bathvanity/300/300', skus: ['MBL-BAN-LAV-08'], category: 'Muebles de Baño', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, supplierId: 'sup-maderas-norte', isEmergencyTaxExempt: false },
  { id: 'prod-design-consultation', name: 'Consulta de Diseño Interior (Global Pazzi)', unitPrice: 150, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 99 }], description: 'Sesión de 1 hora con un diseñador de interiores profesional.', imageUrl: '', skus: ['SRV-DIS-CONS-01'], category: 'Servicios de Diseño', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, isService: true, isEmergencyTaxExempt: false },
  { id: 'prod-smart-thermostat', name: 'Termostato Inteligente WiFi (Global Pazzi)', unitPrice: 120, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 60 }], description: 'Controla la temperatura de tu hogar desde cualquier lugar.', imageUrl: 'https://picsum.photos/seed/smartthermostat/300/300', skus: ['DOM-TER-WIFI-01'], category: 'Domótica', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, supplierId: 'sup-aluminios-global', isEmergencyTaxExempt: false },
  { id: 'prod-security-camera-admin', name: 'Cámara de Seguridad WiFi (Global Pazzi)', unitPrice: 85, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 40 }], description: 'Cámara de seguridad Full HD con visión nocturna y detección de movimiento.', imageUrl: 'https://picsum.photos/seed/securitycamera/300/300', skus: ['SEC-CAM-WIFI-01'], category: 'Seguridad', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, supplierId: 'sup-aluminios-global', isEmergencyTaxExempt: false },
  { id: 'prod-door-lock-admin', name: 'Cerradura Inteligente (Global Pazzi)', unitPrice: 190, stockByBranch: [{ branchId: firstActiveBranchId, quantity: 22 }], description: 'Cerradura inteligente con teclado numérico y acceso vía app.', imageUrl: '', skus: ['SEC-LCK-SMRT-02'], category: 'Seguridad', ivuRate: 0.16, storeOwnerId: ADMIN_USER_ID, supplierId: 'sup-herrajes-sur', isEmergencyTaxExempt: false },
  { 
    id: 'prod-cable-electric', 
    name: 'Cable Eléctrico THHN #12', 
    unitPrice: 1.5, // Price per meter
    stockByBranch: [{ branchId: firstActiveBranchId, quantity: 500 }, { branchId: INITIAL_BRANCHES[1].id, quantity: 200 }], 
    description: 'Cable de cobre THHN calibre 12, para instalaciones eléctricas.', 
    imageUrl: 'https://picsum.photos/seed/electricwire/300/300', 
    skus: ['CAB-THHN-12'], 
    category: 'Electricidad', 
    ivuRate: 0.16, 
    storeOwnerId: ADMIN_USER_ID,
    isEmergencyTaxExempt: false,
    hasVariations: true,
    variations: [
      { id: 'var-cable-m', name: 'Por Metro', unitPrice: 1.5, sku: 'CAB-THHN-12-M' },
      { id: 'var-cable-hm', name: 'Medio Metro', unitPrice: 0.80, sku: 'CAB-THHN-12-HM' },
      { id: 'var-cable-roll', name: 'Rollo (100m)', unitPrice: 140, sku: 'CAB-THHN-12-ROLL' },
    ]
  },
  
  { id: 'prod-garden-tools-another', name: 'Set Herramientas Jardín (Tienda Otro Cliente Ecommerce)', unitPrice: 75, stockByBranch: [{ branchId: ANOTHER_ECOMMERCE_CLIENT_ID, quantity: 50 }], description: 'Set completo para jardinería, palas, rastrillo, tijeras.', imageUrl: 'https://picsum.photos/seed/gardentools/300/300', skus: ['JAR-TLS-SET-01'], category: 'Jardinería', ivuRate: 0.16, storeOwnerId: ANOTHER_ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: false },
  { id: 'prod-outdoor-lighting-another', name: 'Lámpara Solar Exterior (Tienda Otro Cliente Ecommerce)', unitPrice: 30, stockByBranch: [{ branchId: ANOTHER_ECOMMERCE_CLIENT_ID, quantity: 120 }], description: 'Lámpara solar LED para jardín, resistente al agua.', imageUrl: 'https://picsum.photos/seed/outdoorlight/300/300', skus: ['EXT-SOL-LMP-05'], category: 'Iluminación Exterior', ivuRate: 0.16, storeOwnerId: ANOTHER_ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: true },
  { id: 'prod-plant-pot-another', name: 'Maceta Grande Terracota (Tienda Otro Cliente Ecommerce)', unitPrice: 40, stockByBranch: [{ branchId: ANOTHER_ECOMMERCE_CLIENT_ID, quantity: 60 }], description: 'Maceta de terracota de 50cm de diámetro, ideal para arbustos.', imageUrl: 'https://picsum.photos/seed/plantpot/300/300', skus: ['JAR-POT-TER-50'], category: 'Macetas', ivuRate: 0.16, storeOwnerId: ANOTHER_ECOMMERCE_CLIENT_ID, isEmergencyTaxExempt: false },
  { 
    id: 'prod-bbq-grill-another', 
    name: 'FOXTAIL PARILLA PAILA (Tienda Otro Cliente Ecommerce)', 
    unitPrice: 2.99, 
    stockByBranch: [{ branchId: ANOTHER_ECOMMERCE_CLIENT_ID, quantity: 6 }], 
    description: 'Parrilla de carbón compacta, fácil de transportar.', 
    imageUrl: 'https://picsum.photos/seed/bbqgrill/300/300', 
    skus: ["675451027653", "415022"], 
    category: 'MISCELANEO', 
    ivuRate: 0.16, 
    storeOwnerId: ANOTHER_ECOMMERCE_CLIENT_ID,
    barcode2: '',
    isActive: true,
    isService: false,
    barcode13Digits: '6754510276530', 
    chainCode: 'CC-FP-001', 
    manufacturer: 'MIPAD DE PR, INC.',
    supplierId: 'sup-mipad-pr', 
    costPrice: 1.22,
    profit: 1.77,
    supplierProductCode: '675451027653', 
    departmentId: 'dept-misc', 
    family: 'Cocina Exterior', 
    physicalLocation: 'Pasillo 5, Estante B', 
    displayOnScreen: true,
    requiresSerialNumber: false,
    creationDate: '2023-08-06', 
    useKitchenPrinter: false,
    useBarcodePrinter: false,
    availableStock: 6, 
    isEmergencyTaxExempt: false,
  },
];

export const INITIAL_CATEGORIES: Category[] = Array.from(new Set(INITIAL_PRODUCTS.map(p => JSON.stringify({name:p.category || 'Sin Categoría', storeOwnerId: p.storeOwnerId }))))
    .map((jsonString, index) => {
        const parsed = JSON.parse(jsonString as string);
        return {
            id: `cat-initial-${index}-${parsed.name.toLowerCase().replace(/\s+/g, '-')}-${parsed.storeOwnerId.slice(0,4)}`,
            name: parsed.name,
            storeOwnerId: parsed.storeOwnerId
        };
    });

export const INITIAL_DEPARTMENTS: Department[] = [
    { id: 'dept-misc', name: 'MISCELANEO', storeOwnerId: ANOTHER_ECOMMERCE_CLIENT_ID },
    { id: 'dept-cocina', name: 'Cocina', storeOwnerId: ADMIN_USER_ID },
    { id: 'dept-banos', name: 'Baños', storeOwnerId: ADMIN_USER_ID },
    { id: 'dept-pisos', name: 'Pisos y Revestimientos', storeOwnerId: ADMIN_USER_ID },
];

export const INITIAL_CLIENTS: Client[] = [
  { id: DEFAULT_CLIENT_ID, name: 'Consumidor', lastName: 'Final', email: 'consumidor@final.com', phone: '', address: '', clientType: 'Particular', isActive: true, category: 'Consumidor Final' },
  { id: 'client-1', name: 'Roberto', lastName: 'Gómez', email: 'roberto.gomez@example.com', phone: '555-1234', address: 'Calle Falsa 123, Ciudad Ejemplo', clientType: 'Particular', acquisitionSource: 'Referido', isActive: true, creditLimit: 500, paymentTerms: 'Neto 30', category: 'Cliente General', loyaltyLevel: 'Bronce' },
  { id: 'client-2', name: 'Lucía', lastName: 'Fernández', email: 'lucia.fernandez@example.com', phone: '555-5678', address: 'Avenida Siempre Viva 742, Ciudad Ejemplo', clientType: 'Particular', acquisitionSource: 'Búsqueda Web', isActive: true, creditLimit: 1000, paymentTerms: 'Contado', category: 'Cliente VIP', loyaltyLevel: 'Oro' },
  { id: 'client-3', name: 'Construcciones ABC', lastName: '', email: 'contacto@construabc.com', phone: '555-8765', address: 'Parque Industrial X, Nave 5', clientType: 'Empresa', companyName: 'Construcciones ABC S.A. de C.V.', taxId: 'CABC123456XYZ', contactPersonName: 'Ing. Carlos Torres', industry: 'Construcción', preferredCommunication: 'Email', isActive: true, creditLimit: 25000, paymentTerms: 'Neto 60', category: 'Contratista' },
  { id: ECOMMERCE_CLIENT_ID, name: 'Cliente', lastName: 'Shopper', email: ECOMMERCE_CLIENT_EMAIL, phone: '555-1111', address: 'Online Order Address 1', clientType: 'Particular', isActive: true },
  { id: PROJECT_CLIENT_ID, name: 'Roberto', lastName: 'Gómez (Proyecto)', email: PROJECT_CLIENT_EMAIL, phone: '555-2222', address: 'Project Site Address 1', clientType: 'Particular', isActive: true },
  { id: ANOTHER_ECOMMERCE_CLIENT_ID, name: 'Otro', lastName: 'Comprador', email: 'otrocliente.ecommerce@example.com', phone: '555-3333', address: 'Online Order Address 2', clientType: 'Particular', isActive: true },
];

export const EMPLOYEE_ROLES = ['Gerente de Proyectos', 'Diseñador', 'Contratista General', 'Especialista en Acabados', 'Vendedor POS', 'Administrativo'];
export const CLIENT_PRICE_LEVEL_OPTIONS = ['Precio Venta', 'Precio Nivel 1', 'Precio Nivel 2', 'Contratista', 'Mayorista'];

export const INITIAL_EMPLOYEES: Employee[] = [
  { id: 'emp-1', name: 'Ana', lastName: 'Juárez', email: 'ana.juarez@pazzi.com', role: EMPLOYEE_ROLES[0], hireDate: '2022-03-15', profilePictureUrl: 'https://i.pravatar.cc/150?u=ana-juarez', permissions: { viewProjectManagement: true, manageProjects: true, accessPOSCashier: true }, pin: '1111' },
  { id: 'emp-2', name: 'Carlos', lastName: 'Vargas', email: 'carlos.vargas@pazzi.com', role: EMPLOYEE_ROLES[1], hireDate: '2021-08-01', profilePictureUrl: 'https://i.pravatar.cc/150?u=carlos-vargas', permissions: { viewProjectManagement: true, manageProjects: false, accessPOSCashier: false } },
  { id: 'emp-3', name: 'Sofía', lastName: 'Herrera', email: 'sofia.herrera@pazzi.com', role: EMPLOYEE_ROLES[2], hireDate: '2023-01-10', profilePictureUrl: 'https://i.pravatar.cc/150?u=sofia-herrera', permissions: { viewProjectManagement: true, manageProjects: false, accessPOSCashier: false } },
  { id: 'employee-user-predefined', name: 'Colaborador', lastName: 'Demo', email: EMPLOYEE_EMAIL, role: EMPLOYEE_ROLES[4], hireDate: '2023-05-01', profilePictureUrl: 'https://i.pravatar.cc/150?u=colaborador-demo', permissions: { viewProjectManagement: false, manageProjects: false, accessPOSCashier: true }, pin: '1234' },
];

const currentYear = new Date().getFullYear();
const nextYear = currentYear + 1;

export const INITIAL_PROJECTS: Project[] = [
  { 
    id: 'proj-kitchen-remodel', name: 'Remodelación Cocina Gómez', clientId: 'client-1', status: ProjectStatus.COMPLETED, 
    description: 'Remodelación completa de cocina, incluyendo gabinetes, encimeras y electrodomésticos.', 
    assignedProducts: [{productId: 'prod-cabinets-modern', quantity: 1}, {productId: 'prod-counter-granite', quantity: 5}], 
    assignedEmployeeIds: ['emp-1', 'emp-3'],
    visitDate: `${currentYear}-01-08`, visitTime: '09:30',
    workMode: 'daysAndTimes', workDays: [], 
    workDayTimeRanges: [
        { date: `${currentYear}-02-15`, startTime: '09:00', endTime: '17:00'},
        { date: `${currentYear}-02-16`, startTime: '09:00', endTime: '17:00'},
    ],
    priority: ProjectPriority.MEDIUM,
    purchaseOrder: 'PO-2024-GOMEZ-01',
    projectKey: 'GOMEZ-KITCH'
  },
  { 
    id: 'proj-bathroom-addition', name: 'Ampliación Baño Fernández', clientId: 'client-2', status: ProjectStatus.ACTIVE, 
    description: 'Construcción de un nuevo baño completo en segunda planta.', 
    assignedProducts: [{productId: 'prod-shower-set', quantity: 1}, {productId: 'prod-vanity-bath', quantity: 1}], 
    assignedEmployeeIds: ['emp-2', 'emp-3'],
    visitDate: `${currentYear}-03-01`, visitTime: '14:00',
    workMode: 'daysOnly', workDays: [`${currentYear}-04-20`, `${currentYear}-04-21`, `${currentYear}-04-22`],
    workDayTimeRanges: []
  },
  { 
    id: 'proj-office-fitout', name: 'Adecuación Oficinas ConstruABC', clientId: 'client-3', status: ProjectStatus.PENDING, 
    description: 'Diseño y adecuación de nuevo espacio de oficinas, incluyendo pintura y mobiliario básico.', 
    assignedProducts: [{productId: 'prod-paint-interior', quantity: 5}], 
    assignedEmployeeIds: ['emp-1'],
    // No initial visit or work days set for this pending project
    workMode: 'daysOnly', workDays: [], workDayTimeRanges: []
  },
];


export const INITIAL_SALES: Sale[] = [
  { id: 'sale-1', date: `${currentYear}-01-05T10:30:00Z`, totalAmount: 150.75, items: [{...INITIAL_PRODUCTS[0], quantity: 2}, {...INITIAL_PRODUCTS[2], quantity: 1}], paymentMethod: 'Efectivo', cajaId: '0008', employeeId: 'employee-user-predefined', branchId: firstActiveBranchId, paymentStatus: 'Pagado' },
  { id: 'sale-2', date: `${currentYear}-01-05T14:45:00Z`, totalAmount: 88.20, items: [{...INITIAL_PRODUCTS[1], quantity: 3}], paymentMethod: 'Tarjeta', cajaId: '0008', employeeId: 'employee-user-predefined', branchId: firstActiveBranchId, paymentStatus: 'Pagado' },
  {
    id: 'sale-cxc-1',
    date: `${currentYear}-02-10T11:00:00Z`,
    totalAmount: 2850,
    items: [
        {...INITIAL_PRODUCTS.find(p => p.id === 'prod-cabinets-modern')!, quantity: 1},
        {...INITIAL_PRODUCTS.find(p => p.id === 'prod-vanity-bath')!, quantity: 1}
    ],
    paymentMethod: 'Crédito C.',
    cajaId: '0008',
    employeeId: 'emp-1',
    branchId: firstActiveBranchId,
    paymentStatus: 'Pendiente de Pago',
    clientId: 'client-1',
    dueDate: `${currentYear}-03-10`,
    receivableNotes: 'Instalación de cocina'
  },
  {
    id: 'sale-cxc-2',
    date: `${currentYear}-02-15T15:00:00Z`,
    totalAmount: 1500,
    items: [
        {...INITIAL_PRODUCTS.find(p => p.id === 'prod-paint-interior')!, quantity: 5},
    ],
    paymentMethod: 'Crédito C.',
    cajaId: '0008',
    employeeId: 'emp-1',
    branchId: firstActiveBranchId,
    paymentStatus: 'Pendiente de Pago',
    clientId: 'client-3',
    dueDate: `${currentYear}-04-15`,
    receivableNotes: 'Pintura oficinas corporativas. Factura #F-0215'
  },
  {
    id: 'sale-cxc-3',
    date: `${currentYear}-01-20T10:00:00Z`,
    totalAmount: 450,
    items: [
        {...INITIAL_PRODUCTS.find(p => p.id === 'prod-shower-set')!, quantity: 1},
    ],
    paymentMethod: 'Crédito C.',
    cajaId: 'caja-02-norte',
    employeeId: 'employee-user-predefined',
    branchId: 'branch-norte',
    paymentStatus: 'Pendiente de Pago', 
    clientId: 'client-2',
    dueDate: `${currentYear}-02-20`
  },
  {
    id: 'sale-cxc-4',
    date: `${currentYear}-03-01T09:30:00Z`,
    totalAmount: 5600,
    items: [
        {...INITIAL_PRODUCTS.find(p => p.id === 'prod-cabinets-modern')!, quantity: 2},
        {...INITIAL_PRODUCTS.find(p => p.id === 'prod-paint-interior')!, quantity: 2},
    ],
    paymentMethod: 'Crédito C.',
    cajaId: '0008',
    employeeId: 'emp-1',
    branchId: firstActiveBranchId,
    paymentStatus: 'Pendiente de Pago',
    clientId: 'client-3',
    dueDate: `${currentYear}-05-01`
  }
];

export const INITIAL_ESTIMATES: Estimate[] = [
    {
        id: 'est-1',
        date: new Date(new Date().setDate(new Date().getDate() - 10)).toISOString(),
        clientId: 'client-3', // Construcciones ABC
        items: [
            { ...INITIAL_PRODUCTS.find(p => p.id === 'prod-paint-interior')!, quantity: 5 },
            { ...INITIAL_PRODUCTS.find(p => p.id === 'prod-design-consultation')!, quantity: 2 },
        ],
        totalAmount: ((300 * 5) + (150 * 2)) * 1.16, // Assuming 16% tax
        status: EstimateStatus.ENVIADO,
        notes: 'Estimación para oficinas nuevas.',
        employeeId: 'emp-1',
        branchId: firstActiveBranchId
    },
    {
        id: 'est-2',
        date: new Date(new Date().setDate(new Date().getDate() - 2)).toISOString(),
        clientId: 'client-1', // Roberto Gómez
        items: [
            { ...INITIAL_PRODUCTS.find(p => p.id === 'prod-shower-set')!, quantity: 1 },
        ],
        totalAmount: 450 * 1.16, // Assuming 16% tax
        status: EstimateStatus.BORRADOR,
        employeeId: 'employee-user-predefined',
        branchId: firstActiveBranchId
    }
];

export const INITIAL_INVENTORY_LOGS: InventoryLog[] = [];

export const INITIAL_SALE_PAYMENTS: SalePayment[] = [
  {
    id: 'sp-1',
    saleId: 'sale-cxc-1', // partially paid
    paymentDate: `${currentYear}-02-20T14:00:00Z`,
    amountPaid: 1000,
    paymentMethodUsed: 'Transferencia',
    notes: 'Abono #1'
  },
  {
    id: 'sp-2',
    saleId: 'sale-cxc-3', // fully paid
    paymentDate: `${currentYear}-01-25T12:00:00Z`,
    amountPaid: 450,
    paymentMethodUsed: 'Tarjeta',
    notes: 'Pago completo'
  }
];

export const INITIAL_ORDERS: Order[] = [
  { id: 'order-1', date: `${currentYear}-01-03T11:00:00Z`, clientName: 'Cliente Shopper', clientEmail: ECOMMERCE_CLIENT_EMAIL, shippingAddress: 'Calle Inventada 456, Ciudad Web', totalAmount: 205.50, items: [{...INITIAL_PRODUCTS[0], quantity: 1}, {...INITIAL_PRODUCTS[1], quantity: 1}], status: 'Completado', storeOwnerId: ECOMMERCE_CLIENT_ID, paymentMethod: "Tarjeta" },
  { id: 'order-2', date: `${currentYear}-01-04T16:15:00Z`, clientName: 'Otro Comprador', clientEmail: 'otrocliente.ecommerce@example.com', shippingAddress: 'Avenida Digital 789, Pueblo Online', totalAmount: 75.00, items: [{...INITIAL_PRODUCTS[3], quantity:1}], status: 'Enviado', storeOwnerId: ANOTHER_ECOMMERCE_CLIENT_ID, paymentMethod: "PayPal" },
];

export const INITIAL_VISITS: Visit[] = [
    { id: 'visit-1', projectId: 'proj-kitchen-remodel', title: 'Visita Inicial - Toma de Medidas', date: `${currentYear}-01-10`, startTime: '10:00', endTime: '11:30', assignedEmployeeIds: ['emp-1'], status: VisitStatus.COMPLETADO, notes: 'Se tomaron medidas y se discutieron ideas iniciales con el cliente.' },
    { id: 'visit-2', projectId: 'proj-bathroom-addition', title: 'Revisión de Plomería', date: `${currentYear}-04-15`, startTime: '14:00', endTime: '15:00', assignedEmployeeIds: ['emp-3'], status: VisitStatus.PROGRAMADO },
    { id: 'visit-3', projectId: 'proj-office-fitout', title: 'Presentación Propuesta Diseño', date: `${currentYear}-05-05`, startTime: '11:00', endTime: '12:00', assignedEmployeeIds: ['emp-1', 'emp-2'], status: VisitStatus.PROGRAMADO },
];

export const INITIAL_CHAT_MESSAGES: ChatMessage[] = [
    { id: 'msg-proj1-1', projectId: 'proj-kitchen-remodel', senderId: 'client-1', senderName: 'Roberto Gómez', timestamp: `${currentYear}-01-12T10:00:00Z`, text: '¿Cómo va el avance con los gabinetes?' },
    { id: 'msg-proj1-2', projectId: 'proj-kitchen-remodel', senderId: 'emp-1', senderName: 'Ana Juárez', timestamp: `${currentYear}-01-12T10:05:00Z`, text: 'Hola Roberto, los gabinetes están programados para instalación la próxima semana. Te confirmaremos el día exacto pronto.' },
    { id: 'msg-proj2-1', projectId: 'proj-bathroom-addition', senderId: 'client-2', senderName: 'Lucía Fernández', timestamp: `${currentYear}-04-11T15:30:00Z`, text: 'Quería saber si podemos elegir un tipo de azulejo diferente al que vimos.' },
];

export const DEFAULT_ECOMMERCE_SETTINGS: ECommerceSettings = {
    storeName: "Mi Tienda",
    logoUrl: "",
    template: 'Moderno',
    primaryColor: '#0f766e',
    secondaryColor: '#0891b2',
    accentColor: '#f59e0b',
    bannerUrl: '',
    tagline: '',
    description: '',
    contactEmail: '',
    contactPhone: '',
    whatsapp: '',
    address: '',
    facebook: '',
    instagram: '',
    currency: '$',
    isActive: true,
    shippingEnabled: false,
    shippingCost: 0,
    freeShippingThreshold: null,
    shippingNote: '',
    paymentMethods: 'cash',
};



// Define initial supplier orders
export const INITIAL_SUPPLIER_ORDERS: SupplierOrder[] = [
    { 
        id: 'po-admin-001', 
        supplierId: 'sup-maderas-norte', 
        orderDate: `${currentYear-1}-12-01`, 
        expectedDeliveryDate: `${currentYear-1}-12-15`,
        items: [
            { productId: 'prod-cabinets-modern', quantityOrdered: 10, unitCost: 1800 },
            { productId: 'prod-vanity-bath', quantityOrdered: 5, unitCost: 250 }
        ],
        status: SupplierOrderStatus.RECIBIDO_COMPLETO, 
        totalCost: (10*1800) + (5*250), 
        storeOwnerId: ADMIN_USER_ID,
        amountPaid: (10*1800) + (5*250),
        paymentStatus: 'Pagado Completo',
    },
    { 
        id: 'po-admin-002', 
        supplierId: 'sup-herrajes-sur', 
        orderDate: `${currentYear}-01-05`,
        items: [
            { productId: 'prod-shower-set', quantityOrdered: 20, unitCost: 300 }
        ],
        status: SupplierOrderStatus.PEDIDO, 
        totalCost: 20*300, 
        storeOwnerId: ADMIN_USER_ID,
        amountPaid: 0,
        paymentStatus: 'No Pagado',
    },
    { 
        id: 'po-client-another-001', 
        supplierId: 'sup-mipad-pr', 
        orderDate: `${currentYear-1}-07-15`,
        items: [
            { productId: 'prod-bbq-grill-another', quantityOrdered: 12, unitCost: 1.22 }
        ],
        status: SupplierOrderStatus.RECIBIDO_COMPLETO, 
        totalCost: 12 * 1.22, 
        storeOwnerId: ANOTHER_ECOMMERCE_CLIENT_ID,
        amountPaid: 12 * 1.22,
        paymentStatus: 'Pagado Completo',
    },
];


export const INITIAL_NOTIFICATIONS: Notification[] = [
    { id: 'notif-1', title: 'Nuevo Pedido Recibido', message: 'Pedido #order-1 de Cliente Shopper por $205.50.', timestamp: new Date(new Date().setDate(new Date().getDate()-1)).toISOString(), read: true, link: '/ecommerce/orders', type: 'new_order', icon: ShoppingCartIcon },
    { id: 'notif-2', title: 'Chat de Proyecto', message: 'Roberto Gómez: ¿Cómo va el avance con los gabinetes?', timestamp: new Date(new Date().setDate(new Date().getDate()-2)).toISOString(), read: false, link: '/pm/chat', type: 'chat_message', icon: ChatBubbleLeftRightIcon },
    { id: 'notif-3', title: 'Bajo Stock: Termostato Inteligente', message: 'Quedan solo 5 unidades en Sucursal Central.', timestamp: new Date().toISOString(), read: false, type: 'low_stock', link: '/pos/inventory' }
];

export const INITIAL_TASKS: Task[] = [
    { id: 'task-1', projectId: 'proj-kitchen-remodel', title: 'Definir paleta de colores', status: TaskStatus.TODO, archived: false, order: 0, assignedEmployeeIds: ['emp-2'] },
    { id: 'task-2', projectId: 'proj-kitchen-remodel', title: 'Comprar azulejos y grifería', status: TaskStatus.TODO, archived: false, order: 1, assignedEmployeeIds: ['emp-1'] },
    { id: 'task-3', projectId: 'proj-kitchen-remodel', title: 'Demoler cocina antigua', status: TaskStatus.IN_PROGRESS, archived: false, order: 0, assignedEmployeeIds: ['emp-3'] },
    { id: 'task-4', projectId: 'proj-kitchen-remodel', title: 'Instalar plomería nueva', status: TaskStatus.IN_PROGRESS, archived: false, order: 1, assignedEmployeeIds: ['emp-3'] },
    { id: 'task-5', projectId: 'proj-kitchen-remodel', title: 'Instalar gabinetes', status: TaskStatus.FOR_APPROVAL, archived: false, order: 0, assignedEmployeeIds: ['emp-1', 'emp-3'] },
    { id: 'task-6', projectId: 'proj-kitchen-remodel', title: 'Pintar paredes', status: TaskStatus.DONE, archived: false, order: 0 },
    { id: 'task-7', projectId: 'proj-bathroom-addition', title: 'Planos de ampliación', status: TaskStatus.DONE, archived: false, order: 0, assignedEmployeeIds: ['emp-2'] },
];

export const INITIAL_TASK_COMMENTS: TaskComment[] = [
    { id: 'taskcomment-1', taskId: 'task-3', senderId: 'emp-1', senderName: 'Ana Juárez', timestamp: new Date().toISOString(), text: 'La demolición ha comenzado. Cuidado con el polvo.' },
    { id: 'taskcomment-2', taskId: 'task-3', senderId: 'client-1', senderName: 'Roberto Gómez', timestamp: new Date().toISOString(), text: '¡Excelente! Gracias por el aviso.' },
];


export const inputFormStyle = "block w-full px-3 py-2 text-lg text-neutral-700 dark:text-neutral-100 dark:placeholder:text-neutral-500 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-primary dark:focus:ring-offset-neutral-800 focus:border-primary h-12";
export const INPUT_SM_CLASSES = "h-9 px-2.5 py-1.5 text-sm text-neutral-700 dark:text-neutral-100 dark:placeholder:text-neutral-500 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-600 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-primary dark:focus:ring-offset-neutral-800 focus:border-primary";

export const BUTTON_PRIMARY_CLASSES = "bg-primary hover:bg-secondary text-white font-semibold text-lg py-2 px-4 rounded-md shadow-md transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 dark:focus:ring-offset-neutral-900";
export const BUTTON_PRIMARY_SM_CLASSES = "bg-primary hover:bg-secondary text-white font-semibold text-base py-2 px-3.5 rounded-md shadow-sm transition-colors duration-150 focus:outline-none focus:ring-1 focus:ring-primary focus:ring-offset-1 dark:focus:ring-offset-neutral-800";

export const BUTTON_SECONDARY_CLASSES = "bg-neutral-200 hover:bg-neutral-300 text-neutral-700 dark:bg-neutral-700 dark:hover:bg-neutral-600 dark:text-neutral-200 font-semibold text-lg py-2 px-4 rounded-md shadow-md transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-neutral-400 dark:focus:ring-neutral-500 focus:ring-offset-2 dark:focus:ring-offset-neutral-900";
export const BUTTON_SECONDARY_SM_CLASSES = "bg-neutral-200 hover:bg-neutral-300 text-neutral-700 dark:bg-neutral-700 dark:hover:bg-neutral-600 dark:text-neutral-200 font-semibold text-base py-2 px-3.5 rounded-md shadow-sm transition-colors duration-150 focus:outline-none focus:ring-1 focus:ring-neutral-400 dark:focus:ring-neutral-500 focus:ring-offset-1 dark:focus:ring-offset-neutral-800";

// Botón de CERRAR (rojo): se usa en todos los botones cuyo texto es "Cerrar" (cerrar modal / cerrar formulario).
export const BUTTON_CLOSE_SM_CLASSES = "bg-red-600 hover:bg-red-700 text-white font-semibold text-base py-2 px-3.5 rounded-md shadow-sm transition-colors duration-150 focus:outline-none focus:ring-1 focus:ring-red-400 focus:ring-offset-1 dark:focus:ring-offset-neutral-800";


// POS Specific Button Styles
export const POS_BUTTON_BLUE_CLASSES = "bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_RED_CLASSES = "bg-red-600 hover:bg-red-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-red-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_YELLOW_CLASSES = "bg-yellow-500 hover:bg-yellow-600 text-neutral-800 font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_GREEN_CLASSES = "bg-green-600 hover:bg-green-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-green-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_PURPLE_CLASSES = "bg-purple-600 hover:bg-purple-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_CYAN_CLASSES = "bg-cyan-600 hover:bg-cyan-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-cyan-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_SECONDARY_CLASSES = "bg-neutral-500 hover:bg-neutral-600 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_DARK_RED_CLASSES = "bg-red-800 hover:bg-red-900 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";

export const POS_BUTTON_TEAL_CLASSES = "bg-teal-600 hover:bg-teal-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-teal-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_ORANGE_CLASSES = "bg-orange-500 hover:bg-orange-600 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-orange-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_INDIGO_CLASSES = "bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_CREDIT_CLASSES = "bg-sky-600 hover:bg-sky-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_PINK_CLASSES = "bg-pink-600 hover:bg-pink-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-pink-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";
export const POS_BUTTON_LIME_CLASSES = "bg-lime-600 hover:bg-lime-700 text-white font-medium py-2 px-3 rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-lime-400 focus:ring-offset-2 focus:ring-offset-neutral-800 transition-colors";


// Auth Page Styles
export const authInputStyle = "block w-full px-4 py-2.5 text-lg text-neutral-900 dark:text-neutral-50 bg-neutral-50 dark:bg-neutral-700 border border-neutral-300 dark:border-neutral-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-primary dark:focus:ring-offset-neutral-800 focus:border-primary";
export const authButtonPrimary = "w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-lg font-medium text-white bg-primary hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-offset-2 dark:focus:ring-offset-neutral-800 focus:ring-primary transition-colors";
export const authLinkStyle = "font-medium text-primary hover:text-secondary dark:text-teal-400 dark:hover:text-teal-300";
export const authSecondaryLinkStyle = "inline-flex items-center px-3 py-1.5 border border-neutral-300 dark:border-neutral-600 shadow-sm text-base leading-4 font-medium rounded-md text-neutral-700 dark:text-neutral-200 bg-white dark:bg-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary";


export type SidebarItemConfig = SubModuleLink | SubModuleGroup;
export interface SubModuleLink {
    type: 'link';
    name: string;
    path: string;
    icon?: React.ComponentType<any>;
    /**
     * Permiso(s) requeridos para que un EMPLEADO vea este enlace en la navegación.
     * string = requiere ese permiso; array = requiere AL MENOS uno (canAny).
     * Si se omite, el enlace es visible para cualquier empleado que tenga acceso al módulo.
     * El MANAGER siempre lo ve.
     */
    permission?: string | string[];
}
export interface SubModuleGroup {
    type: 'group';
    name: string;
    icon?: React.ComponentType<any>; 
    children: SubModuleLink[];
}

export const APP_MODULES_CONFIG = [
  // Módulo propio: abre directo la caja (pantalla completa, sin hub). Mismo permiso de siempre.
  {
    name: AppModule.CAJA,
    path: '/pos/cashier',
    icon: CashBillIcon,
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [
      { type: 'link', name: 'Caja Registradora', path: '/pos/cashier', icon: CashBillIcon, permission: 'pos.access' },
    ] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [] as SidebarItemConfig[],
  },
  { 
    name: AppModule.TIENDA, 
    path: '/tienda', 
    icon: Cog6ToothIcon,
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [
      // Catálogo (lo que vendes), Inventario (cuánto hay), Clientes (a quién le vendes) y Personal
      // (quién trabaja y qué puede hacer). Configuración: sucursales.
      { type: 'group', name: 'Catálogo', icon: Squares2X2Icon, children: [
        { type: 'link', name: 'Productos', path: '/tienda/products', icon: Squares2X2Icon, permission: 'products.view' },
        { type: 'link', name: 'Categorías', path: '/tienda/categories', icon: ListBulletIcon, permission: 'categories.manage' },
        { type: 'link', name: 'Departamentos', path: '/tienda/departments', icon: FolderIcon, permission: 'departments.manage' },
        { type: 'link', name: 'Limpieza de catálogos', path: '/tienda/catalog-cleanup', icon: ListBulletIcon, permission: ['categories.manage', 'departments.manage', 'suppliers.manage'] },
      ] },
      { type: 'link', name: 'Inventario', path: '/tienda/inventory', icon: CubeIcon, permission: 'inventory.view' },
      { type: 'link', name: 'Clientes', path: '/tienda/clients', icon: UserGroupIcon, permission: 'clients.view' },
      { type: 'group', name: 'Personal', icon: IdentificationIcon, children: [
        { type: 'link', name: 'Empleados', path: '/tienda/employees', icon: IdentificationIcon, permission: 'employees.view' },
        { type: 'link', name: 'Roles y permisos', path: '/tienda/roles', icon: LoginKeyIcon, permission: 'employees.manage' },
        { type: 'link', name: 'Horarios / Asistencia', path: '/pos/attendance', icon: IdentificationIcon, permission: 'pos.access' },
      ] },
      // Configuración del módulo: Sucursales.
      { type: 'link', name: 'Configuración', path: '/ajustes/tienda', icon: Cog6ToothIcon, permission: 'branches.view' },
    ] as SidebarItemConfig[],
    subModulesAdmin: [] as SidebarItemConfig[],
  },
  { 
    name: AppModule.PROJECT_MANAGEMENT, 
    path: '/pm/dashboard', 
    icon: BriefcaseIcon,
    subModulesProject: [
        { type: 'link', name: 'Dashboard PM', path: '/pm/dashboard', icon: Squares2X2Icon, permission: 'projects.view' },
        { type: 'link', name: 'Proyectos', path: '/pm/projects', icon: FoldersIcon, permission: 'projects.view' },
        { type: 'link', name: 'Mis tareas', path: '/pm/my-tasks', icon: ListBulletIcon, permission: 'projects.view' },
        { type: 'link', name: 'Chat de Proyectos', path: '/pm/chat', icon: ChatBubbleLeftRightIcon, permission: 'projects.view' },
        { type: 'link', name: 'Calendario', path: '/pm/calendar', icon: CalendarDaysIcon, permission: ['visits.manage', 'projects.view'] },
        { type: 'link', name: 'Reportes PM', path: '/pm/reports', icon: ChartBarIcon, permission: 'reports.viewProjects' },
        { type: 'link', name: 'Generar reporte diario', path: '/pm/daily-report', icon: PrintIcon, permission: 'projects.view' },
        { type: 'link', name: 'Histórico', path: '/pm/history', icon: ClipboardDocumentListIcon, permission: 'projects.viewHistory' },
    ] as SidebarItemConfig[],
    subModulesPOS: [] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [] as SidebarItemConfig[],
  },
  { 
    name: AppModule.POS, 
    path: '/pos', 
    icon: CashBillIcon,
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [
        // Orden por momento y por hacia dónde va el dinero: lo vendido, lo que está por venderse,
        // lo que te deben (Cobros) y lo que debes (Compras), y el cuadre de las cajas.
        { type: 'group', name: 'Ventas', icon: ListBulletIcon, children: [
            { type: 'link', name: 'Ventas realizadas', path: '/pos/sales-history', icon: ListBulletIcon, permission: 'pos.viewHistory' },
            { type: 'link', name: 'Entregas', path: '/pos/deliveries', icon: TruckIcon, permission: ['deliveries.view', 'deliveries.manage', 'deliveries.deliver'] },
        ] },
        { type: 'group', name: 'Antes de vender', icon: ClipboardDocumentListIcon, children: [
            { type: 'link', name: 'Estimados', path: '/pos/estimates', icon: ClipboardDocumentListIcon, permission: 'estimates.manage' },
            { type: 'link', name: 'Apartados', path: '/pos/layaways', icon: ArchiveBoxIcon, permission: 'layaways.manage' },
        ] },
        { type: 'group', name: 'Cobros', icon: BanknotesIcon, children: [
            { type: 'link', name: 'Facturas', path: '/pos/invoices', icon: DocumentArrowUpIcon, permission: 'pos.viewHistory' },
            { type: 'link', name: 'Cuentas por cobrar', path: '/pos/accounts-receivable', icon: DocumentArrowUpIcon, permission: 'accounts.viewReceivable' },
            { type: 'link', name: 'Cobros recurrentes', path: '/pos/recurring', icon: ArrowPathIcon, permission: 'accounts.viewReceivable' },
        ] },
        { type: 'group', name: 'Compras', icon: TruckIcon, children: [
            { type: 'link', name: 'Proveedores', path: '/tienda/suppliers', icon: TruckIcon, permission: ['suppliers.view', 'suppliers.manage'] },
            { type: 'link', name: 'Órdenes de compra', path: '/tienda/supplier-orders', icon: DocumentArrowUpIcon, permission: ['supplierOrders.view', 'supplierOrders.manage', 'supplierOrders.receive'] },
            { type: 'link', name: 'Cuentas por pagar', path: '/pos/accounts-payable', icon: BanknotesIcon, permission: 'accounts.viewPayable' },
            { type: 'link', name: 'Devoluciones a proveedor', path: '/pos/supplier-returns', icon: ArrowUturnLeftIcon, permission: ['supplierOrders.view', 'supplierOrders.manage', 'suppliers.view', 'suppliers.manage'] },
        ] },
        { type: 'group', name: 'Cajas', icon: CubeIcon, children: [
            // Cuadres guardados de cada día (todas las cajas): la pestaña "Cortes" de Reportes de Caja.
            { type: 'link', name: 'Cuadres y turnos', path: '/pos/reports?tab=cortes', icon: ClipboardDocumentListIcon, permission: ['reports.viewSales', 'caja.viewDiscrepancies'] },
            { type: 'link', name: 'Reportes de caja', path: '/pos/reports', icon: ChartPieIcon, permission: ['reports.viewSales', 'caja.viewDiscrepancies'] },
        ] },
        // Toda la configuración del módulo en una ventana: Cajas, Métodos de pago, Factura y recibo, Terminal.
        { type: 'link', name: 'Configuración', path: '/ajustes/ventas', icon: Cog6ToothIcon, permission: ['caja.open', 'settings.viewCompany', 'pos.access'] },
    ] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [] as SidebarItemConfig[],
  },
  { 
    name: AppModule.ECOMMERCE, 
    path: '/ecommerce', 
    icon: ShoppingCartIcon,
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [] as SidebarItemConfig[],
    subModulesEcommerce: [
        { type: 'link', name: 'Reportes', path: '/ecommerce/dashboard', icon: HomeIcon, permission: 'ecommerce.viewOrders' },
        { type: 'link', name: 'Diseño de la tienda', path: '/ecommerce/design', icon: Squares2X2Icon, permission: 'ecommerce.manageStore' },
        { type: 'link', name: 'Pedidos Online', path: '/ecommerce/orders', icon: TruckIcon, permission: 'ecommerce.viewOrders' },
        { type: 'link', name: 'Mi Tienda (Vista Previa)', path: `/store/${ADMIN_USER_ID}`, icon: BuildingStorefrontIcon, permission: 'ecommerce.manageStore' },
    ] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [] as SidebarItemConfig[],
  },
  {
    name: AppModule.LEADS,
    path: '/leads',
    icon: UserGroupIcon,
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [] as SidebarItemConfig[],
    subModulesLeads: [
      { type: 'link', name: 'Leads', path: '/leads', icon: UserGroupIcon, permission: 'leads.view' },
      { type: 'link', name: 'Agenda de Leads', path: '/leads/agenda', icon: CalendarDaysIcon, permission: 'leads.view' },
      { type: 'link', name: 'Reportes de Leads', path: '/leads/reports', icon: ChartBarIcon, permission: 'leads.viewReports' },
      { type: 'link', name: 'Configuración del CRM', path: '/leads/settings', icon: Squares2X2Icon, permission: 'leads.managePipeline' },
    ] as SidebarItemConfig[],
  },
  {
    name: AppModule.ADMINISTRACION,
    path: '/admin/dashboard',
    icon: ShieldCheckIcon,
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [
      { type: 'link', name: 'Dashboard Admin', path: '/admin/dashboard', icon: HomeIcon },
      // Toda la configuración del negocio en una ventana: Datos, Preferencias (zona horaria, formatos,
      // IVU, lealtad…), Módulos, Alertas, WhatsApp y Bitácora de accesos.
      { type: 'link', name: 'Configuración', path: '/ajustes/negocio', icon: Cog6ToothIcon },
    ] as SidebarItemConfig[],
  },
  // Solo el super-administrador (ver useModuleAccess).
  {
    name: AppModule.PLATAFORMA,
    path: '/admin/platform',
    icon: ShieldCheckIcon,
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [
      { type: 'link', name: 'Negocios', path: '/admin/platform/businesses', icon: BuildingStorefrontIcon },
      { type: 'link', name: 'Planes', path: '/admin/platform/plans', icon: ClipboardDocumentListIcon },
      { type: 'link', name: 'Prorrateo y cuentas de cobro', path: '/admin/platform/billing', icon: Cog6ToothIcon },
      { type: 'link', name: 'Facturas de plataforma', path: '/admin/platform/invoices', icon: DocumentArrowUpIcon },
      { type: 'link', name: 'WhatsApp', path: '/admin/platform/whatsapp', icon: ChatBubbleLeftRightIcon },
      { type: 'link', name: 'Auditoría', path: '/admin/platform/audit', icon: ClockIcon },
      { type: 'link', name: 'Administradores', path: '/admin/users', icon: UserGroupIcon },
    ] as SidebarItemConfig[],
  },
  {
    name: AppModule.PROJECT_CLIENT_DASHBOARD, 
    path: '/project-client', 
    icon: HomeIcon, // Example, not directly used in sidebar if client has its own layout
    subModulesProject: [] as SidebarItemConfig[],
    subModulesPOS: [] as SidebarItemConfig[],
    subModulesEcommerce: [] as SidebarItemConfig[],
    subModulesProjectClient: [ // These are for client's view
        { type: 'link', name: 'Dashboard Cliente', path: '/project-client/dashboard', icon: Squares2X2Icon },
        { type: 'link', name: 'Calendario Proyecto', path: '/project-client/calendar', icon: CalendarDaysIcon },
        { type: 'link', name: 'Chat del Proyecto', path: '/project-client/chat', icon: ChatBubbleLeftRightIcon }, // Path will be dynamic with projectId
    ] as SidebarItemConfig[],
    subModulesTienda: [] as SidebarItemConfig[],
    subModulesAdmin: [] as SidebarItemConfig[],
  },
];

// ─────────────────────────────────────────────
// MÓDULOS APAGABLES (interruptor maestro por negocio)
// ─────────────────────────────────────────────
// Solo estos módulos principales pueden activarse/desactivarse desde Administración.
// Administración y Portal Cliente quedan SIEMPRE activos.
export const TOGGLEABLE_MODULES: AppModule[] = [
  AppModule.CAJA,
  AppModule.TIENDA,
  AppModule.PROJECT_MANAGEMENT,
  AppModule.POS,
  AppModule.ECOMMERCE,
  AppModule.LEADS,
];

// Prefijo de ruta → módulo, para saber a qué módulo pertenece una URL.
const MODULE_PATH_PREFIX: Array<{ prefix: string; module: AppModule }> = [
  // Secciones del super-administrador, antes del genérico /admin.
  { prefix: '/admin/platform', module: AppModule.PLATAFORMA },
  { prefix: '/admin/users', module: AppModule.PLATAFORMA },
  { prefix: '/admin/account', module: AppModule.PLATAFORMA },
  { prefix: '/admin/preferences', module: AppModule.PLATAFORMA },
  // La caja es su propio módulo aunque conserva su ruta /pos/cashier.
  { prefix: '/pos/cashier', module: AppModule.CAJA },
  // Ventana de configuración de cada módulo.
  { prefix: '/ajustes/ventas', module: AppModule.POS },
  { prefix: '/ajustes/tienda', module: AppModule.TIENDA },
  { prefix: '/ajustes/negocio', module: AppModule.ADMINISTRACION },
  // Overrides específicos ANTES del genérico /tienda: Proveedores y Pedidos a Proveedor
  // se movieron al módulo de Punto de Venta aunque conservan su ruta /tienda/*.
  { prefix: '/tienda/suppliers', module: AppModule.POS },
  { prefix: '/tienda/supplier-orders', module: AppModule.POS },
  { prefix: '/tienda', module: AppModule.TIENDA },
  { prefix: '/pm', module: AppModule.PROJECT_MANAGEMENT },
  // Horarios / Asistencia se movió a Tienda (junto a Empleados) aunque conserva su ruta /pos/*.
  { prefix: '/pos/attendance', module: AppModule.TIENDA },
  { prefix: '/pos', module: AppModule.POS },
  { prefix: '/ecommerce', module: AppModule.ECOMMERCE },
  { prefix: '/leads', module: AppModule.LEADS },
  { prefix: '/admin', module: AppModule.ADMINISTRACION },
];

/** Devuelve el módulo al que pertenece una ruta, o null si no pertenece a ninguno. */
export function getModuleForPath(pathname: string): AppModule | null {
  const match = MODULE_PATH_PREFIX.find(
    ({ prefix }) => pathname === prefix || pathname.startsWith(prefix + '/')
  );
  return match ? match.module : null;
}

export const VISIT_STATUS_OPTIONS = Object.values(VisitStatus);
export const SUPPLIER_ORDER_STATUS_OPTIONS = Object.values(SupplierOrderStatus);
export const PROJECT_STATUS_OPTIONS = Object.values(ProjectStatus);
export const ESTIMATE_STATUS_OPTIONS = Object.values(EstimateStatus);
