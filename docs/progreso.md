# Progreso
Punto de entrada para continuar si la sesión se corta. Se actualiza en cada PR.

| Tarea | Qué | Estado |
|---|---|---|
| T01 | Base: usuarios, administración, Docker, CI y wiki | Fusionada |
| T02 | Motor de operaciones | Fusionada |
| T03 | Datos en el dispositivo, cola y deshacer | Fusionada |
| T04 | Sincronización y fusión entre dispositivos | Fusionada |
| T05 | Estilo visual, temas y datos en la interfaz | Fusionada |
| T06 | Apuntar gastos e ingresos en tres toques | Fusionada |
| T16 | Registro de la medición de uso | Fusionada |
| T07 | Inicio con dónut, saldo y periodos | Fusionada |
| T08 | Lista con búsqueda y edición de categorías | Fusionada |
| T09 | Instalar y abrir sin conexión | Fusionada |
| T10 | Histórico y avisos de fusión | Fusionada |
| T11 | Importar de Monefy y exportar | Fusionada |
| T12 | Cuentas y transferencias | Fusionada |
| T13 | Gastos recurrentes | Fusionada |
| T14 | Presupuestos por categoría | Fusionada |
| T15 | Estadísticas por meses | Fusionada |
| T17 | Panel de uso para el administrador | Fusionada |
| T18 | Mejoras según lo medido | **En espera de datos** |
| T19 | Tutorial de primera vez | Fusionada |
| T20 | Importes de Monefy con millares (#40) | Fusionada |
| T21 | Tags en lugar de categorías (#41) | Fusionada |
| T22 | Selección múltiple y etiquetado rápido (#42) | Fusionada |
| T23 | Repartir gastos en Ogacount (#43) | Fusionada |
| T24 | Sincronizar con Ogacount (#44) | Fusionada |
| T25 | Importar de Revolut y de ING (#45) | Fusionada |
| T26 | Inicio: botones iguales, dónut más grueso y resumen en el centro (#54) | Fusionada |
| T27 | Teclado de importes sin operaciones (#55) | Fusionada |
| T28 | Todas las cuentas son una (#56) | Fusionada |
| T29 | Calendario propio (#57) | Fusionada |
| T30 | Retoque visual: fondo que sale del rosco (#58) | Fusionada |
| T31 | Tutorial sobre la propia aplicación (#59) | Fusionada |
| T32 | Aplicación para Android (#60) | Fusionada |
| T33 | Abrir con Ogaspendio el fichero del banco (#61) | Fusionada |
| T34 | Traer sola mi parte desde Ogacount (#74) | Fusionada |

## Qué falta
**T18 necesita al menos dos semanas de uso real**, y se empieza a medir cuando T16 llega al servidor. Al retomarla:
1. Mirar *Ajustes → Administración → Cómo se usa la aplicación*. Con menos de 30 intentos, las cifras no son fiables.
2. Elegir una sola mejora a partir de lo que se vea (campo que nadie usa, recorrido largo, paso donde se abandona) y anotar en la issue las cifras de antes.
3. Publicarla y comparar en «Por versión» con otras dos semanas.

## Pendiente del propietario
- Activar *HTTPS Certificates* en Tailscale. Después, en el servidor: `tailscale serve --bg 4400`, y en `.env` `OGA_TRUST_PROXY` con la dirección de la puerta de enlace de la red de Docker de Ogaspendio (`docker network inspect ogaspendio_default`): sin ella no se cree a ningún proxy y la cookie no se marca como segura. Sin esto la aplicación funciona en la red local, pero no se instala ni se abre sin conexión.
- Instalar la aplicación de Android en su móvil (`wiki/instalar.md`) y guardar fuera del servidor una copia de la clave de firma: sin ella no se podría actualizar sin desinstalarla.
- Con HTTPS activo, instalar la web en el ordenador y abrirla en modo avión: es lo único de T01 y T09 que los tests no pueden comprobar.
- Importar un fichero real de Revolut y otro de ING, en *Movimientos → Banco* o abriéndolos con la aplicación de Android: los formatos salen de la documentación pública y solo se han probado con ficheros inventados. Si alguno no se reconoce, basta con ver su fila de cabecera.
- Entrar en Ogacount desde *Ajustes → Ogacount*, y probar a repartir y a sincronizar con un grupo real.
- Exportar un CSV de Monefy e importarlo en *Ajustes → Importar y exportar*: solo se ha probado con ficheros de ejemplo.
