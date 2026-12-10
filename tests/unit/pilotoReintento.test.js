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
  assert.match(src, /p\.estadoTexto = enCurso\.trabajo \? await progreso\(enCurso\)/);
  assert.match(src, /esperando lugar en la cola/);
});
