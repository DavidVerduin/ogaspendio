# Ogaspendio — Técnica
- **Interfaz:** Angular 22, instalable como PWA.
- **Servidor:** Node 22, Express 5 y SQLite, en un solo contenedor.
- **Usuarios:** contraseñas con scrypt, cookie `HttpOnly` y límite de intentos.
- **Actualizaciones:** antes de cada migración se guarda una copia de la base de datos.
- **CI:** tests unitarios, de API y de navegador (Chromium y WebKit), y prueba de la imagen antes de publicarla.
