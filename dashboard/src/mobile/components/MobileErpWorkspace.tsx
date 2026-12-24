import React from 'react';
import { FieldOpsShell } from './FieldOpsShell';
import type { FieldOpsDockItem } from './FieldOpsShell';
import type { MobileErpModuleDefinition, MobileErpModuleKey } from '../utils/mobileErpModules';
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
import { OrquestadorModoRecorrido, FrantBotMascot } from '../../modulos/orquestadorModoRecorrido';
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
}) => {
  const currentDef = permittedModules.find((m) => m.key === activeModule) || permittedModules[0];
  const category = clientData?.category;

  const quickDockKeys: MobileErpModuleKey[] = ['facturacion', 'inventario', 'clientes'];
  const quickDockModules = quickDockKeys
    .map((key) => permittedModules.find((m) => m.key === key))
    .filter((m): m is MobileErpModuleDefinition => Boolean(m))
    .slice(0, 3);

  const dockItems: FieldOpsDockItem[] = [
    {
      id: 'back_portal',
      icon: 'arrow_back',
      label: 'Inicio',
      active: false,
      onClick: onBack,
    },
    ...quickDockModules.map((mod) => ({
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
        return category === 'restaurante' ? (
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

    const isNativeMobileCard =
      currentDef?.key === 'arqueo_caja' ||
      currentDef?.key === 'modo_guia' ||
      (currentDef?.key === 'facturacion' && category !== 'restaurante');

    return (
      <FieldOpsShell
        userName={currentDef?.label || 'Módulo ERP'}
        userSubtitle={`${activeUserName} · ${clientData?.branch_name || clientData?.name || 'Sede Activa'}`}
        onLogout={onLogout}
        dockItems={dockItems}
        headerRight={
          <button
            type="button"
            onClick={onBack}
            className="px-2.5 h-9 rounded-xl bg-white/12 hover:bg-white/20 text-white text-[11px] font-bold flex items-center gap-1 border-0 cursor-pointer transition"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Portal</span>
          </button>
        }
        headerExtra={
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
            {permittedModules.map((mod) => {
              const isActive = currentDef?.key === mod.key;
              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => onSelectModule(mod.key)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap flex items-center gap-1.5 border cursor-pointer transition shrink-0 ${
                    isActive
                      ? 'bg-[#D9381E] text-white border-[#D9381E] shadow-xs'
                      : 'bg-white/10 text-white/80 border-white/10 hover:bg-white/15'
                  }`}
                >
                  {mod.key === 'modo_guia' ? (
                    <FrantBotMascot size={16} animateFloat={false} />
                  ) : (
                    <span className="material-symbols-outlined text-[14px]">{mod.icon}</span>
                  )}
                  <span>{mod.shortLabel}</span>
                </button>
              );
            })}
          </div>
        }
      >
        {isNativeMobileCard ? (
          renderModule()
        ) : (
          <div className="bg-[#FAF8F5] border-[1.5px] border-[#E2DFD7] rounded-2xl p-2.5 sm:p-4 overflow-x-hidden shadow-xs select-text">
            {renderModule()}
          </div>
        )}
      </FieldOpsShell>
    );
};
