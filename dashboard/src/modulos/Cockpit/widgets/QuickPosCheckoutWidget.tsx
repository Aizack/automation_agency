import React, { useState } from 'react';
import { authFetch as fetch } from '../../../utils/api';
import type { Product } from '../../Inventario/types/inventory.types';
import { SaaSErpInvoicePrintModal } from '../../Impresion/modals/InvoicePrintModal';

export interface CockpitCartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
}

export interface QuickPosCheckoutWidgetProps {
  clientId: string;
  clientProfile?: any;
  cart: CockpitCartItem[];
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onSaleCompleted?: () => void;
  onOpenFullBilling?: () => void;
}

/**
 * Widget de Venta Rápida en Mostrador para el Cockpit 360°.
 * Permite liquidar en segundos (Contado / Transferencia / Tarjeta) e imprimir de inmediato.
 */
export const QuickPosCheckoutWidget: React.FC<QuickPosCheckoutWidgetProps> = ({
  clientId,
  clientProfile,
  cart,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onSaleCompleted,
  onOpenFullBilling,
}) => {
  const [customerName, setCustomerName] = useState('Consumidor Final');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerDoc, setCustomerDoc] = useState('222222222222');
  const [paymentMethod, setPaymentMethod] = useState<'efectivo' | 'transferencia' | 'tarjeta_debito' | 'tarjeta_credito' | 'sistecredito' | 'addi'>('efectivo');
  const [deliveryMethod, setDeliveryMethod] = useState<'local' | 'domicilio'>('local');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [createdInvoice, setCreatedInvoice] = useState<any | null>(null);

  const subtotal = cart.reduce((s, item) => s + item.unitPrice * item.quantity, 0);
  const shipping = deliveryMethod === 'domicilio' ? Number(deliveryFee || 0) : 0;
  const total = subtotal + shipping;

  const handleEmitQuickSale = async () => {
    if (cart.length === 0) {
      alert('Agrega al menos 1 producto desde el buscador de inventario.');
      return;
    }
    if (deliveryMethod === 'domicilio' && !deliveryAddress.trim()) {
      alert('Ingresa la dirección de entrega para el domicilio.');
      return;
    }

    try {
      setSubmitting(true);
      const invoiceNumber = `POS-${Math.floor(100000 + Math.random() * 900000)}`;
      const today = new Date().toISOString().split('T')[0];
      const sellerName =
        localStorage.getItem('emp_name') ||
        localStorage.getItem('session_name') ||
        'Mostrador 360';

      const res = await fetch(`/api/clients/${clientId}/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoice_number: invoiceNumber,
          customer_name: customerName.trim() || 'Consumidor Final',
          customer_phone: customerPhone.trim() || '0000000000',
          customer_document_type: 'CC',
          customer_document_number: customerDoc.trim() || '222222222222',
          customer_address: deliveryMethod === 'domicilio' ? deliveryAddress.trim() : null,
          total_amount: subtotal,
          delivery_method: deliveryMethod,
          delivery_fee: shipping,
          delivery_address: deliveryMethod === 'domicilio' ? deliveryAddress.trim() : null,
          delivery_date: deliveryMethod === 'domicilio' ? today : null,
          payment_method: paymentMethod,
          status: 'paid',
          due_date: today,
          seller_name: sellerName,
          items: cart.map((c) => ({
            product_id: c.product.id,
            product_name: c.product.name,
            quantity: c.quantity,
            price: c.unitPrice,
          })),
        }),
      });
      const json = await res.json();
      if (json.success) {
        const inv = json.invoice || json.data || { id: json.id, invoice_number: invoiceNumber, total_amount: total, customer_name: customerName };
        setCreatedInvoice(inv);
        onClearCart();
        setCustomerName('Consumidor Final');
        setCustomerPhone('');
        setDeliveryAddress('');
        setDeliveryFee(0);
        setDeliveryMethod('local');
        onSaleCompleted?.();
      } else {
        alert(json.error || 'No se pudo emitir la venta rápida.');
      }
    } catch (err) {
      console.error('[QuickPosCheckoutWidget] Error:', err);
      alert('Error de conexión al emitir la venta.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white border border-[#161616] p-4 space-y-3 shadow-sm">
      <div className="flex items-center justify-between border-b border-[#E2DFD7] pb-2">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#D9381E] block">
            CAJA MOSTRADOR RÁPIDA
          </span>
          <h4 className="font-serif text-lg font-bold text-[#161616]">
            Venta Express ({cart.reduce((s, c) => s + c.quantity, 0)} ítems)
          </h4>
        </div>
        <div className="flex items-center gap-2">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              className="text-[10px] font-mono font-bold uppercase text-[#76746E] hover:text-[#D9381E] bg-transparent border-0 cursor-pointer"
            >
              Limpiar
            </button>
          )}
          {onOpenFullBilling && (
            <button
              type="button"
              onClick={onOpenFullBilling}
              className="px-2 py-1 text-[10px] font-mono font-bold uppercase bg-[#FAF8F5] border border-[#E2DFD7] text-[#161616] hover:border-[#161616] cursor-pointer"
            >
              Facturación Completa →
            </button>
          )}
        </div>
      </div>

      {/* Carrito */}
      {cart.length === 0 ? (
        <div className="bg-[#FAF8F5] border border-dashed border-[#E2DFD7] p-6 text-center space-y-1">
          <span className="material-symbols-outlined text-3xl text-[#76746E]/50">point_of_sale</span>
          <p className="text-xs font-mono font-bold text-[#161616]">Carrito vacío</p>
          <p className="text-[11px] text-[#76746E]">
            Haz clic en cualquier producto del Buscador de Inventario para agregarlo aquí al instante.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#E2DFD7] max-h-52 overflow-y-auto border border-[#E2DFD7] px-2.5 bg-[#FAF8F5]/50">
          {cart.map((item) => (
            <div key={item.product.id} className="py-2 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-[#161616] truncate">{item.product.name}</p>
                <p className="text-[10px] font-mono text-[#76746E]">
                  ${Math.round(item.unitPrice).toLocaleString('es-CO')} c/u
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateQty(item.product.id, -1)}
                  className="w-6 h-6 bg-white border border-[#E2DFD7] font-mono font-bold text-xs cursor-pointer"
                >
                  -
                </button>
                <span className="font-mono font-bold w-5 text-center">{item.quantity}</span>
                <button
                  type="button"
                  onClick={() => onUpdateQty(item.product.id, 1)}
                  className="w-6 h-6 bg-white border border-[#E2DFD7] font-mono font-bold text-xs cursor-pointer"
                >
                  +
                </button>
                <strong className="font-mono text-xs w-20 text-right">
                  ${Math.round(item.unitPrice * item.quantity).toLocaleString('es-CO')}
                </strong>
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.product.id)}
                  className="text-[#76746E] hover:text-[#D9381E] bg-transparent border-0 cursor-pointer p-0.5"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Datos rápidos del cliente y método de pago */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <input
          type="text"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="Nombre cliente"
          className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#161616]"
        />
        <input
          type="text"
          value={customerDoc}
          onChange={(e) => setCustomerDoc(e.target.value)}
          placeholder="Cédula / NIT"
          className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#161616]"
        />
        <input
          type="text"
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          placeholder="WhatsApp (opcional)"
          className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#161616]"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <select
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value as any)}
          className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-2 text-xs font-mono font-bold outline-none cursor-pointer"
        >
          <option value="efectivo">💵 Efectivo</option>
          <option value="transferencia">📲 Transferencia / Nequi</option>
          <option value="tarjeta_debito">💳 Tarjeta Débito</option>
          <option value="tarjeta_credito">💳 Tarjeta Crédito</option>
          <option value="sistecredito">🛍️ Sistecrédito</option>
          <option value="addi">⚡ Addi</option>
        </select>

        <select
          value={deliveryMethod}
          onChange={(e) => setDeliveryMethod(e.target.value as any)}
          className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-2 text-xs font-mono font-bold outline-none cursor-pointer"
        >
          <option value="local">🏪 Entrega en Local</option>
          <option value="domicilio">🛵 Despacho a Domicilio</option>
        </select>
      </div>

      {deliveryMethod === 'domicilio' && (
        <div className="grid grid-cols-3 gap-2">
          <input
            type="text"
            value={deliveryAddress}
            onChange={(e) => setDeliveryAddress(e.target.value)}
            placeholder="Dirección completa de entrega *"
            className="col-span-2 bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono outline-none focus:border-[#161616]"
          />
          <input
            type="number"
            step="any"
            value={deliveryFee}
            onChange={(e) => setDeliveryFee(Number(e.target.value) || 0)}
            placeholder="Envío $"
            className="bg-[#FAF8F5] border border-[#E2DFD7] px-2.5 py-1.5 text-xs font-mono font-bold outline-none focus:border-[#161616]"
          />
        </div>
      )}

      {/* Total y Botón Emitir */}
      <div className="flex items-center justify-between pt-2 border-t border-[#E2DFD7]">
        <div>
          <span className="text-[10px] font-mono uppercase text-[#76746E] block">Total a Cobrar</span>
          <strong className="font-mono text-2xl font-extrabold text-[#161616]">
            ${Math.round(total).toLocaleString('es-CO')} <span className="text-xs font-normal text-[#76746E]">COP</span>
          </strong>
        </div>
        <button
          type="button"
          data-tour="cockpit-quick-action"
          disabled={submitting || cart.length === 0}
          onClick={handleEmitQuickSale}
          className="px-5 py-3 bg-[#D9381E] hover:bg-[#b82e18] disabled:opacity-40 text-white font-mono font-bold text-xs uppercase tracking-wider border-0 cursor-pointer shadow-sm transition"
        >
          {submitting ? 'Emitiendo...' : '⚡ Cobrar y Emitir'}
        </button>
      </div>

      {/* Modal de Impresión Inmediata tras venta */}
      {createdInvoice && (
        <SaaSErpInvoicePrintModal
          isOpen={true}
          onClose={() => setCreatedInvoice(null)}
          invoice={createdInvoice}
          store={{
            name: clientProfile?.name || 'Frant ERP',
            nit: clientProfile?.nit,
            address: clientProfile?.address,
            phoneNumber: clientProfile?.phoneNumber,
            invoiceFooter: clientProfile?.invoiceFooter,
            category: clientProfile?.category,
          }}
          clientId={clientId}
        />
      )}
    </div>
  );
};
