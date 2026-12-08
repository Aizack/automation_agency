package online.diazlab.franterp;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * BankNotificationListenerService (Opcional — Desactivado por defecto)
 * -------------------------------------------------------------------
 * Escucha UNICAMENTE notificaciones de apps bancarias oficiales en Colombia
 * o alertas SMS de bancos oficiales (ej. AV Villas, Bancolombia, Nequi, Daviplata)
 * para conciliación automática $0 comisión en Frant ERP.
 *
 * Reglas estrictas de privacidad y seguridad:
 * 1. NUNCA lee ni almacena contraseñas, códigos OTP ni chats personales.
 * 2. Filtra estrictamente por paquete oficial o remitente bancario reconocido
 *    + palabras clave de abono/pago recibido.
 * 3. Inactivo hasta que el dueño conceda permiso explícito en Ajustes de Android
 *    y active la conciliación en Frant ERP.
 */
public class BankNotificationListenerService extends NotificationListenerService {

    private static final String TAG = "FrantBankListener";

    private static final Set<String> BANK_PACKAGES = new HashSet<>(Arrays.asList(
        "co.bold.android",
        "com.nequi.MobileApp",
        "com.bancolombia.personas",
        "com.bancolombia.appnegocios",
        "com.davivienda.daviplataapp",
        "com.avvillas.avvillas",
        "co.com.grupoaval.avvillas",
        "com.nu.production"
    ));

    private static final Set<String> SMS_PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.messaging",
        "com.samsung.android.messaging",
        "com.android.mms"
    ));

    private static final Pattern AMOUNT_PATTERN = Pattern.compile("\\$?\\s*([0-9]{1,3}(?:[.,][0-9]{3})+(?:[.,][0-9]{2})?)");

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        String pkg = sbn.getPackageName();
        if (pkg == null) return;

        boolean isOfficialBankApp = BANK_PACKAGES.contains(pkg);
        boolean isSmsApp = SMS_PACKAGES.contains(pkg);
        if (!isOfficialBankApp && !isSmsApp) return;

        Notification notification = sbn.getNotification();
        if (notification == null || notification.extras == null) return;

        Bundle extras = notification.extras;
        String title = String.valueOf(extras.getCharSequence(Notification.EXTRA_TITLE, "")).trim();
        String text = String.valueOf(extras.getCharSequence(Notification.EXTRA_TEXT, "")).trim();
        String lowerTitle = title.toLowerCase(Locale.ROOT);
        String lowerText = text.toLowerCase(Locale.ROOT);

        // Bloquear siempre códigos OTP / verificación por seguridad
        if (lowerText.contains("clave") || lowerText.contains("código") || lowerText.contains("codigo") || lowerText.contains("otp")) {
            return;
        }

        // Si proviene de SMS, exigir remitente bancario oficial (nunca números celulares personales)
        if (isSmsApp) {
            boolean isBankSender =
                lowerTitle.contains("bold") ||
                lowerTitle.contains("av villas") ||
                lowerTitle.contains("avvillas") ||
                lowerTitle.contains("bancolombia") ||
                lowerTitle.contains("nequi") ||
                lowerTitle.contains("daviplata") ||
                lowerTitle.matches("^8[0-9]{4,5}$"); // Códigos cortos oficiales bancarios Colombia
            if (!isBankSender) return;
        }

        boolean isIncomingPayment =
            lowerText.contains("recibiste") ||
            lowerText.contains("te enviaron") ||
            lowerText.contains("abono") ||
            lowerText.contains("pago recibido") ||
            lowerText.contains("transferencia recibida") ||
            lowerText.contains("cashin") ||
            lowerText.contains("llave") ||
            lowerText.contains("bre-b");

        if (!isIncomingPayment) return;

        Matcher m = AMOUNT_PATTERN.matcher(text);
        if (!m.find()) return;

        String rawAmount = m.group(1);
        Log.i(TAG, "Pago bancario detectado [" + pkg + "] monto=" + rawAmount);
        // Fase siguiente (tras confirmar con el dueño de la óptica):
        // Enviar POST HTTPS firmado a /api/clients/:clientId/bank-alerts/ingest
    }
}
