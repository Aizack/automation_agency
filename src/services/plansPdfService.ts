/**
 * Generador determinista y sin dependencias externas del PDF Oficial de Planes Frant ERP v3.3 (2 páginas).
 * Legible en celular, con cifras exactas del catálogo v3.3 (Esencial, Crecimiento con PUC/Libro Diario/Cierres,
 * Escala, Paquetes Anuales DIAN FE/DS desde $189.000/año y Nómina CUNE desde $79.000/año).
 */

function toWinAnsiHex(text: string): string {
  // Codificación hexadecimal WinAnsiEncoding (compatible con acentos españoles en Helvetica PDF 1.4)
  let hex = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x20 && code <= 0xff) {
      hex += code.toString(16).padStart(2, '0');
    } else if (code === 0x2014 || code === 0x2013) {
      hex += '2d'; // '-'
    } else {
      hex += '20';
    }
  }
  return `<${hex}>`;
}

function buildPageStream(commands: string[]): string {
  return commands.join('\n') + '\n';
}

function drawText(font: 'F1' | 'F2', size: number, x: number, y: number, text: string, rgb = '0.09 0.09 0.09'): string {
  return `BT ${rgb} rg /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm ${toWinAnsiHex(text)} Tj ET`;
}

function drawRect(x: number, y: number, w: number, h: number, rgb: string, fill = true): string {
  return `${rgb} ${fill ? 'rg' : 'RG'} ${x} ${y} ${w} ${h} re ${fill ? 'f' : 'S'}`;
}

export function generatePlansV33PdfBuffer(): Buffer {
  // Página 1: Planes de Software Frant ERP v3.3 (Carta: 612 x 792 pt)
  const p1: string[] = [
    drawRect(0, 712, 612, 80, '0.09 0.09 0.09', true),
    drawText('F2', 20, 42, 756, 'FRANT ERP - PLANES OFICIALES V3.3 (COLOMBIA)', '1 1 1'),
    drawText('F1', 10, 42, 736, 'WhatsApp Inteligente + POS + Inventario + Contabilidad PUC + Facturacion DIAN + App Empleados', '0.88 0.86 0.82'),
    drawText('F1', 9.5, 42, 720, '14 dias de prueba gratis en modo pruebas  |  Pago mensual mes a mes o Anual (-20% ahorro)', '0.95 0.55 0.45'),

    drawText('F2', 13, 42, 682, '1. PLANES DE SOFTWARE (SIN TOPES POR VOLUMEN DE VENTAS EN PESOS)', '0.85 0.22 0.12'),

    // Plan Esencial
    drawRect(42, 545, 528, 122, '0.97 0.96 0.93', true),
    drawRect(42, 545, 528, 122, '0.85 0.83 0.79', false),
    drawText('F2', 13, 56, 646, 'PLAN ESENCIAL  -  $129.000 COP / mes   (Anual -20%: $103.200/mes - $1.238.400/ano)'),
    drawText('F1', 9.5, 56, 628, 'Ideal para arrancar ordenado con 1 sede.'),
    drawText('F1', 9.5, 56, 610, '- 1 sede, hasta 3 usuarios operativos + 1 acceso gratis para tu contador.'),
    drawText('F1', 9.5, 56, 595, '- App Empleados hasta 5 colaboradores + 500 turnos IA y 100 audios/mes en WhatsApp.'),
    drawText('F1', 9.5, 56, 580, '- Caja POS con impresion termica, inventario real, cartera, gastos con soporte y Modo Dueno.'),
    drawText('F1', 9.5, 56, 565, '- Cobro flexible en WhatsApp: tu QR, llave Bre-B/Nequi/Daviplata o link de cualquier pasarela.'),
    drawText('F1', 9.5, 56, 552, '- DIAN lista en modo pruebas (paquetes anuales Factus aparte desde $189.000/ano si los necesitas).'),

    // Plan Crecimiento
    drawRect(42, 392, 528, 138, '0.99 0.96 0.94', true),
    drawRect(42, 392, 528, 138, '0.85 0.22 0.12', false),
    drawText('F2', 13, 56, 510, 'PLAN CRECIMIENTO (MAS ELEGIDO)  -  $269.000 COP / mes   (Anual -20%: $215.200/mes)', '0.85 0.22 0.12'),
    drawText('F1', 9.5, 56, 493, 'Anual facturado $2.582.400/ano. Todo lo de Esencial mas contabilidad formal y equipo ilimitado.'),
    drawText('F1', 9.5, 56, 475, '- 2 sedes incluidas (mismo NIT; sede adicional +$99.000/mes) + 1 contador gratis.'),
    drawText('F1', 9.5, 56, 460, '- Usuarios ERP y App Empleados ILIMITADOS (turnos, comisiones y tareas sin limites).'),
    drawText('F1', 9.5, 56, 445, '- CONTABILIDAD FORMAL INCLUIDA: Plan de Cuentas PUC + Libro Diario + Auxiliares + Cierres.'),
    drawText('F1', 9.5, 56, 430, '- Utilidad real (P&G), Balance General, Cuentas por Pagar + Retenciones y Reparto Pro.'),
    drawText('F1', 9.5, 56, 415, '- 1.500 turnos IA + 300 audios/mes en WhatsApp + Modo Dueno nocturno + Campanas Meta.'),
    drawText('F1', 9.5, 56, 400, '- Confirmacion de comprobantes en WhatsApp respondiendo "ok" o "no".'),

    // Plan Escala
    drawRect(42, 248, 528, 128, '0.97 0.96 0.93', true),
    drawRect(42, 248, 528, 128, '0.85 0.83 0.79', false),
    drawText('F2', 13, 56, 356, 'PLAN ESCALA  -  $549.000 COP / mes   (Anual -20%: $439.200/mes - $5.270.400/ano)'),
    drawText('F1', 9.5, 56, 339, 'Para empresas consolidadas, cadenas multi-NIT y contabilidad autonoma completa.'),
    drawText('F1', 9.5, 56, 321, '- 3 sedes incluidas (mismo NIT o NIT independiente; sede #4+ desde +$99.000/mes).'),
    drawText('F1', 9.5, 56, 306, '- Exogena DIAN (Formatos 1001/1007), Nomina liquidada completa y Planeacion IA CFO.'),
    drawText('F1', 9.5, 56, 291, '- Ordenes de compra, proveedores y 4.000 turnos IA + 800 audios/mes en WhatsApp.'),
    drawText('F1', 9.5, 56, 276, '- CONECTOR SIIGO / ALEGRA INCLUIDO ($0 adicional; en otros planes +$49.000/mes).'),
    drawText('F1', 9.5, 56, 261, '- Usuarios y empleados ILIMITADOS + 1 contador gratis.'),

    // Nota comercial y acceso
    drawRect(42, 130, 528, 96, '0.95 0.95 0.95', true),
    drawText('F2', 11, 56, 206, 'CONDICIONES CLARAS Y PRUEBA GRATIS'),
    drawText('F1', 9.5, 56, 188, '- Prueba gratis 14 dias: hoy no te cobran nada; si ves que no es para tu negocio, cancelas desde tu'),
    drawText('F1', 9.5, 56, 174, '  cuenta antes del dia 14 sin llamadas ni clausulas. Aviso previo automatico el dia 12 (Ley 1480).'),
    drawText('F1', 9.5, 56, 158, '- Tambien puedes activar por PSE, Nequi o Bre-B en pago mensual o anual (-20%).'),
    drawText('F1', 9.5, 56, 142, '- Registro inmediato: https://frant.app/login?mode=register   |   WhatsApp: +57 333 2792837'),

    drawText('F1', 8.5, 42, 42, 'Frant ERP / Diaz Lab Colombia  -  Pagina 1 de 2  -  contacto@diazlab.online', '0.45 0.45 0.45'),
  ];

  // Página 2: Paquetes Anuales DIAN FE/DS y Nómina Electrónica CUNE
  const p2: string[] = [
    drawRect(0, 728, 612, 64, '0.09 0.09 0.09', true),
    drawText('F2', 17, 42, 760, 'PAQUETES ANUALES DIAN Y NOMINA ELECTRONICA (CUNE)', '1 1 1'),
    drawText('F1', 9.5, 42, 742, 'Vigencia 365 dias por NIT emisor  |  Certificado digital Factus incluido ($0 adicional)', '0.88 0.86 0.82'),

    drawRect(42, 668, 528, 44, '0.94 0.97 0.94', true),
    drawText('F2', 10, 54, 694, 'NOTA IMPORTANTE: PAGO $0 EN PAQUETES FACTUS SI NO LOS NECESITAS', '0.08 0.45 0.18'),
    drawText('F1', 9.5, 54, 678, 'Si ya facturas con otro software (Siigo/Alegra) o aun no requieres DIAN, pagas $0 en bolsas DIAN.'),

    drawText('F2', 12, 42, 642, 'A. FACTURACION ELECTRONICA + DOCUMENTO SOPORTE (FE / NC / ND / CUDS)', '0.85 0.22 0.12'),
    drawRect(42, 612, 528, 22, '0.12 0.12 0.12', true),
    drawText('F2', 9.5, 54, 619, 'PAQUETE ANUAL', '1 1 1'),
    drawText('F2', 9.5, 235, 619, 'VOLUMEN / VIGENCIA', '1 1 1'),
    drawText('F2', 9.5, 390, 619, 'PRECIO ANUAL', '1 1 1'),
    drawText('F2', 9.5, 488, 619, 'EQUIV. MES', '1 1 1'),

    drawText('F2', 9.5, 54, 594, 'Inicio - 150 docs/ano'),
    drawText('F1', 9.5, 235, 594, '~12 docs/mes - 365 dias'),
    drawText('F2', 9.5, 390, 594, '$189.000 COP'),
    drawText('F1', 9.5, 488, 594, '~$15.750/mes'),

    drawText('F2', 9.5, 54, 574, 'Micro - 400 docs/ano'),
    drawText('F1', 9.5, 235, 574, '~33 docs/mes - 365 dias'),
    drawText('F2', 9.5, 390, 574, '$219.000 COP'),
    drawText('F1', 9.5, 488, 574, '~$18.250/mes'),

    drawText('F2', 9.5, 54, 554, 'Emprendedor - 1.600 docs/ano (Recomendado)', '0.85 0.22 0.12'),
    drawText('F1', 9.5, 235, 554, '~133 docs/mes - 365 dias'),
    drawText('F2', 9.5, 390, 554, '$259.000 COP'),
    drawText('F1', 9.5, 488, 554, '~$21.580/mes'),

    drawText('F2', 9.5, 54, 534, 'Comercio - 5.000 docs/ano (Mas elegido)', '0.85 0.22 0.12'),
    drawText('F1', 9.5, 235, 534, '~416 docs/mes - 365 dias'),
    drawText('F2', 9.5, 390, 534, '$339.000 COP'),
    drawText('F1', 9.5, 488, 534, '~$28.250/mes'),

    drawText('F2', 9.5, 54, 514, 'Cadena - 15.000 docs/ano'),
    drawText('F1', 9.5, 235, 514, '~1.250 docs/mes - 365 dias'),
    drawText('F2', 9.5, 390, 514, '$519.000 COP'),
    drawText('F1', 9.5, 488, 514, '~$43.250/mes'),

    drawText('F2', 9.5, 54, 494, 'Mayorista - 20.000 docs/ano'),
    drawText('F1', 9.5, 235, 494, '~1.666 docs/mes - 365 dias'),
    drawText('F2', 9.5, 390, 494, '$589.000 COP'),
    drawText('F1', 9.5, 488, 494, '~$49.080/mes'),

    drawText('F1', 9, 54, 472, 'Alto volumen: 35.000 ($949.000) | 50.000 ($1.290.000) | 80.000 ($1.950.000) | 120.000 ($2.490.000)/ano.', '0.35 0.35 0.35'),

    drawText('F2', 12, 42, 434, 'B. NOMINA ELECTRONICA DIAN (CUNE - BOLSA INDEPENDIENTE)', '0.85 0.22 0.12'),
    drawRect(42, 404, 528, 22, '0.12 0.12 0.12', true),
    drawText('F2', 9.5, 54, 411, 'PAQUETE ANUAL CUNE', '1 1 1'),
    drawText('F2', 9.5, 235, 411, 'EMPLEADOS / MES', '1 1 1'),
    drawText('F2', 9.5, 390, 411, 'PRECIO ANUAL', '1 1 1'),
    drawText('F2', 9.5, 488, 411, 'EQUIV. MES', '1 1 1'),

    drawText('F2', 9.5, 54, 386, '24 CUNE / ano'),
    drawText('F1', 9.5, 235, 386, 'Hasta 2 empleados/mes'),
    drawText('F2', 9.5, 390, 386, '$79.000 COP'),
    drawText('F1', 9.5, 488, 386, '~$6.580/mes'),

    drawText('F2', 9.5, 54, 366, '60 CUNE / ano'),
    drawText('F1', 9.5, 235, 366, 'Hasta 5 empleados/mes'),
    drawText('F2', 9.5, 390, 366, '$99.000 COP'),
    drawText('F1', 9.5, 488, 366, '~$8.250/mes'),

    drawText('F2', 9.5, 54, 346, '120 CUNE / ano (Recomendado)', '0.85 0.22 0.12'),
    drawText('F1', 9.5, 235, 346, 'Hasta 10 empleados/mes'),
    drawText('F2', 9.5, 390, 346, '$129.000 COP'),
    drawText('F1', 9.5, 488, 346, '~$10.750/mes'),

    drawText('F2', 9.5, 54, 326, '300 CUNE / ano'),
    drawText('F1', 9.5, 235, 326, 'Hasta 25 empleados/mes'),
    drawText('F2', 9.5, 390, 326, '$229.000 COP'),
    drawText('F1', 9.5, 488, 326, '~$19.080/mes'),

    drawText('F1', 9, 54, 304, 'Empresas grandes: 480 CUNE ($319.000) | 780 CUNE ($439.000) | 1.200 CUNE ($589.000)/ano.', '0.35 0.35 0.35'),

    drawText('F2', 12, 42, 266, 'C. ADD-ONS OPERATIVOS OPCIONALES', '0.85 0.22 0.12'),
    drawText('F1', 9.5, 54, 246, '- Conector Siigo / Alegra: $49.000/mes (incluido a $0 en Plan Escala).'),
    drawText('F1', 9.5, 54, 230, '- Sede adicional: +$99.000/mes sin clausulas ni trimestres previos.'),
    drawText('F1', 9.5, 54, 214, '- Recarga IA: +1.000 turnos IA y +200 audios transcritos por $29.900 pago unico.'),

    drawRect(42, 118, 528, 70, '0.97 0.96 0.93', true),
    drawText('F2', 10.5, 56, 168, 'PROTECCION DE TUS FOLIOS Y CONTACTO DIRECTO'),
    drawText('F1', 9.5, 56, 150, 'Si pausas o cambias tu plan mensual de software, conservas tus folios DIAN/CUNE durante sus 365 dias.'),
    drawText('F1', 9.5, 56, 134, 'WhatsApp Ventas: +57 333 2792837  |  Correo: contacto@diazlab.online  |  Web: https://frant.app'),

    drawText('F1', 8.5, 42, 42, 'Frant ERP / Diaz Lab Colombia  -  Pagina 2 de 2  -  Vigencia Catalogo v3.3', '0.45 0.45 0.45'),
  ];

  const stream1 = buildPageStream(p1);
  const stream2 = buildPageStream(p2);

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 7 0 R >> endobj',
    '4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 8 0 R >> endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> endobj',
    '6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >> endobj',
    `7 0 obj << /Length ${Buffer.byteLength(stream1, 'utf8')} >> stream\n${stream1}endstream endobj`,
    `8 0 obj << /Length ${Buffer.byteLength(stream2, 'utf8')} >> stream\n${stream2}endstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj + '\n';
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}
