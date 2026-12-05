// Armador IA: cifrado de las claves de API (AES-256-GCM). La llave sale de ARMADOR_CLAVE (o, si no
// está, de JWT_SECRET) y nunca se guarda en la base: si alguien copia la base, las claves no le sirven.
const crypto = require('crypto');

const llave = () => crypto.scryptSync(process.env.ARMADOR_CLAVE || process.env.JWT_SECRET || 'armador-sin-secreto', 'armador-ia-v1', 32);

function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', llave(), iv);
  const ct = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

function descifrar(b64) {
  if (!b64) return '';
  try {
    const b = Buffer.from(b64, 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', llave(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch (e) { return ''; }   // otra llave (se cambió el secreto): hay que volver a cargar la clave
}

module.exports = { cifrar, descifrar };
