# Ogaspendio
Hereda `~/projects/CLAUDE.md` (convenciones del ecosistema). Aquí solo lo específico.
- **Para continuar, empieza por `docs/progreso.md`.** Diseño completo en `docs/plan.md`.
- Estructura: `shared/` (lógica común a navegador y servidor, sin dependencias), `backend/` (Node 22 ESM, Express 5, `node:sqlite`), `frontend/` (Angular 22, PWA), `android/` (la APK: Capacitor y Kotlin), `scripts/`, `wiki/`.
- Arranque: `docker compose up` (puerto 4400). Sin Node en el host: `scripts/dev.sh <carpeta> <comando>`. Todo lo del CI: `scripts/check.sh`; la APK y el móvil emulado, `scripts/android.sh`.
- Importes en céntimos (enteros), fechas como `AAAA-MM-DD`. Los saldos se calculan, no se guardan.
- Todo cambio de datos es una operación con inversa (`shared/src/ops.js`). Nunca escribas un registro saltándote el motor.
- Todo cambio lleva tests; cada fallo corregido empieza por un test que lo reproduce. Cobertura mínima: 90 %, y 95 % en `shared/`.
- El repo es público: sin IPs, rutas del servidor, secretos ni datos reales de gastos.
- Cada PR lleva «Ficheros tocados» y «Resumen para la wiki» (el CI lo exige). Los PR del plan se fusionan solos con el CI en verde.
