"""
Frant Print Agent - Micro-Servicio Local Seguro de Impresión Térmica
Autor: Frant Cloud / DiazLab
Versión: 1.1.0

Arquitectura Zero-Secret:
- El agente NO contiene llaves privadas ni peppers.
- Únicamente embebe la llave pública Ed25519 del servidor Frant (VPS).
- Toda orden de impresión (HTTP local o frantprint://) debe venir firmada
  por el backend del VPS con expiración (<=60s) y nonce único anti-replay.
- Validación estricta de Origin por coincidencia exacta.
- Auto-actualización por TLS HTTPS verificando firma Ed25519 + SHA-256.
"""

import sys
import os


class DummyStream:
    def write(self, *args, **kwargs):
        pass

    def flush(self, *args, **kwargs):
        pass


if sys.stdout is None:
    sys.stdout = DummyStream()
if sys.stderr is None:
    sys.stderr = DummyStream()

import base64
import ctypes
from ctypes import wintypes
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import logging
import shutil
from socketserver import ThreadingMixIn
import ssl
import subprocess
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
import winreg

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from PIL import Image, ImageDraw
import pystray
from pystray import MenuItem as item

PORT = 19890
VERSION = "1.1.0"
MANIFEST_URL = "https://frant.app/api/print-agent/version"

# Llave pública Ed25519 exclusiva para VERIFICAR órdenes firmadas por el VPS.
# NO sirve para generar ni falsificar órdenes (la llave privada solo existe en el VPS).
FRANT_SERVER_ED25519_PUBLIC_KEY_B64 = "jgTUs3w89k7Se7pOETpk23agpiTAhl5p5cuiZOi5Z00="

ALLOWED_ORIGINS = {
    "https://frant.app",
    "https://www.frant.app",
    "https://diazlab.online",
    "https://www.diazlab.online",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}

IS_COMPILED = bool(
    getattr(sys, "frozen", False)
    or "__compiled__" in globals()
    or os.environ.get("NUITKA_ONEFILE_BINARY")
)


def get_real_exe_path() -> str:
    if os.environ.get("NUITKA_ONEFILE_BINARY"):
        return os.path.abspath(os.environ["NUITKA_ONEFILE_BINARY"])
    if IS_COMPILED:
        return os.path.abspath(sys.argv[0])
    return os.path.abspath(__file__)


# ----------------- LOGGING -----------------
log_dir = os.path.join(
    os.environ.get("LOCALAPPDATA", os.path.expanduser("~\\AppData\\Local")),
    "FrantPrintAgent",
)
os.makedirs(log_dir, exist_ok=True)
log_file = os.path.join(log_dir, "agent.log")
nonce_file = os.path.join(log_dir, "nonces.json")
_nonce_lock = threading.Lock()

handlers = [logging.FileHandler(log_file, encoding="utf-8")]
try:
    if hasattr(sys, "__stdout__") and sys.__stdout__ is not None:
        handlers.append(logging.StreamHandler(sys.__stdout__))
except Exception:
    pass

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=handlers,
)
logger = logging.getLogger("FrantPrintAgent")


# ----------------- CRIPTOGRAFÍA ED25519 Y ANTI-REPLAY -----------------
def _b64url_decode(data: str) -> bytes:
    padded = data + "=" * ((4 - len(data) % 4) % 4)
    return base64.urlsafe_b64decode(padded.encode("ascii"))


_PUB_KEY_CACHE = None


def _get_public_key() -> Ed25519PublicKey:
    global _PUB_KEY_CACHE
    if _PUB_KEY_CACHE is None:
        raw = base64.b64decode(FRANT_SERVER_ED25519_PUBLIC_KEY_B64)
        _PUB_KEY_CACHE = Ed25519PublicKey.from_public_bytes(raw)
    return _PUB_KEY_CACHE


def verify_ed25519_raw(message_bytes: bytes, sig_b64url: str) -> bool:
    try:
        sig_bytes = _b64url_decode(sig_b64url)
        _get_public_key().verify(sig_bytes, message_bytes)
        return True
    except (InvalidSignature, Exception):
        return False


def _consume_nonce(jti: str, exp: int) -> None:
    if not jti or len(jti) < 8:
        raise RuntimeError("Token sin nonce válido.")
    now = int(time.time())
    with _nonce_lock:
        for attempt in range(4):
            try:
                seen = {}
                if os.path.exists(nonce_file):
                    try:
                        with open(nonce_file, "r", encoding="utf-8") as f:
                            loaded = json.load(f)
                            if isinstance(loaded, dict):
                                seen = loaded
                    except Exception:
                        seen = {}

                # Purgar nonces expirados
                cleaned = {
                    k: int(v)
                    for k, v in seen.items()
                    if isinstance(v, (int, float)) and int(v) >= now - 15
                }
                if jti in cleaned:
                    raise RuntimeError("Orden de impresión ya utilizada (replay bloqueado).")

                cleaned[jti] = int(exp)
                # Mantener tamaño acotado
                if len(cleaned) > 500:
                    sorted_items = sorted(cleaned.items(), key=lambda kv: kv[1], reverse=True)[:400]
                    cleaned = dict(sorted_items)

                tmp_path = f"{nonce_file}.{os.getpid()}.tmp"
                with open(tmp_path, "w", encoding="utf-8") as f:
                    json.dump(cleaned, f)
                os.replace(tmp_path, nonce_file)
                return
            except RuntimeError:
                raise
            except Exception as e:
                if attempt == 3:
                    logger.warning(f"No se pudo persistir nonce: {e}")
                time.sleep(0.05)


def verify_signed_print_token(token: str) -> dict:
    if not token or not isinstance(token, str) or "." not in token:
        raise RuntimeError("Firma criptográfica requerida desde el servidor Frant.")

    parts = token.strip().split(".")
    if len(parts) != 2:
        raise RuntimeError("Formato de token de impresión inválido.")

    payload_b64, sig_b64 = parts
    if not verify_ed25519_raw(payload_b64.encode("utf-8"), sig_b64):
        raise RuntimeError("Firma Ed25519 inválida. Orden no autorizada por el VPS Frant.")

    try:
        envelope = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as e:
        raise RuntimeError(f"Payload firmado corrupto: {e}")

    if not isinstance(envelope, dict) or int(envelope.get("v", 0)) != 1:
        raise RuntimeError("Versión de sobre de impresión no soportada.")
    if envelope.get("iss") != "frant-erp-vps":
        raise RuntimeError("Emisor de impresión no autorizado.")

    now = int(time.time())
    iat = int(envelope.get("iat", 0))
    exp = int(envelope.get("exp", 0))
    if exp <= 0 or now > exp:
        raise RuntimeError("La orden de impresión expiró (TTL 60s). Vuelve a presionar Imprimir.")
    if iat > now + 30:
        raise RuntimeError("Timestamp de orden inválido.")

    _consume_nonce(str(envelope.get("jti", "")), exp)
    return envelope


# ----------------- CONTROL DE INSTANCIA ÚNICA -----------------
mutex_handle = None


def is_already_running() -> bool:
    global mutex_handle
    kernel32 = ctypes.windll.kernel32
    mutex_handle = kernel32.CreateMutexW(None, False, "FrantPrintAgent_SingleInstance_Mutex")
    last_error = kernel32.GetLastError()
    ERROR_ALREADY_EXISTS = 183
    return last_error == ERROR_ALREADY_EXISTS


def terminate_other_agent_instances():
    """Al ejecutar un instalador nuevo desde Descargas, cierra instancias previas en segundo plano."""
    try:
        own_pids = {os.getpid(), os.getppid()}
        out = subprocess.check_output(
            ["tasklist", "/FI", "IMAGENAME eq FrantPrintAgent.exe", "/FO", "CSV", "/NH"],
            text=True,
            creationflags=0x08000000,
        )
        for line in out.splitlines():
            cols = [c.strip().strip('"') for c in line.split(",")]
            if len(cols) >= 2 and cols[0].lower() == "frantprintagent.exe":
                try:
                    pid = int(cols[1])
                    if pid not in own_pids:
                        subprocess.run(
                            ["taskkill", "/PID", str(pid), "/F"],
                            capture_output=True,
                            creationflags=0x08000000,
                        )
                except Exception:
                    pass
        time.sleep(0.6)
    except Exception as e:
        logger.warning(f"No se pudieron cerrar instancias previas: {e}")


# ----------------- AUTO-ARRANQUE CON WINDOWS Y ACCESO DIRECTO -----------------
def setup_windows_startup():
    """Registra la aplicación en el arranque y crea acceso directo en el Menú Inicio"""
    try:
        if not IS_COMPILED:
            logger.info("Modo desarrollo detectado; omitiendo registro de Windows.")
            return

        current_exe = get_real_exe_path()
        target_exe = os.path.join(log_dir, "FrantPrintAgent.exe")

        if os.path.normcase(current_exe) != os.path.normcase(target_exe):
            try:
                shutil.copy2(current_exe, target_exe)
                current_exe = target_exe
                logger.info(f"Binario actualizado en: {target_exe}")
            except Exception as e:
                logger.warning(f"No se pudo copiar a AppData: {e}")

        key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE) as reg_key:
            winreg.SetValueEx(reg_key, "FrantPrintAgent", 0, winreg.REG_SZ, f'"{current_exe}"')

        try:
            programs_dir = os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs")
            if os.path.exists(programs_dir):
                shortcut_path = os.path.join(programs_dir, "Frant Print Agent.lnk")
                ps_script = (
                    f'$WshShell = New-Object -ComObject WScript.Shell; '
                    f'$Shortcut = $WshShell.CreateShortcut("{shortcut_path}"); '
                    f'$Shortcut.TargetPath = "{current_exe}"; '
                    f'$Shortcut.WorkingDirectory = "{log_dir}"; '
                    f'$Shortcut.Description = "Agente de Impresion Termica Frant"; '
                    f'$Shortcut.Save()'
                )
                subprocess.run(
                    ["powershell", "-NoProfile", "-Command", ps_script],
                    capture_output=True,
                    timeout=5,
                    creationflags=0x08000000,
                )
        except Exception as e:
            logger.warning(f"No se pudo crear acceso en Menú Inicio: {e}")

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
        ("AveragePPM", wintypes.DWORD),
    ]


class DOC_INFO_1(ctypes.Structure):
    _fields_ = [
        ("pDocName", wintypes.LPWSTR),
        ("pOutputFile", wintypes.LPWSTR),
        ("pDatatype", wintypes.LPWSTR),
    ]


def get_installed_printers():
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
            "status": int(p.Status),
        })
    return result


def resolve_target_printer(requested_name: str = None) -> str:
    printers = get_installed_printers()
    if not printers:
        return ""

    if requested_name:
        req = requested_name.strip().lower()
        for p in printers:
            if p["name"].strip().lower() == req:
                return p["name"]

        for p in printers:
            drv = p["driver"].strip().lower()
            if req in drv or drv in req:
                logger.info(f"Impresora resuelta por coincidencia de driver '{p['driver']}': '{p['name']}'")
                return p["name"]

    for p in printers:
        combined = (p["name"] + " " + p["driver"]).lower()
        if any(k in combined for k in ["etiqueta", "barcode", "3b-365", "4barcode", "tsc", "zebra", "xprinter", "gprinter"]):
            logger.info(f"Impresora térmica auto-detectada en Windows: '{p['name']}' (driver: {p['driver']})")
            return p["name"]

    physical = [p for p in printers if not any(v in p["name"].lower() for v in ["pdf", "onenote", "fax", "xps"])]
    if physical:
        return physical[0]["name"]

    return printers[0]["name"]


def send_raw_bytes_to_printer(printer_name: str, raw_data: bytes, doc_name: str = "Frant Print Job"):
    hPrinter = wintypes.HANDLE()
    if not winspool.OpenPrinterW(printer_name, ctypes.byref(hPrinter), None):
        raise RuntimeError(f"No se pudo abrir la impresora '{printer_name}'. ¿Está conectada y encendida?")

    try:
        doc_info = DOC_INFO_1(pDocName=doc_name, pOutputFile=None, pDatatype="RAW")
        job_id = winspool.StartDocPrinterW(hPrinter, 1, ctypes.byref(doc_info))
        if job_id <= 0:
            err = ctypes.GetLastError()
            raise RuntimeError(f"Error al iniciar trabajo de impresión. Código Win32: {err}")

        try:
            if not winspool.StartPagePrinter(hPrinter):
                raise RuntimeError("No se pudo iniciar la página en la impresora.")

            bytes_written = wintypes.DWORD(0)
            ok = winspool.WritePrinter(hPrinter, raw_data, len(raw_data), ctypes.byref(bytes_written))
            if not ok or bytes_written.value != len(raw_data):
                raise RuntimeError("No se pudieron escribir todos los bytes en el búfer de la impresora.")

            winspool.EndPagePrinter(hPrinter)
        finally:
            winspool.EndDocPrinter(hPrinter)
    finally:
        winspool.ClosePrinter(hPrinter)


# ----------------- GENERADOR TSPL / ESC-POS -----------------
def sanitize_text(text: str) -> str:
    if not text:
        return ""
    replacements = {
        "á": "a", "é": "e", "í": "i", "ó": "o", "ú": "u",
        "Á": "A", "É": "E", "Í": "I", "Ó": "O", "Ú": "U",
        "ñ": "n", "Ñ": "N", '"': "'", "\\": "/", "\r": "", "\n": " ",
    }
    for orig, rep in replacements.items():
        text = text.replace(orig, rep)
    return "".join(ch for ch in text if 32 <= ord(ch) <= 126).strip()


def format_cop_currency(amount) -> str:
    try:
        val = int(round(float(amount)))
        return f"$ {val:,}".replace(",", ".")
    except Exception:
        return f"$ {amount}"


def generate_tspl_labels_two_column(
    items: list,
    density: int = 8,
    speed: int = 3,
    layout: dict = None,
) -> bytes:
    """
    Genera comandos TSPL2 controlados desde el VPS (203 DPI = 8 dots/mm).
    Default universal calibrado (+1 mm en margen superior = +8 dots => Y: 26, 44, 96).
    """
    layout = layout or {}
    page_width_mm = float(layout.get("pageWidthMm", 70.5))
    sticker_height_mm = float(layout.get("stickerHeightMm", 15.0))
    gap_vertical_mm = float(layout.get("gapVerticalMm", 2.5))
    padding_left_mm = float(layout.get("paddingLeftMm", 3.0))
    sticker_width_mm = float(layout.get("stickerWidthMm", 31.5))
    sticker_gap_mm = float(layout.get("stickerGapMm", 2.5))
    extra_top_mm = float(layout.get("paddingTopExtraMm", 1.0))

    density = max(1, min(15, int(layout.get("density", density))))
    speed = max(1, min(6, int(layout.get("speed", speed))))

    extra_top_dots = max(-12, min(24, int(round(extra_top_mm * 8.0))))
    col1_x = int(round(padding_left_mm * 8.0)) + 12
    col2_x = int(round((padding_left_mm + sticker_width_mm + sticker_gap_mm) * 8.0)) + 12

    y_title = 18 + extra_top_dots
    y_barcode = 36 + extra_top_dots
    y_bottom = 88 + extra_top_dots

    labels = []
    for it in items:
        qty = max(1, min(500, int(it.get("quantity", 1))))
        for _ in range(qty):
            labels.append({
                "name": sanitize_text(str(it.get("name", ""))),
                "sku": sanitize_text(str(it.get("sku", ""))),
                "price": format_cop_currency(it.get("price", 0)),
            })

    commands = [
        f"SIZE {page_width_mm:g} mm, {sticker_height_mm:g} mm",
        f"GAP {gap_vertical_mm:g} mm, 0 mm",
        f"DENSITY {density}",
        f"SPEED {speed}",
        "DIRECTION 0",
        "REFERENCE 0,0",
        "OFFSET 0 mm",
    ]

    total_labels = len(labels)
    for i in range(0, total_labels, 2):
        left_label = labels[i]
        right_label = labels[i + 1] if (i + 1 < total_labels) else None

        commands.append("CLS")

        name_l = left_label["name"][:20]
        commands.append(f'TEXT {col1_x},{y_title},"1",0,1,1,"{name_l}"')
        commands.append(f'BARCODE {col1_x},{y_barcode},"128",44,0,0,2,2,"{left_label["sku"]}"')
        commands.append(f'TEXT {col1_x},{y_bottom},"1",0,1,1,"{left_label["sku"]}  {left_label["price"]}"')

        if right_label:
            name_r = right_label["name"][:20]
            commands.append(f'TEXT {col2_x},{y_title},"1",0,1,1,"{name_r}"')
            commands.append(f'BARCODE {col2_x},{y_barcode},"128",44,0,0,2,2,"{right_label["sku"]}"')
            commands.append(f'TEXT {col2_x},{y_bottom},"1",0,1,1,"{right_label["sku"]}  {right_label["price"]}"')

        commands.append("PRINT 1,1")

    full_script = "\r\n".join(commands) + "\r\n"
    return full_script.encode("ascii", errors="replace")


def generate_escpos_invoice(invoice: dict, store: dict, copies: int = 1) -> bytes:
    data = bytearray()

    ESC = b"\x1b"
    GS = b"\x1d"
    INIT = ESC + b"@"
    ALIGN_LEFT = ESC + b"a\x00"
    ALIGN_CENTER = ESC + b"a\x01"
    ALIGN_RIGHT = ESC + b"a\x02"
    BOLD_ON = ESC + b"E\x01"
    BOLD_OFF = ESC + b"E\x00"
    DOUBLE_HEIGHT = ESC + b"!\x10"
    NORMAL_SIZE = ESC + b"!\x00"
    CUT_PAPER = GS + b"V\x41\x03"

    store_name = str(store.get("name") or "Frant ERP")
    store_nit = str(store.get("nit") or "")
    store_address = str(store.get("address") or "")
    store_phone = str(store.get("phoneNumber") or store.get("phone_number") or "")
    store_footer = str(store.get("invoiceFooter") or store.get("invoice_footer") or "Garantia legal vigente.")

    total_amount = float(invoice.get("total_amount") or 0)
    inv_num = str(invoice.get("invoice_number") or "")
    customer = str(invoice.get("customer_name") or "Consumidor Final")
    doc_num = str(invoice.get("customer_document_number") or invoice.get("customer_document") or "")

    for _ in range(max(1, min(20, copies))):
        data.extend(INIT)
        data.extend(ALIGN_CENTER)
        data.extend(BOLD_ON + DOUBLE_HEIGHT)
        data.extend(store_name.encode("latin1", "replace") + b"\n")
        data.extend(NORMAL_SIZE + BOLD_OFF)

        if store_nit:
            data.extend(f"NIT: {store_nit}\n".encode("latin1", "replace"))
        if store_address:
            data.extend(f"{store_address}\n".encode("latin1", "replace"))
        if store_phone:
            data.extend(f"Tel: {store_phone}\n".encode("latin1", "replace"))

        data.extend(b"------------------------------------------------\n")
        data.extend(ALIGN_LEFT)
        data.extend(f"FACTURA: #{inv_num}\n".encode("latin1", "replace"))
        data.extend(f"CLIENTE: {customer}\n".encode("latin1", "replace"))
        if doc_num:
            data.extend(f"DOC:     {doc_num}\n".encode("latin1", "replace"))

        data.extend(b"------------------------------------------------\n")
        data.extend(b"CANT  DETALLE                               TOTAL\n")
        data.extend(b"------------------------------------------------\n")

        for it in invoice.get("items", []):
            qty = int(it.get("quantity") or 1)
            name = str(it.get("product_name") or it.get("inventory_name") or "Item")
            price = float(it.get("price") or 0)
            total_it = price * qty
            line_desc = f"{qty:<4}  {name[:28]:<28}  ${total_it:>9,.0f}\n"
            data.extend(line_desc.encode("latin1", "replace"))

        data.extend(b"------------------------------------------------\n")
        data.extend(ALIGN_RIGHT)
        data.extend(BOLD_ON)
        data.extend(f"TOTAL: ${total_amount:>12,.0f}\n".encode("latin1", "replace"))
        data.extend(BOLD_OFF)

        data.extend(ALIGN_CENTER)
        data.extend(b"\n")
        data.extend(f"{store_footer}\n".encode("latin1", "replace"))
        data.extend(b"Gracias por su preferencia!\n\n\n\n")
        data.extend(CUT_PAPER)

    return bytes(data)


def execute_verified_envelope(envelope: dict) -> dict:
    action = str(envelope.get("action") or "")
    requested_printer = str(envelope.get("printer") or "") or None
    target_printer = resolve_target_printer(requested_printer)
    if not target_printer:
        raise RuntimeError("No hay impresoras térmicas disponibles en Windows.")

    layout = envelope.get("layout") if isinstance(envelope.get("layout"), dict) else {}

    if action == "test":
        test_item = [{"name": "TEST CALIBRACION", "sku": "10000429", "price": 90000, "quantity": 2}]
        tspl = generate_tspl_labels_two_column(test_item, layout=layout)
        send_raw_bytes_to_printer(target_printer, tspl, "Frant Protocol Test")
        logger.info(f"[OK] Prueba firmada enviada a '{target_printer}'.")
        return {"printer": target_printer, "message": f"Etiqueta de prueba enviada a {target_printer}"}

    if action == "print_labels":
        raw_tspl = envelope.get("rawTspl")
        if raw_tspl and isinstance(raw_tspl, str):
            raw_bytes = raw_tspl.encode("ascii", errors="replace")
            send_raw_bytes_to_printer(target_printer, raw_bytes, "Frant Signed Raw TSPL")
            return {"printer": target_printer, "labels_count": 1, "message": f"Impresión TSPL enviada a {target_printer}"}

        items = envelope.get("items") or []
        if not items:
            raise RuntimeError("La lista de items para imprimir está vacía.")
        tspl = generate_tspl_labels_two_column(items, layout=layout)
        send_raw_bytes_to_printer(target_printer, tspl, "Frant Protocol Batch")
        logger.info(f"[OK] Lote firmado ({len(items)} items) impreso en '{target_printer}'.")
        return {
            "printer": target_printer,
            "labels_count": len(items),
            "message": f"Impresión completada en {target_printer}",
        }

    if action == "print_invoice":
        inv = envelope.get("invoice") or {}
        store = envelope.get("store") or {}
        copies = int(envelope.get("copies") or 1)
        escpos = generate_escpos_invoice(inv, store, copies=copies)
        send_raw_bytes_to_printer(target_printer, escpos, "Frant Invoice Receipt")
        logger.info(f"[OK] Factura firmada #{inv.get('invoice_number')} impresa en '{target_printer}'.")
        return {"printer": target_printer, "message": f"Factura enviada a {target_printer}"}

    raise RuntimeError(f"Acción de impresión desconocida: {action}")


# ----------------- SERVIDOR HTTP ESTRICTO -----------------
class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True


class PrintRequestHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        try:
            logger.info("%s - - [%s] %s" % (self.address_string(), self.log_date_time_string(), format % args))
        except Exception:
            pass

    def _get_allowed_origin(self):
        origin = (self.headers.get("Origin") or "").strip().rstrip("/")
        if origin in ALLOWED_ORIGINS:
            return origin
        return None

    def _reject_foreign_origin(self) -> bool:
        origin = (self.headers.get("Origin") or "").strip().rstrip("/")
        if origin and origin not in ALLOWED_ORIGINS:
            logger.warning(f"[SEGURIDAD] Origin bloqueado: {origin}")
            self.send_response(403)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps({"success": False, "error": "Origin no autorizado."}).encode("utf-8"))
            return True
        return False

    def _send_cors_headers(self):
        allowed = self._get_allowed_origin()
        if allowed:
            self.send_header("Access-Control-Allow-Origin", allowed)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, Authorization, X-Requested-With, Access-Control-Request-Private-Network",
        )
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "86400")

    def do_OPTIONS(self):
        if self._reject_foreign_origin():
            return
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
        if self._reject_foreign_origin():
            return
        path = self.path.split("?")[0]
        if path in ["/", "/health", "/status"]:
            printers = get_installed_printers()
            self._respond_json(
                200,
                {
                    "success": True,
                    "service": "FrantPrintAgent",
                    "version": VERSION,
                    "security": "Ed25519-ZeroSecret",
                    "printers_count": len(printers),
                    "printers": printers,
                },
            )
        elif path == "/printers":
            printers = get_installed_printers()
            self._respond_json(200, {"success": True, "printers": printers})
        else:
            self._respond_json(404, {"success": False, "error": "Ruta no encontrada."})

    def do_POST(self):
        if self._reject_foreign_origin():
            return

        path = self.path.split("?")[0]
        content_length = int(self.headers.get("Content-Length", 0))
        if content_length > 2 * 1024 * 1024:
            self._respond_json(413, {"success": False, "error": "Carga útil excesiva."})
            return

        body_bytes = self.rfile.read(content_length)
        try:
            body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
        except Exception as e:
            self._respond_json(400, {"success": False, "error": f"JSON inválido: {str(e)}"})
            return

        if path not in ["/print/labels", "/print/invoice", "/test-label"]:
            self._respond_json(404, {"success": False, "error": "Endpoint POST no encontrado."})
            return

        token = body.get("token")
        try:
            envelope = verify_signed_print_token(token)
        except Exception as e:
            logger.warning(f"[SEGURIDAD] Petición HTTP rechazada en {path}: {e}")
            self._respond_json(401, {"success": False, "error": str(e)})
            return

        expected_action = (
            "print_labels" if path == "/print/labels" else "print_invoice" if path == "/print/invoice" else "test"
        )
        if envelope.get("action") != expected_action:
            self._respond_json(403, {"success": False, "error": "Acción de token no coincide con la ruta."})
            return

        try:
            result = execute_verified_envelope(envelope)
            self._respond_json(200, {"success": True, **result})
        except Exception as e:
            logger.error(f"Error ejecutando trabajo firmado: {e}")
            self._respond_json(500, {"success": False, "error": str(e)})


# ----------------- AUTO-ACTUALIZADOR TLS + ED25519 + SHA-256 -----------------
def _parse_version(v: str):
    try:
        return tuple(int(x) for x in str(v).strip().lstrip("v").split(".")[:3])
    except Exception:
        return (0, 0, 0)


def check_and_apply_tls_update(httpd: HTTPServer, tray_icon=None):
    """Comprueba actualizaciones firmadas en frant.app sobre TLS estricto sin molestar al usuario."""
    if not IS_COMPILED:
        return

    current_exe = get_real_exe_path()
    target_exe = os.path.join(log_dir, "FrantPrintAgent.exe")
    if os.path.normcase(current_exe) != os.path.normcase(target_exe):
        return

    try:
        ctx = ssl.create_default_context()
        req = urllib.request.Request(
            MANIFEST_URL,
            headers={"User-Agent": f"FrantPrintAgent/{VERSION}"},
        )
        with urllib.request.urlopen(req, context=ctx, timeout=10) as resp:
            manifest = json.loads(resp.read().decode("utf-8"))

        if not manifest.get("success"):
            return

        remote_ver = str(manifest.get("version") or "")
        remote_sha = str(manifest.get("sha256") or "").lower().strip()
        download_url = str(manifest.get("downloadUrl") or "")
        sig_b64 = str(manifest.get("signature") or "")

        if _parse_version(remote_ver) <= _parse_version(VERSION):
            return
        if not download_url.startswith("https://frant.app/"):
            logger.warning(f"[AutoUpdate] URL rechazada por dominio no oficial: {download_url}")
            return

        msg = f"release|{remote_ver}|{remote_sha}|{download_url}".encode("utf-8")
        if not verify_ed25519_raw(msg, sig_b64):
            logger.warning("[AutoUpdate] Firma Ed25519 de manifiesto inválida. Actualización abortada.")
            return

        logger.info(f"[AutoUpdate] Nueva versión verificada {remote_ver} detectada. Descargando por TLS...")
        new_exe_path = os.path.join(log_dir, "FrantPrintAgent.new.exe")
        dl_req = urllib.request.Request(download_url, headers={"User-Agent": f"FrantPrintAgent/{VERSION}"})
        hasher = hashlib.sha256()
        with urllib.request.urlopen(dl_req, context=ctx, timeout=60) as dl_resp, open(new_exe_path, "wb") as out_f:
            while True:
                chunk = dl_resp.read(65536)
                if not chunk:
                    break
                hasher.update(chunk)
                out_f.write(chunk)

        actual_sha = hasher.hexdigest().lower()
        if actual_sha != remote_sha:
            try:
                os.remove(new_exe_path)
            except Exception:
                pass
            logger.error(f"[AutoUpdate] Hash SHA-256 no coincide ({actual_sha} != {remote_sha}). Abortado.")
            return

        logger.info("[AutoUpdate] Binario verificado por SHA-256 + Ed25519. Aplicando reemplazo...")
        cmd = (
            f'ping 127.0.0.1 -n 3 > nul & '
            f'move /Y "{new_exe_path}" "{target_exe}" & '
            f'start "" "{target_exe}"'
        )
        subprocess.Popen(
            ["cmd", "/c", cmd],
            creationflags=0x08000000 | 0x00000008,
        )
        if tray_icon is not None:
            try:
                tray_icon.stop()
            except Exception:
                pass
        try:
            httpd.shutdown()
        except Exception:
            pass
        os._exit(0)
    except Exception as e:
        logger.info(f"[AutoUpdate] Sin cambios o check omitido: {e}")


# ----------------- TRAY ICON (LOGO OFICIAL FRANT) -----------------
def _draw_frant_logo_fallback() -> Image.Image:
    """Dibuja el logo oficial Frant (#141414 + blanco + acento #E95835) si faltase el .ico."""
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([2, 2, 61, 61], radius=14, fill=(20, 20, 20, 255))
    # Barra vertical de la F
    draw.rectangle([16, 14, 26, 50], fill=(248, 246, 240, 255))
    # Brazo superior de la F
    draw.rectangle([16, 14, 48, 24], fill=(248, 246, 240, 255))
    # Brazo medio
    draw.rectangle([16, 29, 34, 38], fill=(248, 246, 240, 255))
    # Bloque naranja oficial #E95835
    draw.rounded_rectangle([37, 29, 48, 39], radius=2, fill=(233, 88, 53, 255))
    return img


def get_tray_icon_image() -> Image.Image:
    candidates = [
        os.path.join(getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__))), "app_icon.ico"),
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "app_icon.ico"),
        os.path.join(os.path.dirname(get_real_exe_path()), "app_icon.ico"),
        os.path.join(log_dir, "app_icon.ico"),
    ]
    for icon_path in candidates:
        if os.path.exists(icon_path):
            try:
                im = Image.open(icon_path).convert("RGBA")
                return im.resize((64, 64), Image.LANCZOS)
            except Exception:
                pass
    return _draw_frant_logo_fallback()


def run_system_tray(httpd: HTTPServer):
    icon_image = get_tray_icon_image()
    try:
        icon_image.save(os.path.join(log_dir, "app_icon.ico"), format="ICO")
    except Exception:
        pass

    def on_open_erp(icon, item_):
        webbrowser.open("https://frant.app")

    def on_test_print(icon, item_):
        try:
            target = resolve_target_printer(None)
            if target:
                test_item = [{"name": "TEST CALIBRACION", "sku": "10000429", "price": 90000, "quantity": 2}]
                tspl = generate_tspl_labels_two_column(test_item)
                send_raw_bytes_to_printer(target, tspl, "Frant Tray Test")
                logger.info(f"[Tray] Prueba local enviada a '{target}'.")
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
        item(f"Frant Print Agent v{VERSION} (Protegido)", None, enabled=False),
        item(f"Puerto: {PORT} • Firma Ed25519", None, enabled=False),
        item("🏷️ Prueba Física Local", on_test_print),
        item("🌐 Abrir Frant ERP", on_open_erp),
        item("❌ Salir", on_quit),
    )

    tray = pystray.Icon("FrantPrintAgent", icon_image, f"Frant Print Agent v{VERSION}", menu)

    def _delayed_update():
        time.sleep(12)
        check_and_apply_tls_update(httpd, tray)

    threading.Thread(target=_delayed_update, daemon=True).start()
    tray.run()


# ----------------- MANEJADOR PROTOCOLO frantprint:// -----------------
def handle_protocol_invocation(url: str):
    """Solo ejecuta órdenes firmadas por el VPS Frant mediante token Ed25519."""
    logger.info("Invocación por protocolo frantprint:// recibida.")
    try:
        parsed = urllib.parse.urlparse(url)
        query = urllib.parse.parse_qs(parsed.query)
        token = query.get("token", [None])[0]
        if not token:
            logger.warning("[SEGURIDAD] Invocación frantprint:// sin token firmado rechazada.")
            return

        envelope = verify_signed_print_token(token)
        execute_verified_envelope(envelope)
    except Exception as e:
        logger.error(f"[SEGURIDAD/ERROR] Orden por protocolo rechazada: {e}")


def main():
    if len(sys.argv) > 1 and sys.argv[1].startswith("frantprint:"):
        handle_protocol_invocation(sys.argv[1])
        sys.exit(0)

    real_exe = get_real_exe_path()
    target_exe = os.path.join(log_dir, "FrantPrintAgent.exe")
    running_from_installer_location = IS_COMPILED and os.path.normcase(real_exe) != os.path.normcase(target_exe)

    if running_from_installer_location:
        terminate_other_agent_instances()

    if is_already_running():
        logger.warning("Ya existe una instancia de Frant Print Agent ejecutándose en este equipo.")
        sys.exit(0)

    setup_windows_startup()

    server_address = ("127.0.0.1", PORT)
    try:
        httpd = ThreadedHTTPServer(server_address, PrintRequestHandler)
        logger.info(f"Servidor seguro v{VERSION} activo en http://127.0.0.1:{PORT}")

        server_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        server_thread.start()

        run_system_tray(httpd)
    except Exception as e:
        logger.error(f"Error fatal: {e}")


if __name__ == "__main__":
    main()
