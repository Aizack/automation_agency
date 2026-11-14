import React from 'react';
import { OrquestadorFacturacion } from './orquestadorFacturacion';
import { OrquestadorCartera } from './orquestadorCartera';

export type ModuloId = 'facturacion' | 'cartera' | 'inventario' | 'crm' | 'empleados' | 'caja';

export interface MainOrquestadorProps {
    moduloActivo: ModuloId;
    clientId: string;
}

/**
 * * mainOrquestador
 * -------------------------------------------------------------
 * Despachador y Coordinador Central de Módulos (Nivel 2).
 * Conecta el Orquestador Global de la App con los orquestadores
 * específicos de cada módulo (* orquestadorFacturacion, * orquestadorCartera, etc.).
 */
export const MainOrquestador: React.FC<MainOrquestadorProps> = ({ moduloActivo, clientId }) => {
    switch (moduloActivo) {
        case 'facturacion':
            return <OrquestadorFacturacion clientId={clientId} />;

        case 'cartera':
            return <OrquestadorCartera clientId={clientId} />;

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
