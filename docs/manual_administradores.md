# Manual breve — Administración

## Antes de iniciar (una sola vez)
1. **Usuarios** (Configuración → Usuarios → Crear usuario): correo, nombre, rol y contraseña inicial (≥10 caracteres). Roles:
   - *Facilitador — Grupo A*, *Instructor — Grupo B*: ven y registran solo su grupo; toman asistencia.
   - *Observador*: marca los grupos autorizados (A, B o ambos); registra interacciones, seguimiento e incidencias; no toma asistencia.
   - Desactivar una cuenta (casilla *Activo*) le quita el acceso a todos los datos de inmediato.
2. **Instrumentos oficiales** (Configuración → Instrumentos oficiales): abre cada código (D1‑GA, D1‑GB, D1‑PA, D1‑PB, …) → *Editar texto oficial* → pega el texto **literal** del PDF.
3. **Guiones** → lápiz en cada momento → pega instrucciones, texto a comunicar y acción del guion oficial. La estructura (minutos y cápsulas) ya está cargada.
4. **Dinámicas** (Configuración → Dinámicas): escribe el *tema* de la Dinámica 1 (aparece en bitácoras y resúmenes). Las dinámicas 2 y 3 quedan “pendientes de configuración”.
5. **Jornada y fechas**: 30‑nov, 1‑dic y 2‑dic ya existen; agrega fechas si hace falta y elige la *sesión activa* (predeterminada para todos los dispositivos).

## Importar participantes
Participantes → **Importar**:
- Pega la tabla (Nombre, Edad, Grado) desde Excel/Sheets o transcríbela desde la imagen; o carga CSV/XLSX (plantilla vacía: `plantilla_participantes.csv`).
- Revisa la previsualización: puedes corregir celdas y quitar filas. Los códigos P001… se asignan en el orden de la lista.
- Solo se importan identificador, nombre, edad y grado. No se infiere el género.
- Después, en **Editar**, marca cada autorización (participación, uso de imagen, diadema) solo con el documento a la vista. Todas inician en “pendiente”; la app muestra advertencias mientras falten.

## Grupos
Grupos → (fecha y dinámica de la barra superior):
- Asigna A/B manualmente, o **Propuesta aleatoria estratificada** (equilibra por grado; revisa y confirma).
- *Copiar de otra fecha* carga la asignación de otro día como borrador.
- Cada cambio conserva el historial. **Asigna grupos al inicio**: el personal de cada grupo solo ve a los participantes asignados a su grupo.

## Durante la sesión
- **Guiones → Iniciar sesión**: arranca el cronómetro con la hora del servidor; todos los dispositivos ven el mismo momento. Puedes iniciar “desde el minuto N” si arrancaste tarde.
- **Cuestionarios → Acceso**: genera un código temporal + QR por participante (datos demográficos, cuestionario y resumen). Muestra el QR en su dispositivo o usa *Abrir en este dispositivo*. Generar un nuevo código revoca el anterior.
- **Papel**: si un participante respondió en papel, transcríbelo (Cuestionarios → Papel / Resúmenes → Papel). Queda marcado como “transcripción de papel”.
- **Resúmenes → Ver → Revisión administrativa**: solo para correcciones documentadas; el original nunca se altera.

## Exportaciones
- Por defecto **seudonimizadas** (solo P001…; personal como E01…). La exportación identificada pide confirmación.
- Excel con 13 pestañas, CSV por pestaña, respaldo JSON.
- **Resúmenes ciegos**: códigos R001… sin grupo ni P‑código; la llave se descarga aparte y no se comparte con evaluadores.

## Buenas prácticas
- No anotes datos médicos ni personales innecesarios en notas, observaciones o incidencias.
- No borres: los registros erróneos se **anulan** con motivo (quedan en auditoría).
- Guarda las exportaciones identificadas solo en ubicaciones autorizadas. Nunca en el repositorio.
