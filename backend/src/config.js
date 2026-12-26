const int = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const bool = (v, d) => (v == null || v === '' ? d : /^(1|true|yes|si)$/i.test(v));

/** Toda la configuración sale del entorno y tiene valor por defecto. */
export function loadConfig(env = process.env) {
  return {
    port: int(env.PORT, 4400),
    dataDir: env.DATA_DIR || './data',
    staticDir: env.STATIC_DIR || '../frontend/dist/frontend/browser',
    adminUsername: (env.ADMIN_USERNAME || 'admin').toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD || '',
    registrationOpen: bool(env.REGISTRATION_OPEN, true),
    // Solo se cree la cabecera X-Forwarded-* si llega del propio equipo o de la red interna de Docker
    // (`tailscale serve`). Un cliente de la red local no puede falsificar su IP para saltarse los límites.
    trustProxy: (env.TRUST_PROXY ?? '127.0.0.1/8,172.16.0.0/12').split(',').map((x) => x.trim()).filter(Boolean),
    sessionDays: int(env.SESSION_DAYS, 180),
    loginMaxAttempts: int(env.LOGIN_MAX_ATTEMPTS, 8),
    loginWindowMs: int(env.LOGIN_WINDOW_MS, 15 * 60_000),
    signupMaxPerHour: int(env.SIGNUP_MAX_PER_HOUR, 20),
    backupsKept: int(env.MIGRATION_BACKUPS, 5),
  };
}
