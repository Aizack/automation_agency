import React, { useState, useEffect } from 'react';
import { BottomSheet, Badge, Card } from '@astryxdesign/core';
import { authFetch as fetch } from '../../utils/api';

export type HrActionType = 'adelanto' | 'permiso' | 'incapacidad' | 'carta_laboral' | 'historial';

interface EmployeeHrActionsModalProps {
  clientId: string;
  employeeId?: string;
  isOpen: boolean;
  initialAction?: HrActionType;
  onClose: () => void;
  onSuccess?: (msg: string) => void;
}

export const EmployeeHrActionsModal: React.FC<EmployeeHrActionsModalProps> = ({
  clientId,
  employeeId,
  isOpen,
  initialAction = 'adelanto',
  onClose,
  onSuccess
}) => {
  const [activeTab, setActiveTab] = useState<HrActionType>(initialAction);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyList, setHistoryList] = useState<any[]>([]);

  // Form states
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advanceReason, setAdvanceReason] = useState('');
  const [permissionType, setPermissionType] = useState('personal');
  const [permissionStartDate, setPermissionStartDate] = useState('');
  const [permissionEndDate, setPermissionEndDate] = useState('');
  const [permissionReason, setPermissionReason] = useState('');
  const [disabilityEps, setDisabilityEps] = useState('');
  const [disabilityDays, setDisabilityDays] = useState('1');
  const [disabilityStartDate, setDisabilityStartDate] = useState('');
  const [disabilityFileUrl, setDisabilityFileUrl] = useState('');
  const [letterPurpose, setLetterPurpose] = useState('Para trámites bancarios y créditos');
  const [letterContent, setLetterContent] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    setActiveTab(initialAction);
  }, [initialAction, isOpen]);

  useEffect(() => {
    if (isOpen && activeTab === 'historial') {
      loadHistory();
    }
  }, [isOpen, activeTab]);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const url = employeeId 
        ? `/api/clients/${clientId}/hr-documents?employeeId=${employeeId}`
        : `/api/clients/${clientId}/hr-documents`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setHistoryList(data.documents || []);
      }
    } catch (e: any) {
      console.error('Error fetching HR docs:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (docType: string, payload: any) => {
    try {
      setLoading(true);
      setError(null);
      const resolvedEmpId = employeeId || localStorage.getItem('employee_id') || localStorage.getItem('user_id');

      if (!resolvedEmpId) {
        throw new Error('No se detectó un ID de empleado activo en la sesión.');
      }

      const res = await fetch(`/api/clients/${clientId}/hr-documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: resolvedEmpId,
          doc_type: docType,
          ...payload
        })
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Error al procesar la solicitud.');
      }

      if (docType === 'carta_laboral' && data.document?.notes) {
        setLetterContent(data.document.notes);
      }

      if (onSuccess) {
        onSuccess('Solicitud radicada con éxito ante Gestión Humana.');
      }

      if (docType !== 'carta_laboral') {
        onClose();
      }
    } catch (err: any) {
      setError(err.message || 'Error inesperado al enviar solicitud.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <BottomSheet
      label="Portal de Trámites y Gestión Humana"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      height="85vh"
    >
      <div className="p-4 flex flex-col h-full bg-[#FAF8F5] text-[#161616] font-sans">
        {/* Header Tabs */}
        <div className="flex border-b border-[#E2DFD7] mb-4 gap-1 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => { setActiveTab('adelanto'); setError(null); }}
            className={`px-3 py-2 text-xs font-bold whitespace-nowrap uppercase tracking-wider transition border-b-2 ${
              activeTab === 'adelanto' ? 'border-[#D9381E] text-[#D9381E]' : 'border-transparent text-[#6B6862]'
            }`}
          >
            💰 Adelanto
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('permiso'); setError(null); }}
            className={`px-3 py-2 text-xs font-bold whitespace-nowrap uppercase tracking-wider transition border-b-2 ${
              activeTab === 'permiso' ? 'border-[#D9381E] text-[#D9381E]' : 'border-transparent text-[#6B6862]'
            }`}
          >
            📅 Permiso
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('incapacidad'); setError(null); }}
            className={`px-3 py-2 text-xs font-bold whitespace-nowrap uppercase tracking-wider transition border-b-2 ${
              activeTab === 'incapacidad' ? 'border-[#D9381E] text-[#D9381E]' : 'border-transparent text-[#6B6862]'
            }`}
          >
            📄 Incapacidad
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('carta_laboral'); setError(null); }}
            className={`px-3 py-2 text-xs font-bold whitespace-nowrap uppercase tracking-wider transition border-b-2 ${
              activeTab === 'carta_laboral' ? 'border-[#D9381E] text-[#D9381E]' : 'border-transparent text-[#6B6862]'
            }`}
          >
            📑 Carta Laboral
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab('historial'); setError(null); }}
            className={`px-3 py-2 text-xs font-bold whitespace-nowrap uppercase tracking-wider transition border-b-2 ${
              activeTab === 'historial' ? 'border-[#D9381E] text-[#D9381E]' : 'border-transparent text-[#6B6862]'
            }`}
          >
            📋 Mis Trámites
          </button>
        </div>

        {error && (
          <div className="bg-[#FDF1EE] border border-[#F5C2B8] text-[#D9381E] px-3 py-2 text-xs mb-3 font-semibold">
            {error}
          </div>
        )}

        {/* Tab 1: Pedir Adelanto de Nómina */}
        {activeTab === 'adelanto' && (
          <div className="space-y-4 flex-1 overflow-y-auto">
            <Card padding={3}>
              <h3 className="font-bold text-sm mb-1">Solicitud de Adelanto de Sueldo</h3>
              <p className="text-xs text-[#6B6862]">
                Puedes solicitar un porcentaje de tu sueldo devengado para ser consignado con aprobación de gerencia.
              </p>
            </Card>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Monto Solicitado (COP) *
              </label>
              <input
                type="number"
                step="any"
                value={advanceAmount}
                onChange={(e) => setAdvanceAmount(e.target.value)}
                placeholder="Ej: 200000"
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-sm font-mono focus:border-[#161616] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Motivo / Justificación *
              </label>
              <textarea
                value={advanceReason}
                onChange={(e) => setAdvanceReason(e.target.value)}
                rows={3}
                placeholder="Indica el motivo brevemente (ej. emergencia familiar, transporte, gastos médicos)..."
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs focus:border-[#161616] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (!advanceAmount || parseFloat(advanceAmount) <= 0) {
                  setError('Por favor ingresa un monto válido.');
                  return;
                }
                handleSubmit('adelanto', {
                  notes: `Solicitud de adelanto de sueldo: $${advanceAmount}. Motivo: ${advanceReason || 'Sin motivo adicional'}`
                });
              }}
              disabled={loading}
              className="w-full bg-[#161616] hover:bg-[#333] text-white py-3 text-xs font-bold uppercase tracking-wider transition cursor-pointer"
            >
              {loading ? 'Enviando...' : 'Radicar Solicitud de Adelanto'}
            </button>
          </div>
        )}

        {/* Tab 2: Solicitar Permiso */}
        {activeTab === 'permiso' && (
          <div className="space-y-4 flex-1 overflow-y-auto">
            <Card padding={3}>
              <h3 className="font-bold text-sm mb-1">Solicitud de Permiso / Ausencia</h3>
              <p className="text-xs text-[#6B6862]">
                Registra tu solicitud con anticipación para facilitar el relevo de turnos en tienda o salón.
              </p>
            </Card>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Tipo de Permiso
              </label>
              <select
                value={permissionType}
                onChange={(e) => setPermissionType(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs focus:border-[#161616] outline-none"
              >
                <option value="personal">Asunto Personal / Familiar</option>
                <option value="medico">Cita Médica / Exámenes</option>
                <option value="estudio">Permiso de Estudio o Examen</option>
                <option value="calamidad">Calamidad Doméstica</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">
                  Fecha Inicio *
                </label>
                <input
                  type="date"
                  value={permissionStartDate}
                  onChange={(e) => setPermissionStartDate(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2 text-xs focus:border-[#161616] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">
                  Fecha Fin / Regreso *
                </label>
                <input
                  type="date"
                  value={permissionEndDate}
                  onChange={(e) => setPermissionEndDate(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2 text-xs focus:border-[#161616] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Detalle / Motivo *
              </label>
              <textarea
                value={permissionReason}
                onChange={(e) => setPermissionReason(e.target.value)}
                rows={3}
                placeholder="Explica la razón de tu ausencia..."
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs focus:border-[#161616] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (!permissionStartDate) {
                  setError('Por favor selecciona la fecha de inicio del permiso.');
                  return;
                }
                handleSubmit('permiso', {
                  start_date: permissionStartDate,
                  end_date: permissionEndDate || permissionStartDate,
                  notes: `Permiso (${permissionType}): ${permissionReason}`
                });
              }}
              disabled={loading}
              className="w-full bg-[#161616] hover:bg-[#333] text-white py-3 text-xs font-bold uppercase tracking-wider transition cursor-pointer"
            >
              {loading ? 'Enviando...' : 'Enviar Solicitud de Permiso'}
            </button>
          </div>
        )}

        {/* Tab 3: Subir Papeles de Incapacidad */}
        {activeTab === 'incapacidad' && (
          <div className="space-y-4 flex-1 overflow-y-auto">
            <Card padding={3}>
              <h3 className="font-bold text-sm mb-1">Subir Incapacidad Médica</h3>
              <p className="text-xs text-[#6B6862]">
                Adjunta el certificado emitido por EPS o entidad de salud para radicarlo legalmente en nómina.
              </p>
            </Card>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">
                  Entidad / EPS *
                </label>
                <input
                  type="text"
                  value={disabilityEps}
                  onChange={(e) => setDisabilityEps(e.target.value)}
                  placeholder="SURA, Sanitas, Nueva EPS..."
                  className="w-full bg-white border border-[#E2DFD7] p-2 text-xs focus:border-[#161616] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#6B6862] mb-1">
                  Días Otorgados *
                </label>
                <input
                  type="number"
                  min="1"
                  value={disabilityDays}
                  onChange={(e) => setDisabilityDays(e.target.value)}
                  className="w-full bg-white border border-[#E2DFD7] p-2 text-xs font-mono focus:border-[#161616] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Fecha de Inicio de Incapacidad *
              </label>
              <input
                type="date"
                value={disabilityStartDate}
                onChange={(e) => setDisabilityStartDate(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs focus:border-[#161616] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Foto o Documento de la Incapacidad *
              </label>
              <div className="border-2 border-dashed border-[#E2DFD7] bg-white p-4 text-center cursor-pointer hover:border-[#161616] transition">
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setDisabilityFileUrl(file.name);
                    }
                  }}
                  className="hidden"
                  id="disabilityFileInput"
                />
                <label htmlFor="disabilityFileInput" className="cursor-pointer block">
                  <span className="material-symbols-outlined text-[#6B6862] text-2xl block mb-1">
                    photo_camera
                  </span>
                  <span className="text-xs font-bold text-[#161616] block">
                    {disabilityFileUrl ? `Archivo: ${disabilityFileUrl}` : 'Tomar foto o subir archivo EPS'}
                  </span>
                  <span className="text-[10px] text-[#6B6862]">JPG, PNG o PDF</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!disabilityStartDate) {
                  setError('Por favor indica la fecha de inicio de la incapacidad.');
                  return;
                }
                handleSubmit('incapacidad', {
                  start_date: disabilityStartDate,
                  notes: `Incapacidad médica (${disabilityEps || 'EPS'}). Duración: ${disabilityDays} días. Documento soporte: ${disabilityFileUrl || 'Pendiente físico'}`,
                  file_url: disabilityFileUrl || null
                });
              }}
              disabled={loading}
              className="w-full bg-[#161616] hover:bg-[#333] text-white py-3 text-xs font-bold uppercase tracking-wider transition cursor-pointer"
            >
              {loading ? 'Subiendo...' : 'Radicar Incapacidad Médica'}
            </button>
          </div>
        )}

        {/* Tab 4: Pedir Carta Laboral */}
        {activeTab === 'carta_laboral' && (
          <div className="space-y-4 flex-1 overflow-y-auto">
            <Card padding={3}>
              <h3 className="font-bold text-sm mb-1">Generación de Certificado Laboral</h3>
              <p className="text-xs text-[#6B6862]">
                Genera tu certificado al instante con fecha de ingreso, cargo y salario registrado en el sistema.
              </p>
            </Card>

            <div>
              <label className="block text-xs font-bold uppercase text-[#6B6862] mb-1">
                Destinatario / Propósito
              </label>
              <select
                value={letterPurpose}
                onChange={(e) => setLetterPurpose(e.target.value)}
                className="w-full bg-white border border-[#E2DFD7] p-2.5 text-xs focus:border-[#161616] outline-none"
              >
                <option value="A quien interese (General)">A quien interese (General)</option>
                <option value="Para trámites bancarios y créditos">Para trámites bancarios y créditos</option>
                <option value="Para contrato de arrendamiento">Para contrato de arrendamiento</option>
                <option value="Para estudio o visado">Para estudio o visado</option>
              </select>
            </div>

            {letterContent ? (
              <div className="bg-white border border-[#161616] p-4 text-xs font-mono whitespace-pre-wrap leading-relaxed shadow-sm">
                <div className="flex justify-between items-center mb-2 pb-2 border-b border-[#E2DFD7]">
                  <span className="font-bold text-green-700 text-[10px] uppercase">✅ Certificado Generado</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(letterContent).catch(() => {});
                      setCopiedNotice(true);
                      setTimeout(() => setCopiedNotice(false), 2500);
                    }}
                    className="text-[10px] font-bold text-[#D9381E] hover:underline bg-transparent border-0 cursor-pointer"
                  >
                    {copiedNotice ? '✓ Copiado' : 'Copiar Texto'}
                  </button>
                </div>
                {letterContent}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  handleSubmit('carta_laboral', {
                    reason: `Solicitud de Carta Laboral dirigida: ${letterPurpose}`
                  });
                }}
                disabled={loading}
                className="w-full bg-[#161616] hover:bg-[#333] text-white py-3 text-xs font-bold uppercase tracking-wider transition cursor-pointer"
              >
                {loading ? 'Generando...' : 'Generar Certificado Laboral'}
              </button>
            )}
          </div>
        )}

        {/* Tab 5: Mis Solicitudes / Historial */}
        {activeTab === 'historial' && (
          <div className="space-y-3 flex-1 overflow-y-auto">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-bold uppercase text-[#6B6862]">Historial de Solicitudes</span>
              <button
                type="button"
                onClick={loadHistory}
                className="text-[10px] font-bold text-[#D9381E] hover:underline cursor-pointer"
              >
                Actualizar
              </button>
            </div>

            {loading ? (
              <div className="p-4 text-center text-xs text-[#6B6862]">Cargando solicitudes...</div>
            ) : historyList.length === 0 ? (
              <Card padding={3}>
                <p className="text-xs text-[#6B6862] text-center">
                  No tienes solicitudes radicadas recientemente.
                </p>
              </Card>
            ) : (
              historyList.map((doc) => (
                <div key={doc.id} className="bg-white border border-[#E2DFD7] p-3 text-xs space-y-1">
                  <div className="flex justify-between items-start">
                    <span className="font-bold uppercase tracking-wider text-[#161616]">
                      {doc.doc_type === 'adelanto' ? '💰 Adelanto' :
                       doc.doc_type === 'permiso' ? '📅 Permiso' :
                       doc.doc_type === 'incapacidad' ? '📄 Incapacidad' :
                       doc.doc_type === 'carta_laboral' ? '📑 Carta Laboral' : doc.doc_type}
                    </span>
                    <Badge
                      variant={doc.status === 'approved' ? 'green' : doc.status === 'rejected' ? 'red' : 'yellow'}
                      label={doc.status === 'approved' ? 'Aprobado' : doc.status === 'rejected' ? 'Rechazado' : 'En Revisión'}
                    />
                  </div>
                  <p className="text-[#6B6862] line-clamp-2">{doc.notes || 'Sin detalles'}</p>
                  <div className="text-[10px] text-[#A09D96] pt-1 flex justify-between">
                    <span>Radicado: {new Date(doc.created_at).toLocaleDateString()}</span>
                    {doc.admin_notes && <span className="text-[#D9381E] font-bold">Nota admin: {doc.admin_notes}</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
