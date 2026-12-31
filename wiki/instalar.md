# Ogaspendio — Instalar y actualizar

## En el móvil Android
1. Abre en el móvil la [última versión](https://github.com/DavidVerduin/ogaspendio/releases/latest/download/ogaspendio.apk) y ábrela al terminar la descarga.
2. La primera vez, Android pide permiso para instalar aplicaciones desde el navegador. Dáselo.
3. Escribe la dirección de tu servidor, la misma con la que abres Ogaspendio en el navegador, y entra con tu usuario y tu contraseña.

Desde entonces se abre y se usa sin conexión, aunque el servidor no tenga https. Lo que apuntes fuera de casa se envía al volver a llegar al servidor.

## Importar del banco
En la aplicación del banco, saca el extracto en CSV o en Excel y, cuando Android pregunte con qué abrirlo, elige Ogaspendio. También vale compartirlo. Verás la lista antes de que entre nada: puedes corregir cada movimiento o quitarlo.

## Actualizar
La aplicación avisa cuando hay una versión nueva. Se descarga, se abre y se instala encima: conserva los datos y la cuenta. Con «Ahora no» deja de avisar hasta la siguiente.

## Si pierdes el móvil
En otro dispositivo, *Ajustes → Mi cuenta → Dispositivos*, y «Retirar». Ese móvil no podrá sincronizar sin la contraseña, pero lo que ya tenía guardado sigue en él.

## En el ordenador y en iPhone
Abre la dirección de tu servidor en el navegador. Con https se puede instalar y se abre también sin conexión. Sin https funciona, pero necesita red.

## La verificación de desarrolladores de Google
En 2027 Google extiende al resto del mundo un control sobre las aplicaciones instaladas fuera de su tienda: tendrán que venir de un desarrollador registrado. Aún no hay fecha para España. Hay tres salidas gratuitas:

- **Cuenta de distribución limitada**, para uso personal: hasta 50 dispositivos. En ella se registran el nombre de la aplicación (`io.github.davidverduin.ogaspendio`) y su clave de firma. [Guía de Google](https://developer.android.com/developer-verification/guides/limited-distribution).
- **Modo avanzado de Android**, sin cuenta: se activa una vez en el móvil y hace esperar un día.
- **Por cable, con ADB:** no pide verificación.

[Preguntas frecuentes de Google](https://developer.android.com/developer-verification/guides/faq), consultadas el 29 de diciembre de 2026.
