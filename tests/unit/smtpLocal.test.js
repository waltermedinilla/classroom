// El SMTP local (Postfix del VPS) va sin STARTTLS; cualquier otro, como siempre.
// Ver services/canales/smtp.js y D4 de specs/olvide-contrasena.spec.md.
const test = require('node:test');
const assert = require('node:assert');
const { opcionesDelTransporte } = require('../../services/canales/smtp');

test('SMTP local: sin STARTTLS (el certificado del Postfix es propio y se rechazaría)', () => {
  for (const host of ['127.0.0.1', 'localhost', ' 127.0.0.1 ', '::1']) {
    assert.strictEqual(opcionesDelTransporte({ SMTP_HOST: host, SMTP_PORT: '25' }).ignoreTLS, true, host);
  }
  assert.strictEqual(opcionesDelTransporte({ SMTP_HOST: '127.0.0.1', SMTP_PORT: '25' }).port, 25);
});

test('SMTP de afuera (Brevo, Gmail): STARTTLS como siempre, y con usuario', () => {
  const o = opcionesDelTransporte({ SMTP_HOST: 'smtp-relay.brevo.com', SMTP_USER: 'u', SMTP_PASS: 'p' });
  assert.strictEqual(o.ignoreTLS, undefined);
  assert.strictEqual(o.port, 587);
  assert.deepStrictEqual(o.auth, { user: 'u', pass: 'p' });
  assert.strictEqual(opcionesDelTransporte({ SMTP_HOST: '127.0.0.1.evil.com' }).ignoreTLS, undefined);
});
