import React from 'react';
import { LinkEmpleados } from './Empleados/linkEmpleados';
import { LinkPerfilEmpleado } from './Empleados/linkPerfilEmpleado';
import type {
  EmployeeProfileModuleProps,
  EmployeesModuleProps,
} from './Empleados/types/empleados.types';
import { useSubscriptionAccess } from '../utils/subscriptionAccess';
import { SubscriptionStatusBanner } from '../components/PaywallUpgradeBanner';

/**
 * * orquestadorEmpleados
 * -------------------------------------------------------------
 * Embajador y Gateway público del Módulo de Empleados, Nómina y Turnos (Nivel 2).
 */
export const OrquestadorEmpleados: React.FC<EmployeesModuleProps> = (props) => {
  const { subscription, hasFeature, isUnrestricted } = useSubscriptionAccess(props.clientId);
  const canPayroll = isUnrestricted || hasFeature('payroll_full') || hasFeature('payroll_cune_dian');
  const canAiCv = isUnrestricted || hasFeature('payroll_full');

  return (
    <div className="space-y-3">
      <SubscriptionStatusBanner clientId={props.clientId} subscription={subscription} isAdminOrOwner={true} />
      <LinkEmpleados
        {...props}
        canPayroll={canPayroll}
        canAiCv={canAiCv}
        currentPlanLabel={subscription?.planName}
      />
    </div>
  );
};

export const OrquestadorPerfilEmpleado: React.FC<EmployeeProfileModuleProps> = (props) => {
  return <LinkPerfilEmpleado {...props} />;
};

export * from './Empleados';
export default OrquestadorEmpleados;
