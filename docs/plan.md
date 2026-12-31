# Plan de Ogaspendio

Control de gastos personal, al estilo de Monefy, para móvil y ordenador. Estado: **aprobado el 2026-12-26**. El avance está en `docs/progreso.md`.

## Objetivos
1. Apuntar un gasto en tres pasos: «−», importe y categoría.
2. Funcionar igual con y sin conexión, desde la primera versión.
3. Poder deshacer y rehacer cualquier cambio, y no perder nunca un dato.
4. Un usuario por persona, con sus datos en todos sus dispositivos.
5. La misma infraestructura que el resto del ecosistema.
6. Todo comprobado con tests automáticos: sin ellos en verde no se publica nada.
7. Medir cómo se usa de verdad, para mejorar la rapidez con datos.

**Fuera de alcance por ahora:** cuentas compartidas entre usuarios, conexión con bancos, varias monedas y tiendas de aplicaciones.

## Vocabulario
- **Movimiento:** lo que ve el usuario. Un gasto o un ingreso.
- **Operación:** un cambio guardado en el histórico («crear movimiento», «cambiar importe de 12 a 15 €»). Es la «transacción» que se deshace, se rehace y se sincroniza.

## Arquitectura

| Pieza | Decisión | Motivo |
|---|---|---|
| Repo | Reutilizar `ogaspendio`: código actual en la etiqueta `v0`, rama `master` renombrada a `main` y contenido nuevo | Conserva el nombre y el historial. El CI trabaja sobre `main` |
| Interfaz | Angular 22, PWA instalable, gráficos SVG propios | Como `rol-campaing-maker`. Sin CanvasJS ni su marca de agua |
| Datos en el dispositivo | IndexedDB, una base por usuario | La pantalla lee siempre de aquí, nunca espera a la red |
| Servidor | Node 22, Express 5, `node:sqlite` | Como las demás aplicaciones: un solo contenedor |
| Lógica común | Carpeta `shared/`: aplicar, invertir y fusionar operaciones | El mismo código en navegador y servidor: no pueden dar resultados distintos |
| Usuarios | El módulo de `rol-campaing-maker`: scrypt, cookie `HttpOnly`, límite de intentos, administrador y registro que se puede cerrar | Ya está probado. Usuarios propios de esta aplicación |
| Puerto | 4400 | Libre en el servidor |

## Sistema de operaciones

### Qué guarda cada operación
```json
{
  "id": "uuid creado en el dispositivo",
  "version": 1,
  "grupo": "uuid común a los cambios que van juntos",
  "tipo": "editar",
  "entidad": "movimiento", "entidadId": "uuid",
  "antes":   { "importe": 1200 },
  "despues": { "importe": 1500 },
  "marca": "reloj lógico + dispositivo",
  "deshaceA": null
}
```
Los importes van en céntimos y las fechas como `AAAA-MM-DD`. Los saldos **no se guardan**: se calculan a partir de los movimientos, así que nunca hay que fusionarlos.

### Movimiento inverso

| Operación | Inversa |
|---|---|
| Crear | Borrar |
| Borrar (marca de borrado, no elimina) | Restaurar |
| Editar `antes → despues` | Editar `despues → antes` |
| Grupo | Las inversas, en orden contrario |

La inversa se obtiene intercambiando `antes` y `despues`.

### Deshacer y rehacer
- **El histórico solo crece.** Deshacer añade la operación inversa; rehacer deshace esa inversa. Así llega a los demás dispositivos como un cambio más.
- **Deshacer rápido:** aviso «Gasto guardado · Deshacer» y Ctrl+Z / Ctrl+Mayús+Z. Recorre lo hecho en ese dispositivo.
- **Deshacer desde el histórico:** cualquier operación, de cualquier dispositivo.
- **Si el campo ha cambiado después,** no se pisa en silencio: se muestra el valor actual y el que quedaría, y decide el usuario.

### Cola sin conexión
Las operaciones pendientes van en una **cola** (la primera en entrar es la primera en salir), no en una pila: hay que enviar «crear» antes que «editar». La pila se usa para deshacer.

1. La operación, el dato cambiado y la entrada en la cola se guardan en una sola transacción de IndexedDB. O se guarda todo o nada.
2. Al haber conexión se envían por lotes, en orden. Si falla la red, se reintenta con esperas crecientes.
3. El servidor aplica cada grupo en una transacción de SQLite. Un `id` repetido se reconoce y no se aplica dos veces.
4. El dispositivo pide lo nuevo desde la última posición recibida.
5. Una operación sale de la cola solo cuando el servidor la confirma.

**Cuándo sincroniza:** al abrir, al volver a la aplicación, al recuperar la red, después de cada cambio y cada cierto tiempo mientras está abierta. No depende de la sincronización en segundo plano, que Safari no ofrece.

### Fusión entre dispositivos

| Caso | Resultado |
|---|---|
| Cambios en movimientos distintos | Se conservan todos |
| Mismo movimiento, campos distintos | Se combinan |
| Mismo campo | Gana el cambio más reciente. El otro queda en el histórico, se avisa y se recupera con un toque |
| Uno borra y otro edita sin saberlo | Se conserva el movimiento editado y se avisa |
| Mismo gasto apuntado a mano en dos dispositivos | Se conservan los dos: pueden ser reales |

Cada campo guarda la marca de su último cambio, y por eso el resultado es el mismo sea cual sea el orden de llegada. La marca es un reloj lógico, para que una hora mal puesta no gane siempre; el servidor corrige las que vienen adelantadas.

### Ante fallos

| Fallo | Respuesta |
|---|---|
| Se cierra la aplicación al guardar | No queda nada a medias |
| Se corta la red tras enviar | Se reenvía; el `id` evita duplicados |
| El servidor rechaza una operación | Se aplica su inversa en el dispositivo, junto a las que dependían de ella, y pasa a «Con problemas» para revisarla. El resto de la cola sigue |
| Caduca la sesión | Se sigue apuntando. La cola espera a que se vuelva a entrar |
| Se cierra sesión con cambios pendientes | Aviso antes de borrar los datos del dispositivo |
| Dos pestañas abiertas | Solo una sincroniza; la otra se actualiza sola |
| Versión antigua de la aplicación | Las operaciones llevan versión y el servidor sabe convertirlas |
| El navegador borra los datos locales | Se pide almacenamiento persistente. Lo sincronizado se recupera; lo pendiente se pierde, por eso el contador de pendientes está siempre visible |

## Interfaz
- **Inicio:** mes actual, dónut por categorías con ingresos, gastos y saldo en el centro, y dos botones grandes, «−» y «+». Deslizar cambia de mes.
- **Apuntar:** teclado numérico propio y rejilla de categorías; tocar la categoría guarda. Fecha de hoy por defecto. Nota y otra fecha son opcionales.
- **Lista:** agrupada por día, con búsqueda. Deslizar para borrar, sin preguntar, porque se puede deshacer.
- **Ordenador:** resumen y lista a la vez, y atajos de teclado.
- **Estado de sincronización:** discreto. «Al día», «3 pendientes» o «Sin conexión».
- **Temas:** seis paletas (claras y oscuras) y modo automático según el sistema. Se guardan en la cuenta. Contraste AA comprobado con tests, como en `rol-campaing-maker`.
- **Antes de programarla:** maqueta con dos o tres estilos para que elijas.

## Analítica de uso
Responde a: cuánto se tarda en crear o modificar un gasto, qué camino de toques se sigue, qué campos se rellenan y dónde se abandona. Es propia: nada sale hacia terceros.

### Qué se registra
Cada vez que se abre el formulario empieza un **intento**, con estos pasos:

| Paso | Ejemplo de dato |
|---|---|
| Inicio | Crear o modificar, gasto o ingreso, desde qué pantalla |
| Toque en un control | Qué control, no qué valor |
| Campo rellenado, corregido o vaciado | Qué campo y cuántas veces |
| Final | Guardado, cancelado o abandonado |
| Después | Si se deshizo o se corrigió en los minutos siguientes |

También el tipo de dispositivo, si había conexión y la versión de la aplicación. El tiempo se detiene cuando la aplicación pasa a segundo plano.

**Nunca se registran** importes, notas, nombres de categorías ni de cuentas. Una lista cerrada de eventos y campos, validada en el servidor, rechaza todo lo demás.

### Cómo se guarda
- Cola propia en el dispositivo, **separada de la de operaciones**: un fallo de analítica no puede retrasar ni bloquear un gasto. Tiene un límite y, si se llena, descarta lo más antiguo.
- Funciona sin conexión. Los eventos repetidos se reconocen por su identificador.
- Cada usuario puede desactivarla en su cuenta. Con pocos usuarios, los datos no son realmente anónimos: se explica en esa pantalla.
- El detalle se borra a los 180 días; quedan los totales por día.

### Panel (solo administrador)
- Tiempo de creación y de modificación: mediana y percentil 90, por dispositivo y por versión.
- Toques por gasto, frente al objetivo de tres pasos.
- Caminos más habituales y porcentaje de cada uno.
- Uso de cada campo opcional: lo que casi nadie rellena se puede esconder.
- Abandonos por paso, y gastos corregidos o deshechos justo después de guardar.

## Tests automáticos
Cada tarea incluye sus tests. Cada fallo que se corrija empieza por un test que lo reproduzca.

| Nivel | Qué comprueba | Cuándo |
|---|---|---|
| Unitarios | Reglas de importes, fechas, saldos y permisos | Cada PR |
| Propiedades | Secuencias aleatorias de operaciones: inversa, rehacer, fusión en cualquier orden, sin duplicados | Cada PR; versión larga cada noche. Si falla, muestra la semilla para repetirlo |
| Mutación | Introduce errores a propósito en `shared/` y exige que algún test los detecte | Cada noche |
| API | Sesiones, aislamiento entre usuarios, lotes repetidos y operaciones inválidas | Cada PR |
| Migraciones | Una base con datos de cada versión anterior se actualiza sin perder nada | Cada PR |
| De extremo a extremo | Los recorridos completos con Playwright, en tamaño móvil y ordenador, con Chromium y WebKit | Cada PR |
| Fallos | Cortes de red, respuestas perdidas, cierre a mitad de guardado, dos dispositivos y dos pestañas | Cada PR |
| Accesibilidad y aspecto | Contraste de todos los temas, uso con teclado y comparación de capturas | Cada PR |
| Imagen Docker | El contenedor arranca, responde y deja crear un gasto, con el sistema de ficheros de solo lectura | Antes de publicar |

**Condiciones para fusionar:** todos los de PR en verde y cobertura mínima del 90 % (95 % en `shared/`). `main` protegida para que GitHub lo exija. WebKit en Linux se parece a Safari, pero no lo sustituye: el iPhone hay que probarlo a mano.

## Historial en la wiki
- Proyecto nuevo **`ogaspendio`** en la wiki, con las páginas de explicación, técnica, plan y progreso, y una nueva: **«Historial de cambios»**.
- Una entrada por PR fusionado: fecha, tarea, título, resumen, capturas y enlace al PR. Sale del apartado «Resumen para la wiki»; el CI falla si está vacío.
- **Publicación automática desde el servidor.** GitHub no alcanza la wiki, que solo está en la red local, así que el workflow `wiki-history` no sirve. Un temporizador consulta cada 15 minutos los PR fusionados y publica los que falten. Repetirlo no duplica: la wiki identifica cada entrada por su PR.
- Las capturas las generan los tests de extremo a extremo.
- El publicador tiene sus propios tests contra una wiki de prueba. Si falla, lo reintenta en la siguiente pasada.

## Infraestructura
- Docker multietapa, usuario sin privilegios, sistema de ficheros de solo lectura y volumen `ogaspendio-data`.
- CI con `ecosystem-workflows`: tests → prueba de la imagen → imagen en GHCR → Watchtower la instala (04:00 o desde el control-panel).
- Antes de cada migración, el servidor guarda una copia de la base de datos: Watchtower actualiza sin nadie delante.
- La PWA avisa de que hay versión nueva y no recarga a mitad de un apunte.
- Añadir el contenedor y el volumen a `scripts/backup.sh`, el proyecto como submódulo de `ecosystem` y sus páginas a la wiki.

### HTTPS: requisito previo
Una PWA solo funciona sin conexión con un certificado **reconocido** por el navegador. El autofirmado de `rol-campaing-maker` no sirve.

**Propuesta: `tailscale serve`**, que da una dirección `https://<máquina>.<red>.ts.net` sin abrir puertos. MagicDNS ya está activo; los certificados HTTPS, no. Consecuencias:
- Cada dispositivo necesita Tailscale para sincronizar. Para apuntar, no.
- El nombre de la máquina y el de la red quedan en un registro público de certificados. Los datos no.

Conviene fijar esta dirección al principio: si cambia, hay que reinstalar la aplicación en cada dispositivo y sincronizar antes lo pendiente.

## Tareas
Una rama, una issue y un PR por tarea. Por decisión del propietario, los PR de este plan se fusionan solos cuando el CI está en verde.

### Hito 1 · Cimientos
| Tarea | Qué | Terminada cuando |
|---|---|---|
| T01 | Base: estructura, usuarios, administración, Docker, CI, condiciones de tests, publicador de la wiki y HTTPS | Entras desde el móvil por HTTPS, un test en rojo impide publicar y el PR fusionado aparece solo en «Historial de cambios» |
| T02 | Motor de operaciones en `shared/` | Tests con miles de secuencias aleatorias: aplicar una operación y su inversa deja todo igual, y cualquier orden de llegada da el mismo resultado |
| T03 | Datos en el dispositivo: IndexedDB, cola, deshacer y rehacer | Cerrar a mitad de guardado no deja datos a medias |
| T04 | Sincronización y fusión en el servidor | Dos navegadores editan sin red y acaban iguales. Enviar dos veces no duplica. Un usuario no accede a datos de otro |

### Hito 2 · Uso diario
| Tarea | Qué | Terminada cuando |
|---|---|---|
| T05 | Estilo visual y temas | Todas las paletas cumplen AA. El propietario delegó la elección del estilo: se puede cambiar después |
| T06 | Apuntar gastos e ingresos | Tres pasos, también en modo avión |
| T16 | Registro de intentos: pasos, tiempos, cola propia y opción de desactivarla | Un recorrido grabado por Playwright produce exactamente los pasos y tiempos esperados. Un importe o una nota se rechazan |
| T07 | Inicio: dónut, saldo y periodos (día, semana, mes, año) | Los totales cuadran al céntimo con la lista |
| T08 | Lista, búsqueda, edición y categorías | Todo se puede deshacer. Una categoría en uso se archiva, no se borra |
| T09 | PWA: instalación, apertura sin red y actualizaciones | Instalada en tu Android y en el ordenador; abre en modo avión |
| T10 | Histórico, avisos de fusión y operaciones con problemas | Se puede deshacer un cambio hecho en otro dispositivo |

**Aquí ya puedes sustituir a Monefy.** Recomiendo usarla dos semanas antes de seguir.

### Hito 3 · Completar
| Tarea | Qué | Nota |
|---|---|---|
| T11 | Importar el CSV de Monefy y exportar | La importación es un grupo: se deshace entera |
| T12 | Cuentas y transferencias | Una transferencia es un solo movimiento con origen y destino |
| T13 | Gastos recurrentes | Identificador fijo por regla y fecha: dos dispositivos sin red no lo duplican |
| T14 | Presupuestos por categoría | Avisos al acercarse al límite |
| T15 | Estadísticas | Comparar meses y evolución por categoría |

### Hito 4 · Analítica
El registro (T16) se adelanta a después de T06 para tener datos desde las primeras semanas.

| Tarea | Qué | Terminada cuando |
|---|---|---|
| T17 | Panel de administración | Con datos de prueba conocidos, medianas, caminos y abandonos coinciden con el resultado calculado a mano |
| T18 | Mejoras según lo medido | Con al menos dos semanas de datos: una propuesta con cifras de antes y después |

### Añadido después
| Tarea | Qué | Terminada cuando |
|---|---|---|
| T19 | Tutorial de primera vez: tres pasos, una frase cada uno | Sale solo la primera vez, en cualquiera de los dispositivos de la cuenta, y se puede saltar |
| T20 | Importar bien los importes de Monefy con millares | Un fichero con importes como `1.234.56` se importa sin filas rechazadas |
| T21 | Tags en lugar de categorías, varios por movimiento | Nadie pierde su categoría, ni en el servidor, ni en el dispositivo, ni en lo que estaba por enviar |
| T22 | Selección múltiple y etiquetado rápido | Lo que llega sin tags se etiqueta con un toque cada uno, agrupado por nota |
| T23 | Repartir gastos en Ogacount | Uno o varios a la vez; aquí queda solo mi parte y se puede volver atrás |
| T24 | Sincronizar con Ogacount | Trae mi parte de lo que pagan otros, sin duplicar |
| T25 | Importar de Revolut y de ING | Se elige qué entra; dos ficheros que se solapan no duplican |
| T26 | Inicio: botones iguales, dónut más grueso y resumen en el centro | Tocar una porción enseña su detalle y tocarla otra vez vuelve al general |
| T27 | Teclado de importes sin operaciones | Tres columnas: cifras, coma y borrar |
| T28 | Todas las cuentas son una: sin tipo de pago ni traspasos | Ninguna pantalla pregunta por la cuenta y el saldo no cambia |
| T29 | Calendario propio | Se cambia de mes desplazando y no queda ninguno del navegador |
| T30 | Rediseño visual | El propietario elige entre varias propuestas y la elegida está en todas las pantallas |
| T31 | Tutorial sobre la propia aplicación | Cada pantalla ofrece el suyo una vez, sobre los controles de verdad |
| T32 | Aplicación para Android | Se instala, funciona sin conexión y se actualiza encima |
| T33 | Abrir con Ogaspendio el fichero del banco | Se revisa, se edita y se importa desde el propio fichero |

Las cuentas y las transferencias de T12 desaparecen de la interfaz en T28.

Las categorías de las tareas anteriores a T21 son ahora tags: donde este plan dice «categoría», léase «tag».

## Riesgos
| Riesgo | Cómo se reduce |
|---|---|
| La sincronización es la parte difícil y un fallo afecta a dinero | Se hace primero y sin interfaz, con tests aleatorios y cortes de red simulados |
| Cambiar el formato de las operaciones más adelante | Versión en cada operación desde el primer día |
| El iPhone borra datos de webs sin uso | Instalar la aplicación y sincronizar al abrir. Falta probarlo en un iPhone real |
| Tantos tests hacen lento el CI | Lo largo va de noche y los de extremo a extremo se reparten en paralelo |
| La analítica molesta o recoge de más | Lista cerrada de datos, sin contenido, y se puede desactivar |
| El histórico crece | Son textos pequeños. Si hiciera falta, un dispositivo nuevo recibe el estado actual y el histórico bajo demanda |

## Pendiente de tu parte
1. Aprobar que se sustituya el contenido del repo `ogaspendio`.
2. Activar *HTTPS Certificates* en la consola de Tailscale (apartado DNS).
3. Elegir el estilo visual en T05.
4. Para T11, un CSV exportado de Monefy. No se sube al repo, que es público.
