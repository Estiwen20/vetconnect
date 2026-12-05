// =====================================================================
// VetConnect - Envío de correos
// Archivo: backend/correo.js
//
// Qué hace este archivo:
// Sabe mandar correos reales usando un servidor SMTP (por ejemplo el de
// Gmail). Por ahora solo envía el correo de recuperación de contraseña
// (HU-10), pero más adelante se pueden agregar aquí otros correos
// (por ejemplo, recordatorios de vacunas de HU-7).
//
// Usa estas variables del archivo .env:
//   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS
//   CORREO_REMITENTE (opcional: el nombre que ve quien recibe el correo)
// =====================================================================

require('dotenv').config();
const nodemailer = require('nodemailer');

// ¿Están completos los datos del correo en el .env?
const smtpConfigurado = Boolean(
  process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
);

// El "transporte" es la conexión con el servidor de correo. Se crea una
// sola vez y se reutiliza en todos los envíos.
let transporte = null;
function obtenerTransporte() {
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 465,
      // true para el puerto 465 (Gmail). false para el 587.
      secure: String(process.env.SMTP_SECURE ?? 'true') === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporte;
}

// ---------------------------------------------------------------------
// CORREO DE RECUPERACIÓN DE CONTRASEÑA
//   destino -> correo de la persona
//   enlace  -> dirección que abre la pantalla "Nueva contraseña"
//   minutos -> cuánto dura el enlace (solo para avisarlo en el texto)
// ---------------------------------------------------------------------
async function enviarCorreoRecuperacion(destino, enlace, minutos) {
  // Si todavía no configuraste el correo en el .env:
  //  - en tu computador (desarrollo) muestra el enlace en la terminal
  //    para que puedas seguir probando;
  //  - en producción falla, para que no pase desapercibido.
  if (!smtpConfigurado) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('El correo (SMTP) no está configurado en el .env');
    }
    console.warn('--------------------------------------------------------');
    console.warn('[correo] SMTP no configurado: NO se envió ningún correo.');
    console.warn('[correo] Enlace de recuperación (solo para pruebas):');
    console.warn('[correo] ' + enlace);
    console.warn('--------------------------------------------------------');
    return;
  }

  const remitente =
    process.env.CORREO_REMITENTE || `VetConnect <${process.env.SMTP_USER}>`;

  const texto =
    'Recibimos una solicitud para restablecer tu contraseña de VetConnect.\n\n' +
    `Abre este enlace para crear una nueva (vale ${minutos} minutos y solo se puede usar una vez):\n` +
    `${enlace}\n\n` +
    'Si tú no lo pediste, ignora este mensaje: tu contraseña no cambiará.';

  // El correo en HTML usa tablas y estilos "en línea" porque así se ve
  // bien en todos los programas de correo, en computador y en celular.
  const html = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#f3faf6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3faf6;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px 24px;font-family:Arial,Helvetica,sans-serif;color:#1f2d3a;">
        <tr><td align="center" style="font-size:24px;font-weight:700;color:#0d8a47;padding-bottom:16px;">VetConnect</td></tr>
        <tr><td style="font-size:20px;font-weight:700;color:#0f2a3f;padding-bottom:12px;">Restablece tu contraseña</td></tr>
        <tr><td style="font-size:15px;line-height:1.5;padding-bottom:24px;">
          Recibimos una solicitud para cambiar la contraseña de tu cuenta.
          Toca el botón para crear una nueva. El enlace vale <strong>${minutos} minutos</strong> y solo se puede usar una vez.
        </td></tr>
        <tr><td align="center" style="padding-bottom:24px;">
          <a href="${enlace}" style="display:inline-block;background:#13a959;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 28px;border-radius:12px;">Crear nueva contraseña</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.5;color:#5f6b76;padding-bottom:8px;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.4;color:#5f6b76;word-break:break-all;padding-bottom:20px;">${enlace}</td></tr>
        <tr><td style="font-size:13px;line-height:1.5;color:#5f6b76;border-top:1px solid #dbe7df;padding-top:16px;">
          Si tú no lo pediste, ignora este mensaje: tu contraseña no cambiará.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  await obtenerTransporte().sendMail({
    from: remitente,
    to: destino,
    subject: 'Restablece tu contraseña de VetConnect',
    text: texto,
    html,
  });
}

// ---------------------------------------------------------------------
// CORREO DE INVITACIÓN PARA VETERINARIOS
//   destino -> correo de la persona invitada
//   enlace  -> dirección de la pantalla de registro (lleva el token)
//   horas   -> cuánto dura la invitación (solo para avisarlo en el texto)
//   nombre  -> nombre del veterinario (para saludarlo)
// ---------------------------------------------------------------------
function escaparHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function enviarCorreoInvitacion(destino, enlace, horas, nombre) {
  // Igual que en la recuperación: sin SMTP, en desarrollo se muestra el
  // enlace en la terminal; en producción falla.
  if (!smtpConfigurado) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('El correo (SMTP) no está configurado en el .env');
    }
    console.warn('--------------------------------------------------------');
    console.warn('[correo] SMTP no configurado: NO se envió ningún correo.');
    console.warn('[correo] Enlace de invitación (solo para pruebas):');
    console.warn('[correo] ' + enlace);
    console.warn('--------------------------------------------------------');
    return;
  }

  const remitente =
    process.env.CORREO_REMITENTE || `VetConnect <${process.env.SMTP_USER}>`;
  const saludo = nombre ? `Hola ${nombre},` : 'Hola,';

  const texto =
    `${saludo}\n\n` +
    'Te invitaron a unirte al equipo de VetConnect.\n\n' +
    `Abre este enlace para crear tu contraseña (vale ${horas} horas y solo se puede usar una vez):\n` +
    `${enlace}\n\n` +
    'Si no esperabas esta invitación, ignora este mensaje.';

  const html = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background:#f3faf6;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3faf6;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px 24px;font-family:Arial,Helvetica,sans-serif;color:#1f2d3a;">
        <tr><td align="center" style="font-size:24px;font-weight:700;color:#0d8a47;padding-bottom:16px;">VetConnect</td></tr>
        <tr><td style="font-size:20px;font-weight:700;color:#0f2a3f;padding-bottom:12px;">Te invitaron a VetConnect</td></tr>
        <tr><td style="font-size:15px;line-height:1.5;padding-bottom:24px;">
          ${escaparHtml(saludo)} fuiste invitado(a) a unirte al equipo.
          Toca el botón para crear tu contraseña. La invitación vale <strong>${horas} horas</strong> y solo se puede usar una vez.
        </td></tr>
        <tr><td align="center" style="padding-bottom:24px;">
          <a href="${enlace}" style="display:inline-block;background:#13a959;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 28px;border-radius:12px;">Crear mi cuenta</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.5;color:#5f6b76;padding-bottom:8px;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.4;color:#5f6b76;word-break:break-all;padding-bottom:20px;">${enlace}</td></tr>
        <tr><td style="font-size:13px;line-height:1.5;color:#5f6b76;border-top:1px solid #dbe7df;padding-top:16px;">
          Si no esperabas esta invitación, ignora este mensaje.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  await obtenerTransporte().sendMail({
    from: remitente,
    to: destino,
    subject: 'Te invitaron a VetConnect',
    text: texto,
    html,
  });
}

module.exports = { enviarCorreoRecuperacion, enviarCorreoInvitacion };
