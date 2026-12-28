import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { authFetch as fetch } from '../../../utils/api';

export interface BankAccountOption {
  id: string;
  bank_name: string;
  account_type: string;
  account_number: string;
  puc_code?: string;
}

export interface TreasuryTransferModalProps {
  clientId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  shiftId?: string | null;
  defaultDate?: string;
}

/**
 * Modal compartido para consignaciones / traslados de efectivo desde Caja General (110505)
 * hacia una cuenta bancaria (1110xx/1120xx). Descuenta efectivo del turno sin contarse como gasto.
 */
export const TreasuryTransferModal: React.FC<TreasuryTransferModalProps> = ({
  clientId,
  isOpen,
  onClose,
  onSuccess,
  shiftId,
  defaultDate,
}) => {
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [transferType, setTransferType] = useState<'caja_a_banco' | 'banco_a_banco' | 'banco_a_caja'>('caja_a_banco');
  const [sourceBankAccountId, setSourceBankAccountId] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [cashTargetPuc, setCashTargetPuc] = useState<'110505' | '110510'>('110505');
  const [amount, setAmount] = useState('');
  const [transferDate, setTransferDate] = useState(defaultDate || new Date().toLocaleDateString('en-CA'));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !clientId) return;
    setError('');
    setTransferDate(defaultDate || new Date().toLocaleDateString('en-CA'));
    fetch(`/api/clients/${clientId}/bank-accounts`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.accounts)) {
          setBankAccounts(d.accounts);
          if (d.accounts.length > 0 && !bankAccountId) {
            setBankAccountId(d.accounts[0].id);
          }
          if (d.accounts.length > 0 && !sourceBankAccountId) {
            setSourceBankAccountId(d.accounts[0].id);
          }
        }
      })
      .catch(() => {});
  }, [isOpen, clientId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numAmount = parseFloat(amount);
    if (transferType === 'caja_a_banco' && !bankAccountId) {
      setError('Selecciona la cuenta bancaria destino (créala antes en Configuración si falta).');
      return;
    }
    if (transferType === 'banco_a_banco') {
      if (!sourceBankAccountId || !bankAccountId) {
        setError('Selecciona cuenta bancaria origen y destino.');
        return;
      }
      if (sourceBankAccountId === bankAccountId) {
        setError('La cuenta origen y la cuenta destino deben ser diferentes.');
        return;
      }
    }
    if (transferType === 'banco_a_caja' && !sourceBankAccountId) {
      setError('Selecciona la cuenta bancaria origen del retiro.');
      return;
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      setError('Ingresa un monto positivo mayor a cero.');
      return;
    }

    try {
      setSaving(true);
      const res = await fetch(`/api/clients/${clientId}/treasury-transfers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transfer_type: transferType,
          source_bank_account_id: transferType !== 'caja_a_banco' ? sourceBankAccountId : undefined,
          bank_account_id: transferType !== 'banco_a_caja' ? bankAccountId : undefined,
          cash_target_puc: transferType === 'banco_a_caja' ? cashTargetPuc : undefined,
          amount: numAmount,
          transfer_date: transferDate,
          reference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
          shift_id: transferType === 'caja_a_banco' ? (shiftId || undefined) : undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || 'No se pudo registrar la consignación.');
        return;
      }
      setAmount('');
      setReference('');
      setNotes('');
      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Error de conexión al registrar traslado.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-[#FAF8F3] border border-[#E2DFD7] text-[#161616] rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-fadeIn">
        <div className="px-6 py-5 border-b border-[#E2DFD7] flex justify-between items-center bg-white">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#D9381E] block">
              Tesorería • Sin Impactar Gastos
            </span>
            <h3 className="font-serif text-xl text-[#161616] mt-0.5">
              Traslado / Transferencia de Tesorería
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-[#EFECE6] flex items-center justify-center text-[#6B6862] cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-1.5 bg-[#EFECE6] p-1 rounded-xl text-[11px] font-mono font-bold">
            {[
              { id: 'caja_a_banco', label: 'Caja → Banco' },
              { id: 'banco_a_banco', label: 'Banco → Banco' },
              { id: 'banco_a_caja', label: 'Banco → Caja' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTransferType(t.id as any)}
                className={`py-2 rounded-lg cursor-pointer border-0 transition ${
                  transferType === t.id ? 'bg-[#161616] text-white' : 'bg-transparent text-[#6B6862] hover:text-[#161616]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="bg-[#E6F4EA] border border-[#A8DADC] rounded-2xl p-3 text-xs text-[#1E4620] leading-relaxed">
            {transferType === 'caja_a_banco' && (
              <><strong>Caja → Banco (NIIF 110505 → 1110/1120):</strong> Se descuenta del efectivo del turno para cuadrar tu arqueo sin contarse como gasto.</>
            )}
            {transferType === 'banco_a_banco' && (
              <><strong>Banco → Banco (NIIF 1110/1120 → 1110/1120):</strong> Reubica saldo entre tus cuentas propias sin afectar turno de caja ni gastos.</>
            )}
            {transferType === 'banco_a_caja' && (
              <><strong>Banco → Caja (NIIF 1110/1120 → 1105):</strong> Registra retiros bancarios para fondear Caja General o Caja Menor.</>
            )}
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}

          {transferType !== 'caja_a_banco' && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-1.5">
                Cuenta Bancaria Origen *
              </label>
              <select
                value={sourceBankAccountId}
                onChange={(e) => setSourceBankAccountId(e.target.value)}
                required
                className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#D9381E]"
              >
                {bankAccounts.length === 0 ? (
                  <option value="">No hay cuentas registradas en Configuración</option>
                ) : (
                  bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank_name} ({b.account_type}) • ****{b.account_number?.slice(-4)} {b.puc_code ? `[NIIF ${b.puc_code}]` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {transferType !== 'banco_a_caja' ? (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-1.5">
                Cuenta Bancaria Destino *
              </label>
              <select
                value={bankAccountId}
                onChange={(e) => setBankAccountId(e.target.value)}
                required
                className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#D9381E]"
              >
                {bankAccounts.length === 0 ? (
                  <option value="">No hay cuentas registradas en Configuración</option>
                ) : (
                  bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank_name} ({b.account_type}) • ****{b.account_number?.slice(-4)} {b.puc_code ? `[NIIF ${b.puc_code}]` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-1.5">
                Caja Destino (NIIF) *
              </label>
              <select
                value={cashTargetPuc}
                onChange={(e) => setCashTargetPuc(e.target.value as any)}
                className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#D9381E]"
              >
                <option value="110505">110505 — Caja General</option>
                <option value="110510">110510 — Caja Menor</option>
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-1.5">
                Monto Consignado (COP) *
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ej. 450000"
                className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold outline-none focus:border-[#D9381E]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-1.5">
                Fecha *
              </label>
              <input
                type="date"
                required
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#D9381E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-1.5">
              Comprobante / Referencia (Opcional)
            </label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Ej. Consignación Bancolombia #84920"
              className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#D9381E]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-1.5">
              Notas (Opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Cierre efectivo ventas mañana"
              className="w-full bg-white border border-[#D4CFC5] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#D9381E]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#E2DFD7]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-[#6B6862] hover:bg-[#EFECE6] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || bankAccounts.length === 0}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-[#161616] text-white hover:bg-[#D9381E] transition disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Registrando...' : 'Confirmar Consignación'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
