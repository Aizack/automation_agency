import React, { useEffect, useState } from 'react';
import { fetchCarteraBankAccountsApi } from '../functions/carteraApi';
import type { BankAccountOption } from '../types/cartera.types';

interface BankAccountSelectFieldProps {
  clientId: string;
  visible: boolean;
  value: string;
  onChange: (bankAccountId: string) => void;
}

export const BankAccountSelectField: React.FC<BankAccountSelectFieldProps> = ({
  clientId,
  visible,
  value,
  onChange,
}) => {
  const [accounts, setAccounts] = useState<BankAccountOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible || !clientId || accounts.length > 0) return;
    let active = true;
    setLoading(true);
    fetchCarteraBankAccountsApi(clientId)
      .then((list) => {
        if (active) setAccounts(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientId, visible, accounts.length]);

  if (!visible) return null;

  return (
    <div className="space-y-1 animate-fade-in">
      <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
        Cuenta Bancaria Destino (Contabilidad)
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={loading}
        className="w-full bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-[#161616] focus:border-[#161616] outline-none cursor-pointer text-xs font-mono"
      >
        <option value="">
          {loading ? 'Cargando cuentas bancarias...' : '— Cuenta bancaria por defecto (111005 / 112005) —'}
        </option>
        {accounts.map((acc) => (
          <option key={acc.id} value={acc.id}>
            {acc.bank_name} • *{String(acc.account_number || '').slice(-4)} ({acc.account_type || 'Banco'})
          </option>
        ))}
      </select>
    </div>
  );
};
