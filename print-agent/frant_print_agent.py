"""
Frant Print Agent - Micro-Servicio Local de Impresión Térmica
Autor: Frant Cloud / DiazLab
Versión: 1.0.0

Servicio residente en la bandeja del sistema (System Tray) para Windows.
Se auto-instala en el arranque de Windows (HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run).
Permite al ERP Web (https://app.diazlab.online) comunicarse de forma directa,
silenciosa y precisa con impresoras térmicas (TSPL / ESC-POS) en Windows
mediante la API nativa winspool.drv en modo RAW.
"""

import sys
import os

# Protección para aplicaciones de ventana en Windows (PyInstaller --noconsole / --windowed)
# En este modo, sys.stdout y sys.stderr son None por defecto en Windows.
# Si BaseHTTPRequestHandler u otra librería escribe en ellos, lanza un AttributeError
# que corta abruptamente la conexión con el navegador sin enviar respuesta.
class DummyStream:
    def write(self, *args, **kwargs): pass
    def flush(self, *args, **kwargs): pass

if sys.stdout is None:
    sys.stdout = DummyStream()
if sys.stderr is None:
    sys.stderr = DummyStream()

import json
import logging
import ctypes
from ctypes import wintypes
import winreg
import shutil
import threading
import webbrowser
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn
from PIL import Image
import pystray
from pystray import MenuItem as item

PORT = 19890
VERSION = "1.0.0"

# Configurar logging seguro hacia archivo sin depender de streams de consola
log_dir = os.path.join(os.environ.get("LOCALAPPDATA", os.path.expanduser("~\\AppData\\Local")), "FrantPrintAgent")
os.makedirs(log_dir, exist_ok=True)
log_file = os.path.join(log_dir, "agent.log")

handlers = [logging.FileHandler(log_file, encoding='utf-8')]
try:
    if hasattr(sys, '__stdout__') and sys.__stdout__ is not None:
        handlers.append(logging.StreamHandler(sys.__stdout__))
except Exception:
    pass

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=handlers
)
logger = logging.getLogger("FrantPrintAgent")

# ----------------- CONTROL DE INSTANCIA ÚNICA -----------------
mutex_handle = None
def is_already_running() -> bool:
    global mutex_handle
    kernel32 = ctypes.windll.kernel32
    mutex_handle = kernel32.CreateMutexW(None, False, "FrantPrintAgent_SingleInstance_Mutex")
    last_error = kernel32.GetLastError()
    ERROR_ALREADY_EXISTS = 183
    return last_error == ERROR_ALREADY_EXISTS

# ----------------- AUTO-ARRANQUE CON WINDOWS Y ACCESO DIRECTO -----------------
def setup_windows_startup():
    """Registra la aplicación en el arranque y crea acceso directo en el Menú Inicio"""
    try:
        current_exe = os.path.abspath(sys.executable if getattr(sys, 'frozen', False) else __file__)
        if not getattr(sys, 'frozen', False):
            logger.info("Modo desarrollo detectado; omitiendo registro de Windows.")
            return

        local_app_data = os.environ.get("LOCALAPPDATA", os.path.expanduser("~\\AppData\\Local"))
        install_dir = os.path.join(local_app_data, "FrantPrintAgent")
        os.makedirs(install_dir, exist_ok=True)
        target_exe = os.path.join(install_dir, "FrantPrintAgent.exe")

        # Si se ejecuta desde Descargas, copiarse a AppData\Local\FrantPrintAgent
        if os.path.normcase(current_exe) != os.path.normcase(target_exe):
            try:
                shutil.copy2(current_exe, target_exe)
                current_exe = target_exe
                logger.info(f"Binario respaldado en: {target_exe}")
            except Exception as e:
                logger.warning(f"No se pudo copiar a AppData: {e}")

        # 1. Escribir en el Registro de Windows (Arranque con el sistema)
        key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE) as reg_key:
            winreg.SetValueEx(reg_key, "FrantPrintAgent", 0, winreg.REG_SZ, f'"{current_exe}"')

        # 2. Crear Acceso Directo en el Menú de Inicio de Windows
        try:
            programs_dir = os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs")
            if os.path.exists(programs_dir):
                shortcut_path = os.path.join(programs_dir, "Frant Print Agent.lnk")
                ps_script = f'$WshShell = New-Object -ComObject WScript.Shell; $Shortcut = $WshShell.CreateShortcut("{shortcut_path}"); $Shortcut.TargetPath = "{current_exe}"; $Shortcut.WorkingDirectory = "{install_dir}"; $Shortcut.Description = "Agente de Impresion Termica Frant"; $Shortcut.Save()'
                import subprocess
                subprocess.run(["powershell", "-NoProfile", "-Command", ps_script], capture_output=True, timeout=5)
                logger.info(f"[OK] Acceso directo creado en Menú Inicio: {shortcut_path}")
        except Exception as e:
            logger.warning(f"No se pudo crear acceso en Menú Inicio: {e}")

        # 3. Registrar Protocolo frantprint:// en el Registro de Windows
        try:
            proto_path = r"Software\Classes\frantprint"
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, proto_path) as k:
                winreg.SetValueEx(k, "", 0, winreg.REG_SZ, "URL:Frant Print Protocol")
                winreg.SetValueEx(k, "URL Protocol", 0, winreg.REG_SZ, "")
            with winreg.CreateKey(winreg.HKEY_CURRENT_USER, proto_path + r"\shell\open\command") as k:
                winreg.SetValueEx(k, "", 0, winreg.REG_SZ, f'"{current_exe}" "%1"')
            logger.info("[OK] Protocolo frantprint:// registrado con éxito.")
        except Exception as e:
            logger.warning(f"No se pudo registrar protocolo: {e}")

        logger.info(f"[OK] Auto-arranque registrado en Windows: {current_exe}")
    except Exception as e:
        logger.error(f"[X] Error configurando auto-arranque en Windows: {e}")

# ----------------- WIN32 PRINTING PRIMITIVES -----------------
winspool = ctypes.WinDLL("winspool.drv")

class PRINTER_INFO_2(ctypes.Structure):
    _fields_ = [
        ("pServerName", wintypes.LPWSTR),
        ("pPrinterName", wintypes.LPWSTR),
        ("pShareName", wintypes.LPWSTR),
        ("pPortName", wintypes.LPWSTR),
        ("pDriverName", wintypes.LPWSTR),
        ("pComment", wintypes.LPWSTR),
        ("pLocation", wintypes.LPWSTR),
        ("pDevMode", ctypes.c_void_p),
        ("pSepFile", wintypes.LPWSTR),
        ("pPrintProcessor", wintypes.LPWSTR),
        ("pDatatype", wintypes.LPWSTR),
        ("pParameters", wintypes.LPWSTR),
        ("pSecurityDescriptor", ctypes.c_void_p),
        ("Attributes", wintypes.DWORD),
        ("Priority", wintypes.DWORD),
        ("DefaultPriority", wintypes.DWORD),
        ("StartTime", wintypes.DWORD),
        ("UntilTime", wintypes.DWORD),
        ("Status", wintypes.DWORD),
        ("cJobs", wintypes.DWORD),
        ("AveragePPM", wintypes.DWORD)
    ]

class DOC_INFO_1(ctypes.Structure):
    _fields_ = [
        ("pDocName", wintypes.LPWSTR),
        ("pOutputFile", wintypes.LPWSTR),
        ("pDatatype", wintypes.LPWSTR)
    ]

def get_installed_printers():
    """Enumera las impresoras instaladas en Windows"""
    PRINTER_ENUM_LOCAL = 2
    PRINTER_ENUM_CONNECTIONS = 4
    flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS

    needed = wintypes.DWORD(0)
    returned = wintypes.DWORD(0)

    winspool.EnumPrintersW(flags, None, 2, None, 0, ctypes.byref(needed), ctypes.byref(returned))
    if needed.value == 0:
        return []

    buffer = (ctypes.c_byte * needed.value)()
    ok = winspool.EnumPrintersW(flags, None, 2, buffer, needed.value, ctypes.byref(needed), ctypes.byref(returned))
    if not ok:
        return []

    printers = ctypes.cast(buffer, ctypes.POINTER(PRINTER_INFO_2))
    result = []
    for i in range(returned.value):
        p = printers[i]
        result.append({
            "name": p.pPrinterName or "",
            "driver": p.pDriverName or "",
            "port": p.pPortName or "",
            "status": int(p.Status)
        })
    return result

def resolve_target_printer(requested_name: str = None) -> str:
    """
    Resuelve inteligentemente la impresora instalada en Windows en este equipo:
    1. Si el nombre coincide exactamente con alguna impresora instalada.
    2. Si coincide el driver (ej: driver '4BARCODE 3B-365B' aunque el usuario la nombró 'Print Etiquetas y recibos').
    3. Si contiene palabras clave de impresoras térmicas (etiqueta, barcode, 3b-365, 4barcode, tsc, zebra, xprinter, gprinter).
    4. Fallback a la primera impresora física no virtual de Windows.
    """
    printers = get_installed_printers()
    if not printers:
        return ""

    if requested_name:
        req = requested_name.strip().lower()
        # 1. Coincidencia exacta de nombre
        for p in printers:
            if p["name"].strip().lower() == req:
                return p["name"]

        # 2. Coincidencia por driver
        for p in printers:
            drv = p["driver"].strip().lower()
            if req in drv or drv in req:
                logger.info(f"Impresora resuelta por coincidencia de driver '{p['driver']}': '{p['name']}'")
                return p["name"]

    # 3. Auto-detección de impresora térmica en Windows
    for p in printers:
        combined = (p["name"] + " " + p["driver"]).lower()
        if any(k in combined for k in ["etiqueta", "barcode", "3b-365", "4barcode", "tsc", "zebra", "xprinter", "gprinter"]):
            logger.info(f"Impresora térmica auto-detectada en Windows: '{p['name']}' (driver: {p['driver']})")
            return p["name"]

    # 4. Fallback a la primera física
    physical = [p for p in printers if not any(v in p["name"].lower() for v in ["pdf", "onenote", "fax", "xps"])]
    if physical:
        return physical[0]["name"]

    return printers[0]["name"]

def send_raw_bytes_to_printer(printer_name: str, raw_data: bytes, doc_name: str = "Frant Print Job"):
    """Envía bytes crudos (RAW) directamente al spooler de la impresora en Windows"""
    hPrinter = wintypes.HANDLE()
    if not winspool.OpenPrinterW(printer_name, ctypes.byref(hPrinter), None):
        raise RuntimeError(f"No se pudo abrir la impresora '{printer_name}'. ¿Está conectada y encendida?")

    try:
        doc_info = DOC_INFO_1(
            pDocName=doc_name,
            pOutputFile=None,
            pDatatype="RAW"
        )

        job_id = winspool.StartDocPrinterW(hPrinter, 1, ctypes.byref(doc_info))
        if job_id <= 0:
            err = ctypes.GetLastError()
            raise RuntimeError(f"Error al iniciar trabajo de impresión. Código de error Win32: {err}")

        try:
            if not winspool.StartPagePrinter(hPrinter):
                raise RuntimeError("No se pudo iniciar la página en la impresora.")

            bytes_written = wintypes.DWORD(0)
            ok = winspool.WritePrinter(
                hPrinter,
                raw_data,
                len(raw_data),
                ctypes.byref(bytes_written)
            )

            if not ok or bytes_written.value != len(raw_data):
                raise RuntimeError("No se pudieron escribir todos los bytes en el búfer de la impresora.")

            winspool.EndPagePrinter(hPrinter)
        finally:
            winspool.EndDocPrinter(hPrinter)
    finally:
        winspool.ClosePrinter(hPrinter)

# ----------------- GENERADOR TSPL / TSPL2 -----------------
def sanitize_text(text: str) -> str:
    """Limpia caracteres problemáticos para el motor de fuentes de la impresora"""
    if not text:
        return ""
    replacements = {
        'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u',
        'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U',
        'ñ': 'n', 'Ñ': 'N', '"': "'", '\\': '/', '\r': '', '\n': ' '
    }
    for orig, rep in replacements.items():
        text = text.replace(orig, rep)
    return text.strip()

def format_cop_currency(amount) -> str:
    try:
        val = int(round(float(amount)))
        return f"$ {val:,}".replace(",", ".")
    except Exception:
        return f"$ {amount}"

def generate_tspl_labels_two_column(items: list, density: int = 8, speed: int = 3) -> bytes:
    """
    Genera comandos TSPL2 de ultra-precisión para el rollo térmico dual de Frant:
    Ancho total liner: 70.5 mm (564 dots a 203 DPI)
    Margen izquierdo (liner expuesto): 3.0 mm (24 dots)
    Ancho útil de etiqueta 1: 31.5 mm (252 dots)
    Gap central entre etiquetas: 2.5 mm (20 dots)
    Ancho útil de etiqueta 2: 31.5 mm (252 dots)
    Margen derecho (liner expuesto): 1.0 mm (8 dots)
    Alto de etiqueta: 15.0 mm (120 dots a 203 DPI)
    Salto vertical entre filas (GAP sensor): 2.5 mm (20 dots)
    """
    labels = []
    for it in items:
        qty = max(1, int(it.get("quantity", 1)))
        for _ in range(qty):
            labels.append({
                "name": sanitize_text(it.get("name", "")),
                "sku": sanitize_text(it.get("sku", "")),
                "price": format_cop_currency(it.get("price", 0))
            })

    commands = [
        "SIZE 70.5 mm, 15 mm",
        "GAP 2.5 mm, 0 mm",
        f"DENSITY {density}",
        f"SPEED {speed}",
        "DIRECTION 0",
        "REFERENCE 0,0",
        "OFFSET 0 mm"
    ]

    total_labels = len(labels)
    for i in range(0, total_labels, 2):
        left_label = labels[i]
        right_label = labels[i + 1] if (i + 1 < total_labels) else None

        commands.append("CLS")

        # COLUMNA IZQUIERDA:
        # Margen izq liner = 3.0 mm (24 dots) + padding 12 dots = 36 dots
        # Margen superior: 18 dots (~2.25 mm) para centrado vertical óptimo
        name_l = left_label["name"][:20]
        commands.append(f'TEXT 36,18,"1",0,1,1,"{name_l}"')
        commands.append(f'BARCODE 36,36,"128",44,0,0,2,2,"{left_label["sku"]}"')
        commands.append(f'TEXT 36,88,"1",0,1,1,"{left_label["sku"]}  {left_label["price"]}"')

        # COLUMNA DERECHA:
        # Margen izq (24) + Sticker 1 (252) + Gap (20) = 296 dots + padding 12 dots = 308 dots
        if right_label:
            name_r = right_label["name"][:20]
            commands.append(f'TEXT 308,18,"1",0,1,1,"{name_r}"')
            commands.append(f'BARCODE 308,36,"128",44,0,0,2,2,"{right_label["sku"]}"')
            commands.append(f'TEXT 308,88,"1",0,1,1,"{right_label["sku"]}  {right_label["price"]}"')

        commands.append("PRINT 1,1")

    full_script = "\r\n".join(commands) + "\r\n"
    return full_script.encode("ascii", errors="replace")

def generate_escpos_invoice(invoice: dict, store: dict, copies: int = 1) -> bytes:
    """Genera bytes ESC/POS estándar para recibo térmico de 80mm con corte de papel"""
    data = bytearray()
    
    # Comandos ESC/POS estándar
    ESC = b'\x1b'
    GS = b'\x1d'
    INIT = ESC + b'@'
    ALIGN_LEFT = ESC + b'a\x00'
    ALIGN_CENTER = ESC + b'a\x01'
    ALIGN_RIGHT = ESC + b'a\x02'
    BOLD_ON = ESC + b'E\x01'
    BOLD_OFF = ESC + b'E\x00'
    DOUBLE_HEIGHT = ESC + b'!\x10'
    NORMAL_SIZE = ESC + b'!\x00'
    CUT_PAPER = GS + b'V\x41\x03' # Cortar papel tras alimentar 3 líneas

    store_name = store.get("name") or "Díaz Lab"
    store_nit = store.get("nit") or ""
    store_address = store.get("address") or ""
    store_phone = store.get("phoneNumber") or store.get("phone_number") or ""
    store_footer = store.get("invoiceFooter") or store.get("invoice_footer") or "Garantía legal según normatividad vigente."

    total_amount = float(invoice.get("total_amount") or 0)
    inv_num = str(invoice.get("invoice_number") or "")
    customer = invoice.get("customer_name") or "Consumidor Final"
    doc_num = invoice.get("customer_document_number") or invoice.get("customer_document") or ""

    for _ in range(copies):
        data.extend(INIT)
        data.extend(ALIGN_CENTER)
        data.extend(BOLD_ON + DOUBLE_HEIGHT)
        data.extend(store_name.encode('latin1', 'replace') + b'\n')
        data.extend(NORMAL_SIZE + BOLD_OFF)

        if store_nit:
            data.extend(f"NIT: {store_nit}\n".encode('latin1', 'replace'))
        if store_address:
            data.extend(f"{store_address}\n".encode('latin1', 'replace'))
        if store_phone:
            data.extend(f"Tel: {store_phone}\n".encode('latin1', 'replace'))

        data.extend(b"------------------------------------------------\n")
        data.extend(ALIGN_LEFT)
        data.extend(f"FACTURA: #{inv_num}\n".encode('latin1', 'replace'))
        data.extend(f"CLIENTE: {customer}\n".encode('latin1', 'replace'))
        if doc_num:
            data.extend(f"DOC:     {doc_num}\n".encode('latin1', 'replace'))
        
        data.extend(b"------------------------------------------------\n")
        data.extend(b"CANT  DETALLE                               TOTAL\n")
        data.extend(b"------------------------------------------------\n")

        for it in invoice.get("items", []):
            qty = int(it.get("quantity") or 1)
            name = it.get("product_name") or it.get("inventory_name") or "Item"
            price = float(it.get("price") or 0)
            total_it = price * qty
            line_desc = f"{qty:<4}  {name[:28]:<28}  ${total_it:>9,.0f}\n"
            data.extend(line_desc.encode('latin1', 'replace'))

        data.extend(b"------------------------------------------------\n")
        data.extend(ALIGN_RIGHT)
        data.extend(BOLD_ON)
        data.extend(f"TOTAL: ${total_amount:>12,.0f}\n".encode('latin1', 'replace'))
        data.extend(BOLD_OFF)

        data.extend(ALIGN_CENTER)
        data.extend(b"\n")
        data.extend(f"{store_footer}\n".encode('latin1', 'replace'))
        data.extend(b"Gracias por su preferencia!\n\n\n\n")
        data.extend(CUT_PAPER)

    return bytes(data)

# ----------------- SERVIDOR HTTP CON CORS Y PNA -----------------
class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True

class PrintRequestHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # Redirigir logs al archivo de log en vez de escribir en sys.stderr (que es None en --noconsole)
        try:
            logger.info("%s - - [%s] %s" % (
                self.address_string(),
                self.log_date_time_string(),
                format % args
            ))
        except Exception:
            pass

    def _get_validated_origin(self) -> str:
        origin = self.headers.get("Origin", "")
        if not origin:
            return "https://frant.app"
        # Permitir cualquier dominio de Frant o DiazLab o entornos locales
        if "frant.app" in origin or "diazlab.online" in origin or "localhost" in origin or "127.0.0.1" in origin:
            return origin
        return "https://frant.app"

    def _send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", self._get_validated_origin())
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With, Access-Control-Request-Private-Network")
        # Header esencial para Chrome / Edge Private Network Access (PNA):
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "86400")

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.end_headers()

    def _respond_json(self, status_code: int, data: dict):
        self.send_response(status_code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ["/", "/health", "/status"]:
            printers = get_installed_printers()
            self._respond_json(200, {
                "success": True,
                "service": "FrantPrintAgent",
                "version": VERSION,
                "printers_count": len(printers),
                "printers": printers
            })
        elif path == "/printers":
            printers = get_installed_printers()
            self._respond_json(200, {
                "success": True,
                "printers": printers
            })
        else:
            self._respond_json(404, {"success": False, "error": "Ruta no encontrada."})

    def do_POST(self):
        path = self.path.split("?")[0]
        content_length = int(self.headers.get("Content-Length", 0))

        if content_length > 2 * 1024 * 1024:
            self._respond_json(413, {"success": False, "error": "Carga útil excesiva (máx. 2MB)."})
            return

        body_bytes = self.rfile.read(content_length)

        try:
            body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
        except Exception as e:
            self._respond_json(400, {"success": False, "error": f"JSON inválido: {str(e)}"})
            return

        printer_name = resolve_target_printer(body.get("printer"))

        if not printer_name:
            self._respond_json(400, {"success": False, "error": "No hay impresoras térmicas disponibles en Windows."})
            return

        if path == "/print/labels":
            items = body.get("items", [])
            if not items or not isinstance(items, list):
                self._respond_json(400, {"success": False, "error": "La lista de items para imprimir está vacía."})
                return

            try:
                density = int(body.get("density", 8))
                speed = int(body.get("speed", 3))
                tspl_bytes = generate_tspl_labels_two_column(items, density=density, speed=speed)
                send_raw_bytes_to_printer(printer_name, tspl_bytes, "Frant Barcode Batch")
                logger.info(f"Lote de {len(items)} items impreso exitosamente en '{printer_name}'")
                self._respond_json(200, {
                    "success": True,
                    "printer": printer_name,
                    "labels_count": len(items),
                    "message": f"Impresión completada en {printer_name}"
                })
            except Exception as e:
                logger.error(f"Error imprimiendo lote de etiquetas: {e}")
                self._respond_json(500, {"success": False, "error": str(e)})

        elif path == "/test-label":
            test_item = [{
                "name": "TEST CALIBRACION",
                "sku": "10000429",
                "price": 90000,
                "quantity": 2
            }]
            try:
                tspl_bytes = generate_tspl_labels_two_column(test_item, density=8, speed=3)
                send_raw_bytes_to_printer(printer_name, tspl_bytes, "Frant Test Label")
                logger.info(f"Etiqueta de prueba enviada a '{printer_name}'")
                self._respond_json(200, {
                    "success": True,
                    "printer": printer_name,
                    "message": f"Etiqueta de prueba enviada a {printer_name}"
                })
            except Exception as e:
                logger.error(f"Error en /test-label: {e}")
                self._respond_json(500, {"success": False, "error": str(e)})

        else:
            self._respond_json(404, {"success": False, "error": "Endpoint POST no encontrado."})

# ----------------- TRAY ICON (BANDEJA DEL SISTEMA) -----------------
def get_tray_icon_image():
    base_path = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
    icon_path = os.path.join(base_path, "app_icon.ico")
    if os.path.exists(icon_path):
        try:
            return Image.open(icon_path)
        except Exception:
            pass

    # Fallback: Icono dinámico púrpura con letra F
    img = Image.new('RGBA', (64, 64), color=(147, 51, 234, 255))
    return img

def run_system_tray(httpd: HTTPServer):
    icon_image = get_tray_icon_image()

    def on_open_erp(icon, item_):
        webbrowser.open("https://frant.app")

    def on_test_print(icon, item_):
        target = resolve_target_printer()
        if target:
            test_item = [{"name": "TEST BANDEJA", "sku": "10000429", "price": 90000, "quantity": 2}]
            try:
                tspl = generate_tspl_labels_two_column(test_item)
                send_raw_bytes_to_printer(target, tspl, "Test Tray")
            except Exception as e:
                logger.error(f"Error desde tray test: {e}")

    def on_quit(icon, item_):
        icon.stop()
        try:
            httpd.shutdown()
        except Exception:
            pass
        sys.exit(0)

    menu = (
        item(f"Frant Print Agent v{VERSION} (Activo)", None, enabled=False),
        item("Puerto: 19890 (Local)", None, enabled=False),
        item("🏷️ Imprimir Etiqueta de Prueba", on_test_print),
        item("🌐 Abrir ERP (diazlab.online)", on_open_erp),
        item("❌ Salir", on_quit)
    )

    icon = pystray.Icon("FrantPrintAgent", icon_image, "Frant Print Agent (Activo)", menu)
    icon.run()

def handle_protocol_invocation(url: str):
    """Maneja la invocación directa desde cualquier navegador via frantprint:// sin depender de HTTP ni de VPNs"""
    import urllib.parse
    import base64
    logger.info(f"Invocación por protocolo: {url}")

    try:
        parsed = urllib.parse.urlparse(url)
        action = parsed.netloc or parsed.path.lstrip("/")
        query = urllib.parse.parse_qs(parsed.query)

        requested_printer = query.get("printer", [None])[0]
        target_printer = resolve_target_printer(requested_printer)

        if not target_printer:
            logger.error("No se detectó impresora para el protocolo.")
            return

        if "test" in action or "test" in url:
            test_item = [{"name": "TEST CALIBRACION", "sku": "10000429", "price": 90000, "quantity": 2}]
            tspl = generate_tspl_labels_two_column(test_item, density=8, speed=3)
            send_raw_bytes_to_printer(target_printer, tspl, "Frant Protocol Test")
            logger.info(f"[OK] Prueba enviada a '{target_printer}' via protocolo.")
            return

        if "print" in action or "print" in url:
            raw_b64 = query.get("data", [""])[0]
            if raw_b64:
                raw_b64 += "=" * ((4 - len(raw_b64) % 4) % 4)
                data_json = base64.b64decode(raw_b64).decode("utf-8")
                payload = json.loads(data_json)
                
                # Caso Factura POS Térmica
                if payload.get("type") == "invoice" or payload.get("format") == "pos_80":
                    inv = payload.get("invoice") or {}
                    store = payload.get("store") or {}
                    copies = int(payload.get("copies") or 1)
                    escpos = generate_escpos_invoice(inv, store, copies=copies)
                    send_raw_bytes_to_printer(target_printer, escpos, "Frant Invoice Receipt")
                    logger.info(f"[OK] Factura #{inv.get('invoice_number')} impresa via protocolo en '{target_printer}'.")
                    return

                # Caso Etiquetas de Código de Barras (TSPL)
                items = payload.get("items", [])
                density = int(payload.get("density", 8))
                speed = int(payload.get("speed", 3))
                if items:
                    tspl = generate_tspl_labels_two_column(items, density=density, speed=speed)
                    send_raw_bytes_to_printer(target_printer, tspl, "Frant Protocol Batch")
                    logger.info(f"[OK] Lote de {len(items)} items impreso via protocolo en '{target_printer}'.")
    except Exception as e:
        logger.error(f"[X] Error procesando orden por protocolo: {e}")

def main():
    # 1. Si se invoca como protocolo frantprint:// desde el navegador
    if len(sys.argv) > 1 and sys.argv[1].startswith("frantprint:"):
        handle_protocol_invocation(sys.argv[1])
        sys.exit(0)

    if is_already_running():
        logger.warning("Ya existe una instancia de Frant Print Agent ejecutándose en este equipo.")
        sys.exit(0)

    # Configurar auto-arranque en el registro de Windows
    setup_windows_startup()

    server_address = ("127.0.0.1", PORT)
    try:
        httpd = ThreadedHTTPServer(server_address, PrintRequestHandler)
        logger.info(f"Servidor activo en http://127.0.0.1:{PORT}")

        # Ejecutar servidor HTTP en hilo de fondo
        server_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        server_thread.start()

        # Iniciar icono en la bandeja del sistema (System Tray) en el hilo principal
        run_system_tray(httpd)
    except Exception as e:
        logger.error(f"Error fatal: {e}")

if __name__ == "__main__":
    main()
