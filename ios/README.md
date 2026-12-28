# Mi 2027, la app de iPhone

App nativa (SwiftUI, iOS 17 o posterior) del planificador para 2027. Sin registro, sin servidor y sin
conexión: todo se guarda en el propio teléfono.

## Instalarla en tu iPhone

Hace falta un Mac con Xcode 16 o posterior y tu cuenta de Apple.

1. Abre `Mi2027.xcodeproj`.
2. En el proyecto, elige el destino «Mi2027» → **Signing & Capabilities** y selecciona tu equipo («Team»).
   Si Xcode dice que el identificador ya está en uso, cambia `com.mi2027.planificador` por uno tuyo.
3. Conecta el iPhone, elígelo arriba y pulsa ▶.
4. La primera vez, en el iPhone: Ajustes → Privacidad y seguridad → **Modo de desarrollador**, y
   Ajustes → General → **VPN y gestión de dispositivos** → confiar en tu cuenta.

Con una cuenta de Apple gratuita la app caduca a los 7 días y hay que volver a pulsar ▶ (los datos no se
pierden). Con la cuenta de desarrollador de pago dura un año y se puede usar TestFlight o la App Store.

## Archivos

- `Mi2027/Planner.swift`: toda la lógica, sin interfaz. El cohete solo depende de los resultados registrados.
- `Mi2027/Store.swift`: guardar, deshacer, imágenes y copias de seguridad.
- `Mi2027/CalendarMap.swift` y `CalendarBoard.swift`: el calendario que se arrastra.
- El resto son las pantallas.

Las copias de seguridad tienen el mismo formato que las de `planificador-2027.html`: se pueden pasar datos
de uno a otra con «Guardar una copia» y «Abrir una copia».

Cada cambio en esta carpeta se compila y se prueba en un simulador con `.github/workflows/ios.yml`.
