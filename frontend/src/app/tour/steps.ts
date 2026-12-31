export type TourId = 'inicio' | 'apuntar' | 'movimientos' | 'estadisticas' | 'ajustes';
export interface Step {
  title: string; text: string;
  /** Lo que se señala. Sin él, el paso va centrado. Si no está en pantalla, el paso se salta. */
  at?: string;
  /** Otra condición para que el paso tenga sentido. */
  when?: () => boolean;
  /** Para practicar: valor que cambia cuando la persona lo consigue. Que no baste con pasar el ratón por encima. */
  goal?: () => unknown; done?: string;
}
const text = (s: string) => document.querySelector(s)?.textContent ?? '', attr = (s: string, name: string) => document.querySelector(s)?.getAttribute(name), slices = () => document.querySelectorAll('ui-donut .arc').length > 0;

export const PLACES: Record<TourId, { name: string; url: string }> = {
  inicio: { name: 'Inicio', url: '/' }, apuntar: { name: 'Apuntar', url: '/nuevo/gasto' }, movimientos: { name: 'Movimientos', url: '/movimientos' },
  estadisticas: { name: 'Estadísticas', url: '/estadisticas' }, ajustes: { name: 'Ajustes', url: '/ajustes' },
};
export const IDS = Object.keys(PLACES) as TourId[];

/** El primer paso de cada tutorial es la invitación a seguirlo. Practicar nunca guarda nada. */
export const TOURS: Record<TourId, Step[]> = {
  inicio: [
    { title: 'Tu dinero de un vistazo', text: 'Aquí ves cuánto entra, cuánto sale y en qué se va. ¿Te lo enseño? Es un momento.' },
    { title: 'Apunta un gasto', text: 'Toca «Gasto», escribe el importe y elige un tag. Al elegirlo, se guarda.', at: '[aria-label="Apuntar gasto"]' },
    { title: 'El rosco', text: 'Cada color es un tag. Toca una porción para ver cuánto pesa.', at: 'ui-donut', when: slices, goal: () => attr('page-home .sum', 'data-picked'), done: 'Eso es. Tócala otra vez y vuelves al total.' },
    { title: 'El rosco', text: 'Cuando apuntes algo, aquí se verá en qué se va. En el centro: lo que entra, lo que sale y lo que queda.', at: 'ui-donut', when: () => !slices() },
    { title: 'Cambia de periodo', text: 'Día, semana, mes o año. Con las flechas, o deslizando el dedo, pasas al anterior.', at: 'period-bar' },
    { title: 'En qué se ha ido', text: 'Cada tag con su parte. Toca uno para ver sus movimientos.', at: 'page-home .cats li' },
    { title: 'Todo se puede deshacer', text: 'Al momento, con «Deshacer», o más tarde en Ajustes, en el histórico de cambios.' },
    { title: 'También sin conexión', text: 'Lo que apuntas se guarda en tu dispositivo y se envía solo cuando vuelve la red. Aquí lo ves.', at: 'sync-badge' },
    { title: 'Cada pantalla tiene el suyo', text: 'Se ofrece una vez. Para verlo de nuevo, entra en Ajustes.', at: 'nav [href="/ajustes"]' },
  ],
  apuntar: [
    { title: 'Apuntar', text: 'Son dos toques: importe y tag. ¿Lo pruebas? No se guarda nada.' },
    { title: 'Escribe el importe', text: 'Toca unas cifras. Es una prueba: al terminar se borran.', at: 'ui-keypad', goal: () => text('page-entry .amount'), done: 'Eso es.' },
    { title: 'Elige un tag', text: 'Al tocarlo se guarda y vuelves a donde estabas. No hace falta nada más.', at: 'page-entry .cats button:not(.many)' },
    { title: 'Más de un tag', text: 'Con «Varios» eliges los que quieras y guardas con el botón.', at: 'page-entry .many' },
    { title: 'Otro día', text: 'Las flechas cambian de día. Si tocas la fecha se abre el calendario, y ahí cambias de mes deslizando.', at: 'date-field' },
    { title: 'Nota', text: 'Es opcional. Después puedes buscar por ella.', at: 'page-entry .note' },
    { title: 'Gasto o ingreso', text: 'Si te has equivocado de botón, cámbialo aquí.', at: 'page-entry .seg' },
  ],
  movimientos: [
    { title: 'Todo lo apuntado', text: 'Para buscarlo, corregirlo o traerlo de otro sitio. ¿Te lo enseño?' },
    { title: 'Busca', text: 'Por nota, por tag o por importe. Mira en todas las fechas.', at: 'page-moves .find' },
    { title: 'Corrige o borra', text: 'Toca uno para modificarlo. Para borrarlo, deslízalo hacia un lado o ábrelo.', at: 'page-moves move-row' },
    { title: 'Varios a la vez', text: 'Márcalos con «Seleccionar» para cambiarles los tags, repartirlos o borrarlos de una vez.', at: 'page-moves .tools button' },
    { title: 'Gastos de grupo', text: 'Trae tu parte de los gastos que compartes en Ogacount.', at: '[aria-label="Sincronizar con Ogacount"]' },
    { title: 'Del banco', text: 'Descarga el fichero de Revolut o de ING y ábrelo aquí. Antes de importar puedes corregir o quitar lo que quieras.', at: 'page-moves [aria-label="Importar del banco"]' },
  ],
  estadisticas: [
    { title: 'Cómo cambia tu gasto', text: 'Doce meses de un vistazo y en qué se nota la diferencia. ¿Te lo enseño?' },
    { title: 'Saldo de hoy', text: 'Todo lo ingresado menos todo lo gastado, desde el principio.', at: 'page-stats .total' },
    { title: 'Elige qué mirar', text: 'Todos los gastos, todos los ingresos o un solo tag.', at: 'page-stats .field' },
    { title: 'Mes a mes', text: 'Toca otra barra para ver ese mes.', at: 'month-bars', goal: () => attr('month-bars [aria-pressed=true]', 'aria-label'), done: 'Eso es. Lo de abajo cambia con él.' },
    { title: 'Compara', text: 'Con el mes anterior o con hace un año. Debajo salen los tags que más han cambiado.', at: '[aria-label="Comparar con"]' },
  ],
  ajustes: [
    { title: 'A tu manera', text: 'Colores, tags, gastos que se repiten y tus datos. ¿Lo repasamos?' },
    { title: 'Colores', text: 'Elige uno y cambia en todos tus dispositivos.', at: 'page-settings .themes' },
    { title: 'Tags', text: 'Crea los tuyos, cámbiales el icono o archiva los que no uses.', at: 'page-settings [href="/tags"]' },
    { title: 'Gastos recurrentes', text: 'El alquiler o las suscripciones se apuntan solos el día que toca.', at: 'page-settings [href="/recurrentes"]' },
    { title: 'Presupuestos', text: 'Ponle un límite al mes a un tag y verás cuánto te queda.', at: 'page-settings [href="/presupuestos"]' },
    { title: 'Histórico de cambios', text: 'Todo lo que se ha hecho, desde cualquier dispositivo. Desde ahí puedes deshacerlo.', at: 'page-settings [href="/historico"]' },
    { title: 'Tutoriales', text: 'Aquí puedes volver a ver cualquiera.', at: '[data-tour="tutoriales"]' },
  ],
};
