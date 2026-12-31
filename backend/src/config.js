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
    // Por defecto no se cree a nadie la cabecera X-Forwarded-*: por IPv6, y desde otros contenedores, la red local llega
    // con la dirección interna de Docker, así que fiarse de ella permitía falsificar la IP y saltarse los límites.
    // Con un proxy delante (`tailscale serve`), aquí va su dirección exacta.
    trustProxy: (env.TRUST_PROXY ?? '').split(',').map((x) => x.trim()).filter(Boolean),
    sessionDays: int(env.SESSION_DAYS, 180),
    loginMaxAttempts: int(env.LOGIN_MAX_ATTEMPTS, 8),
    loginWindowMs: int(env.LOGIN_WINDOW_MS, 15 * 60_000),
    signupMaxPerHour: int(env.SIGNUP_MAX_PER_HOUR, 20),
    /** Dónde está Ogacount. Lo fija quien administra el servidor: nadie puede hacer que se conecte a otro sitio. */
    ogacountUrl: (env.OGACOUNT_URL || 'http://host.docker.internal:4500').replace(/\/+$/, ''),
    /** La última versión publicada de la aplicación de Android. La pone el CI al construir la imagen. */
    apk: int(env.APK_CODE, 0),
    backupsKept: int(env.MIGRATION_BACKUPS, 5),
  };
}
