import React, { useEffect, useState } from 'react';
import {
  fetchAlegraResourcesApi,
  fetchElectronicInvoicingConfigApi,
  saveElectronicInvoicingConfigApi,
  testElectronicInvoicingConnectionApi,
} from '../functions/electronicInvoicingApi';
import type {
  AlegraCatalogsState,
  ElectronicInvoicingCredentials,
  ElectronicInvoicingSettings,
  ElectronicProvider,
} from '../types/electronicInvoicing.types';
import { AlegraOptionsFields } from './AlegraOptionsFields';
import { DispatchRuleSelector } from './DispatchRuleSelector';

interface ElectronicInvoicingProviderSettingsProps {
  clientId: string;
}

const EMPTY_CATALOGS: AlegraCatalogsState = {
  company: null,
  numberTemplates: [],
  bankAccounts: [],
  taxes: [],
};

export const ElectronicInvoicingProviderSettings: React.FC<ElectronicInvoicingProviderSettingsProps> = ({
  clientId,
}) => {
  const [provider, setProvider] = useState<ElectronicProvider>('factus');
  const [alegraEmail, setAlegraEmail] = useState('');
  const [alegraToken, setAlegraToken] = useState('');
  const [siigoUsername, setSiigoUsername] = useState('');
  const [siigoAccessKey, setSiigoAccessKey] = useState('');
  const [siigoPartnerId, setSiigoPartnerId] = useState('');
  const [autoSendOnSale, setAutoSendOnSale] = useState(false);
  const [stampActive, setStampActive] = useState(true);
  const [numberTemplateId, setNumberTemplateId] = useState('');
  const [defaultBankAccountId, setDefaultBankAccountId] = useState('');
  const [alegraCatalogs, setAlegraCatalogs] = useState<AlegraCatalogsState>(EMPTY_CATALOGS);
  const [loadingCatalogs, setLoadingCatalogs] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const loadAlegraResources = async () => {
    setLoadingCatalogs(true);
    try {
      const json = await fetchAlegraResourcesApi(clientId);
      if (json.success) {
        setAlegraCatalogs({
          company: json.company || null,
          numberTemplates: json.numberTemplates || [],
          bankAccounts: json.bankAccounts || [],
          taxes: json.taxes || [],
        });
      }
    } catch (err) {
      console.warn('No se pudieron precargar catálogos de Alegra:', err);
    } finally {
      setLoadingCatalogs(false);
    }
  };

  useEffect(() => {
    fetchElectronicInvoicingConfigApi(clientId)
      .then((json) => {
        if (!json.success) return;
        const prov = json.feProvider || 'factus';
        const creds = json.feCredentials || {};
        const settings = json.feSettings || {};
        setProvider(prov);
        setAutoSendOnSale(Boolean(settings.autoSendOnSale));
        setStampActive(settings.stampActive !== false);
        setNumberTemplateId(String(settings.numberTemplateId || ''));
        setDefaultBankAccountId(String(settings.defaultBankAccountId || ''));

        if (prov === 'alegra') {
          setAlegraEmail(creds.email || '');
          setAlegraToken(creds.token || '');
          if (creds.email) loadAlegraResources();
        } else if (prov === 'siigo') {
          setSiigoUsername(creds.username || '');
          setSiigoAccessKey(creds.access_key || '');
          setSiigoPartnerId(creds.partner_id || '');
        }
      })
      .catch((err) => console.error('Error cargando configuración FE:', err));
  }, [clientId]);

  const buildCredentials = (): ElectronicInvoicingCredentials => {
    if (provider === 'alegra') return { email: alegraEmail, token: alegraToken };
    if (provider === 'siigo') {
      return { username: siigoUsername, access_key: siigoAccessKey, partner_id: siigoPartnerId };
    }
    return {};
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const json = await testElectronicInvoicingConnectionApi(clientId, provider, buildCredentials());
      setTestResult({
        success: json.success,
        message: json.message || (json.success ? 'Conexión verificada con éxito.' : 'Error de conexión.'),
      });
      if (provider === 'alegra' && json.success) {
        setAlegraCatalogs({
          company: json.company || null,
          numberTemplates: json.numberTemplates || [],
          bankAccounts: json.bankAccounts || [],
          taxes: json.taxes || [],
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setTestResult({ success: false, message: `Error de conexión: ${msg}` });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess(false);

    const feSettingsPayload: ElectronicInvoicingSettings = { autoSendOnSale };
    if (provider === 'alegra') {
      feSettingsPayload.stampActive = stampActive;
      feSettingsPayload.numberTemplateId = numberTemplateId || undefined;
      feSettingsPayload.defaultBankAccountId = defaultBankAccountId || undefined;
    }

    try {
      const json = await saveElectronicInvoicingConfigApi(clientId, {
        feProvider: provider,
        feCredentials: buildCredentials(),
        feSettings: feSettingsPayload,
      });
      if (json.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        alert(json.error || 'Error al guardar la configuración.');
      }
    } catch (err: unknown) {
      alert(`Error de conexión: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pt-10 border-t border-[#E2DFD7]">
      <div>
        <span className="text-[11px] font-bold text-[#D9381E] uppercase tracking-[0.2em] block mb-1">
          Facturación Electrónica Multi-Proveedor
        </span>
        <h4 className="font-serif font-normal text-2xl md:text-3xl text-[#161616] leading-none">
          Proveedor de Facturas Electrónicas
        </h4>
        <p className="text-xs text-[#6B6862] mt-2 max-w-2xl leading-relaxed">
          Elige si deseas emitir facturas electrónicas usando la integración del ERP (<strong>Factus</strong>) o conectar la cuenta que tu negocio ya tiene en <strong>Alegra</strong> o <strong>Siigo</strong>.
        </p>
      </div>

      {saveSuccess && (
        <div className="p-4 bg-[#FFFFFF] border-l-4 border-[#15803d] border-y border-r border-[#E2DFD7] text-[#161616] text-xs font-medium flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[18px] text-[#15803d]">check_circle</span>
            <span>¡Proveedor de Facturación Electrónica guardado con éxito!</span>
          </div>
          <span className="text-[10px] text-[#6B6862] font-mono">200 OK</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            id: 'factus' as ElectronicProvider,
            badge: 'Incluido en ERP',
            badgeColor: 'text-[#D9381E]',
            title: 'Factus API',
            desc: 'Emisión directa con la firma electrónica del sistema ERP sin costo de software adicional.',
          },
          {
            id: 'alegra' as ElectronicProvider,
            badge: 'Cuenta Propia',
            badgeColor: 'text-[#161616]',
            title: 'Alegra',
            desc: 'Conecta tu cuenta existente de Alegra mediante tu Correo y API Token corporativo.',
          },
          {
            id: 'siigo' as ElectronicProvider,
            badge: 'Cuenta Propia',
            badgeColor: 'text-[#161616]',
            title: 'Siigo Nube',
            desc: 'Conecta tu paquete contable Siigo Nube usando tu Usuario e API Access Key.',
          },
        ].map((card) => (
          <div
            key={card.id}
            onClick={() => setProvider(card.id)}
            className={`p-5 border cursor-pointer transition-all bg-white relative shadow-sm ${
              provider === card.id
                ? 'border-2 border-[#D9381E] ring-2 ring-[#D9381E]/10'
                : 'border-[#E2DFD7] hover:border-[#161616]'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <span className={`text-[10px] font-bold uppercase tracking-wider bg-[#FAF8F3] px-2 py-0.5 border border-[#E2DFD7] ${card.badgeColor}`}>
                {card.badge}
              </span>
              <span className="material-symbols-outlined text-[20px] text-[#D9381E]">
                {provider === card.id ? 'radio_button_checked' : 'radio_button_unchecked'}
              </span>
            </div>
            <h5 className="font-serif font-normal text-lg text-[#161616]">{card.title}</h5>
            <p className="text-[11px] text-[#6B6862] mt-1.5 leading-relaxed">{card.desc}</p>
          </div>
        ))}
      </div>

      <form onSubmit={handleSaveConfig} className="bg-white border border-[#E2DFD7] p-6 space-y-4 shadow-sm">
        <h5 className="font-serif font-normal text-lg text-[#161616] border-b border-[#E2DFD7] pb-3">
          Credenciales de API — {provider.toUpperCase()}
        </h5>

        {provider === 'factus' && (
          <div className="p-4 bg-[#FAF8F3] border border-[#E2DFD7] text-xs text-[#6B6862] leading-relaxed">
            <span className="font-semibold text-[#161616]">Proveedor Activo: Factus API.</span> No requiere credenciales externas adicionales. El ERP gestiona automáticamente la firma digital y validación en la DIAN.
          </div>
        )}

        {provider === 'alegra' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6862] block">
                  Correo Registrado en Alegra *
                </label>
                <input
                  type="email"
                  required
                  value={alegraEmail}
                  onChange={(e) => setAlegraEmail(e.target.value)}
                  placeholder="ej. facturacion@miempresa.com"
                  className="w-full bg-[#FAF8F3] focus:bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6862] block">
                  Token API de Alegra *
                </label>
                <input
                  type="password"
                  required
                  value={alegraToken}
                  onChange={(e) => setAlegraToken(e.target.value)}
                  placeholder="Token de API (Generado en Configuración > API)"
                  className="w-full bg-[#FAF8F3] focus:bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-[#6B6862]">
              Encuentra tu Token de API ingresando a Alegra en <strong>Configuración &rarr; Integraciones &rarr; Claves de API</strong>.
            </p>
            <AlegraOptionsFields
              catalogs={alegraCatalogs}
              numberTemplateId={numberTemplateId}
              defaultBankAccountId={defaultBankAccountId}
              stampActive={stampActive}
              loadingCatalogs={loadingCatalogs}
              onChangeNumberTemplate={setNumberTemplateId}
              onChangeBankAccount={setDefaultBankAccountId}
              onChangeStampActive={setStampActive}
              onReloadCatalogs={loadAlegraResources}
            />
          </div>
        )}

        {provider === 'siigo' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6862] block">
                  Usuario / Correo Siigo *
                </label>
                <input
                  type="text"
                  required
                  value={siigoUsername}
                  onChange={(e) => setSiigoUsername(e.target.value)}
                  placeholder="ej. usuario@empresa.com"
                  className="w-full bg-[#FAF8F3] focus:bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6862] block">
                  Clave de Acceso API (Access Key) *
                </label>
                <input
                  type="password"
                  required
                  value={siigoAccessKey}
                  onChange={(e) => setSiigoAccessKey(e.target.value)}
                  placeholder="Access Key de Siigo API"
                  className="w-full bg-[#FAF8F3] focus:bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none font-mono"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B6862] block">
                Partner ID (Opcional)
              </label>
              <input
                type="text"
                value={siigoPartnerId}
                onChange={(e) => setSiigoPartnerId(e.target.value)}
                placeholder="Partner ID para integradores Siigo"
                className="w-full bg-[#FAF8F3] focus:bg-white border border-[#E2DFD7] p-2.5 text-xs text-[#161616] outline-none font-mono"
              />
            </div>
            <p className="text-[11px] text-[#6B6862]">
              Genera tu Access Key ingresando a Siigo Nube en <strong>Configuración &rarr; Integraciones de API</strong>.
            </p>
          </div>
        )}

        {provider !== 'manual' && (
          <DispatchRuleSelector autoSendOnSale={autoSendOnSale} onChange={setAutoSendOnSale} />
        )}

        {testResult && (
          <div
            className={`p-3 text-xs border flex items-center gap-2 ${
              testResult.success
                ? 'bg-white border-[#15803d] text-[#15803d]'
                : 'bg-white border-[#D9381E] text-[#D9381E]'
            }`}
          >
            <span className="material-symbols-outlined text-base">
              {testResult.success ? 'check_circle' : 'error'}
            </span>
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="pt-3 border-t border-[#E2DFD7] flex items-center justify-between">
          {provider !== 'factus' && provider !== 'manual' ? (
            <button
              type="button"
              disabled={testing}
              onClick={handleTestConnection}
              className="px-4 py-2 border border-[#E2DFD7] bg-[#FAF8F3] hover:bg-white text-[11px] font-bold uppercase tracking-wider text-[#161616] cursor-pointer flex items-center gap-1.5 transition-all"
            >
              <span className="material-symbols-outlined text-sm">wifi_tethering</span>
              {testing ? 'Verificando...' : 'Probar Conexión'}
            </button>
          ) : (
            <div />
          )}

          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-[#D9381E] hover:bg-[#b82b14] text-white text-[11px] font-bold uppercase tracking-[0.15em] cursor-pointer border-0 shadow-sm transition-all"
          >
            {saving ? 'Guardando...' : 'Guardar Proveedor'}
          </button>
        </div>
      </form>
    </div>
  );
};
