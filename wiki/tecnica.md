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

## Sincronización
Cada dispositivo envía lo pendiente en orden y recibe lo que han hecho los demás desde la última vez. Un grupo de cambios entra entero o no entra.

- **Respuesta perdida:** se reenvía y el servidor reconoce lo repetido.
- **Cambio rechazado:** se retira del dispositivo, junto a lo que dependía de él, y se avisa. El resto sigue.
- **Hora mal puesta:** el dispositivo corrige sus marcas antes de enviar.
- **Comprobación:** tres dispositivos con cortes, respuestas perdidas y envíos repetidos al azar contra el servidor real.

## Apuntar
Importe y tag: al tocar el tag se guarda. Con «Varios» se eligen los que hagan falta y se guarda con el botón. La fecha es hoy y la nota es opcional. El teclado solo tiene cifras, coma y borrar, y también escucha el del ordenador. Un test cuenta los toques para que sigan siendo tres.

## Tutorial
Cada pantalla principal tiene el suyo: inicio, apuntar, movimientos, estadísticas y ajustes. Oscurece todo menos el control del que habla, que es el de verdad, y en los pasos de práctica se puede tocar. Se ofrece una sola vez y se puede rechazar ese o todos; desde Ajustes se repite cualquiera.

- **Los pasos son datos** (`frontend/src/app/tour/steps.ts`): título, texto, a qué señalan y, si se practica, qué valor cambia al conseguirlo. Señalan por selector: si se cambia el nombre de un control, hay que revisarlos. Una prueba recorre todos los pasos de todas las pantallas y falla si alguno no se encuentra, si la tarjeta lo tapa o si se sale de la pantalla.
- **Cuándo se ofrece** (`tour.ts`): con los datos al día, porque antes no se sabe si ya se vio en otro dispositivo, y solo si no se ha empezado a hacer nada. No interrumpe a quien ya está apuntando.
- **Dónde se guarda**: en las preferencias de la cuenta (`tours`), que se sincronizan. «Deshacer» no lo tiene en cuenta.
- **Practicar no deja rastro**: lo que se teclea al apuntar se borra al terminar, no se guarda ningún movimiento y no cuenta en la medición de uso.
- **Teclado y lector de pantalla** (`tour-view.ts`): lo de detrás queda inerte salvo para practicar, el foco va a la tarjeta y vuelve a su sitio al cerrar. Escape y el botón «atrás» de Android lo cierran.

![Invitación y pasos de práctica](capturas/T31-tutorial.png)

## Medición de uso
Cada vez que se abre la pantalla de apuntar se graba un intento: qué controles se tocan, en qué orden, cuánto se tarda y cómo acaba. También si justo después se deshace o se corrige.

- **Qué no se guarda:** importes, notas, qué cifras se pulsan ni nombres. El servidor solo admite una lista cerrada y rechaza el resto.
- **No estorba:** tiene su propia cola, separada de la de los datos, y ningún fallo suyo llega a quien apunta.
- **El tiempo se detiene** con la aplicación en segundo plano.
- **Se puede desactivar** en «Mi cuenta». El detalle se borra a los 180 días y quedan totales por día, sin usuario.

## Resumen
Los totales, el saldo y los porcentajes se calculan al momento a partir de los movimientos, en céntimos enteros. Un test con datos aleatorios comprueba que cuadran con la lista, se agrupen como se agrupen. El centro del dónut enseña ingresos, gastos y lo que queda en el periodo; la letra se encoge para que quepan, y una prueba mide que ninguna esquina pise el dibujo. Tocar una porción enseña su tag, y tocarla otra vez o tocar fuera vuelve al general. Con ratón basta con señalar.

### El fondo
El fondo repite el dibujo del rosco: tres bandas concéntricas que salen de él y se apagan. En el inicio nacen del propio rosco y se mueven con él; al apuntar, del importe, teñidas de rojo o de verde según sea gasto o ingreso; en el resto de pantallas, de la esquina. Son degradados de CSS, sin imágenes.

Las bandas mezclan dos colores que cada tema ya tenía (`--raised` y `--bg`), así que un tema nuevo no tiene que definir nada. Una prueba calcula el contraste AA sobre todos ellos y sobre los fondos teñidos, y otra comprueba que las bandas no ensanchan la página. El borde de las tarjetas se dibuja por dentro para no quitar sitio a lo que se toca.

![Inicio y apuntar, de día y de noche](capturas/T30-retoque.png)

## Tags
Cada movimiento lleva los tags que se quieran (`movement.tags`, en orden: el primero da el icono y el color). Un movimiento con varios cuenta entero en cada uno al filtrar, en los presupuestos y en las estadísticas; los totales se calculan de los movimientos, así que no lo cuentan dos veces.

Hasta la versión 2 del formato había una sola categoría. El paso está en `shared/src/upgrade.js` y lo usan los dos lados: el servidor en su migración `005` (con copia previa) y el dispositivo al abrir su base, también con lo que tenía por enviar. Convierte el histórico entero, así que lo antiguo se sigue leyendo y deshaciendo. Un test comprueba que convertir y aplicar da lo mismo que aplicar y convertir. El servidor no habla con un dispositivo de otra versión (error 426): le pide que se actualice, y mientras tanto lo suyo espera en su cola.

## Lista y tags
La búsqueda mira nota, tags e importe en todas las fechas, sin distinguir tildes. Deslizar borra sin preguntar, porque todo se puede deshacer. Un tag con movimientos se archiva: deja de salir al apuntar y sus movimientos lo conservan.

## Etiquetar varios a la vez
En Movimientos, «Seleccionar» convierte las líneas en casillas. Las acciones solo tocan lo elegido que está a la vista: al buscar o cambiar de mes, lo que deja de verse deja de contar. En la ventana de tags solo cambia lo que se toca; el resto de los tags de cada movimiento se conserva.

«Etiquetar» (`/etiquetar`) recorre lo que no tiene tags, y con `?tag=` lo que ya lleva uno, para cambiarlo. Junta los que tienen la misma nota sin contar números ni signos, porque los bancos añaden códigos distintos al mismo comercio. Un toque etiqueta el grupo y pasa al siguiente. Las sugerencias salen de lo ya etiquetado (`shared/src/suggest.js`), en el propio dispositivo: primero la misma nota, luego palabras en común y después lo más usado. Cada paso es un solo cambio y se deshace de una vez.

## Repartir con Ogacount
Un gasto, o varios elegidos en Movimientos, se manda a un grupo de Ogacount. Allí queda entero y pagado por uno mismo; aquí, `amount` pasa a ser solo la parte propia, que es lo que cuenta en saldos, presupuestos y estadísticas. El total va en `whole` y el gasto de allí, en `shared` («grupo/gasto»). El importe de un gasto repartido no se modifica aquí: lo decide Ogacount, y la parte propia se lee siempre de él. «Dejar de repartir» lo borra allí y aquí lo devuelve entero.

El navegador habla solo con este servidor, que hace de intermediario (`backend/src/ogacount.js`). Se entra una vez con la cuenta de Ogacount: se guarda la llave de esa sesión y nunca la contraseña. La dirección de Ogacount la fija quien administra (`OGACOUNT_URL`), así que nadie puede hacer que el servidor se conecte a otro sitio.

El identificador del gasto sale del usuario y del movimiento (`shared/src/ogacount.js`). Si la red se corta a mitad, repetir el envío encuentra el gasto ya creado y no lo duplica. Los movimientos los cambia el dispositivo con el motor de siempre. «Deshacer» no actúa sobre un reparto, porque también cambiaría algo fuera de aquí.

### Sincronizar
«Sincronizar», en Movimientos y en Ajustes, deja lo de aquí como está en Ogacount (`planSync`). Una vez elegida la fecha, también se hace sola al abrir la aplicación o volver a ella: como mucho cada 5 minutos, y después de ponerse al día con este servidor, para no pisar lo hecho en otro dispositivo. La automática no cambia de pantalla ni cuenta fallos. Trae la parte propia de cada gasto, sin tags y desde la fecha elegida, y después abre «Etiquetar». Los pagos entre personas no se traen: solo saldan cuentas.

- El identificador del movimiento sale del gasto, así que repetirla, o hacerla desde dos dispositivos, no duplica.
- Lo que salió de aquí se reconoce y no llega dos veces. Si el enlace se perdió porque se cortó la red o se deshizo desde el histórico, se recupera.
- Lo que allí se pagó en otra moneda llega en euros, con el cambio que se guardó con el gasto.
- De lo ya traído solo se sigue el importe. La nota, la fecha y los tags son de aquí.
- Si un gasto se borra allí, el que se trajo se borra aquí. Si era uno repartido desde aquí, vuelve a contar entero.
- Lo que se borra aquí no vuelve solo. «Volver a traerlos» lo recupera.

Las pruebas usan un Ogacount simulado (`backend/test/ogacount-falso.js`). Con `OGACOUNT_REAL=<dirección>`, las del servidor corren contra uno de verdad, y así se comprueba que el simulado se le parece.

## Instalación y uso sin red
Al abrirla por https, el navegador guarda la aplicación entera y desde entonces se abre sin conexión. El service worker no toca la API: los datos los lleva la sincronización. Cuando hay versión nueva se avisa y solo cambia al aceptarlo, nunca a mitad de un apunte: si hay varias pestañas, las que tengan algo a medias esperan a terminarlo.

## Aplicación de Android
Es la misma interfaz dentro de una APK, con [Capacitor](https://capacitorjs.com) y un poco de Kotlin (`android/`). Resuelve lo que la web no puede sin https: instalarse y abrirse sin red. Cómo se instala: [Instalar y actualizar](instalar.md).

- **Acceso.** Pregunta la dirección del servidor. No usa cookie: recibe una llave propia que va en cada petición, y en *Mi cuenta* se ve cada dispositivo y se puede retirar. Sin cifrar solo se admite dentro de casa o en Tailscale.
- **Peticiones.** Las hace Android, no la interfaz (`core/api.ts`): así el servidor no tiene que admitir páginas de otro origen. El resto de la sincronización es la de siempre.
- **Barras y «atrás».** La interfaz ocupa toda la pantalla y Android le dice qué tapan sus barras (`ScreenPlugin.kt`). El botón «atrás» se lo pregunta a ella (`ogaBack`, en `app.ts`): cierra lo abierto, vuelve de pantalla o deja la aplicación en segundo plano.
- **Versiones.** Cada cambio fusionado publica una APK firmada con un número mayor que la anterior; si la firma o el número no cuadran, no se publica. El servidor dice cuál es la última y la aplicación avisa.
- **Pruebas.** Lo que depende de la interfaz se prueba en el navegador con un Android simulado (`androidApp`, en `e2e/helpers.ts`). Lo que depende de Android, en un móvil emulado en cada PR (`android/pruebas`): instalar encima, modo avión, barras, «atrás» y guardar ficheros.
- **Desarrollo.** No hace falta instalar nada: `scripts/android.sh scripts/apk.sh debug 1` compila, `scripts/android.sh movil` arranca el móvil emulado y `scripts/android.sh android/pruebas/correr.sh` lo prueba.

## Histórico
Se lee y se deshace por grupos: una importación de mil movimientos es una sola línea. Junta lo del servidor con lo del dispositivo y dice desde dónde se hizo cada cambio. Si se deshace algo que otro cambió después, se enseñan los dos valores y se pregunta.

## Importar y exportar
Busca las columnas por su nombre, así que admite el CSV de Monefy y el propio, con coma o punto decimal. Un separador seguido de tres cifras es de millares: Monefy usa el mismo signo para las dos cosas. Antes de aplicar nada enseña cuántos movimientos y tags creará. Si el fichero tiene varias cuentas, se juntan en una; los traspasos entre ellas se cuentan y no entran, porque no cambian el total. En el CSV propio, varios tags van separados por una barra vertical. Cada fila tiene un identificador que sale de su contenido: repetir la importación no duplica. Todo entra como un solo cambio y se deshace de una vez.

### Del banco
«Importar del banco» (`/banco`) lee los ficheros de Revolut y de ING, y cualquiera con columnas de fecha, descripción e importe. Todo ocurre en el dispositivo: al servidor solo llega lo que se elige.
- **Lectura** (`shared/src/sheet.js`). Reconoce el formato por el contenido: `.xlsx`, `.xls` antiguo, tabla HTML con nombre de Excel o CSV. Sin dependencias: abre el ZIP con `DecompressionStream` y el `.xls` siguiendo su formato binario. Los ficheros de prueba los han escrito otras bibliotecas, con datos inventados.
- **Reconocimiento** (`shared/src/bank.js`). Busca la fila de cabecera, en español o en inglés. No entra lo pendiente, lo anulado ni lo que está en otra moneda, y se dice cuántos son. La comisión se suma al gasto.
- **Sin duplicar.** El identificador sale de fecha, hora (o saldo, si no hay hora), importe y texto, así que es el mismo venga de Excel o de CSV. Dos pagos idénticos se numeran.
- **Corregir antes.** De cada movimiento se puede cambiar el importe, la fecha, la nota, el tipo y los tags, o quitarlo de la lista. Entra con el identificador del fichero, así que lo corregido tampoco se duplica al repetirlo.
- **Desde el banco.** En Android, Ogaspendio sale al abrir o compartir un CSV o un Excel. `FilesPlugin.kt` lee el fichero una sola vez y se lo pasa a la interfaz; si no se ha entrado aún, espera (`core/incoming.ts`).
- **Dispositivo nuevo.** La lista espera a la primera sincronización: sin los datos no sabría qué está repetido.
- **Sin marcar.** Lo que parece ya apuntado (mismo importe, hasta tres días de diferencia; cada movimiento tapa una sola fila), los traspasos entre cuentas propias y lo que se importó y se borró.
- **Deshacer.** Si de un fichero no queda nada, se entiende que se deshizo la importación y se propone como la primera vez. Lo recuperado vuelve como estaba.

![Lista antes de importar](capturas/T25-banco.png)

## Calendario
`ui/calendar.ts` es una sola cinta de semanas: se cambia de mes desplazando, sin botones, y una línea escalonada separa un mes del siguiente. Detrás de cada día, una burbuja crece con lo gastado; el total del mes está en la cabecera. Al tocar el nombre del mes se alejan los años, para saltar a cualquiera. Con teclado: flechas, Inicio, Fin y Re/Av Pág (con Mayúsculas, un año).

Solo se pintan las semanas a la vista y unas pocas de margen, así que da igual lo lejos que se llegue. Las cuentas de semanas y meses están en `shared/src/calendar.js`. `ui/date-field.ts` es el campo que lo abre; ninguna pantalla usa el calendario del navegador. En los tests, `pickDate(page, 'Fecha', 'AAAA-MM-DD')`.

![Calendario](capturas/T29-calendario.png)

## Una sola cuenta
Todo el dinero es una sola cuenta: no se pregunta con qué se paga ni se apuntan traspasos. «Saldo hoy», en Estadísticas, es todo lo ingresado menos todo lo gastado, sin contar lo apuntado con fecha futura.

Por dentro, cada movimiento conserva su campo `account`, siempre con el mismo valor (`DEFAULT_ACCOUNT`). Así no hace falta convertir nada: los movimientos de cuando había varias cuentas se leen y se deshacen igual, y al modificarlos conservan la suya. Los traspasos antiguos siguen guardados, pero `core/data.ts` no los enseña.

## Recurrentes
Una regla (`rule`) dice qué se repite y cuándo. Tras cada intento de sincronizar, el dispositivo crea los movimientos que ya tocan (`shared/src/repeat.js`).
- **Sin duplicados.** El identificador sale de la regla y la fecha, así que dos dispositivos sin red crean el mismo movimiento.
- **Sin pisar nada.** Su marca de tiempo es fija y antigua: crearlo tarde no cambia lo corregido ni recupera lo borrado. Si dos dispositivos lo crean con valores distintos, el desempate es igual en todos.
- **Cambios de calendario y pausas.** `from` indica desde cuándo se apunta: al cambiar las fechas o reanudar no se rellena el pasado.
- **Reloj adelantado.** Lo apuntado antes de tiempo se retira cuando el servidor corrige la hora.

## Presupuestos
Un límite mensual por tag (`budget`), con identificador fijo para que dos dispositivos no lo dupliquen. Lo gastado se calcula de los movimientos (`shared/src/budget.js`). Se avisa desde el 80 % del límite, al apuntar y en el inicio.

## Estadísticas
Doce meses en barras y comparación con el mes anterior o con el mismo mes del año pasado (`shared/src/trends.js`). El mes en curso se compara hasta el mismo día del otro, y la media solo cuenta los meses terminados desde el primer gasto. Los mismos datos están en una tabla.

## Panel de uso
`GET /api/admin/usage` resume la medición con `backend/src/usage-report.js`, una función sin base de datos que se comprueba contra un resultado calculado a mano. Tiempos, toques y campos salen de lo guardado; los abandonos, de lo que no llegó a guardarse. Los percentiles son siempre valores que han ocurrido. No devuelve usuarios ni intentos sueltos.
