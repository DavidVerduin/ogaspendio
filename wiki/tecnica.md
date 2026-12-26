# Ogaspendio — Técnica
- **Interfaz:** Angular 22, instalable como PWA.
- **Servidor:** Node 22, Express 5 y SQLite, en un solo contenedor.
- **Usuarios:** contraseñas con scrypt, cookie `HttpOnly` y límite de intentos.
- **Actualizaciones:** antes de cada migración se guarda una copia de la base de datos.
- **CI:** tests unitarios, de API y de navegador (Chromium y WebKit), y prueba de la imagen antes de publicarla.

## Motor de operaciones
Todo cambio es una operación con su inversa. Un dato se obtiene aplicando sus operaciones, y el resultado es el mismo en cualquier orden y aunque se repitan. Por eso varios dispositivos pueden trabajar sin conexión y acabar iguales.

- **Mismo campo cambiado a la vez:** gana el más reciente y queda anotado el conflicto.
- **Borrado y edición a la vez:** se conserva el dato.
- **Reloj lógico:** una hora mal puesta no desordena los cambios.
- **Comprobación:** secuencias aleatorias de tres dispositivos en cada PR, 60 000 cada noche, y pruebas de mutación.

## Datos en el dispositivo
La pantalla lee y escribe en el propio dispositivo (IndexedDB) y nunca espera a la red. El dato, su operación, la cola de envío y la pila de deshacer se guardan en una sola transacción: si la aplicación se cierra a mitad, queda todo o nada. Un test corta el guardado en cada uno de sus pasos para comprobarlo.
