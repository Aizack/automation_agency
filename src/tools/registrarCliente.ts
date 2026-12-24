import { createClientFolder } from '../services/drive';
import { createClient } from '../database/clientsCrud';
import { grantWaOwnerSession } from '../services/whatsappOwnerSessionService';
import {
    initializeNewTenantTrial,
    normalizePhoneForWhatsApp,
} from '../services/trialRegistrationService';
import { DEFAULT_CLIENT_ACTIVE_TOOLS } from '../config/planCatalog';

export const registrarClienteTool = {
    name: "registrar_cliente",
    description: "Registra un nuevo negocio o cliente en el sistema multi-tenant, creando su base de conocimientos en Drive y sus credenciales de acceso.",
    parameters: {
        type: "object",
        properties: {
            nombreEmpresa: { 
                type: "string", 
                description: "El nombre oficial del negocio o empresa a registrar (ej. Dental Studio, Pizzería Bella)" 
            },
            telefonoCliente: { 
                type: "string", 
                description: "El número de WhatsApp completo del cliente/dueño del negocio, con código de país (ej. 573001112222)" 
            },
            nombreContacto: { 
                type: "string", 
                description: "El nombre de la persona o contacto representante del negocio" 
            },
            emailContacto: { 
                type: "string", 
                description: "El correo electrónico del contacto principal" 
            },
            categoria: {
                type: "string",
                description: "Categoría de la tienda/negocio: 'optica', 'restaurante', o 'otros'. Por defecto 'optica'."
            },
            planDeseado: {
                type: "string",
                description: "Plan elegido por el prospecto: 'esencial', 'crecimiento' o 'escala'."
            },
            conDian: {
                type: "boolean",
                description: "Opcional. Todos los planes inician con DIAN en modo Sandbox ($0) y las bolsas reales se adquieren aparte."
            }
        },
        required: ["nombreEmpresa", "telefonoCliente", "nombreContacto"]
    },
    execute: async (args: {
        nombreEmpresa: string;
        telefonoCliente: string;
        nombreContacto: string;
        emailContacto?: string;
        categoria?: string;
        planDeseado?: string;
        conDian?: boolean;
    }) => {
        console.log(`[Tool Registrar Cliente] 🚀 Iniciando onboarding de: ${args.nombreEmpresa}`);

        // 1. Limpieza y normalización de número de teléfono WhatsApp
        const rawDigits = args.telefonoCliente.replace(/\D/g, '');
        if (!rawDigits || rawDigits.length < 8) {
            throw new Error(`El número de teléfono '${args.telefonoCliente}' no es válido.`);
        }
        const cleanPhone = normalizePhoneForWhatsApp(rawDigits) || rawDigits;

        // 2. Generación automática de credenciales legibles
        const sanitizedContact = args.nombreContacto
            .trim()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "") // Quitar acentos
            .replace(/[^a-zA-Z0-9]/g, "_"); // Quitar espacios/especiales
        const username = `${sanitizedContact}_${Math.floor(100 + Math.random() * 900)}`;
        const password = Math.floor(100000 + Math.random() * 900000).toString();

        const cleanName = args.nombreEmpresa
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]/g, "_");
        const clientId = `client_${cleanName}_${Date.now().toString().slice(-4)}`;

        // 3. Crear Carpeta en Google Drive
        let driveFolderId = "";
        try {
            driveFolderId = await createClientFolder(args.nombreEmpresa);
            console.log(`[Tool Registrar Cliente] 📁 Carpeta de Drive creada: ${driveFolderId}`);
        } catch (driveErr: any) {
            console.error("[Tool Registrar Cliente] ⚠️ Error al crear carpeta de Drive (se procederá sin Drive):", driveErr.message);
        }

        // 4. Guardar cliente en la base de datos PostgreSQL
        await createClient({
            id: clientId,
            name: args.nombreEmpresa,
            phone_number: cleanPhone,
            system_prompt: `Eres Frant, el asistente virtual oficial de ${args.nombreEmpresa}. Responde amablemente basado en la información de tu base de conocimientos.`,
            active_tools: DEFAULT_CLIENT_ACTIVE_TOOLS,
            agent_phone: cleanPhone,
            drive_folder_id: driveFolderId || '',
            username: username,
            password: password, // Este password autogenerado funciona como el token de activación temporal
            email: args.emailContacto || '',
            contact_name: args.nombreContacto,
            owner_phone: cleanPhone,
            first_message_notified: false,
            is_activated: true,
            category: args.categoria || 'optica',
            plan_tier: 'trial'
        });

        try {
            await initializeNewTenantTrial({
                clientId,
                contactName: args.nombreContacto,
                rawPhone: cleanPhone,
                desiredPlan: args.planDeseado,
                billingCycle: 'monthly',
                hasDian: false,
            });
        } catch (trialErr: any) {
            console.warn(`[Tool Registrar Cliente] No se pudo inicializar Trial automático para ${clientId}:`, trialErr?.message);
        }

        // 5. Abrir sesión persistente de Modo Dueño de WhatsApp
        await grantWaOwnerSession(clientId, cleanPhone, {
            userName: args.nombreContacto,
            ttlMinutes: 120,
        });

        const baseUrl = (process.env.APP_URL || 'https://frant.app').replace(/\/$/, '');
        const dashboardUrl = `${baseUrl}/login`;

        console.log(`[Tool Registrar Cliente] ✅ Registro exitoso. Cliente: ${clientId}. Trial 14d iniciado para +${cleanPhone}`);

        return JSON.stringify({
            success: true,
            clientId,
            username,
            temporaryPassword: password,
            dashboardUrl,
            whatsappConnectionStep: "Configuración Agente IA -> Paso 05 (botón oficial Meta / Facebook 1 clic, sin códigos QR)",
            driveFolderId,
            phoneNumber: cleanPhone,
            trialDays: 14,
            message: "Registro completado con Trial 14 días activo (modo Sandbox DIAN). Ingresa a frant.app/login con tus credenciales y conecta tu WhatsApp desde Configuración Agente IA -> Paso 05."
        });
    }
};
