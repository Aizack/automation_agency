---
trigger: always_on
description: Protección estricta del servidor de producción VPS, binario FrantPrintAgent.exe y uso obligatorio de scripts/deploy.ps1 desde Bot multi-tenant-modulado.
---

# Reglas Inflexibles de Despliegue y Protección de Producción (VPS)

1. **Repositorio Único de Producción:**
   - El único repositorio válido de producción es `d:\Archivos\proyectos\Agencia Automatización\Bot multi-tenant-modulado` (rama `feature/responsive-astryx-modulado`).
   - Queda **PROHIBIDO** desplegar código desde `Bot multi-tenant-exp` o cualquier otra copia antigua.

2. **PROHIBIDO Compilar el Frontend en el VPS:**
   - Nunca ejecutar `npm run build` ni subir archivos sueltos a `/app/agency-bot/dashboard/src/` en el VPS `209.145.50.230`.
   - El frontend **SIEMPRE** se compila en local (`Bot multi-tenant-modulado\dashboard`) y se sube únicamente `dist/index.html` y los archivos nuevos en `dist/assets/`.

3. **Script Oficial de Despliegue Obligatorio:**
   - Todo despliegue a producción debe hacerse mediante `scripts/deploy.ps1` (que valida TypeScript, verifica que el bundle incluya los módulos críticos `Centro de Correcciones`, `Soporte IA`, `LegalConsent`, `Sistecrédito`, respalda `index.html` en `/root/backups/dist-history/` y protege `FrantPrintAgent.exe`).
   - **NUNCA** sobrescribir ni borrar `/app/agency-bot/dashboard/dist/FrantPrintAgent.exe` (SHA256 esperado: `03b60663275cf2df1382f9cebce6e0c911f35102118fafa439d50dbb3e81e833`).

4. **Autorización y Control de Conversaciones Cruzadas:**
   - Nunca ejecutar cambios ni despliegues a producción sin orden explícita del usuario cuando este solo haya pedido una explicación o diagnóstico.
   - Cuando el usuario comparta otra conversación para revisar o integrar cambios, auditar e integrar directamente en `Bot multi-tenant-modulado` en lugar de delegar el despliegue al otro chat.
