// Modelos recomendados de OpenCode Go para cada tarea del Armador IA (analizado el 2026-12-09).
//
// Solo modelos que:
//  · Go atiende por /chat/completions (el único camino que usa services/armador/cliente.js);
//  · NO guardan lo que se les manda (retención 0 días: el material de los profes no queda en el proveedor);
//  · no exigen la región «Global» (la cuenta de la escuela permite Europa/EE. UU.: DeepSeek y LongCat quedan afuera).
// Por cada tarea va una lista en orden de preferencia: se usa el primero que la cuenta tenga habilitado.
// Precios: US$ por millón de tokens (entrada / salida), de https://opencode.ai/inference/go/v1/models.
const PRECIOS = {
  'kimi-k3.1-pro': [2, 10], 'hy4': [0.834, 2.501], 'glm-5.4': [1.4, 4.4], 'glm-5.3': [1.4, 4.4], 'minimax-m4': [0.8, 3.1],
  'glm-5.3-flash': [0.15, 0.5], 'minimax-m3.1-flash': [0.15, 0.6], 'hy4-flash': [0.07, 0.281],
  'mimo-v2.6-pro': [0.435, 0.87], 'mimo-v2.6-flash': [0.14, 0.28], 'step-5': [1, 2.7],
};

const RECOMENDADOS = {
  cuadernillo: { nombre: 'Redactor', modelos: ['kimi-k3.1-pro', 'glm-5.4', 'hy4', 'glm-5.3'], temperatura: 0.6, maxTokens: 12000, topeUsd: 3,
    porque: 'El mejor modelo abierto hoy (primero en el índice de Artificial Analysis): escribe mejor y se equivoca menos. Es el más caro, pero el cuadernillo es lo más importante.' },
  control_dcp: { nombre: 'Controladora', modelos: ['hy4', 'glm-5.4', 'glm-5.3', 'kimi-k3.1-pro'], temperatura: 0.2, maxTokens: 8000, topeUsd: 1,
    porque: 'Segundo modelo abierto en razonamiento, a menos de la mitad del precio del Redactor: revisar el DCP es comparar con cuidado, no escribir lindo.' },
  libre: { nombre: 'Libre', modelos: ['hy4', 'glm-5.4', 'glm-5.3'], temperatura: 0.5, maxTokens: 6000, topeUsd: 1,
    porque: 'Bueno para todo y barato. También arma las fichas de los libros y evalúa el material de los profes.' },
  ejercicios: { nombre: 'Ejercicios', modelos: ['glm-5.3-flash', 'minimax-m3.1-flash', 'hy4-flash', 'mimo-v2.6-flash'], temperatura: 0.3, maxTokens: 8000, topeUsd: 1,
    porque: 'Transcribir ejercicios de muchas páginas pide volumen, no genio: el mejor de los económicos (10 veces más barato).' },
  capturas: { nombre: 'Capturas', modelos: ['mimo-v2.6-pro', 'glm-5.4', 'mimo-v2.6-flash', 'glm-5.3-flash'], temperatura: 0.2, maxTokens: 6000, topeUsd: 1, vision: true,
    porque: 'Ve imágenes y documentos: el modelo abierto más confiable en tareas reales y de los mejores leyendo páginas, a precio bajo.' },
  imagenes: { nombre: 'Imágenes', modelos: ['mimo-v2.6-pro', 'glm-5.4', 'mimo-v2.6-flash', 'glm-5.3-flash'], temperatura: 0.2, maxTokens: 6000, topeUsd: 1, vision: true,
    porque: 'El mismo que Capturas: reconoce figuras, esquemas y piezas en las páginas.' },
};
const EMBEDDINGS = { modelo: 'qwen3-embedding-8b', precio: 0.01, porque: 'El más barato y de los mejores para buscar por significado.' };

// Elige, para cada tarea, el primer modelo recomendado que la cuenta tenga (si no se sabe, el primero).
function plan(disponibles) {
  const hay = disponibles && disponibles.length ? new Set(disponibles) : null;
  const out = {};
  for (const [tipo, r] of Object.entries(RECOMENDADOS)) {
    const modelo = r.modelos.find(m => !hay || hay.has(m)) || null;
    // Si el preferido no está en la cuenta, se avisa en vez de dar razones que son de otro modelo.
    const porque = !modelo ? 'Ninguno de los recomendados está habilitado en tu cuenta de Go.'
      : modelo === r.modelos[0] ? r.porque : `${r.modelos[0]} no está habilitado en tu cuenta: se usa el siguiente de la lista (${r.modelos.join(' → ')}).`;
    out[tipo] = { ...r, modelo, porque, precio: modelo ? PRECIOS[modelo] : null };
  }
  return out;
}

module.exports = { RECOMENDADOS, PRECIOS, EMBEDDINGS, plan };
