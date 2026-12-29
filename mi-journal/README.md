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

## Tus datos

- Viven en IndexedDB, en ese navegador y en esa dirección web. No pasan solos de un equipo a otro: para eso está la copia de seguridad.
- Borrar los datos del sitio en el navegador borra el journal. En iPhone conviene instalarla, porque Safari puede vaciar los sitios que no se visitan durante un tiempo.
- La copia de seguridad y la descarga en JSON tienen el mismo formato, y las dos se pueden restaurar.
- La versión compilada lleva una política de seguridad que impide conectarse a cualquier otro servidor.

## Código

| Archivo | Qué hace |
|---|---|
| `src/db.ts` | Base de datos (Dexie): un registro por día, con la fecha local `AAAA-MM-DD` como clave |
| `src/autosave.ts` | Autoguardado, reintentos y borrador de emergencia al cerrar |
| `src/backup.ts` | Copia de seguridad y restauración |
| `src/search.ts` | Buscador: ignora tildes y mayúsculas, distingue la ñ |
| `src/export/` | Descargas. PDF y Word se cargan solo al usarlos |
| `src/ui/` | Interfaz |

El PDF lleva incrustada la fuente Literata, con Noto Emoji y DejaVu Sans para emojis y símbolos. Lo que ninguna sabe dibujar (por ejemplo, chino) sale como □ y la app lo avisa.
