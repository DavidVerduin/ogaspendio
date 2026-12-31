import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';

/** Verdadero dentro de la aplicación de Android; en el navegador, nada de lo de aquí se usa. */
export const native = Capacitor.isNativePlatform();
export const APK = 'https://github.com/DavidVerduin/ogaspendio/releases/latest/download/ogaspendio.apk';

/** Lo que hace la parte de Android (`android/app/src/main/kotlin`). */
export const Version = registerPlugin<{ get(): Promise<{ code: number }> }>('Version');
export const Screen = registerPlugin<{ /** Color de los iconos de las barras del sistema. */ bars(o: { dark: boolean }): Promise<void> }>('Screen');
export const Files = registerPlugin<{ /** Pregunta dónde guardarlo. */ save(o: { name: string; type: string; text: string }): Promise<{ saved: boolean }>;
  /** Uno que otra aplicación ha abierto o compartido con esta. `data`, en base64. */ addListener(name: 'file', f: (x: { name: string; data?: string; error?: 'grande' | 'fallo' }) => void): Promise<PluginListenerHandle> }>('Files');

/** Nombre para reconocer este dispositivo: el modelo si es un móvil Android, o el sistema y el navegador. */
export function deviceName(u = navigator.userAgent) {
  const model = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(u)?.[1];
  const os = model && model !== 'K' ? model : ['iPhone', 'iPad', 'Android', 'Windows', 'Mac', 'Linux'].find((x) => u.includes(x)) ?? 'Dispositivo';
  const web = native ? 'aplicación' : /Edg\//.test(u) ? 'Edge' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : '';
  return (web ? `${os} · ${web}` : os).slice(0, 60);
}
