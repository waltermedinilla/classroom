// Indicaciones por defecto de cada tipo de tarea del Armador IA. Se completan solas en el formulario y
// se usan cuando una tarea quedó sin indicaciones. Se SUMAN a las reglas fijas de cada tipo (formato,
// contrato del cuadernillo, sin datos de alumnos): no las reemplazan.
module.exports = {
  imagenes: 'Priorizá esquemas técnicos, piezas, herramientas, instrumentos de medición, circuitos y procesos de taller.\nDescartá logos, fotos decorativas, retratos y portadas.\nTítulo corto y concreto (ej.: «Calibre con nonio: partes»). Descripción de una oración que diga qué muestra.\nEtiquetas en minúscula: el tema (ej.: «medición», «engranajes») y la materia probable (ej.: «medición y control dimensional»).',
  capturas: 'Guardá tablas de valores, cuadros resumen, esquemas rotulados, fórmulas con su explicación y ejemplos resueltos paso a paso.\nNo guardes páginas de solo texto corrido, índices ni portadas.\nRecortá justo la parte útil, con su título si lo tiene.\nEtiquetas en minúscula con el tema y la materia probable.',
  cuadernillo: 'Escribí para chicos de 14 a 17 años de una escuela técnica de Mendoza: lenguaje claro y cercano, oraciones cortas.\nEjemplos de talleres, obras, máquinas e instalaciones reales de la zona. Unidades del SI y normas IRAM cuando correspondan.\nCada concepto: explicación, ejemplo resuelto con números que se puedan verificar y una actividad.\nCuidado con la seguridad en el taller: recordá los elementos de protección cuando haya riesgo.',
  ejercicios: 'Variá la dificultad: empezá con ejercicios de reconocimiento y terminá con un caso práctico del taller.\nUsá situaciones reales de la especialidad. Cada ejercicio con su respuesta correcta y, si es de cálculo, el procedimiento.',
  control_dcp: 'Sé estricto: «cubierto» solo si el cuadernillo explica el tema Y lo ejercita con una actividad.\n«Parcial» si se menciona sin explicar o sin práctica. En «donde», decí el capítulo y qué falta.',
  libre: 'Resumí cada archivo en 10 puntos clave y proponé 3 actividades para el aula de una escuela técnica.',
};
