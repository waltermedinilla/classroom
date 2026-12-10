// Piloto: una materia «armando» sin trabajo (falló o se mandó a reintentar) se vuelve a armar.
// Antes quedaba así para siempre: el 10/12/2026 Electrotecnia I estuvo horas sin hacer nada.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../services/armador/piloto.js'), 'utf8');

test('PR-01 · «armando» sin trabajo relanza el Redactor (o sigue al control si el cuadernillo ya quedó)', () => {
  assert.match(src, /if \(item\.estado === 'fila' \|\| item\.estado === 'armando'\) \{/);
  assert.match(src, /propio && item\.estado === 'armando' && propio\.estado === 'revision'/);
  assert.match(src, /if \(p\.reusar && item\.estado === 'fila'\)/, 'copiar de otra escuela solo al empezar');
});

test('PR-02 · el estado muestra el paso y el porcentaje del trabajo en curso', () => {
  assert.match(src, /textos\.push\(it\.trabajo \? await progreso\(it\)/);
  assert.match(src, /esperando lugar en la cola/);
});

test('PR-03 · arma hasta «aLaVez» materias en paralelo (2 por defecto, de 1 a 3) y los topes cuentan las que están en curso', () => {
  assert.match(src, /const aLaVez = Math\.max\(1, Math\.min\(3, p\.aLaVez \|\| 1\)\)/);
  assert.match(src, /hechosHoy \+ enCurso\(\)\.length >= p\.maxDia/);
  const m = fs.readFileSync(path.join(__dirname, '../../models/ArmadorPiloto.js'), 'utf8');
  assert.match(m, /aLaVez: +\{ type: Number, default: 2, min: 1, max: 3 \}/);
});

test('PR-04 · conexiones: un trabajo que anduvo la marca como funcionando, y «Probar» usa el modelo de una tarea', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '../../services/armador/cola.js'), 'utf8'), /trabajo\.estado === 'listo'[^\n]*ArmadorConexion\.updateOne\([^\n]*probadoOk: true/);
  const r = fs.readFileSync(path.join(__dirname, '../../routes/superadminArmador.js'), 'utf8');
  assert.match(r, /Tarea\.findOne\(\{ conexion: c\._id, activa: true \}\)/);
  assert.match(r, /CL\.embeddings\(c, modelo, \['prueba'\]/);
});
