import React, { useEffect, useState } from 'react';
import { exportDataToExcel, type ExportColumn } from '../../../utils/exportUtils';
import {
  FIELD_TYPE_LABELS,
  WHATSAPP_FORM_PRESETS,
  type WhatsappFormField,
  type WhatsappFormFieldType,
  type WhatsappFormItem,
  type WhatsappFormSubmission,
  type WhatsappFormTemplatePreset,
} from '../types/whatsappForms.types';
import {
  createWhatsappFormApi,
  deleteWhatsappFormApi,
  fetchWhatsappForms,
  fetchWhatsappFormSubmissionsApi,
  publishWhatsappMetaFlowApi,
  sendWhatsappFormApi,
  updateWhatsappFormApi,
} from '../functions/whatsappFormsApi';

interface WhatsappFormsManagerProps {
  clientId: string;
  storeName?: string;
}

function makeFieldId(): string {
  return `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function defaultField(): WhatsappFormField {
  return {
    id: makeFieldId(),
    name: 'nombre',
    label: 'Nombre completo',
    type: 'text',
    required: true,
    placeholder: 'Ej: Juan Pérez',
  };
}

export const WhatsappFormsManager: React.FC<WhatsappFormsManagerProps> = ({ clientId, storeName }) => {
  const [forms, setForms] = useState<WhatsappFormItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Vista interna: 'list' | 'editor' | 'submissions'
  const [subView, setSubView] = useState<'list' | 'editor' | 'submissions'>('list');

  // Estado del editor
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Abrir formulario');
  const [successMessage, setSuccessMessage] = useState('Gracias, recibimos tus datos correctamente.');
  const [aiTriggerHint, setAiTriggerHint] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [syncToCrm, setSyncToCrm] = useState(true);
  const [sendOrganicWa, setSendOrganicWa] = useState(true);
  const [fields, setFields] = useState<WhatsappFormField[]>([defaultField()]);
  const [saving, setSaving] = useState(false);

  // Envío directo desde el ERP
  const [sendingForm, setSendingForm] = useState<WhatsappFormItem | null>(null);
  const [sendPhone, setSendPhone] = useState('');
  const [sendIntro, setSendIntro] = useState('');
  const [sendingLoading, setSendingLoading] = useState(false);

  // Publicación Meta Flow
  const [publishingId, setPublishingId] = useState<string | null>(null);

  // Respuestas
  const [activeSubmissionsForm, setActiveSubmissionsForm] = useState<WhatsappFormItem | null>(null);
  const [submissions, setSubmissions] = useState<WhatsappFormSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  const loadForms = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchWhatsappForms(clientId);
      setForms(data);
    } catch (err: any) {
      setError(err?.message || 'Error cargando formularios.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadForms();
  }, [clientId]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4500);
  };

  const openNewEditor = (preset?: WhatsappFormTemplatePreset) => {
    setEditingId(null);
    if (preset) {
      setTitle(preset.title);
      setDescription(preset.description);
      setCtaLabel(preset.cta_label);
      setSuccessMessage(preset.success_message);
      setAiTriggerHint(preset.ai_trigger_hint);
      setFields(preset.fields.map((f) => ({ ...f, id: makeFieldId() })));
    } else {
      setTitle('');
      setDescription('');
      setCtaLabel('Abrir formulario');
      setSuccessMessage('Gracias, recibimos tus datos correctamente.');
      setAiTriggerHint('');
      setFields([
        defaultField(),
        {
          id: makeFieldId(),
          name: 'whatsapp',
          label: 'Número de WhatsApp',
          type: 'phone',
          required: true,
          placeholder: '300 000 0000',
        },
      ]);
    }
    setIsActive(true);
    setSyncToCrm(true);
    setSendOrganicWa(true);
    setError(null);
    setSubView('editor');
  };

  const openEditEditor = (form: WhatsappFormItem) => {
    setEditingId(form.id);
    setTitle(form.title);
    setDescription(form.description || '');
    setCtaLabel(form.cta_label || 'Abrir formulario');
    setSuccessMessage(form.success_message || 'Gracias, recibimos tus datos correctamente.');
    setAiTriggerHint(form.ai_trigger_hint || '');
    setIsActive(Boolean(form.is_active));
    setSyncToCrm(Boolean(form.sync_to_crm));
    setSendOrganicWa(Boolean(form.send_organic_wa_confirmation));
    setFields(
      Array.isArray(form.fields_json) && form.fields_json.length > 0
        ? form.fields_json.map((f) => ({ ...f, id: f.id || makeFieldId() }))
        : [defaultField()]
    );
    setError(null);
    setSubView('editor');
  };

  const handleAddField = () => {
    setFields((prev) => [
      ...prev,
      {
        id: makeFieldId(),
        name: `campo_${prev.length + 1}`,
        label: '',
        type: 'text',
        required: false,
        placeholder: '',
      },
    ]);
  };

  const handleUpdateField = (id: string, patch: Partial<WhatsappFormField>) => {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  };

  const handleMoveField = (index: number, delta: -1 | 1) => {
    setFields((prev) => {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  };

  const handleRemoveField = (id: string) => {
    setFields((prev) => (prev.length > 1 ? prev.filter((f) => f.id !== id) : prev));
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Escribe un título para el formulario.');
      return;
    }
    const validFields = fields.filter((f) => f.label.trim().length > 0);
    if (validFields.length === 0) {
      setError('Agrega al menos un campo con etiqueta.');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      const payload = {
        title: title.trim(),
        description: description.trim(),
        cta_label: ctaLabel.trim() || 'Abrir formulario',
        success_message: successMessage.trim() || 'Gracias, recibimos tus datos correctamente.',
        fields_json: validFields,
        ai_trigger_hint: aiTriggerHint.trim(),
        is_active: isActive,
        sync_to_crm: syncToCrm,
        send_organic_wa_confirmation: sendOrganicWa,
      };
      if (editingId) {
        await updateWhatsappFormApi(clientId, editingId, payload);
        showToast('Formulario actualizado correctamente.');
      } else {
        await createWhatsappFormApi(clientId, payload);
        showToast('Formulario creado y listo para repartir por WhatsApp.');
      }
      await loadForms();
      setSubView('list');
    } catch (err: any) {
      setError(err?.message || 'Error guardando el formulario.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (form: WhatsappFormItem) => {
    if (!window.confirm(`¿Eliminar el formulario "${form.title}" y sus respuestas?`)) return;
    try {
      await deleteWhatsappFormApi(clientId, form.id);
      showToast('Formulario eliminado.');
      await loadForms();
    } catch (err: any) {
      setError(err?.message || 'Error eliminando formulario.');
    }
  };

  const handleCopyLink = async (form: WhatsappFormItem) => {
    const url = form.public_url || `${window.location.origin}/f/${form.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Enlace copiado: ${url}`);
    } catch {
      window.prompt('Copia este enlace:', url);
    }
  };

  const handlePublishMetaFlow = async (form: WhatsappFormItem) => {
    try {
      setPublishingId(form.id);
      setError(null);
      const res = await publishWhatsappMetaFlowApi(clientId, form.id);
      showToast(`WhatsApp Flow nativo publicado en Meta (ID: ${res.flowId}).`);
      await loadForms();
    } catch (err: any) {
      setError(err?.message || 'No se pudo publicar en Meta.');
      await loadForms();
    } finally {
      setPublishingId(null);
    }
  };

  const handleSendViaWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendingForm || !sendPhone.trim()) return;
    try {
      setSendingLoading(true);
      setError(null);
      const res = await sendWhatsappFormApi(clientId, sendingForm.id, sendPhone.trim(), sendIntro.trim() || undefined);
      showToast(
        res.mode === 'meta_flow'
          ? 'Formulario enviado como WhatsApp Flow nativo.'
          : 'Formulario enviado con enlace móvil por WhatsApp.'
      );
      setSendingForm(null);
      setSendPhone('');
      setSendIntro('');
    } catch (err: any) {
      setError(err?.message || 'No se pudo enviar por WhatsApp.');
    } finally {
      setSendingLoading(false);
    }
  };

  const openSubmissions = async (form: WhatsappFormItem) => {
    try {
      setLoadingSubmissions(true);
      setActiveSubmissionsForm(form);
      setSubView('submissions');
      const res = await fetchWhatsappFormSubmissionsApi(clientId, form.id);
      setActiveSubmissionsForm(res.form);
      setSubmissions(res.submissions);
    } catch (err: any) {
      setError(err?.message || 'Error cargando respuestas.');
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const handleExportSubmissionsExcel = () => {
    if (!activeSubmissionsForm) return;
    const baseCols: ExportColumn<WhatsappFormSubmission>[] = [
      { header: 'Fecha', accessor: (s) => new Date(s.created_at).toLocaleString('es-CO') },
      { header: 'Origen', accessor: (s) => (s.source === 'meta_flow' ? 'WhatsApp Flow Nativo' : 'Link Móvil') },
      { header: 'Nombre', accessor: (s) => s.respondent_name || '' },
      { header: 'WhatsApp', accessor: (s) => s.respondent_phone || '' },
      { header: 'Correo', accessor: (s) => s.respondent_email || '' },
      { header: 'Confirmación WA', accessor: (s) => (s.wa_confirmation_sent ? 'Sí ($0)' : 'No') },
    ];
    const dynamicCols: ExportColumn<WhatsappFormSubmission>[] = (activeSubmissionsForm.fields_json || []).map((f) => ({
      header: f.label,
      accessor: (s) => {
        const val = s.answers_json?.[f.name];
        if (Array.isArray(val)) return val.join(', ');
        return val !== undefined && val !== null ? String(val) : '';
      },
    }));
    exportDataToExcel(`Respuestas_${activeSubmissionsForm.slug}`, [...baseCols, ...dynamicCols], submissions);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {error && (
        <div className="p-3.5 rounded-[4px] bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="font-bold cursor-pointer">✕</button>
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-[4px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
          {feedback}
        </div>
      )}

      {subView === 'list' && (
        <>
          {/* Cabecera + Plantillas rápidas */}
          <div className="bg-white border border-[#E2DFD7] rounded-[4px] p-6 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#EFECE6]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Modo Híbrido · Costo $0 Orgánico
                  </span>
                </div>
                <h3 className="text-xl font-serif text-[#161616] mt-1">
                  Formularios para Repartir por WhatsApp
                </h3>
                <p className="text-xs text-[#6B6862] mt-1 max-w-2xl">
                  Crea formularios en segundos para captar cotizaciones, citas, encuestas o datos fiscales. Cada formulario funciona al instante como enlace móvil y opcionalmente puedes publicarlo como WhatsApp Flow nativo en Meta.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNewEditor()}
                className="px-4 py-2.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-bold rounded-[4px] transition-colors cursor-pointer flex items-center gap-2 shrink-0 self-start"
              >
                <span className="material-symbols-outlined text-[18px]">add_circle</span>
                Nuevo Formulario
              </button>
            </div>

            <div className="pt-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B6862] mb-2.5">
                Plantillas listas en 1 clic
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {WHATSAPP_FORM_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => openNewEditor(preset)}
                    className="text-left p-3.5 rounded-[4px] border border-[#E2DFD7] bg-[#FAF8F3] hover:border-[#D9381E] hover:bg-white transition-all cursor-pointer group"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#D9381E]">
                      {preset.badge}
                    </span>
                    <div className="text-sm font-semibold text-[#161616] mt-1 group-hover:text-[#D9381E]">
                      {preset.title}
                    </div>
                    <div className="text-[11px] text-[#6B6862] mt-1 line-clamp-2">
                      {preset.fields.length} campos · {preset.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Lista de formularios creados */}
          <div className="bg-white border border-[#E2DFD7] rounded-[4px] p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h4 className="text-base font-serif text-[#161616]">
                Tus Formularios ({forms.length})
              </h4>
            </div>

            {loading ? (
              <div className="text-xs text-[#6B6862] py-8 text-center">Cargando formularios...</div>
            ) : forms.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3]">
                <p className="text-sm font-medium text-[#161616]">Aún no tienes formularios creados</p>
                <p className="text-xs text-[#6B6862] mt-1">
                  Elige una plantilla arriba o pulsa "Nuevo Formulario" para crear el primero.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {forms.map((form) => {
                  const publicUrl = form.public_url || `${window.location.origin}/f/${form.slug}`;
                  const waShareUrl = `https://wa.me/?text=${encodeURIComponent(`${form.title}\n${publicUrl}`)}`;
                  return (
                    <div
                      key={form.id}
                      className="border border-[#E2DFD7] rounded-[4px] p-4 bg-[#FAF8F3]/60 hover:bg-white transition-colors"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#161616]">{form.title}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                form.is_active
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-stone-200 text-stone-700'
                              }`}
                            >
                              {form.is_active ? 'Activo' : 'Pausado'}
                            </span>
                            {form.meta_flow_status === 'published' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-100 text-blue-800">
                                Meta Flow Nativo Activo
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                                Link Móvil Instantáneo
                              </span>
                            )}
                            <span className="text-[11px] font-mono text-[#6B6862]">
                              {form.fields_json?.length || 0} campos · {form.submissions_count || 0} respuestas
                            </span>
                          </div>
                          {form.description && (
                            <p className="text-xs text-[#6B6862]">{form.description}</p>
                          )}
                          <div className="text-[11px] font-mono text-[#6B6862] break-all">
                            {publicUrl}
                          </div>
                          {form.ai_trigger_hint && (
                            <div className="text-[11px] text-[#161616]">
                              <span className="font-semibold text-[#D9381E]">Regla Agente IA:</span> {form.ai_trigger_hint}
                            </div>
                          )}
                          {form.meta_flow_error && form.meta_flow_status === 'error' && (
                            <div className="text-[11px] text-red-700">
                              Meta Flow: {form.meta_flow_error}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopyLink(form)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-[4px] border border-[#E2DFD7] bg-white hover:border-[#161616] text-[#161616] cursor-pointer"
                          >
                            Copiar link
                          </button>
                          <a
                            href={waShareUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 text-xs font-semibold rounded-[4px] border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
                          >
                            Compartir WA
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setSendingForm(form);
                              setSendIntro(`Hola, por favor completa este formulario rápido: ${form.title}`);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold rounded-[4px] bg-[#161616] hover:bg-[#333] text-white cursor-pointer"
                          >
                            Enviar a un número
                          </button>
                          <button
                            type="button"
                            disabled={publishingId === form.id}
                            onClick={() => handlePublishMetaFlow(form)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-[4px] border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 disabled:opacity-50 cursor-pointer"
                          >
                            {publishingId === form.id
                              ? 'Publicando...'
                              : form.meta_flow_status === 'published'
                              ? 'Republicar Flow'
                              : 'Publicar Flow Meta'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openSubmissions(form)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-[4px] border border-[#D9381E]/30 bg-[#D9381E]/10 hover:bg-[#D9381E]/20 text-[#D9381E] cursor-pointer"
                          >
                            Respuestas ({form.submissions_count || 0})
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditEditor(form)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-[4px] border border-[#E2DFD7] bg-white hover:bg-[#FAF8F3] text-[#161616] cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(form)}
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-[4px] border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {subView === 'editor' && (
        <form onSubmit={handleSaveForm} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Columna Izquierda: Constructor */}
          <div className="lg:col-span-7 bg-white border border-[#E2DFD7] rounded-[4px] p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#EFECE6]">
              <h3 className="text-lg font-serif text-[#161616]">
                {editingId ? 'Editar Formulario WhatsApp' : 'Crear Formulario WhatsApp'}
              </h3>
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="text-xs font-semibold text-[#6B6862] hover:text-[#161616] cursor-pointer"
              >
                ← Volver a la lista
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#161616] mb-1">Título del formulario *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Solicitud de Cotización o Agendamiento"
                  className="w-full px-3 py-2 text-sm border border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3] focus:bg-white focus:border-[#D9381E] outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#161616] mb-1">Descripción breve para el cliente</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explica en 1 línea para qué sirve este formulario"
                  className="w-full px-3 py-2 text-sm border border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3] focus:bg-white focus:border-[#D9381E] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#161616] mb-1">Texto del botón en WhatsApp</label>
                <input
                  type="text"
                  maxLength={25}
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="Abrir formulario"
                  className="w-full px-3 py-2 text-sm border border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3] focus:bg-white focus:border-[#D9381E] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#161616] mb-1">Mensaje al enviar respuestas</label>
                <input
                  type="text"
                  value={successMessage}
                  onChange={(e) => setSuccessMessage(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3] focus:bg-white focus:border-[#D9381E] outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-[#161616] mb-1">
                  Cuándo debe enviarlo automáticamente tu Agente IA (opcional, $0 costo extra)
                </label>
                <input
                  type="text"
                  value={aiTriggerHint}
                  onChange={(e) => setAiTriggerHint(e.target.value)}
                  placeholder="Ej: Enviar cuando el cliente pida cotización al por mayor o agendar valoración"
                  className="w-full px-3 py-2 text-sm border border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3] focus:bg-white focus:border-[#D9381E] outline-none"
                />
              </div>
            </div>

            {/* Opciones orgánicas $0 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-[4px] bg-[#FAF8F3] border border-[#E2DFD7]">
              <label className="flex items-center gap-2 text-xs text-[#161616] cursor-pointer">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Formulario activo
              </label>
              <label className="flex items-center gap-2 text-xs text-[#161616] cursor-pointer">
                <input type="checkbox" checked={syncToCrm} onChange={(e) => setSyncToCrm(e.target.checked)} />
                Guardar contacto en CRM
              </label>
              <label className="flex items-center gap-2 text-xs text-[#161616] cursor-pointer">
                <input type="checkbox" checked={sendOrganicWa} onChange={(e) => setSendOrganicWa(e.target.checked)} />
                Confirmación WA orgánica ($0 en 24h)
              </label>
            </div>

            {/* Constructor de Campos */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-[#161616]">Campos del Formulario ({fields.length})</h4>
                <button
                  type="button"
                  onClick={handleAddField}
                  className="px-3 py-1.5 text-xs font-bold rounded-[4px] bg-[#161616] text-white hover:bg-[#333] cursor-pointer"
                >
                  + Agregar campo
                </button>
              </div>

              {fields.map((field, index) => (
                <div
                  key={field.id}
                  className="p-3.5 rounded-[4px] border border-[#E2DFD7] bg-[#FAF8F3]/70 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-5">
                      <input
                        type="text"
                        required
                        value={field.label}
                        onChange={(e) => handleUpdateField(field.id, { label: e.target.value })}
                        placeholder="Etiqueta de la pregunta"
                        className="w-full px-2.5 py-1.5 text-xs border border-[#E2DFD7] rounded bg-white outline-none focus:border-[#D9381E]"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <select
                        value={field.type}
                        onChange={(e) =>
                          handleUpdateField(field.id, {
                            type: e.target.value as WhatsappFormFieldType,
                            options:
                              ['select', 'radio', 'checkbox'].includes(e.target.value) && !field.options?.length
                                ? ['Opción 1', 'Opción 2']
                                : field.options,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-[#E2DFD7] rounded bg-white outline-none"
                      >
                        {(Object.keys(FIELD_TYPE_LABELS) as WhatsappFormFieldType[]).map((t) => (
                          <option key={t} value={t}>
                            {FIELD_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                      <label className="flex items-center gap-1 text-[11px] text-[#161616] cursor-pointer mr-1">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(e) => handleUpdateField(field.id, { required: e.target.checked })}
                        />
                        Req.
                      </label>
                      <button
                        type="button"
                        onClick={() => handleMoveField(index, -1)}
                        disabled={index === 0}
                        className="px-1.5 py-1 text-xs border border-[#E2DFD7] rounded bg-white disabled:opacity-40 cursor-pointer"
                        title="Subir"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveField(index, 1)}
                        disabled={index === fields.length - 1}
                        className="px-1.5 py-1 text-xs border border-[#E2DFD7] rounded bg-white disabled:opacity-40 cursor-pointer"
                        title="Bajar"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveField(field.id)}
                        disabled={fields.length <= 1}
                        className="px-1.5 py-1 text-xs border border-red-200 text-red-700 rounded bg-white disabled:opacity-40 cursor-pointer"
                        title="Quitar"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {['select', 'radio', 'checkbox'].includes(field.type) ? (
                    <div>
                      <label className="block text-[10px] font-semibold text-[#6B6862] mb-1">
                        Opciones (separadas por coma)
                      </label>
                      <input
                        type="text"
                        value={(field.options || []).join(', ')}
                        onChange={(e) =>
                          handleUpdateField(field.id, {
                            options: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="Opción 1, Opción 2, Opción 3"
                        className="w-full px-2.5 py-1.5 text-xs border border-[#E2DFD7] rounded bg-white outline-none"
                      />
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={field.placeholder || ''}
                      onChange={(e) => handleUpdateField(field.id, { placeholder: e.target.value })}
                      placeholder="Texto de ayuda opcional (placeholder)"
                      className="w-full px-2.5 py-1 text-[11px] border border-[#E2DFD7] rounded bg-white outline-none text-[#6B6862]"
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-[#EFECE6]">
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-4 py-2 text-xs font-semibold border border-[#E2DFD7] rounded-[4px] bg-white text-[#161616] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-bold rounded-[4px] bg-[#D9381E] hover:bg-[#B82D16] text-white disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Guardando...' : editingId ? 'Guardar Cambios' : 'Crear Formulario'}
              </button>
            </div>
          </div>

          {/* Columna Derecha: Vista Previa en Vivo Móvil */}
          <div className="lg:col-span-5">
            <div className="sticky top-6 bg-[#161616] rounded-[28px] p-3.5 shadow-xl max-w-[360px] mx-auto border-4 border-[#2B2A28]">
              <div className="w-24 h-1.5 bg-[#3B3936] rounded-full mx-auto mb-3" />
              <div className="bg-[#F5F2EB] rounded-[18px] p-4 max-h-[560px] overflow-y-auto">
                <div className="bg-white border border-[#E2DFD7] rounded-xl p-4 shadow-sm">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#D9381E]">
                    {storeName || 'Tu Negocio'}
                  </div>
                  <div className="text-base font-bold text-[#161616] mt-1">
                    {title || 'Título del formulario'}
                  </div>
                  {description && <p className="text-xs text-[#6B6862] mt-1">{description}</p>}

                  <div className="space-y-3 mt-4">
                    {fields.map((f) => (
                      <div key={f.id}>
                        <div className="text-xs font-semibold text-[#161616] mb-1">
                          {f.label || 'Pregunta sin título'}
                          {f.required && <span className="text-[#D9381E]"> *</span>}
                        </div>
                        {f.type === 'textarea' ? (
                          <div className="h-14 rounded-lg border border-[#D5D0C6] bg-[#FAF8F4] px-2.5 py-2 text-[11px] text-[#8A857D]">
                            {f.placeholder || 'Respuesta larga...'}
                          </div>
                        ) : f.type === 'select' ? (
                          <div className="rounded-lg border border-[#D5D0C6] bg-[#FAF8F4] px-2.5 py-2 text-[11px] text-[#8A857D] flex justify-between">
                            <span>Selecciona una opción...</span>
                            <span>▾</span>
                          </div>
                        ) : f.type === 'radio' || f.type === 'checkbox' ? (
                          <div className="space-y-1.5 rounded-lg border border-[#E5E0D6] bg-[#FAF8F4] p-2">
                            {(f.options && f.options.length > 0 ? f.options : ['Opción 1', 'Opción 2']).map((opt, idx) => (
                              <div key={idx} className="flex items-center gap-2 text-[11px] text-[#161616]">
                                <span className="w-3 h-3 rounded-full border border-[#8A857D] inline-block" />
                                <span>{opt}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-lg border border-[#D5D0C6] bg-[#FAF8F4] px-2.5 py-2 text-[11px] text-[#8A857D]">
                            {f.placeholder || FIELD_TYPE_LABELS[f.type]}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 py-2.5 rounded-lg bg-[#D9381E] text-white text-center text-xs font-bold">
                    Enviar respuestas
                  </div>
                </div>
              </div>
              <div className="text-center text-[10px] text-stone-400 mt-2">
                Vista previa en celular (Link móvil + Flow Meta)
              </div>
            </div>
          </div>
        </form>
      )}

      {subView === 'submissions' && activeSubmissionsForm && (
        <div className="bg-white border border-[#E2DFD7] rounded-[4px] p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFECE6]">
            <div>
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="text-xs font-semibold text-[#6B6862] hover:text-[#161616] cursor-pointer mb-1"
              >
                ← Volver a formularios
              </button>
              <h3 className="text-lg font-serif text-[#161616]">
                Respuestas: {activeSubmissionsForm.title}
              </h3>
              <p className="text-xs text-[#6B6862]">
                {submissions.length} registro(s) recibidos
              </p>
            </div>
            <button
              type="button"
              disabled={submissions.length === 0}
              onClick={handleExportSubmissionsExcel}
              className="px-4 py-2 text-xs font-bold rounded-[4px] bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-40 cursor-pointer self-start"
            >
              Exportar a Excel (.xlsx)
            </button>
          </div>

          {loadingSubmissions ? (
            <div className="text-xs text-[#6B6862] py-8 text-center">Cargando respuestas...</div>
          ) : submissions.length === 0 ? (
            <div className="text-xs text-[#6B6862] py-8 text-center border border-dashed border-[#E2DFD7] rounded bg-[#FAF8F3]">
              Aún nadie ha respondido este formulario. Comparte el enlace o envíalo por WhatsApp.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2DFD7] bg-[#FAF8F3] text-[#6B6862]">
                    <th className="py-2.5 px-3 font-bold">Fecha</th>
                    <th className="py-2.5 px-3 font-bold">Origen</th>
                    <th className="py-2.5 px-3 font-bold">Contacto</th>
                    {(activeSubmissionsForm.fields_json || []).map((f) => (
                      <th key={f.id || f.name} className="py-2.5 px-3 font-bold">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {submissions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-[#FAF8F3]/60">
                      <td className="py-2.5 px-3 whitespace-nowrap text-[#6B6862]">
                        {new Date(sub.created_at).toLocaleString('es-CO')}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            sub.source === 'meta_flow'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {sub.source === 'meta_flow' ? 'Flow Meta' : 'Link Móvil'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-[#161616]">{sub.respondent_name || 'Sin nombre'}</div>
                        <div className="text-[11px] font-mono text-[#6B6862]">{sub.respondent_phone || '—'}</div>
                      </td>
                      {(activeSubmissionsForm.fields_json || []).map((f) => {
                        const raw = sub.answers_json?.[f.name];
                        const display = Array.isArray(raw) ? raw.join(', ') : raw !== undefined && raw !== null ? String(raw) : '—';
                        return (
                          <td key={f.id || f.name} className="py-2.5 px-3 max-w-[240px] break-words">
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Enviar formulario directamente a un WhatsApp */}
      {sendingForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendViaWhatsapp}
            className="bg-white border border-[#E2DFD7] rounded-[6px] max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-serif text-[#161616]">Enviar por WhatsApp</h4>
              <button
                type="button"
                onClick={() => setSendingForm(null)}
                className="text-sm text-[#6B6862] hover:text-[#161616] cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-[#6B6862]">
              Se enviará <strong>{sendingForm.title}</strong> en modo{' '}
              <strong>
                {sendingForm.meta_flow_status === 'published' ? 'WhatsApp Flow nativo' : 'enlace móvil instantáneo'}
              </strong>.
            </p>
            <div>
              <label className="block text-xs font-bold text-[#161616] mb-1">Número de WhatsApp destino *</label>
              <input
                type="tel"
                required
                value={sendPhone}
                onChange={(e) => setSendPhone(e.target.value)}
                placeholder="Ej: 3001234567 o 573001234567"
                className="w-full px-3 py-2 text-sm border border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3] focus:bg-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#161616] mb-1">Mensaje de acompañamiento</label>
              <textarea
                rows={2}
                value={sendIntro}
                onChange={(e) => setSendIntro(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2DFD7] rounded-[4px] bg-[#FAF8F3] focus:bg-white outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSendingForm(null)}
                className="px-4 py-2 text-xs font-semibold border border-[#E2DFD7] rounded-[4px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sendingLoading}
                className="px-4 py-2 text-xs font-bold rounded-[4px] bg-[#D9381E] text-white hover:bg-[#B82D16] disabled:opacity-50 cursor-pointer"
              >
                {sendingLoading ? 'Enviando...' : 'Enviar ahora'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
