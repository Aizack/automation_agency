# 📐 Metodología y Reglas Maestras de Modularización y Migración
**Proyecto:** Multi-Tenant ERP & Bot SaaS (Bot multi-tenant-modulado)  
**Autoría de Arquitectura:** Reglas de Modularización por Orquestadores y Aislamiento por Tiendas  
**Fecha:** Noviembre 2026  
**Estado:** Activo y Obligatorio para todos los módulos y servicios

---

## 1. 🎯 Objetivos y Principios Inquebrantables

1. **Cero Afectación a Producción (Sandbox First):**  
   Todo cambio se ejecuta y valida exclusivamente en la carpeta experimental de pruebas `Bot multi-tenant-modulado`, sobre puertos independientes (`PORT=3002` en backend y `port: 5174` en frontend), sin tocar la carpeta de producción `Bot multi-tenant-exp`.
2. **Cero Contaminación entre Tiendas (Vertical Isolation):**  
   Queda estrictamente prohibido que un comercio minorista (retail) vea campos o botones de ópticas (lentes, cilindros, laboratorios), o que una óptica o retail vea mesas, meseros o impoconsumo de restaurantes. Cada tipo de tienda solo carga y ejecuta los archivos de su respectivo rubro.
3. **Trazabilidad Total y Separación Limpia:**  
   Cada carpeta de módulo debe contener sus funciones puras, sus llamadas API, sus modales independientes y su orquestador de enlace.
4. **Preparación Nativa para Paywalls y Planes:**  
   El orquestador de nivel de módulo actúa como una compuerta (*Gateway*) donde en el futuro se activará la restricción por plan de pago con solo conectar un middleware o archivo de pasarela, sin tocar la lógica interna del módulo.

---

## 2. 🏛️ Jerarquía de Orquestadores de 3 Niveles

La estructura del proyecto responde exactamente al esquema jerárquico diseñado:

```text
Global (Nivel 1: App.tsx / ClientDashboard / MobileView)
   │
   └── modulos/ (Nivel 2: Directorio Central de Módulos)
         ├── * mainOrquestador.tsx            <-- Despachador principal
         ├── * orquestadorFacturacion.tsx     <-- Gateway Facturación (Planes / Permisos)
         ├── * orquestadorCartera.tsx         <-- Gateway Cartera (Planes / Permisos)
         ├── * orquestadorInventario.tsx      <-- Gateway Inventario (Planes / Permisos)
         │
         ├── Facturacion/ (Nivel 3: Carpeta Aislada del Módulo)
         │     ├── * linkFacturacion.tsx      <-- Orquestador local del módulo
         │     ├── verticals/                 <-- Aislamiento por tipo de tienda
         │     │     ├── verticalResolver.ts
         │     │     ├── RestaurantBillingFields.tsx
         │     │     ├── OpticaBillingFields.tsx
         │     │     └── RetailBillingFields.tsx
         │     ├── functions/                 <-- Funciones puras y llamadas API
         │     │     ├── invoiceCalculators.ts
         │     │     └── invoiceApi.ts
         │     ├── modals/                    <-- Subcomponentes y modales atómicos
         │     │     ├── CreateInvoiceModal.tsx
         │     │     ├── InvoiceDetailModal.tsx
         │     │     └── ...
         │     └── types/                     <-- Interfaces TypeScript estrictas
         │           └── invoice.types.ts
```

### Roles de los Componentes:
- **`* mainOrquestador`:** Recibe la petición global (desde el Dashboard o vista móvil), valida el contexto del cliente y delega en el orquestador del módulo solicitado.
- **`* orquestador[Modulo]` (Nivel Gateway):** Verifica si el cliente tiene acceso al módulo según su plan o suscripción (Paywall Hook). Si no tiene permiso, muestra la pantalla de mejora de plan. Si tiene permiso, renderiza el enlace `* link[Modulo]`.
- **`* link[Modulo]` (Nivel Local):** Maneja el estado local del módulo (filtros, paginación, selección de items, aperturas de modales) y orquesta la interacción entre las funciones y la vista.
- **`+ functions/`:** Archivos sin estado (`Pure Functions`) que calculan totales, impuestos, cuotas y gestionan peticiones `fetch` tipadas a la API.
- **`+ modals/`:** Ventanas y vistas atómicas de creación, edición, detalles o anulación.
- **`+ verticals/`:** Extensiones específicas para cada rubro de negocio que se inyectan dinámicamente según la categoría de la tienda.

---

## 3. 🏪 Regla de Aislamiento por Tipo de Tienda (Vertical Isolation)

### 3.1 Detección del Rubro
Se implementa una función estricta de resolución de vertical:
```typescript
export type StoreVertical = 'restaurante' | 'optica' | 'retail';

export function resolveStoreVertical(category?: string | null): StoreVertical {
    const cat = (category || '').toLowerCase().trim();
    if (cat.includes('restauran') || cat.includes('gastro') || cat.includes('food') || cat.includes('bar')) {
        return 'restaurante';
    }
    if (cat.includes('comercio') || cat.includes('retail') || cat.includes('tienda') || cat.includes('ropa') || cat.includes('calzado')) {
        return 'retail';
    }
    return 'optica'; // Valor por defecto seguro para tiendas activas
}
```

### 3.2 Reglas Inflexibles por Rubro:
1. **Restaurantes / Gastronomía:**
   - ✅ Habilitado: Selección de Mesa, Selección de Mesero, Impoconsumo del 8%, IVA 19%, Propina Voluntaria (Ley 1935).
   - 🚫 Prohibido: Botones de laboratorio óptico, filtros AR-Blue, diseños de lentes, campos médicos.
2. **Ópticas:**
   - ✅ Habilitado: Servicio de lentes formulados, Tipo de Uso (Monofocal/Bifocal/Progresivo/etc.), Material (CR-39/Poli/Trivex/etc.), Tratamiento (AR, Blue, Transitions), Órdenes de laboratorio.
   - 🚫 Prohibido: Mesas, meseros, propinas voluntarias, impoconsumo 8%.
3. **Retail / Comercio General:**
   - ✅ Habilitado: Búsqueda rápida de stock, lector de código de barras USB/Cámara, variantes de talla/color.
   - 🚫 Prohibido: Especificaciones de lentes y controles de restaurantes.

---

## 4. 🚀 Protocolo Paso a Paso para Migrar un Módulo (Checklist Obligatorio)

Cada vez que se migre un nuevo módulo (ej. Facturación, Cartera, Inventario, Clientes, Reportes), se deben seguir estrictamente estos 10 pasos:

| Paso | Acción | Descripción |
| :---: | :--- | :--- |
| **1** | **Mapeo con Graphify** | Ejecutar `python -m graphify query "<modulo>"` para mapear todas las dependencias cruzadas y endpoints del archivo monolítico. |
| **2** | **Definición de Tipos** | Crear `dashboard/src/modulos/[Modulo]/types/[modulo].types.ts` con todos los contratos de TypeScript requeridos. |
| **3** | **Extracción de Funciones Puras** | Crear `functions/[modulo]Calculators.ts` aislando toda la matemática de cálculo financiero o lógico sin dependencias de React. |
| **4** | **Extracción de Clientes API** | Crear `functions/[modulo]Api.ts` aislando todas las llamadas `fetch` con autenticación por Bearer Token. |
| **5** | **Modularización de Componentes y Modales** | Desacoplar cada modal o panel en su propio archivo dentro de `modals/` con interfaces de props explícitas. |
| **6** | **Implementación de Verticales** | Si el módulo varía por rubro (ej. Facturación o Inventario), crear `verticals/` con los submódulos específicos para Restaurante, Óptica y Retail. |
| **7** | **Construcción del Link Orquestador** | Crear `* link[Modulo].tsx` unificando el estado y conectando funciones, modales y verticales. |
| **8** | **Construcción del Gateway de Planes** | Crear `* orquestador[Modulo].tsx` exportando el componente listo para conexión con control de acceso o pasarela de pago. |
| **9** | **Registro en Main Orquestador** | Registrar la ruta en `dashboard/src/modulos/mainOrquestador.tsx` y dejar un archivo puente de compatibilidad para código legado. |
| **10** | **Validación y Graphify Update** | Ejecutar `npm run build` en el dashboard (debe dar 0 errores de TypeScript) y actualizar el grafo con `python -m graphify update .`. |

---

## 5. 🛡️ Guía de Pruebas de Calidad (Zero-Break Protocol)

Al finalizar la migración de un módulo, se ejecuta el siguiente plan de pruebas:
1. **Compilación de Producción:** `npm run build` debe completar sin un solo warning o error de tipos.
2. **Prueba de Aislamiento Vertical:**
   - Ingresar con un tenant de categoría `restaurante` -> Verificar que aparezcan mesas y propina, y que NO aparezca el botón de lentes ni sus opciones.
   - Ingresar con un tenant de categoría `óptica` -> Verificar que aparezca el botón de lentes y sus tratamientos, y que NO aparezcan mesas ni propinas.
   - Ingresar con un tenant de categoría `comercio/retail` -> Verificar que solo aparezcan productos normales y lector de barras.
3. **Prueba de Creación de Factura:** Crear una factura completa con cliente, productos, método de pago y verificar cálculo correcto de subtotales, impuestos y totales.
4. **Prueba de Estado de Cuenta y Detalle:** Abrir el modal de detalle de factura y verificar que la información cargue íntegra.
