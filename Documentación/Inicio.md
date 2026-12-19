# Tezcatl 2.0

Esta copia de desarrollo reúne siete pantallas, el mando de Habitación y los módulos de video y música. El servicio permanece desactivado. No incluye datos ni credenciales.

## Comprobación local

Usa Node.js 26.13.0 y conserva juntas las carpetas App, Pruebas y Ejemplos. No hay paquetes que descargar. Desde App ejecuta `npm test` o desde Público ejecuta `node Pruebas/ejecutar.mjs`. Si el equipo bloquea las conexiones al bucle local, ejecuta `node Pruebas/ejecutar.mjs --sin-red` desde Público. Esta opción sustituye el transporte HTTP por eventos y flujos en memoria y deshabilita la red en los procesos de prueba. No verifica los sockets reales. Cada archivo de pruebas se ejecuta en un proceso distinto que usa un directorio temporal y servidores simulados de ese proceso. La última comprobación arranca tres procesos sucesivos, simula una actualización y vuelve al código anterior conservando una escritura posterior. Los temporales se retiran al finalizar.

Las pruebas cubren HTTP local, lógica y simulaciones de clientes. Quedan fuera las cuentas, los televisores, los permisos reales y las conexiones a otros proyectos. Nunca se debe iniciar la aplicación para ejecutar la suite.

## Organización

- `App/server.mjs` sirve el inicio, Cocina, Comedor, Sala, TVSnes, TVViejo, TVHabitacion, Gimnasio y el mando. Los archivos estáticos residen en `App/public`.
- `App/nesfliz*.mjs` y `App/public/nesfliz.*` forman una sola copia de trabajo. El servidor mantiene la sesión común. El progreso por título se conserva aparte. Jellyfin proporciona el catálogo y el contenido. Al entrar, el cliente se incorpora a la sesión vigente y respeta su pausa. Volver al catálogo solo cierra el reproductor local. «Continuar» permite reincorporarse. Los controles explícitos de pausa, reproducción y detención siguen actuando en la sesión común.
- You(my)Tube mantiene su propia colección. Takeout importa en un solo sentido. Videoteca administra archivos locales. Cada módulo conserva su historial.
- `App/webos` contiene la interfaz de inicio, los recursos con sus créditos y una función que prepara una configuración en memoria. Los anfitriones .invalid son de ejemplo. No se incluyen instaladores ni se controla ningún equipo.
- `App/integraciones` incluye el adaptador de comidas pendientes. La instalación del adaptador en otros proyectos se gestiona por separado.

## Configuración de una instalación futura

La plantilla `Ejemplos/tezcatl.ejemplo.json` usa datos ficticios y puerto cero a propósito. El proceso normal requiere habilitación explícita, una configuración local válida y un puerto asignado. Nunca guardes perfiles, historiales, exportaciones, direcciones de equipos, claves ni tokens en Público.

El servidor 2.0 obtiene la configuración de `Privado/Instalación/Configuración/tezcatl.config.json` y el estado de `Privado/Instalación/Datos`. En pruebas se usan rutas absolutas desechables. La inicialización de Nesfliz requiere una URL, un identificador de usuario y un token de Jellyfin. Los ensayos usan valores simulados. Las agrupaciones opcionales se configuran en `nesfliz.seriesAnime` con el orden de episodios de cada instalación. El token de Quipu se resuelve junto a la configuración. Arcade requiere una ruta absoluta explícita. Configura las demás integraciones de forma independiente antes de cualquier puesta en servicio.

Para actualizar el código, conserva Privado completo. Comprueba los recursos, rutas, origen web, permisos y dispositivos antes de cambiar de instalación. Evita dos escritores sobre los mismos datos.

## Gimnasio · TVGym

Abre **Gimnasio** desde el selector de Tezcatl o entra directamente en `/tvgym` o `/tvgym/`. Pulsa OK para habilitar el sonido. Las flechas y OK recorren los controles musicales. El botón de menú abre la Biblioteca y Atrás vuelve de la Biblioteca a la rutina. **‹ Tezcatl** regresa al selector.

El celular dirige Ocelotl y registra las series. La TV muestra fuerza, carrera, descansos y el resumen de fuerza. La conexión usa eventos de servidor y una lectura de respaldo cada dos segundos. Una señal antigua o una desconexión conserva la última rutina. El resumen exige el paso de activa a inactiva con alguna serie hecha. Caduca a las tres horas o al entrar en otra sesión.

### Música al cambiar de dirección

El navegador distingue las sesiones por protocolo, nombre de servidor y puerto. Al entrar por otra dirección, puede pedirte que vuelvas a conectar Navidrome. Conserva el acceso anterior mientras compruebas el nuevo.

1. Pulsa **OK** y abre **♫ Biblioteca** con el botón de menú. Si falta la conexión, se abre el formulario de Cimarrón.
2. Usa arriba y abajo para recorrer los campos. En un campo de texto, izquierda y derecha mueven el cursor. Elige **Mantener sesión** solo en un equipo de confianza y confirma con **Conectar**.
3. Pulsa **Atrás** para cerrar el formulario y otra vez para volver a la rutina. Si ya estabas conectado, el menú abre directamente la Biblioteca.

El aviso refleja lo que informa el reproductor. Comprueba también que puedes reproducir una canción. Para volver al acceso anterior, abre su dirección original sin borrar los datos del navegador.

### Configuración de la pantalla

En la configuración privada de Tezcatl, `gimnasio.ocelotl` acepta el origen HTTP o HTTPS de Ocelotl, con puerto si corresponde, sin ruta ni credenciales. Dejarlo vacío mantiene deshabilitada esa conexión. La música utiliza el mismo `cimarron` que el resto de las vistas. Comprueba el vínculo del reproductor cuando cambie el origen web. El indicador `/tvgym/health` muestra si se proporcionaron ajustes y no certifica conectividad.

Se admiten lecturas de la sesión, eventos, campana, ilustraciones musculares y catálogo de ejercicios. Para carrera, el servidor elige el registro más reciente y devuelve solo fecha, distancia, duración y desnivel. Mantén la instalación en una red de confianza. En la pantalla se ven datos del entrenamiento.

La caché de demostraciones reside en `Privado/Instalación/Datos/gimnasio/hevy`. Por defecto se usan únicamente archivos locales. La opción privada `gimnasio.descargarDemostraciones` habilita, si se establece en `true`, la descarga bajo demanda de archivos de ejercicio de Hevy. La prueba aislada nunca descarga. Si faltan video e imagen, se conserva la tabla de series.

La pantalla no inicia otro servidor, tareas de preparación de clips, órdenes ADB ni avisos de Alfred. La prueba con servicios simulados no sustituye una rutina en el Fire TV con el teléfono, audio y mando reales.
