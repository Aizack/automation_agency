import React from 'react';
import { FieldOpsShell } from './FieldOpsShell';
import type { FieldOpsDockItem } from './FieldOpsShell';
import {
  resolveStoreVertical,
  type MobileErpModuleDefinition,
  type MobileErpModuleKey,
} from '../utils/mobileErpModules';
import { OrquestadorFacturacion } from '../../modulos/orquestadorFacturacion';
import { OrquestadorInventario } from '../../modulos/orquestadorInventario';
import { OrquestadorCRM } from '../../modulos/orquestadorCRM';
import {
  OrquestadorContabilidad,
  OrquestadorCotizaciones,
  OrquestadorDocumentosSoporte,
  OrquestadorGastos,
} from '../../modulos/orquestadorFinanzas';
import { OrquestadorCartera } from '../../modulos/orquestadorCartera';
import {
  OrquestadorCitas,
  OrquestadorFormulas,
  OrquestadorLaboratorio,
} from '../../modulos/orquestadorClinicaOptica';
import { OrquestadorDomicilios } from '../../modulos/orquestadorDomicilios';
import { OrquestadorEmpleados } from '../../modulos/orquestadorEmpleados';
import { OrquestadorMarketing } from '../../modulos/orquestadorMarketing';
import { OrquestadorConfiguracionTienda } from '../../modulos/orquestadorConfiguracion';
import { OrquestadorOrdenesCompra } from '../../modulos/orquestadorOperaciones';
import { OrquestadorPlaneacion } from '../../modulos/orquestadorPlaneacion';
import { OrquestadorSoporteIA } from '../../modulos/orquestadorSoporteIA';
import { OrquestadorModoRecorrido } from '../../modulos/orquestadorModoRecorrido';
import { MobileBillingView } from '../views/pos/MobileBillingView';
import { MobileCashShiftView } from '../views/pos/MobileCashShiftView';

interface MobileErpWorkspaceProps {
  clientId: string;
  clientData: any;
  activeUserName: string;
  activeModule: MobileErpModuleKey;
  permittedModules: MobileErpModuleDefinition[];
  onSelectModule: (key: MobileErpModuleKey) => void;
  onBack: () => void;
  onLogout: () => void;
  /** Dock estable del rol padre para evitar cambiar iconos al abrir sub-módulos */
  stableDockItems?: FieldOpsDockItem[];
  backLabel?: string;
}

const ACCOUNTING_TAB_REDIRECT: Record<string, MobileErpModuleKey> = {
  facturacion: 'facturacion',
  registro_gastos: 'registro_gastos',
  documentos_soporte: 'documentos_soporte',
  arqueo_caja: 'arqueo_caja',
  cartera: 'cartera',
  contabilidad: 'contabilidad',
};

export const MobileErpWorkspace: React.FC<MobileErpWorkspaceProps> = ({
  clientId,
  clientData,
  activeUserName,
  activeModule,
  permittedModules,
  onSelectModule,
  onBack,
  onLogout,
  stableDockItems,
  backLabel = 'Módulos',
}) => {
  const currentDef = permittedModules.find((m) => m.key === activeModule) || permittedModules[0];
  const category = clientData?.category;
  const vertical = resolveStoreVertical(category);
  const verticalName =
    vertical === 'optica' ? 'Óptica' : vertical === 'restaurante' ? 'Restaurante' : 'Retail';

  // Dock estable: si el padre pasó su dock de 4 tabs, lo respetamos intacto.
  const fallbackDock: FieldOpsDockItem[] = [
    {
      id: 'back_hub',
      icon: 'apps',
      label: backLabel,
      active: true,
      onClick: onBack,
    },
    ...(['facturacion', 'inventario', 'clientes'] as MobileErpModuleKey[])
      .map((k) => permittedModules.find((m) => m.key === k))
      .filter((m): m is MobileErpModuleDefinition => Boolean(m))
      .slice(0, 3)
      .map((mod) => ({
        id: mod.key,
        icon: mod.icon,
        label: mod.shortLabel,
        active: currentDef?.key === mod.key,
        onClick: () => onSelectModule(mod.key),
      })),
  ];

  const renderModule = () => {
    switch (currentDef?.key) {
      case 'facturacion':
        return vertical === 'restaurante' ? (
          <OrquestadorFacturacion clientId={clientId} />
        ) : (
          <MobileBillingView
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
          />
        );
      case 'inventario':
        return <OrquestadorInventario clientId={clientId} category={category} />;
      case 'clientes':
        return <OrquestadorCRM clientId={clientId} category={category} />;
      case 'cotizaciones':
        return <OrquestadorCotizaciones clientId={clientId} category={category} />;
      case 'cartera':
        return <OrquestadorCartera clientId={clientId} />;
      case 'arqueo_caja':
        return (
          <MobileCashShiftView
            clientId={clientId}
            clientData={clientData}
            activeUserName={activeUserName}
          />
        );
      case 'registro_gastos':
        return <OrquestadorGastos clientId={clientId} />;
      case 'citas':
        return <OrquestadorCitas clientId={clientId} />;
      case 'formulas':
        return <OrquestadorFormulas clientId={clientId} />;
      case 'laboratorio':
        return <OrquestadorLaboratorio clientId={clientId} />;
      case 'domicilios':
        return <OrquestadorDomicilios clientId={clientId} />;
      case 'contabilidad':
        return (
          <OrquestadorContabilidad
            clientId={clientId}
            onNavigateTab={(tab) => {
              const mapped = ACCOUNTING_TAB_REDIRECT[tab];
              if (mapped && permittedModules.some((m) => m.key === mapped)) {
                onSelectModule(mapped);
              }
            }}
          />
        );
      case 'documentos_soporte':
        return <OrquestadorDocumentosSoporte clientId={clientId} />;
      case 'empleados':
        return <OrquestadorEmpleados clientId={clientId} category={category} />;
      case 'marketing_ia':
        return <OrquestadorMarketing clientId={clientId} />;
      case 'soporte_ia':
        return <OrquestadorSoporteIA clientId={clientId} />;
      case 'configuracion':
        return (
          <OrquestadorConfiguracionTienda
            clientId={clientId}
            onProfileUpdated={() => {}}
          />
        );
      case 'operaciones':
        return <OrquestadorOrdenesCompra clientId={clientId} />;
      case 'planeacion':
        return <OrquestadorPlaneacion clientId={clientId} />;
      case 'modo_guia':
        return (
          <OrquestadorModoRecorrido
            clientId={clientId}
            clientData={clientData}
            onExitToErp={onBack}
          />
        );
      default:
        return null;
    }
  };

  const isNativeMobileView =
    currentDef?.key === 'arqueo_caja' ||
    currentDef?.key === 'modo_guia' ||
    (currentDef?.key === 'facturacion' && vertical !== 'restaurante');

  return (
    <FieldOpsShell
      userName={currentDef?.label || 'Módulo ERP'}
      userSubtitle={`${verticalName} · Vista móvil adaptada`}
      onLogout={onLogout}
      dockItems={stableDockItems && stableDockItems.length > 0 ? stableDockItems : fallbackDock}
      bottomPaddingClass={currentDef?.key === 'facturacion' ? 'pb-40' : 'pb-28'}
      headerRight={
        <button
          type="button"
          onClick={onBack}
          className="mobile-header-glass-btn px-2.5 h-9 rounded-xl text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[15px]">arrow_back</span>
          <span>{backLabel}</span>
        </button>
      }
    >
      {isNativeMobileView ? (
        renderModule()
      ) : (
        <div className="mobile-erp-card-scope bg-[#FAF8F3] border border-[#E2DFD7] rounded-2xl p-3 overflow-x-hidden shadow-xs select-text">
          {renderModule()}
        </div>
      )}
    </FieldOpsShell>
  );
};
