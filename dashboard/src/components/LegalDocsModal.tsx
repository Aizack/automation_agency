import React, { useState, useEffect } from 'react';

export type LegalDocTab = 'terminos' | 'privacidad' | 'cookies' | 'reembolsos' | 'ia_transparency';

interface LegalDocsModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialTab?: LegalDocTab;
}

export const LegalDocsModal: React.FC<LegalDocsModalProps> = ({
    isOpen,
    onClose,
    initialTab = 'terminos'
}) => {
    const [activeTab, setActiveTab] = useState<LegalDocTab>(initialTab);

    useEffect(() => {
        if (isOpen && initialTab) {
            setActiveTab(initialTab);
        }
    }, [isOpen, initialTab]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const publicTabUrl =
        activeTab === 'privacidad' || activeTab === 'ia_transparency'
            ? '/privacy'
            : activeTab === 'cookies'
            ? '/cookies'
            : activeTab === 'reembolsos'
            ? '/reembolsos'
            : '/terms';

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="legal-docs-modal-title"
            className="fixed inset-0 z-[99999] bg-[#161616]/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in font-sans"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="bg-[#F6F4EE] border border-[#161616] w-full max-w-4xl rounded-none sm:rounded-lg shadow-2xl max-h-[92vh] flex flex-col justify-between overflow-hidden text-left">
                
                {/* Header - Wabi Sabi Editorial */}
                <div className="bg-[#FAF8F3] px-6 py-5 border-b border-[#E2DFD7] flex items-center justify-between">
                    <div className="flex items-center gap-3.5">
                        <div className="w-10 h-10 bg-[#161616] text-[#FAF8F3] flex items-center justify-center rounded-none shadow-sm">
                            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">gavel</span>
                        </div>
                        <div>
                            <h2 id="legal-docs-modal-title" className="text-xl sm:text-2xl font-serif text-[#161616] font-normal leading-tight tracking-tight m-0">
                                Marco Legal & Transparencia
                            </h2>
                            <p className="text-xs text-[#4A4742] font-sans m-0 mt-0.5">
                                Frant by Diaz Lab Automation — Ley 1581 (Habeas Data), Ley 1480 (Consumidor), Ley 2300, Cookies e IA
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <a 
                            href={publicTabUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#4A4742] hover:text-[#D9381E] border border-[#E2DFD7] px-2.5 py-1.5 bg-white transition"
                            title="Abrir página web completa"
                        >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">open_in_new</span>
                            Ver URL pública
                        </a>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Cerrar ventana legal"
                            className="text-[#4A4742] hover:text-[#161616] hover:bg-[#E2DFD7]/50 p-2 rounded-md transition cursor-pointer flex items-center justify-center"
                            title="Cerrar modal (Esc)"
                        >
                            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
                        </button>
                    </div>
                </div>

                {/* Subnav Pestañas Legales - Wabi Sabi Tabs */}
                <div role="tablist" aria-label="Documentos legales" className="bg-[#FAF8F3] px-6 py-3 border-b border-[#E2DFD7] flex flex-wrap gap-2">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'terminos'}
                        onClick={() => setActiveTab('terminos')}
                        className={`px-3.5 py-2 text-xs font-semibold tracking-wider uppercase transition cursor-pointer flex items-center gap-1.5 border ${
                            activeTab === 'terminos'
                                ? 'bg-[#161616] text-white border-[#161616] shadow-sm'
                                : 'bg-white text-[#4A4742] border-[#E2DFD7] hover:border-[#161616] hover:text-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">description</span>
                        Términos
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'privacidad'}
                        onClick={() => setActiveTab('privacidad')}
                        className={`px-3.5 py-2 text-xs font-semibold tracking-wider uppercase transition cursor-pointer flex items-center gap-1.5 border ${
                            activeTab === 'privacidad'
                                ? 'bg-[#161616] text-white border-[#161616] shadow-sm'
                                : 'bg-white text-[#4A4742] border-[#E2DFD7] hover:border-[#161616] hover:text-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">lock</span>
                        Privacidad
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'cookies'}
                        onClick={() => setActiveTab('cookies')}
                        className={`px-3.5 py-2 text-xs font-semibold tracking-wider uppercase transition cursor-pointer flex items-center gap-1.5 border ${
                            activeTab === 'cookies'
                                ? 'bg-[#161616] text-white border-[#161616] shadow-sm'
                                : 'bg-white text-[#4A4742] border-[#E2DFD7] hover:border-[#161616] hover:text-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">cookie</span>
                        Cookies
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'reembolsos'}
                        onClick={() => setActiveTab('reembolsos')}
                        className={`px-3.5 py-2 text-xs font-semibold tracking-wider uppercase transition cursor-pointer flex items-center gap-1.5 border ${
                            activeTab === 'reembolsos'
                                ? 'bg-[#161616] text-white border-[#161616] shadow-sm'
                                : 'bg-white text-[#4A4742] border-[#E2DFD7] hover:border-[#161616] hover:text-[#161616]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">currency_exchange</span>
                        Reembolsos & Retracto
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'ia_transparency'}
                        onClick={() => setActiveTab('ia_transparency')}
                        className={`px-3.5 py-2 text-xs font-semibold tracking-wider uppercase transition cursor-pointer flex items-center gap-1.5 border ${
                            activeTab === 'ia_transparency'
                                ? 'bg-[#D9381E] text-white border-[#D9381E] shadow-sm'
                                : 'bg-white text-[#4A4742] border-[#E2DFD7] hover:border-[#D9381E] hover:text-[#D9381E]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">smart_toy</span>
                        Transparencia IA
                    </button>
                </div>

                {/* Contenido del Documento Legal - Paper Content Area */}
                <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-5 text-xs text-[#333333] leading-relaxed bg-[#F6F4EE]">
                    
                    {activeTab === 'terminos' && (
                        <div className="space-y-5">
                            <div className="border-b border-[#E2DFD7] pb-3 flex justify-between items-end flex-wrap gap-2">
                                <div>
                                    <h3 className="text-xl sm:text-2xl font-serif text-[#161616] font-normal uppercase tracking-wide m-0">
                                        Términos y Condiciones Generales de Uso
                                    </h3>
                                    <p className="text-xs text-[#4A4742] font-mono mt-1 mb-0">
                                        Última actualización: Enero 2027 • Frant by Diaz Lab Automation
                                    </p>
                                </div>
                                <a 
                                    href="/terms" 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-semibold text-[#D9381E] hover:underline flex items-center gap-1"
                                >
                                    <span>https://frant.app/terms</span>
                                    <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                                </a>
                            </div>
                            
                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    1. Aceptación de los Términos y Operador
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Al acceder, registrarse o utilizar la plataforma SaaS <strong>Frant</strong> (Friendly Automation), operada por <strong>Diaz Lab Automation</strong> con domicilio en Barranquilla, Atlántico, Colombia, el cliente ("el Usuario") acepta sin reservas los presentes Términos de Servicio. Si el Usuario no está de acuerdo con alguno de los términos, debe abstenerse de utilizar la Plataforma.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    2. Descripción del Servicio y Ecosistema
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Diaz Lab Automation provee una solución multi-inquilino en la nube que integra gestión empresarial (ERP), sistema de punto de venta (POS), facturación electrónica con cumplimiento DIAN, cotizaciones, órdenes de compra, despacho transaccional de comprobantes vía Google OAuth 2.0 (<code>gmail.send</code>) y asistentes de Inteligencia Artificial para atención y ventas mediante la API Oficial de Meta (WhatsApp Business Cloud API).
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    3. Aislamiento Lógico de Inquilinos (Multi-Tenant) y Seguridad
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Cada tienda o empresa cuenta con un entorno aislado lógico mediante identificador único (<code className="font-mono bg-[#FAF8F3] px-1.5 py-0.5 border border-[#E2DFD7] text-[#D9381E]">client_id</code>). El Usuario es responsable de mantener la confidencialidad de sus credenciales. Las contraseñas se almacenan mediante algoritmos seguros de hashing bcrypt/PBKDF2.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    4. Propiedad Intelectual, Derechos de Autor y Datos del Cliente
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    <strong>Sus datos son suyos:</strong> El cliente conserva en todo momento la propiedad íntegra de su inventario, base de clientes y registros transaccionales. <strong>Diaz Lab Automation</strong> es titular exclusivo de los derechos de autor, código fuente, interfaz gráfica, textos, videos explicativos, activos visuales propios y signos distintivos de <strong>Frant ERP</strong>. El cliente declara contar con los derechos de uso sobre logos, fotografías de productos y contenidos que cargue a su tienda.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    5. Uso Aceptable, Ley 2300 de 2023 y Normas de Meta / Google
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Queda estrictamente prohibido el envío de SPAM, acoso, venta de productos restringidos o incumplimiento de la <strong>Ley 2300 de 2023 (Ley "Dejen de Fregar")</strong> sobre horarios y canales de contacto comercial/cobranza en Colombia, la <em>WhatsApp Commerce Policy</em>, los <em>Meta Platform Terms</em> y la <em>Google API Services User Data Policy</em>. Diaz Lab Automation podrá suspender cuentas o conectores que incurran en fraude o reportes masivos de spam.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    6. Responsabilidad Tributaria/DIAN, Resultados Comerciales y Legislación Aplicable
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Frant provee herramientas tecnológicas para POS, contabilidad NIIF y transmisión electrónica (vía proveedor tecnológico Factus / DIAN). La parametrización de impuestos (IVA, INC, retenciones), la veracidad de los comprobantes y el cumplimiento de obligaciones tributarias son responsabilidad exclusiva del comercio y su contador público. Las cifras de ahorro o eficiencia mostradas en el sitio son referenciales y dependen de la operación real de cada negocio. Este contrato se rige por las leyes de la República de Colombia (Ley 1480 de 2011, Ley 1581 de 2012, Ley 2300 de 2023), bajo vigilancia de la{' '}
                                    <a href="https://www.sic.gov.co" target="_blank" rel="noopener noreferrer" className="underline text-[#D9381E] font-semibold">
                                        Superintendencia de Industria y Comercio (SIC)
                                    </a>.
                                </p>
                            </div>
                        </div>
                    )}

                    {activeTab === 'privacidad' && (
                        <div className="space-y-5">
                            <div className="border-b border-[#E2DFD7] pb-3 flex justify-between items-end flex-wrap gap-2">
                                <div>
                                    <h3 className="text-xl sm:text-2xl font-serif text-[#161616] font-normal uppercase tracking-wide m-0">
                                        Política de Tratamiento de Datos Personales
                                    </h3>
                                    <p className="text-xs text-[#4A4742] font-mono mt-1 mb-0">
                                        Habeas Data Ley 1581 de 2012 & Decreto 1377 de 2013 • Google OAuth & Meta • Enero 2027
                                    </p>
                                </div>
                                <a 
                                    href="/privacy" 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-semibold text-[#D9381E] hover:underline flex items-center gap-1"
                                >
                                    <span>https://frant.app/privacy</span>
                                    <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                                </a>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    1. Responsable del Tratamiento de Datos
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    <strong>Diaz Lab Automation</strong>, con domicilio principal en Barranquilla, Atlántico, Colombia, es el Responsable del tratamiento de los datos personales recolectados a través de Frant ERP (<code>https://frant.app</code>). Canal oficial de contacto y privacidad: <code>contacto@diazlab.online</code>.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    2. Principio de Minimización, Finalidad y Prohibición de Venta de Datos
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Recolectamos <strong>únicamente los datos estrictamente necesarios</strong> (identificación del comercio, contacto operativo y registros transaccionales) para operar los módulos ERP, emitir comprobantes fiscales, despachar facturas por correo y atender clientes vía WhatsApp Business. <strong>NUNCA vendemos, cedemos ni comercializamos</strong> datos personales con terceros ni brokers publicitarios.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    3. Terceros, Subencargados Tecnológicos y Seguridad PCI-DSS
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Para prestar el servicio nos apoyamos en proveedores certificados que actúan como encargados o integraciones autorizadas: <strong>Meta Platforms</strong> (WhatsApp Business Cloud API), <strong>Davipay / ePayco</strong> y <strong>Bold</strong> (pasarelas de pago certificadas PCI-DSS; Frant nunca almacena números completos de tarjeta ni códigos CVV), <strong>Factus</strong> (proveedor tecnológico autorizado ante la DIAN), <strong>Google Cloud / Gemini / Fonts</strong> y <strong>OpenAI</strong> (procesamiento IA efímero sin re-entrenamiento).
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#4285F4]/30 shadow-xs border-l-4 border-l-[#4285F4]">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0">
                                    <span className="material-symbols-outlined text-[16px] text-[#4285F4]">verified_user</span>
                                    4. Cumplimiento Google API — Acceso, Uso, Almacenamiento y Compartición
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    El uso y la transferencia a cualquier otra aplicación por parte de <strong>Frant ERP</strong> de la información recibida a través de las API de Google se apegan estrictamente a la <em>Política de Datos de Usuario de los Servicios de la API de Google (Google API Services User Data Policy)</em>, incluidos los requisitos de <strong>Uso Limitado (Limited Use Requirements)</strong>:
                                </p>
                                <ul className="text-xs text-[#444] space-y-1.5 list-disc pl-4 pt-1 m-0">
                                    <li><strong>Acceso (Permisos Mínimos):</strong> Solo se solicita autorización OAuth 2.0 para el permiso sensible <code>https://www.googleapis.com/auth/gmail.send</code> y los permisos de identidad básica (<code>userinfo.email</code> y <code>userinfo.profile</code>). Frant ERP <strong>no lee, no modifica, no elimina ni indexa</strong> la bandeja de entrada del usuario.</li>
                                    <li><strong>Uso Operativo:</strong> Exclusivamente para enviar facturas electrónicas, recibos de caja, cotizaciones y estados de cuenta a los clientes finales del comercio titular desde su propia dirección de Gmail corporativa.</li>
                                    <li><strong>Compartición Prohibida:</strong> NUNCA vendemos, alquilamos ni transferimos datos obtenidos de Google APIs a terceros, brokers de datos ni plataformas publicitarias.</li>
                                </ul>
                            </div>

                            <div className="space-y-2.5 bg-white p-5 border border-[#4285F4]/30 shadow-xs border-l-4 border-l-[#161616]">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0">
                                    <span className="material-symbols-outlined text-[16px] text-[#161616]">shield_lock</span>
                                    5. Mecanismos de Protección de Datos Sensibles (Data Protection Mechanisms)
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    En cumplimiento con los requisitos de seguridad de verificación de Google Cloud OAuth, Frant ERP protege todos los datos sensibles y credenciales mediante:
                                </p>
                                <ul className="text-xs text-[#444] space-y-1.5 list-disc pl-4 pt-1 m-0">
                                    <li><strong>Cifrado en Tránsito (Encryption in Transit):</strong> Todas las comunicaciones entre el navegador, los servidores de Frant y las APIs de Google utilizan obligatoriamente <strong>TLS 1.2 y TLS 1.3 sobre HTTPS</strong>.</li>
                                    <li><strong>Cifrado en Reposo (Encryption at Rest):</strong> Las credenciales y tokens OAuth 2.0 (<code>refresh_token</code> y <code>access_token</code>) se almacenan cifrados bajo el estándar <strong>AES-256</strong> en bases de datos PostgreSQL aisladas sin acceso público a internet.</li>
                                    <li><strong>Controles de Acceso y Aislamiento Multi-Tenant (RBAC):</strong> Aislamiento estricto por comercio (<code>client_id</code>) bajo principio de mínimo privilegio; solo administradores autorizados (<code>admin_tenant</code>) pueden gestionar la vinculación OAuth.</li>
                                    <li><strong>Política de Retención y Purgado Inmediato (0 días):</strong> Al presionar <em>"Desvincular Gmail"</em> en el ERP o revocar el acceso en <code>myaccount.google.com/permissions</code>, los tokens OAuth se purgan de forma inmediata, permanente e irreversible (<code>NULL</code>), con 0 días de retención residual.</li>
                                </ul>
                                <div className="bg-[#FAF8F3] border-l-4 border-[#0EA5E9] p-3 mt-2 text-xs text-[#161616]">
                                    <strong>Prohibición de Entrenamiento de Modelos IA/ML con Google Workspace APIs:</strong><br />
                                    <em>"Frant does not use data obtained through Google Workspace APIs (including Gmail APIs) to develop, train, or improve generalized or non-personalized artificial intelligence (AI) and/or machine learning (ML) models."</em><br />
                                    <span className="text-[#555]">(Frant no utiliza los datos obtenidos a través de las API de Google Workspace, incluidas las API de Gmail, para desarrollar, entrenar o mejorar modelos de inteligencia artificial y/o aprendizaje automático generalizados o no personalizados).</span>
                                </div>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    6. Mecanismos Autónomos de Eliminación (Meta Data Deletion Callback)
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Garantizamos eliminación inmediata a través de: (i) Botón <em>"Desvincular Gmail"</em> o <em>"Desconectar y Eliminar Datos"</em> en el Dashboard; (ii) Webhook automático oficial de Meta en <code className="font-mono bg-[#FAF8F3] px-1 border border-[#E2DFD7]">https://frant.app/api/v1/meta/data-deletion</code>; o (iii) Solicitud directa a <code>contacto@diazlab.online</code>.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    7. Derechos ARCO y Tiempos de Respuesta Legales
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Conforme a la Ley 1581 de 2012, cualquier titular puede conocer, actualizar o solicitar la supresión de sus datos. Las consultas se responden en un plazo legal máximo de <strong>10 días hábiles</strong> y los reclamos en <strong>15 días hábiles</strong>.
                                </p>
                            </div>
                        </div>
                    )}

                    {activeTab === 'cookies' && (
                        <div className="space-y-5">
                            <div className="border-b border-[#E2DFD7] pb-3 flex justify-between items-end flex-wrap gap-2">
                                <div>
                                    <h3 className="text-xl sm:text-2xl font-serif text-[#161616] font-normal uppercase tracking-wide m-0">
                                        Política de Cookies y Almacenamiento Local
                                    </h3>
                                    <p className="text-xs text-[#4A4742] font-mono mt-1 mb-0">
                                        Última actualización: Enero 2027 • Consentimiento informado y granular
                                    </p>
                                </div>
                                <a
                                    href="/cookies"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-semibold text-[#D9381E] hover:underline flex items-center gap-1"
                                >
                                    <span>https://frant.app/cookies</span>
                                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">open_in_new</span>
                                </a>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider m-0 border-l-2 border-[#161616] pl-2.5">
                                    1. Cookies y Almacenamiento Esencial (Siempre Activas)
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Son estrictamente necesarias para el funcionamiento técnico del sitio y la aplicación ERP/PWA: mantenimiento de sesión segura (<code className="font-mono">auth_token</code> / <code className="font-mono">emp_token</code>), preferencias de apariencia (<code className="font-mono">frant_erp_theme</code>), cola offline POS (IndexedDB) y el registro de tu elección de cookies (<code className="font-mono">frant_cookie_consent_v2_2027</code>). No rastrean tu navegación fuera de Frant.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider m-0 border-l-2 border-[#D9381E] pl-2.5">
                                    2. Cookies Opcionales de Analítica y Medición Publicitaria
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Únicamente se activan si otorgas tu consentimiento expreso haciendo clic en <strong>"Aceptar todas"</strong> o habilitándolas en <strong>"Configurar"</strong>. Incluyen parámetros de atribución de campaña (<code className="font-mono">utm_*</code>, <code className="font-mono">ctwa_clid</code> en <code className="font-mono">sessionStorage</code>) y eventos de medición de Meta Pixel. Si eliges <strong>"Solo esenciales"</strong>, ningún evento publicitario se dispara.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider m-0 border-l-2 border-[#161616] pl-2.5">
                                    3. Cómo Cambiar o Revocar tus Preferencias
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Puedes modificar o revocar tu consentimiento en cualquier momento haciendo clic en <strong>"Preferencias de cookies"</strong> al pie de la página de <code>frant.app</code> o borrando los datos del sitio desde la configuración de tu navegador.
                                </p>
                            </div>
                        </div>
                    )}

                    {activeTab === 'reembolsos' && (
                        <div className="space-y-5">
                            <div className="border-b border-[#E2DFD7] pb-3 flex justify-between items-end flex-wrap gap-2">
                                <div>
                                    <h3 className="text-xl sm:text-2xl font-serif text-[#161616] font-normal uppercase tracking-wide m-0">
                                        Política de Reembolsos, Cancelación y Derecho de Retracto
                                    </h3>
                                    <p className="text-xs text-[#4A4742] font-mono mt-1 mb-0">
                                        Ley 1480 de 2011 (Estatuto del Consumidor — Arts. 47 y 51) • Enero 2027
                                    </p>
                                </div>
                                <a
                                    href="/reembolsos"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-semibold text-[#D9381E] hover:underline flex items-center gap-1"
                                >
                                    <span>https://frant.app/reembolsos</span>
                                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">open_in_new</span>
                                </a>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider m-0 border-l-2 border-[#15803D] pl-2.5">
                                    1. Prueba Gratis de 14 Días y Cancelación en 1 Clic
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Todos los planes de software ofrecen <strong>14 días de prueba gratis ($0 COP hoy)</strong>. Recibirás un aviso recordatorio en el <strong>Día 12</strong> antes del primer cobro programado para el Día 15. Puedes cancelar en 1 clic desde <em>Configuración → Plan y Suscripción</em> antes del Día 15 sin penalidad ni cobro alguno. Las suscripciones mensuales no tienen cláusula de permanencia.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider m-0 border-l-2 border-[#D9381E] pl-2.5">
                                    2. Derecho de Retracto (Art. 47 Ley 1480 de 2011)
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    En compras de suscripciones o paquetes realizadas por medios electrónicos en Colombia, puedes ejercer tu <strong>derecho de retracto dentro de los cinco (5) días hábiles</strong> siguientes al pago, siempre que el servicio contratado no haya iniciado ejecución irreversible a solicitud expresa del cliente (como la emisión de folios electrónicos DIAN ya consumidos). La devolución del dinero se realiza sin descuentos en un plazo máximo legal de <strong>30 días calendario</strong>.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider m-0 border-l-2 border-[#161616] pl-2.5">
                                    3. Reversión del Pago (Art. 51 Ley 1480) y Paquetes Anuales DIAN / CUNE
                                </h4>
                                <ul className="text-xs text-[#444] space-y-1.5 list-disc pl-4 pt-1 m-0">
                                    <li><strong>Reversión del pago:</strong> Si existió fraude, cobro no solicitado o cobro duplicado con tarjeta/PSE/Nequi, puedes solicitar la reversión dentro de los <strong>5 días hábiles</strong> siguientes a enterarte del hecho.</li>
                                    <li><strong>Paquetes Anuales DIAN (FE/DS) y Nómina CUNE:</strong> Tienen vigencia de 365 días por NIT y se conservan aunque pauses tu plan mensual. Si un paquete no ha sido aprovisionado ni consumido ante la DIAN, es reembolsable dentro del término de retracto; una vez emitido el certificado digital o transmitidos documentos ante la DIAN, solo procede reembolso proporcional por falla técnica imputable a la plataforma.</li>
                                    <li><strong>Canal oficial para cancelaciones, reembolsos y PQRS:</strong> Escribe a <code>contacto@diazlab.online</code> o WhatsApp <code>+57 333 2792837</code> indicando tu NIT/correo y comprobante de pago.</li>
                                </ul>
                            </div>
                        </div>
                    )}

                    {activeTab === 'ia_transparency' && (
                        <div className="space-y-5">
                            <div className="border-b border-[#E2DFD7] pb-3 flex justify-between items-end flex-wrap gap-2">
                                <div>
                                    <h3 className="text-xl sm:text-2xl font-serif text-[#161616] font-normal uppercase tracking-wide m-0 flex items-center gap-2">
                                        <span>🤖</span> Transparencia en Inteligencia Artificial & OAuth
                                    </h3>
                                    <p className="text-xs text-[#6B6862] font-mono mt-1 mb-0">
                                        Declaración oficial de uso de Inteligencia Artificial y Políticas de Google Workspace APIs
                                    </p>
                                </div>
                                <a 
                                    href="/privacy" 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-semibold text-[#D9381E] hover:underline flex items-center gap-1"
                                >
                                    <span>https://frant.app/privacy</span>
                                    <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                                </a>
                            </div>

                            <div className="space-y-2 bg-[#FAF8F3] p-5 border border-[#D9381E]/40 shadow-xs">
                                <h4 className="font-bold text-[#D9381E] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#D9381E] pl-2.5">
                                    1. Modelos de Lenguaje e IA Generativa
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Frant integra tecnologías de Inteligencia Artificial (incluyendo Google Gemini y OpenAI) para brindar agentes autónomos de WhatsApp, análisis de pedidos y respuestas de catálogo en tiempo real.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    2. Transparencia con el Cliente Final
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Los agentes conversacionales se identifican como asistentes virtuales del negocio respectivo, garantizando claridad ante el consumidor.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#E2DFD7] shadow-xs">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0 border-l-2 border-[#161616] pl-2.5">
                                    3. Privacidad de Prompts y Cero Entrenamiento de Terceros
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    Garantizamos que las conversaciones, inventarios y prompts de los clientes <strong>NUNCA se usan para re-entrenar modelos fundacionales públicos de IA</strong> ni se transfieren a terceros con fines de minería de datos.
                                </p>
                            </div>

                            <div className="space-y-2 bg-white p-5 border border-[#4285F4]/40 shadow-xs border-l-4 border-l-[#4285F4]">
                                <h4 className="font-bold text-[#161616] text-xs uppercase tracking-wider flex items-center gap-2 m-0">
                                    <span className="material-symbols-outlined text-[16px] text-[#4285F4]">verified_user</span>
                                    4. Cumplimiento Google Workspace APIs — Prohibición de Entrenamiento IA/ML
                                </h4>
                                <p className="text-[#333333] text-xs sm:text-[0.83rem] m-0 pt-1 leading-relaxed">
                                    En estricto apego a la <em>Google API Services User Data Policy</em> y las políticas de <em>Google Workspace APIs</em>:
                                </p>
                                <div className="bg-[#FAF8F3] border border-[#E2DFD7] p-3 mt-1 text-xs text-[#161616]">
                                    <em>"Frant does not use data obtained through Google Workspace APIs (including Gmail APIs) to develop, train, or improve generalized or non-personalized artificial intelligence (AI) and/or machine learning (ML) models."</em>
                                    <div className="text-[#555] mt-1">
                                        Frant no utiliza bajo ninguna circunstancia los datos obtenidos a través de las API de Google Workspace (incluidas las API de Gmail) para desarrollar, entrenar o mejorar modelos de inteligencia artificial (IA) y/o aprendizaje automático (ML) generalizados o no personalizados.
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                </div>

                {/* Footer del Modal - Wabi Sabi Actions */}
                <div className="bg-[#FAF8F3] px-6 py-4 border-t border-[#E2DFD7] flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-[#4A4742]">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <span>© 2027 Frant by Diaz Lab Automation · Barranquilla, Colombia.</span>
                        <a href="/terms" target="_blank" rel="noopener noreferrer" className="hover:underline text-[#161616]">/terms</a>
                        <span>·</span>
                        <a href="/privacy" target="_blank" rel="noopener noreferrer" className="hover:underline text-[#161616]">/privacy</a>
                        <span>·</span>
                        <a href="/cookies" target="_blank" rel="noopener noreferrer" className="hover:underline text-[#161616]">/cookies</a>
                        <span>·</span>
                        <a href="/reembolsos" target="_blank" rel="noopener noreferrer" className="hover:underline text-[#161616]">/reembolsos</a>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-6 py-2.5 bg-[#161616] hover:bg-[#D9381E] text-white font-semibold uppercase tracking-wider text-xs transition cursor-pointer shadow-sm border border-[#161616]"
                    >
                        Entendido
                    </button>
                </div>

            </div>
        </div>
    );
};
