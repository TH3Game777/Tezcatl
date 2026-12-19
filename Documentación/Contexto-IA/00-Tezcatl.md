# Tezcatl 2.0 · 00 · Arquitectura y decisiones generales

**Corte del 19 de diciembre de 2026 · Documento de referencia · Cobertura histórica parcial**

Esta edición integra el cierre documental de DeepSeek del 19 de diciembre, la revisión de Claude, evidencia local y mensajes históricos de DeepSeek Harness. El cierre se basó en archivos del proyecto y dejó fuera los mensajes anteriores. Las referencias DT distinguen sesiones locales de las respuestas de cierre. Las fechas se refieren a 2026.

## Conversaciones del proyecto

| Tema | Referencia | Responsabilidad |
|---|---|---|
| 00 · Arquitectura | Este documento | Pantallas, menús, dependencias y cambios compartidos. |
| 01 · Nesfliz | [01-Nesfliz.md](01-Nesfliz.md) | Catálogo, mandos, sesión y progreso. |
| 02 · TVGym | [02-TVGym.md](02-TVGym.md) | Servicio independiente M14 y destino en M12. |
| 03 · You(my)Tube | [03-YouMyTube.md](03-YouMyTube.md) | Colección, historial y permisos. |

Las decisiones internas se consultan en la referencia del tema. Para un cambio que afecte al conjunto, documentar en la conversación general el motivo, los temas afectados y la evidencia. Las demás conversaciones solo conocerán cambios que reciban de forma explícita o que puedan leer en documentación actualizada.

## A · Referencia del proyecto

### A1 · Qué coordina Tezcatl

Tezcatl reúne distintas vistas domésticas en una aplicación local. Comparte navegación, reloj, avisos y acceso a servicios. Alfred supervisa el arranque de la instalación de origen. En DeepSeek se trabaja en un solo proyecto con cuatro conversaciones por tema. La separación entre conversaciones no altera los servidores ni los servicios.

### A2 · Decisiones por pantalla

- **Cocina.** Se priorizó pausar y unirse a la música sin interrumpir al otro equipo. Se corrigió el temporizador de seis a cuatro minutos. La lavandería recibió ajustes el 8 de diciembre. Falta comprobar ese conjunto en Echo Show.
- **Comedor.** Quipu y Kuxtal se manejan dentro del tablero. Esta decisión sustituyó la apertura en otra pestaña. Se conserva la reproducción al reducir el video. La petición de unirse a otra sala quedó aplazada y la zona de aparatos sigue como maqueta.
- **Sala.** La configuración posterior reúne Cimarrón, You(my)Tube y Nesfliz sobre fondos de naturaleza. El 10 de diciembre se pidió abrir el reproductor completo de Cimarrón, quitar Multisala y Mis videos y conservar los otros accesos. La vista usa `/app/` y mantiene cargada la música al volver. Esta decisión se limita al menú de Sala. Conviene conservar el foco al volver con el mando.
- **TVSnes.** La vitrina pasó de plana a 3D. Quedaron Wii, Xbox 360, PS3 y PS4. Se eliminó el filtro físico/digital. El diagnóstico histórico excluía enviar órdenes al televisor. Pendientes la asignación HDMI y la prueba de control físico.
- **TVViejo.** La vista 4:3 conserva reloj, agenda y protección de pantalla. El 10 de diciembre se compararon Fire TV y Claro TV+. Se pidió limitar el trabajo a posibilidades y restricciones. La decisión de hardware sigue abierta.
- **TVHabitación.** El 18 de diciembre se añadió la vista para proyector, con mando móvil, contenido audiovisual y OwnArcade. El código del mando dura tres minutos y la sesión de control, doce horas. El temporizador oscurece la imagen. El apagado físico es otra función. Las comprobaciones en navegador no certifican el conjunto real.

### A3 · Tres experiencias de video

**Videoteca** organiza archivos locales, favoritos y listas. Puede servir copias compatibles preparadas por Alfred. Conserva los originales y responde a la ausencia del disco. La decisión de sustituirla se aplazó hasta validar Nesfliz en Sala. La sesión de Videoteca usa una pantalla coordinadora y caduca tras quince segundos de silencio. En la interfaz de Videoteca y YouTube, Atrás reduce el video en una ventana propia para conservar la reproducción. Se descartó la ventana flotante del navegador.

**Nesfliz** mantiene una sesión global en el servidor de Tezcatl y guarda progreso por título de forma independiente. Jellyfin aporta catálogo y entrega. Sus accesos actuales se identificaron en Sala, TVSnes y Habitación. El diseño pide mantener la sesión de los demás al salir y unirse automáticamente al entrar. En el ensayo inicial M12 ambos comportamientos fallaron. La corrección posterior se validó en el navegador de prueba, con la instalación habitual sin cambios.

**You(my)Tube** es la evolución de YouTube en Tezcatl. Usa historial local, importación unidireccional de Takeout y una portada adaptable. El reproductor externo conserva la sesión de cada dispositivo. Una preferencia por gestionar la colección con Alfred no concede permisos de edición en Google. Los ensayos de escritura fueron simulados.

### A4 · Gimnasio y demás integraciones

El 19 de diciembre se decidió que TVGym, con origen M14, sea la pantalla del gimnasio en Tezcatl 2.0, M12. En ese corte seguía independiente. Ocelotl dirige el entrenamiento desde el celular y Cimarrón administra la música. La ruta final, los avisos durante la rutina y la eventual retirada del acceso anterior siguen abiertos.

Cada integración conserva sus permisos. El registro confirmado en Quipu ilustra una operación puntual por API. Otros cambios en aplicaciones externas requieren revisar el permiso correspondiente. Al planificar un cambio de origen web, revisar las preferencias y las sesiones del navegador. Las pruebas relevantes incluyen control remoto, audio, retorno al menú y recuperación ante una desconexión.

### A5 · Procedencia y límites

Cierres y complemento de Tezcatl en Claude, siete hilos iniciados el 26 de noviembre, documentación de pantallas, revisión del servidor y seguimiento M12/M14. Las referencias de diciembre incorporan trabajo posterior al cierre de Claude. Las cuatro imágenes antiguas de Tezcatl solo se conocen por su contexto.

El informe de prueba M12 del 19 de diciembre consignó 113 archivos públicos comprobados y 111 pruebas automáticas correctas por HTTP local desde el destino. La copia de prueba se apagó al terminar. En dos páginas de Chromium con medios ficticios se reprodujeron NF-01 y NF-02 de Nesfliz. El alcance técnico de ese ensayo excluyó equipos físicos, cuentas y activación. El informe de corrección posterior del 19 de diciembre registra que NF-01 y NF-02 se corrigieron en la copia 2.0 y se verificaron dos veces en Chromium. La instalación habitual permaneció intacta. Falta probar dos equipos reales y la entrega de medios.

### A6 · Qué recuperó DeepSeek

- **DT01 · 5 dic.** Se pidió diagnosticar videos sin imagen o que no cargaban en Sala mientras se construía Nesfliz. La coexistencia con Videoteca se mantiene en la arquitectura del módulo.
- **DT03 y DT04 · 10 dic.** Las instrucciones directas distinguen la exploración de TVViejo del cambio aprobado en el menú de Sala. La interfaz 4:3 existente no acredita una adaptación física al Fire TV.
- **DT05 · 6 dic.** En Tezcatl se eligió corregir el módulo de YouTube, administrar el contenido visible y añadir «Ver más tarde». La evolución de la colección se conserva en You(my)Tube 2.0.
- **DN08 · 6 dic.** Se pidió añadir Nesfliz a TVSnes para probarlo allí. En el código original y en 2.0 se conservan la vitrina 3D y los accesos multimedia. La descripción antigua de «solo reloj y Alfred» quedó desactualizada. En TVViejo, la existencia de agenda y protección de pantalla también amplía aquella descripción.

El cierre anterior de DeepSeek planteaba dudas sobre TVSnes y el destino de TVGym. Para TVSnes se verificó el código de ambas copias. La decisión del 19 sobre Gimnasio consta como decisión del usuario en el seguimiento M12/M14. La prueba en los equipos se evalúa por separado.

## B · Ficha de continuidad

1. Tezcatl 2.0 · 19 dic 2026 · M12, Claude, DeepSeek y revisión local. Cobertura histórica parcial.
2. Tezcatl coordina seis pantallas desde una web local. Alfred supervisa la instalación de origen.
3. El ensayo inicial de M12 verificó 113 archivos antes de incorporar esta documentación. La copia de prueba quedó apagada.
4. Pasaron 111 pruebas locales. Tras detectar NF-01 y NF-02, se corrigieron y verificaron en Chromium solo en la copia 2.0.
5. Cocina requiere prueba en Echo Show. Comedor integra Quipu y Kuxtal en el tablero para preservar la navegación.
6. El 10 se eligió Cimarrón completo, You(my)Tube y Nesfliz en Sala. TVSnes tiene vitrina 3D. Faltan mando y HDMI físicos.
7. TVViejo conserva la interfaz 4:3 y el hardware sigue abierto. El temporizador de Habitación solo oscurece la imagen.
8. Videoteca mantiene sus archivos y su sesión. Evaluar su reemplazo requiere validar Nesfliz en Sala y decidir después.
9. El servidor de Tezcatl mantiene la sesión de Nesfliz. Jellyfin aporta catálogo y entrega. El avance se guarda por título.
10. You(my)Tube guarda historial local. Takeout importa en un sentido. El avance en la aplicación externa no vuelve solo.
11. El 19 de diciembre se decidió incorporar TVGym, de origen M14, como pantalla de gimnasio de Tezcatl M12.
12. Gimnasio y Habitación son distintos. Se conserva TVGym independiente para evitar interrumpir rutinas y sesiones.
13. Siguen abiertas la ruta y los avisos. No consta aprobación para retirar el acceso anterior ni unificar historiales.
14. Ocelotl controla la rutina y Cimarrón la música. La integración prevista no implica migrarlos ni trasladar Alfred.
15. El siguiente paso es comparar riesgos de integración y proponer pruebas sin modificar menús, equipos ni servicios.
