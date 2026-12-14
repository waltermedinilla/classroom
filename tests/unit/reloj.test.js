// Reloj de control de personal (specs/control-personal-zkteco.spec.md): las reglas puras.
const { test } = require('node:test');
const assert = require('node:assert');
const R = require('../../services/reloj');
const P = require('../../services/presentismo');

test('RJ-01 · lee las fichadas del protocolo ADMS (tabulaciones o espacios) y descarta lo raro', () => {
  const txt = '00012345\t2026-12-09 07:41:03\t0\t1\t0\t0\n'
    + '203 2026-12-09 07:58:00 0 15\n'
    + 'basura sin fecha\n'
    + '\t2026-12-09 08:00:00\t0\t1\n'
    + 'X\t2026-13-40 99:99\t0\t1\n';
  const f = R.leerAttlog(txt);
  assert.deepStrictEqual(f, [
    { pin: '12345', fechaHora: '2026-12-09 07:41:03', estado: 0, verificacion: 1 },
    { pin: '203', fechaHora: '2026-12-09 07:58:00', estado: 0, verificacion: 15 },
  ]);
  assert.deepStrictEqual(R.leerAttlog(''), []);
});

test('RJ-02 · fechas: ni del futuro ni de antes del año en curso (mínimo 60 días)', () => {
  const ahora = '2026-12-09 08:00:00';
  assert.ok(R.fechaAceptable('2026-12-09 07:59:00', ahora));
  assert.ok(R.fechaAceptable('2026-12-09 08:08:00', ahora), 'un reloj apenas adelantado entra');
  assert.ok(!R.fechaAceptable('2026-12-09 09:00:00', ahora), 'del futuro no');
  assert.ok(R.fechaAceptable('2026-10-01 08:00:00', ahora), 'del mismo año entra aunque tenga más de 60 días');
  assert.ok(R.fechaAceptable('2026-01-02 08:00:00', ahora), 'enero del mismo año entra');
  assert.ok(!R.fechaAceptable('2025-12-20 08:00:00', ahora), 'del año anterior no (en diciembre)');
  assert.ok(R.fechaAceptable('2025-12-20 08:00:00', '2026-01-10 08:00:00'), 'en enero entra diciembre (60 días)');
  assert.ok(!R.fechaAceptable('2025-10-01 08:00:00', '2026-01-10 08:00:00'), 'en enero no entra octubre del año anterior');
  assert.ok(R.fechaAceptable('2026-10-15 08:00:00', ahora));
  assert.ok(!R.fechaAceptable('cualquier cosa', ahora));
});

test('RJ-03 · entrada y salida: la primera y la última; un doble toque no es salida', () => {
  assert.deepStrictEqual(R.entradaSalida(['07:52:10', '07:53:00']), { entrada: '07:52', salida: null });
  assert.deepStrictEqual(R.entradaSalida(['13:10:00', '07:52:10']), { entrada: '07:52', salida: '13:10' });
  assert.deepStrictEqual(R.entradaSalida(['07:52', '10:00', '13:10']), { entrada: '07:52', salida: '13:10' });
  assert.deepStrictEqual(R.entradaSalida([]), { entrada: null, salida: null });
});

test('RJ-04 · hora corrida: solo con fichadas al momento; aviso desde 5 minutos', () => {
  assert.strictEqual(R.desfase('2026-12-09 07:53:00', '2026-12-09 08:00:00'), -420);
  assert.strictEqual(R.desfase('2026-12-08 13:00:00', '2026-12-09 08:00:00'), null, 'una fichada guardada no dice nada de la hora');
  assert.strictEqual(R.desfaseTexto(-420), 'El reloj atrasa 7 minutos');
  assert.strictEqual(R.desfaseTexto(120), '', 'menos de 5 min no avisa');
  assert.strictEqual(R.desfaseTexto(61 * 5), 'El reloj adelanta 5 minutos');
});

test('RJ-05 · números y series limpios; clave que se verifica sin guardarse en claro', () => {
  assert.strictEqual(R.pinLimpio(' 0040.123.456 '), '40123456');
  assert.strictEqual(R.pinLimpio('0'), '0');
  assert.strictEqual(R.serieLimpia(' cjde2034<script>'), 'CJDE2034SCRIPT');
  const c = R.generarClave();
  const h = R.hashClave(c);
  assert.ok(c.startsWith('rlj_') && !h.includes(c));
  assert.ok(R.claveValida(c, h));
  assert.ok(!R.claveValida(c + 'x', h));
  assert.ok(!R.claveValida('', h));
});

test('RJ-06 · el saludo pide solo fichadas y no manda órdenes', () => {
  const s = R.respuestaSaludo('CJDE1');
  assert.match(s, /^GET OPTION FROM: CJDE1/);
  assert.match(s, /TransFlag=TransData AttLog/);
  assert.doesNotMatch(s, /C:\d+:/, 'nada de comandos');
});

test('RJ-07 · sin contacto: solo cuenta en días hábiles y horario escolar', () => {
  const mie10 = new Date('2026-12-09T13:00:00Z');   // miércoles 10:00 en Argentina
  assert.ok(R.sinContacto(new Date('2026-12-09T11:30:00Z'), mie10), '1 h 30 sin hablar un miércoles a la mañana');
  assert.ok(!R.sinContacto(new Date('2026-12-09T12:30:00Z'), mie10));
  const dom = new Date('2026-12-13T13:00:00Z');
  assert.ok(!R.sinContacto(new Date('2026-12-11T20:00:00Z'), dom), 'el domingo no avisa');
});

test('RJ-08 · la línea del día distingue reloj de corrección a mano', () => {
  const base = { fecha: '2026-12-09', hoy: '2026-12-09', ahoraHHMM: '09:00', horario: { inicio: '07:30', fin: '12:50' } };
  const reloj = P.estadoDelDia({ ...base, marca: { entrada: '07:41', fuente: 'reloj', relojEntrada: '07:41' } });
  assert.strictEqual(reloj.fuente, 'reloj');
  assert.strictEqual(reloj.estado, 'establecimiento');
  const mano = P.estadoDelDia({ ...base, marca: { entrada: '07:20', fuente: 'manual', relojEntrada: '07:34' } });
  assert.deepStrictEqual([mano.fuente, mano.entrada, mano.relojEntrada], ['manual', '07:20', '07:34']);
  const vieja = P.estadoDelDia({ ...base, marca: { entrada: '07:20' } });
  assert.strictEqual(vieja.fuente, 'manual', 'las marcas de antes del reloj siguen siendo manuales');
});
