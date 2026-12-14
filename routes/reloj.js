// Reloj de control de personal (specs/control-personal-zkteco.spec.md): por dónde ENTRAN las fichadas.
//
//   /iclock/*          Vía A: el reloj ZKTeco manda solo (protocolo "Push/ADMS"). Sin sesión: el reloj se
//                      identifica con su número de serie, que tiene que estar registrado.
//   /reloj/fichadas    Vía B: el programa de la escuela (pyzk) manda con la clave del reloj.
//
// Reglas de seguridad (ver la spec): la plataforma NUNCA le manda órdenes al reloj (getrequest
// siempre contesta OK), solo se guardan fichadas (ATTLOG) y todo lo demás se descarta sin leer,
// y con el módulo apagado todo contesta 404.

const express = require('express');
const Reloj        = require('../models/Reloj');
const RelojIntento = require('../models/RelojIntento');
const School       = require('../models/School');
const { opcionActiva } = require('../config/modulos');
const { logDeRuta } = require('../middleware/route-log');
const R  = require('../services/reloj');
const RI = require('../services/relojIngesta');

const texto = express.text({ type: () => true, limit: '1mb' });
const ipDe = (req) => String(req.ip || '').replace(/^::ffff:/, '').slice(0, 45);

// El reloj registrado y activo, con su escuela con la opción prendida; si no, anota el intento.
async function relojDe(req, res) {
  const serie = R.serieLimpia(req.query.SN || req.query.sn);
  if (!serie) { res.status(400).type('text').send('Falta SN'); return null; }
  const reloj = await Reloj.findOne({ serie, activo: true }).lean();
  if (!reloj) {
    await RelojIntento.updateOne({ serie }, { $set: { ip: ipDe(req), ultimo: new Date() }, $inc: { veces: 1 } }, { upsert: true }).catch(() => {});
    res.status(404).type('text').send('Desconocido');
    return null;
  }
  const school = await School.findById(reloj.school).select('modules').lean();
  if (!opcionActiva(school, 'presentismo', 'reloj')) { res.status(404).type('text').send('Desconocido'); return null; }
  return reloj;
}

// ── Vía A ────────────────────────────────────────────────────────────────────────────────────
const adms = express.Router();

// GET /iclock/cdata?SN=…&options=all — el saludo: se le contesta qué mandar (solo fichadas).
adms.get('/cdata', async (req, res) => {
  try {
    const reloj = await relojDe(req, res);
    if (!reloj) return;
    await RI.contacto(reloj, ipDe(req));
    res.type('text').send(R.respuestaSaludo(reloj.serie));
  } catch (err) { logDeRuta(err, res); res.status(500).type('text').send('Error'); }
});

// POST /iclock/cdata?SN=…&table=ATTLOG — las fichadas. Otras tablas (usuarios, huellas, fotos,
// registro de operaciones) se contestan OK y se descartan SIN GUARDAR nada.
adms.post('/cdata', texto, async (req, res) => {
  try {
    const reloj = await relojDe(req, res);
    if (!reloj) return;
    await RI.contacto(reloj, ipDe(req));
    if (String(req.query.table || '').toUpperCase() !== 'ATTLOG') return res.type('text').send('OK');
    const cuerpo = typeof req.body === 'string' ? req.body : '';
    const fichadas = R.leerAttlog(cuerpo);
    await RI.ingresar(reloj, fichadas, 'adms');
    const renglones = cuerpo.split(/\r?\n/).filter(l => l.trim()).length;
    // Se confirma TODO lo recibido (también lo repetido y lo rechazado por fecha): si la cuenta no
    // coincide con lo que mandó, el reloj cree que falló y reenvía la misma tanda para siempre.
    res.type('text').send(`OK: ${renglones}`);
  } catch (err) { logDeRuta(err, res); res.status(500).type('text').send('Error'); }
});

// GET /iclock/getrequest?SN=… — el pulso. SIEMPRE "OK": nunca se le pide nada al reloj.
adms.get('/getrequest', async (req, res) => {
  try {
    const reloj = await relojDe(req, res);
    if (!reloj) return;
    await RI.contacto(reloj, ipDe(req));
    res.type('text').send('OK');
  } catch (err) { logDeRuta(err, res); res.status(500).type('text').send('Error'); }
});

// POST /iclock/devicecmd — respuesta a una orden. Como nunca se mandan órdenes, solo se contesta OK.
adms.post('/devicecmd', texto, (req, res) => res.type('text').send('OK'));

// ── Vía B ────────────────────────────────────────────────────────────────────────────────────
const programa = express.Router();

// POST /reloj/fichadas  Authorization: Bearer <clave>  { serie, fichadas: [{ pin, fechaHora, estado, verificacion }] }
programa.post('/fichadas', express.json({ limit: '1mb' }), async (req, res) => {
  try {
    const b = req.body || {};
    const serie = R.serieLimpia(b.serie);
    const clave = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const reloj = serie ? await Reloj.findOne({ serie, activo: true, via: 'programa' }).lean() : null;
    if (!reloj || !R.claveValida(clave, reloj.claveHash)) return res.status(401).json({ error: 'Reloj o clave inválidos' });
    const school = await School.findById(reloj.school).select('modules').lean();
    if (!opcionActiva(school, 'presentismo', 'reloj')) return res.status(404).json({ error: 'No disponible' });
    const lista = (Array.isArray(b.fichadas) ? b.fichadas : []).slice(0, 5000).map(f => ({
      pin: R.pinLimpio(f && f.pin), fechaHora: String((f && f.fechaHora) || '').slice(0, 19),
      estado: Number(f && f.estado) || 0, verificacion: Number(f && f.verificacion) || 0,
    })).filter(f => f.pin && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(f.fechaHora));
    await RI.contacto(reloj, ipDe(req));
    const r = await RI.ingresar(reloj, lista, 'programa');
    res.json({ ok: true, ...r });
  } catch (err) { logDeRuta(err, res); res.status(500).json({ error: 'No se pudo guardar' }); }
});

module.exports = { adms, programa };
