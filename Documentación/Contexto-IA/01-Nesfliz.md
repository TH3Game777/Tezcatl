# Tezcatl 2.0 · 01 · Nesfliz

**Corte del 19 de diciembre de 2026 · Documento de referencia · Cobertura histórica parcial**

Esta edición integra el cierre documental de DeepSeek del 19 de diciembre, la revisión de Claude, evidencia local y mensajes históricos de DeepSeek Harness. El cierre se basó en archivos del proyecto y dejó fuera los mensajes anteriores. Las referencias DN distinguen sesiones locales de las respuestas de cierre. Las fechas se refieren a 2026.

Referencia común del proyecto · [00 · Arquitectura y decisiones generales](00-Tezcatl.md).

## A · Referencia del proyecto

### A1 · Responsabilidades

Nesfliz pertenece a Tezcatl. Jellyfin ofrece catálogo, metadatos e imágenes y negocia la entrega multimedia. Nesfliz presenta las categorías, administra los mandos, conserva la sesión y enlaza el reproductor con el motor. Tezcatl sirve la interfaz y controla la entrada y el regreso a cada pantalla.

El alcance inicial es local. Los originales se mantienen en lectura. No reconstruir bibliotecas ni cambiar identificadores para resolver referencias antiguas. Cuando una carpeta fue retirada deliberadamente, se decidió ocultar la biblioteca vacía y avisar ante un archivo ausente.

### A2 · Decisiones, fallos iniciales y correcciones

El servidor de Tezcatl ordena las acciones y conserva título, cola, estado de pausa, posición y revisión. La posición avanza durante la reproducción aunque la revisión se mantenga. La revisión cambia al procesar mandos. Cada mando lleva un identificador para evitar repetir la misma acción. La decisión D03 y las respuestas del 9 de diciembre establecen lo siguiente.

1. Al cerrar el reproductor de una pantalla, las demás deben continuar. En la primera prueba M12, el cierre local envió la posición y una pausa global.
2. Una pantalla que entra con una sesión vigente debe incorporarse automáticamente. En esa prueba el cliente abrió el catálogo y ofreció «Continuar». Un reproductor ya abierto sí consulta el estado y puede seguir el cambio de título.

En la copia 2.0 corregida, la entrada intenta incorporarse automáticamente a la sesión vigente. Al cerrar, se guarda el progreso por título, la pantalla vuelve al catálogo y las demás continúan. «Continuar» permite volver respetando la pausa común. Si la política del navegador bloquea el inicio, la pantalla puede requerir una interacción. Pausar explícitamente sigue afectando a todos.

La consulta de la sesión se repite cada segundo. El diseño contemplaba corregir diferencias de 350 a 500 ms. La interfaz revisada corrige diferencias mayores de tres segundos mientras reproduce sin transcodificación. Retomar una posición inicial en HLS y corregir continuamente la sincronía son operaciones distintas.

### A3 · Progreso independiente por título

El cierre de Claude cubre el 9 y el 10 de diciembre. El trabajo del 11 y 12 añadió progreso local por identificador de película o episodio, la fila «Continuar viendo» por biblioteca y calificaciones. Se puede recuperar la posición de un título aunque haya una sesión global con otro título. La reproducción muy breve se ignora. Se guarda periódicamente y en eventos como pausa y cierre. Al terminar se retira la posición pendiente y se puede pedir calificación. Las valoraciones quedan en Nesfliz.

Los cambios del 15 al 17 ampliaron el tratamiento de intros, créditos, episodios entre temporadas y grupos virtuales de anime ya existentes. Se usa el identificador del capítulo siguiente cuando está disponible. El salto de varios títulos en una cola compartida sigue siendo un caso de prueba.

### A4 · Entrega y evidencia física

Según el perfil se intenta reproducción directa, cambio de contenedor y, cuando corresponde, transcodificación HLS a H.264 con aceleración Intel Quick Sync. Una conversión exitosa en el PC no garantiza imagen o sonido en el televisor.

El 9 de diciembre se observó un fallo en Sala. El 12 se documentó la carga local de la biblioteca HLS y la búsqueda de posición desde el reproductor. El 18 hubo registros de reproducción directa y avance en Sala. Falta acreditar la reanudación de AV1 transcodificado en el televisor y la continuidad entre dos pantallas reales. El escalado de anime con IA se detuvo por consumo de recursos.

### A5 · Edición y entrega a Tezcatl

El 9 de diciembre se señaló la carpeta de Nesfliz como referencia de desarrollo en la instalación anterior. El mecanismo de copiar módulos e interfaz a Tezcatl se deduce de los scripts. En el origen el servidor carga los componentes integrados en su raíz y su carpeta pública. En la copia 2.0 hay una sola copia de trabajo en `App` y `App/public` bajo el árbol público. Se identificaron accesos en Sala, TVSnes y Habitación. Atrás puede cerrar controles, reproductor o detalle antes de devolver la vista al tablero.

La instantánea del día 9 enlaza CSS v4 y JS v13. El día 19 coincidían 12 de 13 pares de archivos. El HTML de desarrollo enlazaba CSS v5 y JS v15. El integrado enlazaba CSS v6 y JS v16. Los contenidos de CSS y JS coincidían. Los números sirven para la caché. La evidencia no permite sobrescribir una copia por su fecha o versión.

### A6 · Procedencia y límites

Registro de decisiones D01–D05 del 4 de diciembre, arquitectura, cierre y complemento de Claude, informe con adenda del 9, instantánea de diagnóstico, relevo del 12 y revisión de cambios del 15 al 18 de diciembre. La instantánea es parcial. Las dos decisiones de sincronización constan también en la adenda.

El informe M12 del 19 de diciembre registró dos reproducciones de cada fallo en la copia de prueba. En NF-01, cerrar Sala pausó también Habitación. En NF-02, Habitación se quedó en el catálogo hasta pulsar «Continuar». Se usaron dos páginas de Chromium, servidor de sesión de la copia, medios y catálogo ficticios y progreso simulado. Ese ensayo inicial no verifica equipos físicos, biblioteca real ni HLS.

El informe posterior de corrección NF-01 y NF-02 del 19 de diciembre acredita dos comprobaciones en Chromium con video sintético en la copia 2.0 y guardado en almacenamiento temporal. Habitación se incorporó automáticamente y siguió avanzando cuando Sala cerró. La revisión permaneció en 2. Los accesos y la página del reproductor de la copia corregida usan la referencia 17. Se mantuvo intacta la instalación habitual. La ejecución final superó 111 pruebas locales. Dos incidencias simultáneas de la automatización desaparecieron al repetir las pruebas por separado y su causa sigue abierta.

### A7 · Decisiones recuperadas de los mensajes de DeepSeek

- **DN08 · 5 y 6 dic.** Se eligió Sala como primer objetivo, se pidió cargar cada categoría al seleccionarla y evitar una portada que precargara todos los videos. Se solicitó una cuenta atrás para amortiguar cortes y acceso desde TVSnes. El cliente revisado usa diez segundos de precarga por defecto. La intención de probar una pantalla no acredita el resultado.
- **DN11 · 6 dic.** Se eligió agrupar el anime por series y temporadas. El catálogo presenta una portada por serie, con apertura por temporadas y episodios. La agrupación virtual ya era un antecedente el día 6. La lógica de episodio siguiente por grupo se amplió el 17. Los identificadores de los grupos se conservan en configuración privada y requieren comprobación antes del uso real.
- **DN05 y DN09 · 6 dic.** Tras la apertura inesperada de un video, la IA introdujo el catálogo con «Continuar». Para recordar la posición al salir implementó una búsqueda seguida de pausa global. Eran soluciones técnicas de ese momento. Las decisiones del 9 sobre entrada y cierre y las correcciones de la copia 2.0 descritas en A2 y A6 determinan la referencia de trabajo.
- **DN06 · 11 dic.** Se pidió conservar la posición de películas, episodios y comedia, reconocer el final o los créditos y solicitar calificaciones. El cliente guarda cada diez segundos y al pausar o cerrar. El final estimado usa el 4 % final, limitado a entre 45 segundos y tres minutos. Las calificaciones pendientes caducan a los 45 días. Estos umbrales son detalles de implementación.
- **DN07 y DN03 · 12 dic.** Se reportó que el video no cargaba, se perdía la posición y la fila de continuación debía pertenecer a cada categoría. Se confirmó que se excluyó material deliberadamente. Se ocultó la biblioteca vacía y se mantuvieron intactos los originales. La carga de HLS se hizo local porque el televisor quedó sin acceso al proveedor externo. La posición se busca en el reproductor tras cargar los metadatos. Enviar el punto inicial en la URL producía errores de fragmentos.
- **DN02 · 5 al 9 dic.** El criterio de calidad del escalado exigía una mejora visual perceptible. Aumentar las dimensiones era insuficiente. El trabajo quedó detenido por recursos. Las pruebas y copias históricas no autorizan reanudar lotes.

### A8 · Catálogo, controles y casos que distinguir

**Música.** Primero se pidió evitar navegar por las carpetas físicas. Después se concretaron filas de cinco populares, cinco recientes, artistas y álbumes. En DN11 se eligió medir «populares» por número de videos disponibles del artista. No es un ranking del historial personal.

**Aleatorio.** En DN05 se pidió respetar la última categoría elegida. Para Series se elige una serie y se recorren episodios en orden. En Humor la unidad es el comediante si está organizado como serie. Para Música y Películas se eligen videos o películas de la categoría. La portada y la selección aleatoria usan reglas diferentes cuando conviven series virtuales y reales. Queda por comprobar ese caso con la biblioteca efectiva.

**Reproductor.** Se pidió ocultar la barra de la pantalla anfitriona y los controles tras tres segundos sin interacción, con el título visible al mostrar los controles y acentos azul cielo. La versión revisada conserva la proporción del video. Recortar la imagen para llenar el marco no figura como decisión aprobada.

**Límites.** Las sesiones locales revisadas llegan al 12 de diciembre. Las marcas de intro, la prioridad de segmentos sobre capítulos, el paso entre temporadas y la ampliación de grupos del 15 al 17 se acreditan por código y pruebas simuladas. No consta en este conjunto el mensaje exacto que encargó cada ampliación ni su aceptación en el televisor.

## B · Ficha de continuidad

1. Nesfliz 2.0 · 19 dic 2026 · M12, D03, adenda del 9, sesiones de DeepSeek y contraste local. Cobertura parcial.
2. Módulo de Tezcatl. Jellyfin entrega catálogo, imágenes y medios. Se preservan biblioteca, archivos e identificadores.
3. El servidor de Tezcatl ordena los mandos de la sesión global de Nesfliz con título, cola, pausa, posición y revisión.
4. La posición avanza al reproducir. La revisión cambia con mandos y puede permanecer igual mientras avanza el video.
5. Para mantener la continuidad entre pantallas se aprobó que cerrar un reproductor deje a los demás reproduciendo.
6. También se aprobó la incorporación automática de otra pantalla a la sesión en curso.
7. NF-01 y NF-02 se corrigieron en la copia 2.0. Dos ensayos en Chromium verificaron el cierre local y la entrada automática.
8. El progreso por película o episodio se guarda aparte y puede recuperarse aunque la sesión corresponda a otro título.
9. La continuación se filtra por categoría. Las calificaciones se guardan en Nesfliz. Aleatorio respeta la categoría activa.
10. En origen se editaba la carpeta de Nesfliz. En 2.0 Tezcatl usa App/nesfliz*.mjs y App/public/nesfliz.*.
11. El 6 de diciembre se eligió agrupar anime en series y temporadas. Música ordena populares por cantidad de videos de cada artista.
12. En origen, 12 de 13 pares coincidían. El HTML refería CSS y JS 5/15 o 6/16. La corrección 2.0 usa 6/17.
13. El 12 se documentó HLS local. El 18 hubo reproducción directa y avance en Sala, sin validar AV1 transcodificado.
14. Faltan continuidad en dos pantallas reales y reanudación HLS de AV1 en el televisor. Son pruebas distintas.
15. La instalación habitual quedó sin cambios. Lo siguiente es diseñar la prueba de dos equipos reales sin activar nada.
