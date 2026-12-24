import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type { CarteraInvoice, CarteraInstallment, PaymentActionType, CarteraPaymentMethod } from '../types/cartera.types';
import { formatCOP } from '../functions/carteraCalculators';
import { registerInstallmentPaymentApi } from '../functions/carteraApi';
import { BankAccountSelectField } from '../components/BankAccountSelectField';

interface PaymentInstallmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    clientId: string;
    invoice: CarteraInvoice;
    installment: CarteraInstallment;
    onPaymentSuccess: () => void;
}

export const PaymentInstallmentModal: React.FC<PaymentInstallmentModalProps> = ({
    isOpen,
    onClose,
    clientId,
    invoice,
    installment,
    onPaymentSuccess
}) => {
    const pendingAmount = installment
        ? Math.max(0, parseFloat(String(installment.amount || '0')) - parseFloat(String(installment.paid_amount || '0')))
        : 0;

    const [payAmount, setPayAmount] = useState(pendingAmount.toFixed(2));
    const [paymentMethod, setPaymentMethod] = useState<CarteraPaymentMethod>('efectivo');
    const [bankAccountId, setBankAccountId] = useState('');
    const [actionType, setActionType] = useState<PaymentActionType>('pay');
    const [submitting, setSubmitting] = useState(false);
    const [transactionSuccess, setTransactionSuccess] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        try {
            setSubmitting(true);
            const numericAmount = parseFloat(payAmount) || 0;
            await registerInstallmentPaymentApi(clientId, invoice.id, installment.id, {
                amount: numericAmount,
                actionType,
                paymentMethod: (actionType === 'pay' && numericAmount > 0) ? paymentMethod : null,
                bankAccountId: (actionType === 'pay' && numericAmount > 0 && paymentMethod === 'transferencia' && bankAccountId) ? bankAccountId : undefined,
            });

            setTransactionSuccess(true);
            setTimeout(() => {
                setTransactionSuccess(false);
                onClose();
                onPaymentSuccess();
            }, 1200);
        } catch (err: any) {
            setErrorMsg(err.message || 'Error al procesar la cuota.');
        } finally {
            setSubmitting(false);
        }
    };

    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#161616]/60 backdrop-blur-xs p-4 text-left animate-fade-in">
            <div className="bg-[#F6F4EE] border border-[#161616] rounded-none w-full max-w-md p-6 shadow-2xl max-h-[85vh] overflow-y-auto custom-scrollbar my-auto">
                <div className="flex justify-between items-center border-b border-[#E2DFD7] pb-3 mb-4">
                    <div>
                        <span className="text-[10px] font-mono tracking-widest text-[#D9381E] uppercase block font-bold">GESTIÓN DE COBRO</span>
                        <h4 className="font-serif font-bold text-lg text-[#161616]">Procesar Transacción sobre Cuota</h4>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1 text-[#76746E] hover:text-[#161616] cursor-pointer border-0 bg-transparent transition-colors"
                        title="Cerrar modal"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                {transactionSuccess ? (
                    <div className="p-8 text-center space-y-2">
                        <span className="material-symbols-outlined text-4xl text-[#137333]">check_circle</span>
                        <p className="font-serif font-bold text-sm text-[#161616]">Transacción guardada con éxito.</p>
                        <p className="text-xs text-[#76746E] font-mono">Actualizando plan de amortización...</p>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                        {errorMsg && (
                            <div className="p-3 bg-[#FCE8E6] border border-[#C5221F] text-[#C5221F] font-mono text-xs">
                                {errorMsg}
                            </div>
                        )}

                        <div className="p-3.5 bg-white border border-[#E2DFD7] rounded-none space-y-1 shadow-xs">
                            <p className="text-[10px] font-mono font-bold text-[#76746E] uppercase tracking-wider">INFORMACIÓN DE LA CUOTA</p>
                            <p className="font-bold font-serif text-sm text-[#161616]">
                                {installment.installment_number === 0 ? 'Abono Inicial' : `Cuota #${installment.installment_number}`}
                            </p>
                            <div className="flex justify-between text-xs pt-1 font-mono">
                                <span>Valor Cuota: <strong className="text-[#161616]">{formatCOP(installment.amount)}</strong></span>
                                <span>Saldo: <strong className="text-[#D9381E]">{formatCOP(pendingAmount)}</strong></span>
                            </div>
                        </div>

                        <div className="space-y-1">
                            <label className="font-mono font-bold uppercase text-[10px] text-[#76746E] tracking-wider block">
                                Estrategia / Acción Comercial
                            </label>
                            <select
                                value={actionType}
                                onChange={(e) => setActionType(e.target.value as PaymentActionType)}
                                className="w-full bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-[#161616] focus:border-[#161616] outline-none cursor-pointer text-xs font-mono"
                            >
                                <option value="pay">💰 Registrar Abono o Pago Normal</option>
                                <option value="accumulate">🔄 Acumulativa (Mudar saldo a cuota siguiente)</option>
                                <option value="refinance">📅 Alargar Plazo (Mudar saldo a cuota nueva al final)</option>
                            </select>
                        </div>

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
                                </div>

                                {(parseFloat(payAmount) || 0) > 0 && (
                                    <div className="space-y-1 animate-fade-in">
                                        <label className="font-mono font-bold uppercase text-[10px] text-[#D9381E] tracking-wider block">
                                            Método de Pago *
                                        </label>
                                        <select
                                            value={paymentMethod}
                                            onChange={(e) => {
                                                const nextMethod = e.target.value as CarteraPaymentMethod;
                                                setPaymentMethod(nextMethod);
                                                if (nextMethod !== 'transferencia') setBankAccountId('');
                                            }}
                                            className="w-full bg-white border border-[#E2DFD7] rounded-none px-3 py-2 text-[#161616] focus:border-[#161616] outline-none cursor-pointer text-xs font-mono font-bold"
                                        >
                                            <option value="efectivo">💵 Efectivo</option>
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
                                disabled={submitting}
                                className="flex-1 px-4 py-2 bg-[#161616] hover:bg-[#2b2b2b] text-[#F6F4EE] font-mono font-bold rounded-none transition text-xs cursor-pointer uppercase tracking-wider shadow-xs border-0 disabled:opacity-50 flex items-center justify-center gap-1.5"
                            >
                                {submitting && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                                {submitting ? 'Procesando...' : 'Confirmar'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>,
        document.body
    );
};
