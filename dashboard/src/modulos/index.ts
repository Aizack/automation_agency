/**
 * Barrel Central de Módulos (Nivel 2)
 * -------------------------------------------------------------
 * Exporta todos los orquestadores y widgets reutilizables listos
 * para ser ensamblados por el Módulo Todo-en-Uno (Cockpit) o por
 * cualquier vista del ERP sin acoplamiento.
 */

// Orquestador Maestro
export { MainOrquestador } from './mainOrquestador';
export type { ModuloId, MainOrquestadorProps } from './mainOrquestador';

// Módulo 1: Facturación
export { OrquestadorFacturacion } from './orquestadorFacturacion';
export { LinkFacturacion } from './Facturacion/linkFacturacion';
export { CreateInvoiceModal } from './Facturacion/modals/CreateInvoiceModal';
export { InvoiceDetailModal } from './Facturacion/modals/InvoiceDetailModal';

// Módulo 2: Cartera
export { OrquestadorCartera } from './orquestadorCartera';
export { LinkCartera } from './Cartera/linkCartera';
export { PaymentInstallmentModal } from './Cartera/modals/PaymentInstallmentModal';

// Módulo 3: Domicilios & Rutas
export { OrquestadorDomicilios } from './orquestadorDomicilios';
export { LinkDomicilios } from './Domicilios/linkDomicilios';
export { TodayDeliveriesWidget } from './Domicilios/widgets/TodayDeliveriesWidget';
export { DeliveryStopCard } from './Domicilios/components/DeliveryStopCard';

// Módulo 4: Inventario
export { OrquestadorInventario } from './orquestadorInventario';
export { LinkInventario } from './Inventario/linkInventario';
export { UniversalStockSearchWidget } from './Inventario/widgets/UniversalStockSearchWidget';
export { ProductFormModal, SaaSErpProductFormModal } from './Inventario/modals/ProductFormModal';
export { BarcodeSVG } from './Inventario/components/BarcodeSVG';
export { InventoryRotationView } from './Inventario/components/InventoryRotationView';

// Módulo 5: Caja & Arqueos
export { OrquestadorCaja } from './orquestadorCaja';
export { LinkCaja } from './Caja/linkCaja';

// Módulo 6: CRM / Clientes
export { OrquestadorCRM } from './orquestadorCRM';
export { LinkCRM } from './CRM/linkCRM';

// Módulo 7: Empleados, Nómina & Turnos
export { OrquestadorEmpleados, OrquestadorPerfilEmpleado } from './orquestadorEmpleados';
export { LinkEmpleados } from './Empleados/linkEmpleados';
export { LinkPerfilEmpleado } from './Empleados/linkPerfilEmpleado';

// Módulo 8: Finanzas (Contabilidad, Gastos, Cotizaciones, Documentos Soporte)
export {
  OrquestadorContabilidad,
  OrquestadorGastos,
  OrquestadorCotizaciones,
  OrquestadorDocumentosSoporte,
} from './orquestadorFinanzas';
export { LinkContabilidad } from './Finanzas/linkContabilidad';
export { LinkGastos } from './Finanzas/linkGastos';
export { LinkCotizaciones } from './Finanzas/linkCotizaciones';
export { LinkDocumentosSoporte } from './Finanzas/linkDocumentosSoporte';
export { TreasuryTransferModal } from './Finanzas/modals/TreasuryTransferModal';

// Módulo 9: Clínica & Óptica (Citas, Fórmulas, Laboratorio)
export {
  OrquestadorCitas,
  OrquestadorFormulas,
  OrquestadorLaboratorio,
} from './orquestadorClinicaOptica';

// Módulo 10: Operaciones (Compras, Proveedores) & Configuración (Agente IA, Tienda)
export {
  OrquestadorOrdenesCompra,
  OrquestadorProveedores,
} from './orquestadorOperaciones';
export {
  OrquestadorAgenteIA,
  OrquestadorConfiguracionTienda,
} from './orquestadorConfiguracion';
export { LinkSuscripcionYBold } from './Configuracion';

// Módulo 11 (Todo-en-Uno): Cockpit Mostrador 360°
export { OrquestadorCockpit } from './orquestadorCockpit';
export { LinkCockpit } from './Cockpit/linkCockpit';
export { QuickCarteraWidget } from './Cockpit/widgets/QuickCarteraWidget';
export { QuickPosCheckoutWidget } from './Cockpit/widgets/QuickPosCheckoutWidget';

// Módulo 12: Soporte Operativo IA In-App
export { OrquestadorSoporteIA } from './orquestadorSoporteIA';
export { LinkSoporteIA, ChangeRequestCard } from './SoporteIA';

// Módulo 13: Impresión Térmica & Etiquetas
export { OrquestadorImpresion } from './orquestadorImpresion';
export {
  LinkImpresion,
  BarcodePrintDialog,
  InvoicePrintModal,
  FrantBarcodePrintDialog,
  SaaSErpInvoicePrintModal,
  SaaSErpPrintingSettings,
} from './Impresion';

// Módulo 14: Marketing Digital & Cerebro Astryx
export { OrquestadorMarketing } from './orquestadorMarketing';
export {
  LinkMarketing,
  MarketingBrainPanel,
  MarketingStudioPanel,
  MarketingMetaConnectModal,
} from './Marketing';

// Módulo 15: Planeación Empresarial, Liquidez Real & IA CFO
export { OrquestadorPlaneacion } from './orquestadorPlaneacion';
export {
  LinkPlaneacion,
  LiquidityAndSimulatorPanel,
  AiCfoStrategyPanel,
} from './Planeacion';

// Módulo 16: Modo Recorrido / Demo Space Interactivo + Mascota Oficial FrantBot
export { OrquestadorModoRecorrido } from './orquestadorModoRecorrido';
export { LinkModoRecorrido, LiveErpSpotlightBar, FrantBotMascot } from './ModoRecorrido';
