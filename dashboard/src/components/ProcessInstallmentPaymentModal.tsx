import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { authFetch as fetch } from '../utils/api';
import { BankAccountSelectField } from '../modulos/Cartera/components/BankAccountSelectField';
import { payFullInvoiceDirectApi, registerInstallmentPaymentApi } from '../modulos/Cartera/functions/carteraApi';
import type { CarteraPaymentMethod, PaymentActionType } from '../modulos/Cartera/types/cartera.types';

export interface InstallmentData {
  id: string;
  installment_number: number;
  due_date: string;
  amount: string | number;
  paid_amount: string | number;
  status: string;
  payment_method?: string;
}

export interface InvoiceBasicData {
  id: string;
  invoice_number: string;
  customer_name: string;
  total_amount: string | number;
  balance_due?: string | number;
  payment_method?: string;
}

interface ProcessInstallmentPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  clientId: string;
  invoice: InvoiceBasicData;
  installment?: InstallmentData | null;
  onSuccess: () => void;
}

export const ProcessInstallmentPaymentModal: React.FC<ProcessInstallmentPaymentModalProps> = ({
  isOpen,
  onClose,
  clientId,
  invoice,
  installment,
  onSuccess
}) => {
  const [activeInstallment, setActiveInstallment] = useState<InstallmentData | null>(installment || null);
  const [allInstallments, setAllInstallments] = useState<InstallmentData[]>([]);

  const [actionType, setActionType] = useState<PaymentActionType>('pay');
  const [payAmount, setPayAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<CarteraPaymentMethod>('efectivo');
  const [bankAccountId, setBankAccountId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [transactionSuccess, setTransactionSuccess] = useState(false);

  const formatCOP = (val: number | string) => {
    const num = typeof val === 'string' ? parseFloat(val || '0') : val;
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(num);
  };

  // Cargar cuotas de la factura si no se pasaron o para permitir seleccionar
  useEffect(() => {
    if (!isOpen || !invoice?.id) return;

    let isMounted = true;
    const fetchInstallments = async () => {
      try {
        const res = await fetch(`/api/clients/${clientId}/invoices/${invoice.id}`);
        const json = await res.json();
        if (isMounted && json.success && json.data) {
          const insts: InstallmentData[] = json.data.installments || [];
          setAllInstallments(insts);

          // Si ya teníamos una cuota específica, usarla
          if (installment) {
            const found = insts.find(i => i.id === installment.id);
            setActiveInstallment(found || installment);
            const pendAmt = Math.max(0, parseFloat(String((found || installment).amount)) - parseFloat(String((found || installment).paid_amount || '0')));
            setPayAmount(String(pendAmt > 0 ? pendAmt : (found || installment).amount));
          } else {
            // Seleccionar la primera cuota pendiente (priorizando installment_number > 0 o la que deba dinero)
            const firstPending = insts.find(i => i.status === 'pending' || (parseFloat(String(i.amount)) - parseFloat(String(i.paid_amount || '0')) > 0)) || insts[0];
            if (firstPending) {
              setActiveInstallment(firstPending);
              const pendAmt = Math.max(0, parseFloat(String(firstPending.amount)) - parseFloat(String(firstPending.paid_amount || '0')));
              setPayAmount(String(pendAmt > 0 ? pendAmt : firstPending.amount));
            } else {
              // Si no tiene cuotas estructuradas (ej: contado pendiente), el monto es el saldo de la factura
              const bal = parseFloat(String(invoice.balance_due ?? invoice.total_amount ?? '0'));
              setPayAmount(String(bal > 0 ? bal : invoice.total_amount));
            }
          }
        }
      } catch (err) {
        console.error('Error fetching installments for modal:', err);
      }
    };

    fetchInstallments();

    return () => {
      isMounted = false;
    };
  }, [isOpen, invoice?.id, clientId, installment]);

  // Al cambiar de cuota manualmente
  const handleSelectInstallment = (instId: string) => {
    const inst = allInstallments.find(i => i.id === instId);
    if (inst) {
      setActiveInstallment(inst);
      const pendAmt = Math.max(0, parseFloat(String(inst.amount)) - parseFloat(String(inst.paid_amount || '0')));
      setPayAmount(String(pendAmt > 0 ? pendAmt : inst.amount));
    }
  };

  const handleRegisterPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice?.id) return;

    try {
      setSubmitting(true);
      const numericAmount = parseFloat(payAmount) || 0;
      const selectedBank = paymentMethod === 'transferencia' && bankAccountId ? bankAccountId : undefined;

      if (activeInstallment) {
        await registerInstallmentPaymentApi(clientId, invoice.id, activeInstallment.id, {
          amount: numericAmount,
          actionType,
          paymentMethod: actionType === 'pay' && numericAmount > 0 ? paymentMethod : null,
          bankAccountId: actionType === 'pay' && numericAmount > 0 ? selectedBank : undefined,
        });
      } else {
        const activeUserName = localStorage.getItem('emp_name') || localStorage.getItem('session_name') || '';
        await payFullInvoiceDirectApi(clientId, invoice.id, {
          paid_by_name: activeUserName,
          payment_method: paymentMethod,
          bank_account_id: selectedBank,
          amount: numericAmount,
        });
      }
      setTransactionSuccess(true);
      setTimeout(() => {
        setTransactionSuccess(false);
        onSuccess();
        onClose();
      }, 1200);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Error de conexión al procesar el pago.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen || !invoice) return null;

  const currentAmt = activeInstallment ? parseFloat(String(activeInstallment.amount || '0')) : parseFloat(String(invoice.total_amount || '0'));
  const currentPaid = activeInstallment ? parseFloat(String(activeInstallment.paid_amount || '0')) : 0;
  const currentSaldo = Math.max(0, currentAmt - currentPaid);

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-[#161616]/70 backdrop-blur-xs p-3 sm:p-4 text-left animate-fade-in font-sans">
      <div className="bg-[#F6F4EE] border border-[#161616] rounded-none w-full max-w-md p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar my-auto">
        {/* Header Modal */}
        <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3 mb-4">
          <div>
            <span className="text-[10px] font-mono tracking-widest text-[#D9381E] uppercase block font-bold">
              GESTIÓN DE COBRO
            </span>
            <h4 className="font-serif font-bold text-lg text-[#161616] m-0">
              Procesar Transacción sobre Cuota
            </h4>
            <span className="text-xs text-[#76746E] font-mono">
              Factura #{invoice.invoice_number} • {invoice.customer_name}
            </span>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="p-1 text-[#76746E] hover:text-[#161616] cursor-pointer border-0 bg-transparent"
            title="Cerrar"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {transactionSuccess ? (
          <div className="p-8 text-center space-y-2">
            <span className="material-symbols-outlined text-4xl text-[#137333]">check_circle</span>
            <p className="font-serif font-bold text-sm text-[#161616]">Transacción guardada con éxito.</p>
            <p className="text-xs font-mono text-[#76746E]">Actualizando cartera y caja...</p>
          </div>
        ) : (
          <form onSubmit={handleRegisterPayment} className="space-y-4 text-xs">
            {/* Si hay múltiples cuotas, selector de cuota */}
            {allInstallments.length > 1 && (
              <div className="space-y-1">
                <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                  Seleccionar Cuota a Abonar
                </label>
                <select
                  value={activeInstallment?.id || ''}
                  onChange={(e) => handleSelectInstallment(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-[#161616] focus:border-[#161616] outline-none cursor-pointer text-xs font-mono font-bold"
                >
                  {allInstallments.map((inst) => {
                    const sal = Math.max(0, parseFloat(String(inst.amount)) - parseFloat(String(inst.paid_amount || '0')));
                    return (
                      <option key={inst.id} value={inst.id}>
                        Cuota #{inst.installment_number} — Saldo: {formatCOP(sal)} ({inst.status === 'paid' ? 'PAGADA' : 'PENDIENTE'})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Tarjeta de Información de la Cuota / Factura */}
            <div className="p-3.5 bg-white border border-[#E2DFD7] rounded-none space-y-1 shadow-xs">
              <p className="text-[10px] font-mono font-bold text-[#76746E] uppercase tracking-wider">
                {activeInstallment ? 'INFORMACIÓN DE LA CUOTA' : 'INFORMACIÓN DE LA FACTURA'}
              </p>
              <p className="font-bold font-serif text-sm text-[#161616]">
                {activeInstallment ? `Cuota #${activeInstallment.installment_number}` : `Factura #${invoice.invoice_number}`}
              </p>
              <div className="flex justify-between text-xs pt-1 font-mono">
                <span>
                  Valor: <strong className="text-[#161616]">{formatCOP(currentAmt)}</strong>
                </span>
                <span>
                  Saldo Pendiente: <strong className="text-[#D9381E]">{formatCOP(currentSaldo)}</strong>
                </span>
              </div>
            </div>

            {/* Estrategia Comercial (Solo si es cuota) */}
            {activeInstallment && (
              <div className="space-y-1">
                <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                  Estrategia / Acción Comercial
                </label>
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value as PaymentActionType)}
                  className="w-full bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-[#161616] focus:border-[#161616] outline-none cursor-pointer text-xs font-mono"
                >
                  <option value="pay">💵 Registrar Abono o Pago Normal</option>
                  <option value="accumulate">🔄 Acumulativa (Mudar saldo a cuota siguiente)</option>
                  <option value="refinance">📅 Alargar Plazo (Mudar saldo a cuota nueva al final)</option>
                </select>
              </div>
            )}

            {actionType === 'pay' && (
              <>
                <div className="space-y-1">
                  <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                    Monto del Abono ($ COP)
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    min="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-[#161616] focus:border-[#161616] outline-none text-xs font-mono font-bold"
                  />
                  <div className="flex justify-between text-[10px] text-[#76746E] font-mono pt-0.5">
                    <span>Abono total o parcial</span>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(currentSaldo))}
                      className="text-[#D9381E] hover:underline cursor-pointer bg-transparent border-0 p-0 font-bold"
                    >
                      Pagar Saldo Total ({formatCOP(currentSaldo)})
                    </button>
                  </div>
                </div>

                {(parseFloat(payAmount) || 0) > 0 && (
                  <div className="space-y-1 animate-fade-in">
                    <label className="font-mono font-bold uppercase text-[10px] text-[#D9381E] tracking-wider block">
                      Método de Pago *
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => {
                        const next = e.target.value as CarteraPaymentMethod;
                        setPaymentMethod(next);
                        if (next !== 'transferencia') setBankAccountId('');
                      }}
                      className="w-full bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-[#161616] focus:border-[#161616] outline-none cursor-pointer text-xs font-mono font-bold"
                    >
                      <option value="efectivo">💵 Efectivo (Suma a Caja)</option>
                      <option value="transferencia">🏦 Transferencia Bancaria</option>
                      <option value="tarjeta_debito">💳 Tarjeta de Débito</option>
                      <option value="tarjeta_credito">💳 Tarjeta de Crédito</option>
                      <option value="sistecredito">🛍️ Sistecrédito</option>
                      <option value="addi">⚡ Addi</option>
                    </select>
                    <BankAccountSelectField
                      clientId={clientId}
                      visible={paymentMethod === 'transferencia'}
                      value={bankAccountId}
                      onChange={setBankAccountId}
                    />
                    {paymentMethod === 'efectivo' && (
                      <span className="text-[10px] text-[#137333] font-mono block pt-0.5">
                        ● Este abono ingresará directamente al Arqueo de Caja del turno activo.
                      </span>
                    )}
                  </div>
                )}
              </>
            )}

            {actionType === 'accumulate' && (
              <p className="text-[11px] text-[#B06000] p-2.5 bg-[#FEF7E0] border border-[#B06000]/30 rounded-none font-mono">
                ⚠️ <strong>Nota:</strong> Esta acción marcará la cuota actual como resuelta y trasladará automáticamente su saldo pendiente a la siguiente cuota programada.
              </p>
            )}

            {actionType === 'refinance' && (
              <p className="text-[11px] text-[#161616] p-2.5 bg-[#FAF8F5] border border-[#E2DFD7] rounded-none font-mono">
                ℹ️ <strong>Nota:</strong> Se creará una cuota adicional al final de la línea de tiempo con la deuda restante de este periodo, extendiendo la fecha original de cobro.
              </p>
            )}

            {/* Botones de acción */}
            <div className="pt-2 flex gap-3 border-t border-[#E2DFD7]">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="flex-1 px-4 py-2 border border-[#E2DFD7] bg-white text-[#161616] font-mono font-bold rounded-none hover:bg-[#FAF8F5] text-xs cursor-pointer uppercase tracking-wider shadow-xs disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || (actionType === 'pay' && (!payAmount || parseFloat(payAmount) <= 0))}
                className="flex-1 px-4 py-2 bg-[#161616] hover:bg-[#2b2b2b] text-[#F6F4EE] font-mono font-bold rounded-none transition text-xs cursor-pointer uppercase tracking-wider shadow-xs border-0 disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {submitting ? (
                  <>
                    <span className="material-symbols-outlined text-[16px] animate-spin">sync</span>
                    <span>Procesando...</span>
                  </>
                ) : (
                  <span>Confirmar</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};
