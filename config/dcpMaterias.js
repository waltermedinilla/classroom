// Plan de cuadernillos (specs/cuadernillo-ia.spec.md, «Plan de cuadernillos»): las materias propias de
// cada especialidad de la Educación Secundaria Técnico Profesional de Mendoza (DGE, 2015), de 3.° a 6.°,
// tomadas del índice de cada DCP. `pagina` es la página del PDF del DCP donde empieza la materia.
// No incluye las materias comunes a todas las especialidades (Matemática, Física, Química, TIC, Lengua…).
//   campo: 'cientifica' (Formación Científico-Tecnológica) | 'tecnica' (Formación Técnica Específica)
//   claveDcp: con qué se reconoce el PDF subido como diseño curricular (la orientación, sin tildes).
const SECTORES = {
  construcciones: {
    nombre: 'Construcciones Edilicias', claveDcp: 'construcc', icono: 'apartment', color: '#c2410c',
    materias: [
      { id: 'construcciones:practicas-de-taller-en-construccion-i', anio: 3, campo: 'tecnica', nombre: 'Prácticas de Taller en Construcción I', pagina: 237 },
      { id: 'construcciones:dibujo-tecnico-asistido', anio: 3, campo: 'tecnica', nombre: 'Dibujo Técnico Asistido', pagina: 239 },
      { id: 'construcciones:diseno-edilicio', anio: 3, campo: 'tecnica', nombre: 'Diseño Edilicio', pagina: 241 },
      { id: 'construcciones:estatica-plana', anio: 4, campo: 'cientifica', nombre: 'Estática Plana', pagina: 216 },
      { id: 'construcciones:resistencia-de-los-materiales-de-construccion', anio: 4, campo: 'cientifica', nombre: 'Resistencia de los Materiales de Construcción', pagina: 218 },
      { id: 'construcciones:tecnologia-de-materiales-de-construccion', anio: 4, campo: 'cientifica', nombre: 'Tecnología de Materiales de Construcción', pagina: 220 },
      { id: 'construcciones:practicas-de-taller-en-construccion-ii', anio: 4, campo: 'tecnica', nombre: 'Prácticas de Taller en Construcción II', pagina: 243 },
      { id: 'construcciones:proyecto-arquitectonico-i', anio: 4, campo: 'tecnica', nombre: 'Proyecto Arquitectónico I', pagina: 246 },
      { id: 'construcciones:sistemas-constructivos', anio: 4, campo: 'tecnica', nombre: 'Sistemas Constructivos', pagina: 249 },
      { id: 'construcciones:operaciones-constructivas-i', anio: 5, campo: 'tecnica', nombre: 'Operaciones Constructivas I', pagina: 251 },
      { id: 'construcciones:proyecto-arquitectonico-ii', anio: 5, campo: 'tecnica', nombre: 'Proyecto Arquitectónico II', pagina: 253 },
      { id: 'construcciones:sistema-estructural-de-hormigon-armado', anio: 5, campo: 'tecnica', nombre: 'Sistema Estructural de Hormigón Armado', pagina: 256 },
      { id: 'construcciones:sistemas-estructurales-metalico-y-madera', anio: 5, campo: 'tecnica', nombre: 'Sistemas Estructurales Metálico y Madera', pagina: 258 },
      { id: 'construcciones:analisis-estructural', anio: 5, campo: 'tecnica', nombre: 'Análisis Estructural', pagina: 260 },
      { id: 'construcciones:seguridad-e-higiene-en-el-trabajo', anio: 5, campo: 'tecnica', nombre: 'Seguridad e Higiene en el Trabajo', pagina: 262 },
      { id: 'construcciones:marco-juridico', anio: 6, campo: 'cientifica', nombre: 'Marco Jurídico', pagina: 225 },
      { id: 'construcciones:operaciones-constructivas-ii', anio: 6, campo: 'tecnica', nombre: 'Operaciones Constructivas II', pagina: 264 },
      { id: 'construcciones:proyecto-arquitectonico-iii', anio: 6, campo: 'tecnica', nombre: 'Proyecto Arquitectónico III', pagina: 266 },
      { id: 'construcciones:diseno-sismorresistente', anio: 6, campo: 'tecnica', nombre: 'Diseño Sismorresistente', pagina: 269 },
      { id: 'construcciones:gerenciamiento-y-peritaje-de-obras', anio: 6, campo: 'tecnica', nombre: 'Gerenciamiento y Peritaje de Obras', pagina: 271 },
      { id: 'construcciones:presupuesto-de-la-construccion-y-tasaciones', anio: 6, campo: 'tecnica', nombre: 'Presupuesto de la Construcción y Tasaciones', pagina: 273 },
      { id: 'construcciones:instalaciones-electromecanicas', anio: 6, campo: 'tecnica', nombre: 'Instalaciones Electromecánicas', pagina: 276 },
      { id: 'construcciones:instalaciones-termicas-y-gas', anio: 6, campo: 'tecnica', nombre: 'Instalaciones Térmicas y Gas', pagina: 279 },
      { id: 'construcciones:instalaciones-sanitarias', anio: 6, campo: 'tecnica', nombre: 'Instalaciones Sanitarias', pagina: 282 },
      { id: 'construcciones:topografia', anio: 6, campo: 'tecnica', nombre: 'Topografía', pagina: 285 },
    ],
  },
  electricidad: {
    nombre: 'Electricidad', claveDcp: 'electric', icono: 'bolt', color: '#1d4ed8',
    materias: [
      { id: 'electricidad:electrotecnia-i', anio: 3, campo: 'cientifica', nombre: 'Electrotecnia I', pagina: 208 },
      { id: 'electricidad:practicas-de-taller-de-electricidad-i', anio: 3, campo: 'tecnica', nombre: 'Prácticas de Taller de Electricidad I', pagina: 247 },
      { id: 'electricidad:dibujo-tecnico-asistido', anio: 3, campo: 'tecnica', nombre: 'Dibujo Técnico Asistido', pagina: 251 },
      { id: 'electricidad:mecanica-y-elementos-de-maquina', anio: 4, campo: 'cientifica', nombre: 'Mecánica y Elementos de Máquina', pagina: 217 },
      { id: 'electricidad:sistemas-hidraulicos-y-neumaticos', anio: 4, campo: 'cientifica', nombre: 'Sistemas Hidráulicos y Neumáticos', pagina: 219 },
      { id: 'electricidad:electrotecnia-ii', anio: 4, campo: 'cientifica', nombre: 'Electrotecnia II', pagina: 222 },
      { id: 'electricidad:tecnologia-de-los-materiales', anio: 4, campo: 'cientifica', nombre: 'Tecnología de los Materiales', pagina: 224 },
      { id: 'electricidad:practicas-de-taller-de-electricidad-ii', anio: 4, campo: 'tecnica', nombre: 'Prácticas de Taller de Electricidad II', pagina: 254 },
      { id: 'electricidad:circuitos-electricos-i', anio: 4, campo: 'tecnica', nombre: 'Circuitos Eléctricos I', pagina: 256 },
      { id: 'electricidad:termodinamica-y-maquinas-termicas', anio: 5, campo: 'cientifica', nombre: 'Termodinámica y Máquinas Térmicas', pagina: 230 },
      { id: 'electricidad:operaciones-de-taller-de-electricidad-i', anio: 5, campo: 'tecnica', nombre: 'Operaciones de Taller de Electricidad I', pagina: 258 },
      { id: 'electricidad:maquinas-electricas-i', anio: 5, campo: 'tecnica', nombre: 'Máquinas Eléctricas I', pagina: 261 },
      { id: 'electricidad:laboratorio-de-mediciones-electricas-i', anio: 5, campo: 'tecnica', nombre: 'Laboratorio de Mediciones Eléctricas I', pagina: 263 },
      { id: 'electricidad:electronica', anio: 5, campo: 'tecnica', nombre: 'Electrónica', pagina: 266 },
      { id: 'electricidad:circuitos-electricos-ii', anio: 5, campo: 'tecnica', nombre: 'Circuitos Eléctricos II', pagina: 268 },
      { id: 'electricidad:seguridad-e-higiene-en-el-trabajo', anio: 6, campo: 'cientifica', nombre: 'Seguridad e Higiene en el Trabajo', pagina: 233 },
      { id: 'electricidad:marco-juridico', anio: 6, campo: 'cientifica', nombre: 'Marco Jurídico', pagina: 236 },
      { id: 'electricidad:operaciones-de-taller-de-electricidad-ii', anio: 6, campo: 'tecnica', nombre: 'Operaciones de Taller de Electricidad II', pagina: 270 },
      { id: 'electricidad:maquinas-electricas-ii', anio: 6, campo: 'tecnica', nombre: 'Máquinas Eléctricas II', pagina: 272 },
      { id: 'electricidad:laboratorio-de-mediciones-electricas-ii', anio: 6, campo: 'tecnica', nombre: 'Laboratorio de Mediciones Eléctricas II', pagina: 275 },
      { id: 'electricidad:centrales-y-canalizaciones-electricas', anio: 6, campo: 'tecnica', nombre: 'Centrales y Canalizaciones Eléctricas', pagina: 278 },
      { id: 'electricidad:electronica-industrial', anio: 6, campo: 'tecnica', nombre: 'Electrónica Industrial', pagina: 281 },
      { id: 'electricidad:mantenimiento-electrico', anio: 6, campo: 'tecnica', nombre: 'Mantenimiento Eléctrico', pagina: 283 },
      { id: 'electricidad:obras-electricas', anio: 6, campo: 'tecnica', nombre: 'Obras Eléctricas', pagina: 286 },
    ],
  },
  mecanica: {
    nombre: 'Mecánica', claveDcp: 'mecan', icono: 'settings', color: '#15803d',
    materias: [
      { id: 'mecanica:practicas-mecanicas-i', anio: 3, campo: 'tecnica', nombre: 'Prácticas Mecánicas I', pagina: 248 },
      { id: 'mecanica:dibujo-tecnico-asistido', anio: 3, campo: 'tecnica', nombre: 'Dibujo Técnico Asistido', pagina: 251 },
      { id: 'mecanica:medicion-y-control-dimensional', anio: 3, campo: 'tecnica', nombre: 'Medición y Control Dimensional', pagina: 253 },
      { id: 'mecanica:mecanica-tecnica', anio: 4, campo: 'cientifica', nombre: 'Mecánica Técnica', pagina: 214 },
      { id: 'mecanica:procesos-industriales', anio: 4, campo: 'cientifica', nombre: 'Procesos Industriales', pagina: 216 },
      { id: 'mecanica:estatica-y-resistencia-de-materiales', anio: 4, campo: 'cientifica', nombre: 'Estática y Resistencia de Materiales', pagina: 220 },
      { id: 'mecanica:tecnologia-de-los-materiales', anio: 4, campo: 'cientifica', nombre: 'Tecnología de los Materiales', pagina: 222 },
      { id: 'mecanica:practicas-mecanicas-ii', anio: 4, campo: 'tecnica', nombre: 'Prácticas Mecánicas II', pagina: 256 },
      { id: 'mecanica:dibujo-de-maquinas-asistido', anio: 4, campo: 'tecnica', nombre: 'Dibujo de Máquinas Asistido', pagina: 261 },
      { id: 'mecanica:electrotecnia-y-maquinas-electricas', anio: 4, campo: 'tecnica', nombre: 'Electrotecnia y Máquinas Eléctricas', pagina: 263 },
      { id: 'mecanica:termodinamica', anio: 5, campo: 'cientifica', nombre: 'Termodinámica', pagina: 228 },
      { id: 'mecanica:mecanica-de-los-fluidos', anio: 5, campo: 'cientifica', nombre: 'Mecánica de los Fluidos', pagina: 231 },
      { id: 'mecanica:operaciones-mecanicas-i', anio: 5, campo: 'tecnica', nombre: 'Operaciones Mecánicas I', pagina: 266 },
      { id: 'mecanica:representacion-grafica-e-interpretacion-de-planos', anio: 5, campo: 'tecnica', nombre: 'Representación Gráfica e Interpretación de Planos', pagina: 271 },
      { id: 'mecanica:mecanica-aplicada-a-los-mecanismos', anio: 5, campo: 'tecnica', nombre: 'Mecánica Aplicada a los Mecanismos', pagina: 273 },
      { id: 'mecanica:calculo-de-elementos-de-maquinas', anio: 5, campo: 'tecnica', nombre: 'Cálculo de Elementos de Máquinas', pagina: 276 },
      { id: 'mecanica:seguridad-e-higiene-en-el-trabajo', anio: 6, campo: 'cientifica', nombre: 'Seguridad e Higiene en el Trabajo', pagina: 235 },
      { id: 'mecanica:marco-juridico', anio: 6, campo: 'cientifica', nombre: 'Marco Jurídico', pagina: 237 },
      { id: 'mecanica:operaciones-mecanicas-ii', anio: 6, campo: 'tecnica', nombre: 'Operaciones Mecánicas II', pagina: 279 },
      { id: 'mecanica:mantenimiento-y-reparacion-de-equipos-e-instalaciones', anio: 6, campo: 'tecnica', nombre: 'Mantenimiento y Reparación de Equipos e Instalaciones', pagina: 282 },
      { id: 'mecanica:tecnologias-mecanicas-programables', anio: 6, campo: 'tecnica', nombre: 'Tecnologías Mecánicas Programables', pagina: 284 },
      { id: 'mecanica:maquinas-termicas', anio: 6, campo: 'tecnica', nombre: 'Máquinas Térmicas', pagina: 287 },
      { id: 'mecanica:maquinas-y-equipos-para-maniobra-y-transporte', anio: 6, campo: 'tecnica', nombre: 'Máquinas y Equipos para Maniobra y Transporte', pagina: 289 },
      { id: 'mecanica:laboratorio-de-ensayos-industriales', anio: 6, campo: 'tecnica', nombre: 'Laboratorio de Ensayos Industriales', pagina: 292 },
      { id: 'mecanica:instalaciones-y-proyectos-industriales', anio: 6, campo: 'tecnica', nombre: 'Instalaciones y Proyectos Industriales', pagina: 295 },
    ],
  },
};

const CAMPOS = { cientifica: 'Científico-tecnológica', tecnica: 'Técnica específica' };
const MATERIAS = Object.fromEntries(Object.entries(SECTORES).flatMap(([s, x]) => x.materias.map(m => [m.id, { ...m, sector: s }])));

// «Dibujo Técnico Asistido (Electricidad)»: la misma materia está en varias especialidades y, en un
// texto suelto (avisos, listas), solo con el nombre no se sabe de cuál se habla.
const nombreConEspecialidad = (id) => {
  const m = MATERIAS[id];
  if (!m) return id || '';
  const s = SECTORES[m.sector];
  return s ? `${m.nombre} (${s.nombre})` : m.nombre;
};

module.exports = { SECTORES, CAMPOS, MATERIAS, nombreConEspecialidad };
