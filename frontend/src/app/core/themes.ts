export interface Theme { id: string; name: string; dark: boolean; vars: Record<string, string>; }
const KEYS = ['bg', 'surface', 'raised', 'line', 'text', 'muted', 'accent', 'accent-ink', 'out', 'in', 'warn'];
const T = (id: string, name: string, dark: boolean, v: string): Theme => ({ id, name, dark, vars: Object.fromEntries(v.split(' ').map((c, i) => [KEYS[i], `#${c}`])) });

/** Paletas: fondo, tarjeta, relieve, línea, texto, texto tenue, acento, tinta sobre acento, gasto, ingreso y aviso. Todas cumplen AA (lo comprueba `temas.spec.ts`). */
export const THEMES: Theme[] = [
  T('menta', 'Menta', false, 'f2f6f4 ffffff e4ece8 c3d1ca 15231e 4c5f57 1f6f5c ffffff b3391f 1a6b3c 7d4e00'),
  T('coral', 'Coral', false, 'fbf3f1 ffffff f5e4df dfc4bc 2a1714 6b4c46 b03a24 ffffff a8301a 1a6b3c 7a4a00'),
  T('lavanda', 'Lavanda', false, 'f4f3fb ffffff e6e3f6 c9c4e4 1d1938 554d7b 5b45c9 ffffff a8323f 1a6640 754a00'),
  T('noche', 'Noche', true, '10151c 1a212b 27313e 3d4b5c eaf0f6 a5b4c4 6cb8f5 06243b ff9a85 7fdca0 f5c565'),
  T('bosque', 'Bosque', true, '101a16 192720 25382f 3c5548 eaf5ee a3bbae 5fd6a2 05271a ffa08a 8fe08a f5c565'),
  T('ciruela', 'Ciruela', true, '1a1220 271b30 372743 554063 f5ecf9 c0abcb f08bc4 3a0a26 ff9f8f 86dca6 f5c565'),
];
/** «auto» sigue al sistema: Menta de día y Noche de noche. */
export const AUTO = { light: 'menta', dark: 'noche' };
