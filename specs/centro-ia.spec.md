# Centro de IA del superadministrador

Estado: **APROBADA e IMPLEMENTADA** (Walter, 05/12/2026: «me gusta mucho más»; maqueta `maqueta-centro-ia.png`).

## Por qué
Ideas IA, Base de conocimiento y Armador IA eran tres solapas, cada una con sus propias solapas, y costaba
encontrar los datos. Ahora es **una sola entrada, «Centro de IA»** (`/superadmin/ia`), con un menú lateral
ordenado por lo que se quiere hacer.

## Secciones (`/superadmin/ia?s=…&escuela=…`)
| Grupo | Sección | Qué tiene |
|---|---|---|
| — | **Hoy** | Indicadores (gasto del mes, materias con cuadernillo, para revisar, conexiones), **Para hacer** (cuadernillos para revisar, materias frenadas en el piloto, escuelas cerca del tope, DCP sin indexar, libros sin asignar, trabajos con error, conexiones que fallan), el piloto ahora y el gasto del mes por concepto. |
| Cuadernillos | **Por materia** | Una fila por materia del plan de la escuela: recorrido (armado → controlado → completado → biblioteca), estado, % del DCP, docentes que la usan y acciones (revisar, pasar a la biblioteca, armar ahora, importar, «en preparación»). Filtros y búsqueda. Especialidades de la escuela. Otros cuadernillos de la biblioteca (sin materia del plan). |
| | Piloto automático · Trabajos | Lo del Armador. |
| Material | Libros y archivos | Archivos de trabajo y a qué escuelas se suman en la base. |
| | Diseños curriculares | Subir el DCP de la escuela y la base de la provincia. |
| | Banco de imágenes | |
| Escuelas y docentes | Uso y topes | Peticiones, docentes, topes y motor de documentos de la escuela. |
| | Base de conocimiento | Por escuela y caché. |
| Configuración | Conexiones y modelos · Tareas · Ajustes | |

- Las direcciones viejas (`/superadmin/ideas`, `/superadmin/armador#…`, `/superadmin/base#…`) llevan a la sección nueva.
- Las acciones usan las mismas rutas de siempre; no cambió ningún permiso ni dato.
- Todas las pantallas del superadmin tienen el mismo ancho (las solapas no se mueven; prueba SA-01).
