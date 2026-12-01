import React from 'react';
import { OrquestadorFacturacion } from './orquestadorFacturacion';
import { OrquestadorCartera } from './orquestadorCartera';
import { OrquestadorDomicilios } from './orquestadorDomicilios';
import { OrquestadorInventario } from './orquestadorInventario';
import { OrquestadorCaja } from './orquestadorCaja';
import { OrquestadorCRM } from './orquestadorCRM';
import { OrquestadorEmpleados } from './orquestadorEmpleados';
import { OrquestadorContabilidad, OrquestadorGastos, OrquestadorCotizaciones } from './orquestadorFinanzas';
import { OrquestadorCitas, OrquestadorFormulas, OrquestadorLaboratorio } from './orquestadorClinicaOptica';
import { OrquestadorOrdenesCompra, OrquestadorProveedores } from './orquestadorOperaciones';
import { OrquestadorCockpit } from './orquestadorCockpit';
import { OrquestadorSoporteIA } from './orquestadorSoporteIA';

export type ModuloId =
  | 'cockpit'
  | 'soporte_ia'
  | 'facturacion'
  | 'cartera'
  | 'domicilios'
  | 'inventario'
  | 'crm'
  | 'empleados'
  | 'caja'
  | 'contabilidad'
  | 'gastos'
  | 'cotizaciones'
  | 'citas'
  | 'formulas'
  | 'laboratorio'
  | 'compras'
  | 'proveedores';

export interface MainOrquestadorProps {
    moduloActivo: ModuloId;
    clientId: string;
}

/**
 * * mainOrquestador
 * -------------------------------------------------------------
 * Despachador y Coordinador Central de Módulos (Nivel 2).
 */
export const MainOrquestador: React.FC<MainOrquestadorProps> = ({ moduloActivo, clientId }) => {
    switch (moduloActivo) {
        case 'cockpit':
            return <OrquestadorCockpit clientId={clientId} />;

        case 'soporte_ia':
            return <OrquestadorSoporteIA clientId={clientId} />;

        case 'facturacion':
            return <OrquestadorFacturacion clientId={clientId} />;

        case 'cartera':
            return <OrquestadorCartera clientId={clientId} />;

        case 'domicilios':
            return <OrquestadorDomicilios clientId={clientId} />;

        case 'inventario':
            return <OrquestadorInventario clientId={clientId} />;

        case 'caja':
            return <OrquestadorCaja clientId={clientId} />;

        case 'crm':
            return <OrquestadorCRM clientId={clientId} />;

        case 'empleados':
            return <OrquestadorEmpleados clientId={clientId} />;

        case 'contabilidad':
            return <OrquestadorContabilidad clientId={clientId} />;

        case 'gastos':
            return <OrquestadorGastos clientId={clientId} />;

        case 'cotizaciones':
            return <OrquestadorCotizaciones clientId={clientId} />;

        case 'citas':
            return <OrquestadorCitas clientId={clientId} />;

        case 'formulas':
            return <OrquestadorFormulas clientId={clientId} />;

        case 'laboratorio':
            return <OrquestadorLaboratorio clientId={clientId} />;

        case 'compras':
            return <OrquestadorOrdenesCompra clientId={clientId} />;

        case 'proveedores':
            return <OrquestadorProveedores clientId={clientId} />;

        // Futuros orquestadores a conectar conforme se modularicen:
        // case 'inventario':
        //     return <OrquestadorInventario clientId={clientId} />;
        // case 'crm':
        //     return <OrquestadorCRM clientId={clientId} />;

        default:
            return (
                <div className="p-8 text-center text-[#6B6862]">
                    <p className="font-serif text-lg text-[#161616]">Módulo "{moduloActivo}" no encontrado o en mantenimiento.</p>
                </div>
            );
    }
};

export default MainOrquestador;
