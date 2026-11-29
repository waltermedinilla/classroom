// Monitor de videollamadas — specs/monitor-videollamadas.spec.md.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const V = require('../../services/videollamadas');

const leer = (f) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const T0 = new Date('2026-11-27T13:00:00Z');
const mas = (s) => new Date(T0.getTime() + s * 1000);
const tx = (docente, seg, extra = {}) => ({ docente, docenteNombre: docente, iniciadaAt: T0, terminadaAt: seg == null ? null : mas(seg), cerradaPor: seg == null ? '' : 'docente', picoEspectadores: 10, ...extra });

const LISTA = [
  tx('OLGUÍN', 5400, { picoEspectadores: 31, equipo: { tipo: 'computadora', navegador: 'Chrome' } }),
  tx('OLGUÍN', 3600, { equipo: { tipo: 'computadora', navegador: 'Chrome' } }),
  tx('SAJN', 8, { cerradaPor: 'error', error: { nombre: 'NotAllowedError' }, equipo: { tipo: 'celular', navegador: 'Chrome' } }),
  tx('SAJN', 10, { cerradaPor: 'error', error: { nombre: 'NotReadableError' }, equipo: { tipo: 'celular', navegador: 'Samsung' } }),
  tx('BRUDEZAN', 2280, { cerradaPor: 'desconexion', equipo: { tipo: 'celular', navegador: 'Chrome' } }),
  tx('PEÑALOZA', 600, { cerradaPor: 'caida' }),
  tx('ROJAS', null),
];

test('MV-01 · cuentas del período: total, tiempo, docentes, problemas, pico, motivos', () => {
  const r = V.resumenPeriodo(LISTA, { ahora: mas(1200) });
  assert.strictEqual(r.total, 7);
  assert.strictEqual(r.docentes, 5);
  assert.strictEqual(r.problemas, 4);
  assert.strictEqual(r.pico, 31);
  assert.strictEqual(r.segundos, 5400 + 3600 + 8 + 10 + 2280 + 600 + 1200);   // la en curso, hasta "ahora"
  assert.deepStrictEqual(r.porMotivo, { docente: 2, 'cierre-sala': 0, desconexion: 1, error: 2, caida: 1, enCurso: 1 });
  assert.deepStrictEqual(r.errores, { NotAllowedError: 1, NotReadableError: 1 });
  assert.deepStrictEqual(r.navegadores, { Chrome: 4, Samsung: 1 });
  assert.strictEqual(r.equipos.sinDato.total, 2);
});

test('MV-02 · ranking por tiempo total, con los problemas de cada docente', () => {
  const r = V.resumenPeriodo(LISTA, { ahora: mas(1200) });
  assert.deepStrictEqual(r.ranking.map(d => d.nombre), ['OLGUÍN', 'BRUDEZAN', 'ROJAS', 'PEÑALOZA', 'SAJN']);
  // Una colgada de 35 h cuenta 4 h: no infla el total.
  const colgada = V.resumenPeriodo([...LISTA, tx('FANTASMA', 129275, { cerradaPor: 'caida' })], { ahora: mas(1200) });
  assert.strictEqual(colgada.segundos, V.resumenPeriodo(LISTA, { ahora: mas(1200) }).segundos + V.TOPE_SEG);
  assert.strictEqual(colgada.ranking.find(d => d.nombre === 'FANTASMA').segundos, V.TOPE_SEG);
  assert.strictEqual(r.ranking[0].veces, 2);
  assert.strictEqual(r.ranking.find(d => d.nombre === 'SAJN').problemas, 2);
});

test('MV-03 · aviso de equipo: solo si un tipo concentra más de la mitad (y hay al menos 3)', () => {
  assert.strictEqual(V.resumenPeriodo(LISTA).aviso, 'El celular concentra 3 de los 4 problemas.');
  assert.strictEqual(V.resumenPeriodo(LISTA.slice(2, 4)).aviso, '');   // solo 2 problemas
  const parejo = [LISTA[2], LISTA[3], tx('X', 5, { cerradaPor: 'error', equipo: { tipo: 'computadora' } }), tx('Y', 5, { cerradaPor: 'error', equipo: { tipo: 'computadora' } })];
  assert.strictEqual(V.resumenPeriodo(parejo).aviso, '');
});

test('MV-04 · TxMuestra se borra sola a los 30 días; no se guardan ceros repetidos (RN-5)', () => {
  const TxMuestra = require('../../models/TxMuestra');
  const idx = TxMuestra.schema.indexes().find(([campos]) => campos.t === 1);
  assert.ok(idx && idx[1].expireAfterSeconds === 30 * 24 * 60 * 60);
  const cero = { alAire: 0, mirando: 0, espera: 0 }, uno = { alAire: 1, mirando: 20, espera: 0 };
  assert.strictEqual(V.hayQueGuardar(cero, cero), false);
  assert.strictEqual(V.hayQueGuardar(cero, null), false);
  assert.strictEqual(V.hayQueGuardar(cero, uno), true);    // el cero que cierra la curva sí
  assert.strictEqual(V.hayQueGuardar(uno, cero), true);
  assert.ok(leer('server.js').includes("require('./models/TxMuestra').create(muestra)"));
});

test('MV-05 · rutas de superadmin; "ahora" junta base y video y contesta sin video', () => {
  const s = leer('routes/superadmin.js');
  for (const r of ["'/videollamadas'", "'/videollamadas/ahora'", "'/videollamadas/hoy'", "'/videollamadas/periodo'"]) assert.ok(s.includes('router.get(' + r), r);
  assert.ok(s.includes('sinMedios: !cupo'));
  const ahora = new Date('2026-11-30T14:00:00Z');
  const sesiones = [
    { _id: 'S1', course: 'C1', transmision: { activa: true, iniciadaAt: new Date(ahora - 600000), camara: true, micro: true } },
    { _id: 'S2', course: 'C2', transmision: { activa: true, iniciadaAt: new Date(ahora - 300000), micro: true } },
    { _id: 'S3', course: 'C3', transmision: { activa: true, iniciadaAt: new Date(ahora - 60000), soloVoz: true, micro: true } },
  ];
  const abiertas = [{ session: 'S1', docenteNombre: 'OLGUÍN', equipo: { tipo: 'computadora', navegador: 'Chrome' }, course: { _id: 'C1', name: 'Física', division: { name: '3° 2°' } } }];
  const video = { salas: { S1: { emisor: true, espectadores: 28 }, S3: { emisor: true, espectadores: 9 } }, enGracia: { S2: ahora.getTime() - 50000 } };
  const cupo = { clases: [{ id: 'S1', capa: '180p' }] };
  const [a, b, c] = V.clasesAhora(sesiones, abiertas, video, cupo, ahora);
  assert.strictEqual(a.docente, 'OLGUÍN'); assert.strictEqual(a.materia, 'Física · 3° 2°'); assert.strictEqual(a.mirando, 28);
  assert.strictEqual(a.capa, '180p'); assert.strictEqual(a.minutos, 10); assert.strictEqual(a.equipo, 'computadora (Chrome)');
  assert.strictEqual(a.enlace, '/courses/C1/sala/clases/S1');
  assert.deepStrictEqual(b.reconectando, { quedanSeg: 70 });
  assert.strictEqual(c.capa, 'voz');
  // Sin video: nadie "sin señal", todos con 0 mirando.
  assert.ok(V.clasesAhora(sesiones, abiertas, null, null, ahora).every(x => !x.sinVideo && x.mirando === 0));
});

test('MV-06 · la solapa está en el menú y el Monitor enlaza a ella', () => {
  assert.ok(leer('views/partials/superadmin-nav.ejs').includes('href="/superadmin/videollamadas"'));
  assert.ok(leer('views/superadmin/monitor.ejs').includes('href="/superadmin/videollamadas"'));
  assert.ok(!/innerHTML/.test(leer('views/superadmin/videollamadas.ejs')), 'RN-4: nada de innerHTML');
});
