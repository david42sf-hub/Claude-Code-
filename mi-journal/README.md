# Mi journal

Un journal personal para escribir libremente cada día. Es una app web instalable (PWA) que funciona sin internet en computadora y celular. Todo se guarda en el dispositivo: no hay cuentas, servidor ni analíticas.

## Usarla

Requiere Node.js 22 o superior.

```bash
npm install
npm run dev       # para desarrollar
npm run build     # genera la app en dist/
npm run preview   # sirve dist/ en http://localhost:4173
npm test
```

`dist/` son archivos estáticos: sirve cualquier alojamiento con **HTTPS**, también dentro de una subcarpeta. HTTPS es necesario para instalarla y para que funcione sin internet (en la propia computadora basta `localhost`).

Para instalarla: en Chrome o Edge, el icono de instalar de la barra de direcciones; en iPhone, Safari → Compartir → *Añadir a pantalla de inicio*.

### Dentro de Claude

`npm run build:claude` genera `dist-claude/`, la misma app para publicarla como página privada en claude.ai (permisos `downloads`, `ui` y `sample` con imágenes). Ahí no se puede instalar ni abrir sin internet, y las descargas piden confirmación. Los textos y las fotos siguen en IndexedDB, en el navegador. La única excepción es «Pasar a texto», que solo existe aquí: al pulsarlo, esa foto se envía a Claude para transcribirla.

## Hojas

Cada día, cada mes y cada año tienen su propia hoja en blanco. Se guardan juntas, con la clave `AAAA-MM-DD`, `AAAA-MM` o `AAAA`, así que todas entran en la búsqueda, las descargas y la copia. Al descargar un mes o un año se incluye también su hoja.

## Mis logros

Un camino con lo conseguido, sacado de lo ya escrito (`src/achievements.ts`). La app lo lee sola en el dispositivo con reglas sencillas. Dentro de Claude hay además un botón para que Claude lea los textos a fondo: solo entonces se envían, y el resultado se guarda en el dispositivo. Todo logro lleva una cita que tiene que estar en su hoja; si se borra la frase, desaparece del camino. Los que se quitan se pueden volver a poner, y todo entra en la copia.

Con *Añadir logro* se escriben a mano, y los propios se pueden editar. También se pueden traer hitos de otra app (`src/milestones.ts`): si el CSV tiene fecha, título y además importancia, estrellas o destacados, *Importar* los lleva a este camino con su tipo (logro, hito económico, fallo, reto, decisión, lección…), sin tocar ninguna hoja. Columnas que entiende: `fecha, titulo, descripcion, tipo, importancia, estrellas, top, etiquetas, area`, o sus nombres en inglés.

## Importar y fotos

- *Importar* lee CSV de otras apps: detecta el separador, la fecha y la columna del texto, y se pueden cambiar. Cada nota va sola a la hoja de su día, su mes o su año: lo sabe por la fecha (`2026-12-28`, `Diciembre 2026`, `2026`), por columnas sueltas de año, mes y día, por una columna de tipo (`diario`, `mensual`, `anual`) o por el título (`Resumen mensual`). Si una fecha como 03/04/2026 es ambigua, pregunta. Los días que ya existen se conservan, reemplazan o unen, según se elija.
- Las fotos se guardan en JPEG de 2000 px como mucho, sin los datos ocultos del original (como el lugar). Salen en PDF, Word, JSON y la copia de seguridad; en TXT, Markdown y CSV van aparte, dentro del ZIP.

## Tus datos

- Viven en IndexedDB, en ese navegador y en esa dirección web. No pasan solos de un equipo a otro: para eso está la copia de seguridad.
- Borrar los datos del sitio en el navegador borra el journal. En iPhone conviene instalarla, porque Safari puede vaciar los sitios que no se visitan durante un tiempo.
- La copia de seguridad y la descarga en JSON tienen el mismo formato, y las dos se pueden restaurar.
- La versión compilada lleva una política de seguridad que impide conectarse a cualquier otro servidor.

## Código

| Archivo | Qué hace |
|---|---|
| `src/db.ts` | Base de datos (Dexie): un registro por hoja (día, mes o año), con su fecha local como clave |
| `src/autosave.ts` | Autoguardado, reintentos y borrador de emergencia al cerrar |
| `src/backup.ts` | Copia de seguridad y restauración |
| `src/copy.ts` | Hace la copia y decide cuándo recordarla: a las dos semanas, si hay algo nuevo |
| `src/memories.ts` | «Tal día como hoy»: el mismo día del mes anterior y de otros años |
| `src/save.ts` | Entrega los archivos: descarga normal o a través de Claude |
| `src/csv.ts` | Lee CSV de otras apps y reparte las notas en hojas de día, mes o año |
| `src/photos.ts` | Reduce y guarda las fotos |
| `src/claude.ts` | Lo que ofrece el visor de Claude: guardar archivos y leer una foto |
| `src/looks.ts`, `src/looks.css`, `src/ui/Art.tsx` | Temas (uno para cada mes, o uno fijo): lista, colores y letras, y dibujos |
| `src/quotes.ts` | La frase de cada día del año. No forma parte de lo escrito ni sale en las descargas |
| `src/search.ts` | Buscador: ignora tildes y mayúsculas, distingue la ñ |
| `src/export/` | Descargas. PDF y Word se cargan solo al usarlos |
| `src/ui/` | Interfaz |

El PDF lleva incrustada la fuente Literata, con Noto Emoji y DejaVu Sans para emojis y símbolos. Lo que ninguna sabe dibujar (por ejemplo, chino) sale como □ y la app lo avisa.
