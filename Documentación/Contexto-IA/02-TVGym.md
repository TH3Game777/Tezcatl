# Tezcatl 2.0 · 02 · TVGym

**Corte del 19 de diciembre de 2026 · Documento de referencia · Cobertura histórica parcial**

Esta conversación cubre la futura pantalla de gimnasio. Conserva el origen independiente M14. Las fuentes son el cierre y el complemento de Claude, el contraste local y la decisión del 19 de diciembre. La revisión de las 17 sesiones locales no añadió una decisión sobre Gimnasio.

Referencia común del proyecto · [00 · Arquitectura y decisiones generales](00-Tezcatl.md).

## A · Referencia del proyecto

### A1 · Qué se decidió integrar

TVGym nació como aplicación independiente para el Fire TV del gimnasio en el navegador Silk. El 19 de diciembre se decidió que sea una pantalla de Tezcatl 2.0. M14 identifica su procedencia y M12 el destino. En el último corte ambas instalaciones seguían separadas. El proyector de la habitación tiene su propia pantalla.

El destino acordado deja abiertas la ruta definitiva, el acceso anterior, los avisos durante el entrenamiento y quién preparará los videos. La apertura automática mediante ADB existe como opción desactivada en la configuración revisada. La detección de una rutina en una web que ya está abierta es otra función.

### A2 · Quién controla cada función

- **Ocelotl (M08).** El celular inicia y dirige la rutina, marca series y publica el estado. El servidor lo mantiene en memoria. La TV solo consulta y presenta ese estado. Se descartó dirigir el entrenamiento desde el mando.
- **Cimarrón (M13).** El mando navega con flechas, OK y Atrás por música, biblioteca y DJ. El videoclip reemplaza el audio de la canción. Si falla, se recupera el audio y se presenta letra o animación. Se conserva una sola reproducción con un juego de controles.
- **Alfred.** Supervisa los servicios actuales. La incorporación de TVGym no autoriza trasladar estos tres proyectos. La sesión del reproductor puede requerir revisión si cambia el origen web.

### A3 · Comportamiento que hay que preservar

En fuerza se mantienen la demostración de ejecución, la tabla de series, el mapa muscular y los próximos ejercicios. Se rechazó quitar el mapa. La báscula se retiró. La distribución evolucionó al área audiovisual 16:9 y la lista bajo los controles. En carrera cambian las fases, las métricas y el nivel de detalle de los controles.

El 27 de noviembre se unificaron audio y botones. La TV calcula tiempos a partir de marcas del celular para que el reloj no se congele al cambiar de app. Al acabar un descanso, la campana debe oírse en la TV, con la música atenuada y el volumen restaurado después.

La pantalla recibe eventos y cuenta con una consulta de respaldo cada dos segundos. Ocelotl marca la señal como antigua cuando la sesión sigue activa y pasan más de 90 segundos desde la última actualización recibida. Comprobar el estado del servidor y la aparición de un aviso en la TV son pruebas distintas. La desconexión por sí sola no demuestra que terminó el ejercicio.

### A4 · Cambios posteriores al cierre

El 8 de diciembre se incorporó el avance visual al siguiente ejercicio pendiente cuando se completan todas las series del actual. La TV no registra series por su cuenta. Al pasar de una rutina de fuerza activa a inactiva con alguna serie hecha, se presenta un resumen. Se prevé conservarlo hasta otra sesión, con un límite de tres horas que queda por comprobar. En espera se muestra un aviso de inicio. Al recargar, la interfaz interna del reproductor permanece oculta brevemente.

Las dos fotografías del 24 de noviembre muestran un fallo al abrir el videoclip y la distribución inicial. Las cinco capturas del PC, con datos simulados y Cimarrón desconectado, documentan la evolución visual. La última muestra una zona vacía y caracteres defectuosos. El cambio de estadísticas de video figura en el código de Cimarrón. Falta comprobar las asociaciones reportadas y el resultado en uso.

### A5 · Validación física pendiente

Las pruebas del cambio del 8 se documentaron en navegador con Ocelotl simulado. Falta una sesión completa en el Fire TV del gimnasio con audio real, mando, campana, avance, desconexión, recuperación y resumen. El acceso independiente debe permanecer disponible hasta decidir su retirada. Para comprobar el umbral se propone comparar un corte breve de 30 segundos con uno de 120 segundos, midiendo desde la última actualización. La prueba física sigue pendiente.

### A6 · Procedencia y límites

Cierre de Claude, dos hilos de noviembre sobre la pantalla del gimnasio y las estadísticas de video, complemento visual, recuperación parcial del 19 de diciembre, código y pendientes T1–T4. El antecedente local comienza el 23 de noviembre y el cierre de Claude el 24. Las decisiones del destino 2.0 se registraron después.

## B · Ficha de continuidad

1. TVGym 2.0 · 19 dic 2026 · M14, evidencia de Claude y contraste local. Pantalla prevista para M12. Cobertura parcial.
2. TVGym nació independiente para el Fire TV del gimnasio. Se preserva ese servicio y la posibilidad de volver al acceso actual.
3. El 19 de diciembre se eligió Tezcatl 2.0 M12 como destino futuro. La ruta y los avisos siguen abiertos.
4. El celular dirige Ocelotl M08 y registra series. La TV refleja su estado para evitar dos controles de la rutina.
5. El mando controla Cimarrón M13. El videoclip sustituye al audio de la canción para mantener una sola reproducción.
6. La música debe atenuarse para la campana y recuperar el volumen. El reloj se calcula con las marcas del celular.
7. Se conservó el mapa muscular. Se descartó quitarlo. El diseño de fuerza incluye ejecución, series y próximos ejercicios.
8. Dos fotos del 24 de noviembre muestran el Fire TV. Cinco capturas de navegador del 24 al 26 usan datos simulados.
9. El 8 de diciembre se añadió avance visual tras completar las series del ejercicio y resumen de fuerza.
10. Se muestra el resumen al pasar de activa a inactiva una rutina de fuerza con alguna serie hecha.
11. Ocelotl marca señal antigua si sigue activa y pasan más de 90 segundos desde la última actualización recibida.
12. Ese estado no implica fin de rutina. No consta que aparezca un aviso visible. La apertura automática por ADB estaba desactivada.
13. El cambio del 8 se comprobó en navegador con Ocelotl simulado. Falta verificarlo después en el Fire TV.
14. Quedan por validar desconexión, recuperación, reloj, audio, mando, campana y resumen. Alfred supervisa los servicios.
15. El siguiente paso es diseñar la prueba de señal, recuperación y fin de rutina en Fire TV conservando el acceso independiente.
