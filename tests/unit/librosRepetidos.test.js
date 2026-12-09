// «Cuando sea el mismo libro, directamente sacalo» (services/armador/repetidos.js).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const RAIZ = path.join(__dirname, '../..');

test('LR-01 · al subir, al armar la ficha y con «Etiquetar» se saca el repetido', () => {
  const r = fs.readFileSync(path.join(RAIZ, 'routes/superadminArmador.js'), 'utf8');
  assert.match(r, /REP\.resolver\(nueva\._id, igual\._id\)/);
  assert.match(r, /parecidoA: \{ \$ne: null \} \}\)[\s\S]{0,120}REP\.resolver\(f\._id, f\.parecidoA\)/);
  assert.match(fs.readFileSync(path.join(RAIZ, 'services/armador/tareas.js'), 'utf8'), /require\('\.\/repetidos'\)\.resolver\(yo\._id, igual\._id\)/);
});

test('LR-02 · nunca se pierde trabajo: imágenes, ejercicios, trabajos y bases de escuelas cuentan; el material del profe no se toca', () => {
  const s = fs.readFileSync(path.join(RAIZ, 'services/armador/repetidos.js'), 'utf8');
  assert.match(s, /BancoImagen\.countDocuments\(\{ 'fuente\.id': id \}\)/);
  assert.match(s, /BancoEjercicio\.countDocuments/);
  assert.match(s, /Trabajo\.countDocuments\(\{ 'fuentes\.fuente': id/);
  assert.match(s, /\(f\.escuelas \|\| \[\]\)\.length/);
  assert.match(s, /if \(ua && ub\) return null;/);
  assert.match(s, /a\.origen && a\.origen\.url\) \|\| \(b\.origen && b\.origen\.url\)\) return null/);
});
