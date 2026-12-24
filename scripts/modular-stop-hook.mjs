import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function emit(result) {
  process.stdout.write(JSON.stringify(result));
}

try {
  const rawStdin = fs.readFileSync(0, 'utf8').trim();
  const payload = rawStdin ? JSON.parse(rawStdin) : {};

  // Limite estricto anti-bucle: máximo 1 recordatorio por turno.
  if (payload.continuationActive === true) {
    emit({});
    process.exit(0);
  }

  // Solo validar al finalizar normalmente sin llamada pendiente a herramientas.
  if (payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') {
    emit({});
    process.exit(0);
  }

  try {
    execFileSync(process.execPath, [path.join(REPO_ROOT, 'scripts/check-modular.mjs')], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 8000,
    });
    // Cero ruido y cero tokens extra cuando todo cumple la arquitectura modular.
    emit({});
  } catch (err) {
    const rawMsg = String(err?.stderr || err?.stdout || err?.message || 'Violación modular detectada');
    const lines = rawMsg
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .slice(0, 15)
      .join('\n');

    emit({
      decision: 'continue',
      reason: `Guardia automática de modularización (npm run check:modular) falló:\n${lines}\nCorrige las violaciones modulares antes de cerrar tu respuesta.`,
    });
  }
} catch {
  // Ante cualquier error inesperado de parseo/IO, fail-open según el contrato de hooks.json.
  emit({});
}
