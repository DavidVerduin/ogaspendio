# Ogaspendio
Control de gastos personal para móvil y ordenador. Apunta un gasto en tres toques, funciona sin conexión y todo se puede deshacer.

```bash
docker compose up   # http://localhost:4400
```
La contraseña del primer administrador se genera en el arranque: `docker exec ogaspendio cat /data/admin-password`.

- Diseño y tareas: `docs/plan.md`. Estado: `docs/progreso.md`.
- Desarrollo y tests: `CLAUDE.md`.
- La versión anterior (ejercicio de Angular 18) está en la etiqueta `v0`.
