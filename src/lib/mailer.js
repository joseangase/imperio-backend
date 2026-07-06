// Transporte de email ABSTRACTO. El backend solo conoce esta interfaz:
//   mailer.enviar({ para, asunto, texto }) → Promise
//
// La implementación por defecto NO envía nada de verdad: loguea el contenido por consola
// (suficiente en desarrollo: el enlace de recuperación se copia del log). createApp(db,{mailer})
// acepta otra implementación inyectada — así los tests capturan el email y así se enchufará el
// proveedor real.
//
// TODO [EMAIL REAL — decisión y credenciales del DUEÑO]: cuando haya proveedor (p. ej. Resend,
// Postmark, SES o el SMTP del hosting), crear aquí `mailerReal` usando sus credenciales desde
// variables de entorno (ver .env.example — NUNCA en el código) y elegir implementación según
// config. No configurar ningún servicio real sin las claves del dueño.
export const mailerConsola = {
  async enviar({ para, asunto, texto }) {
    console.log(`📧 [email NO enviado — transporte de desarrollo]\n  Para: ${para}\n  Asunto: ${asunto}\n  ${texto.replace(/\n/g, '\n  ')}`);
  },
};
