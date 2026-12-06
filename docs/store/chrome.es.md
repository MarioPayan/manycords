# ManyCords — Chrome Web Store (español)

## Nombre

ManyCords

## Descripción breve

Reúne los canales de tus servidores en un lector local, con colecciones y líneas de conversación.

## Descripción completa

Reúne los canales de los servidores de Discord que elijas en un lector local. Crea colecciones entre servidores, filtra por fuente, busca en los mensajes recientes capturados y sigue mensajes relacionados mediante líneas de conversación de colores. Lee en español o inglés, con temas claro y oscuro. Marcar una colección como leída solo afecta a este lector.

Mantén abierta tu propia pestaña de Discord para recibir nueva actividad. La extensión solo guarda la actividad que esa pestaña recibe para los canales de tus colecciones; no descarga el historial anterior ni guarda mensajes directos. La colección inicial «Todos» incluye todos los canales de servidores que recibe tu pestaña. Elimínala para limitar la captura a una selección más reducida. Puede haber interrupciones: la captura no garantiza un archivo completo.

Los mensajes (con sus vistas previas de enlaces y el recuento de reacciones: qué emoji y cuántas, nunca quién reaccionó), los nombres e identificadores de los autores, los identificadores de sus avatares, los nombres de canales y servidores, tu propio identificador de usuario de Discord (para reconocer menciones y respuestas a ti) y tus palabras clave se quedan en el almacenamiento de la extensión del navegador, en tu dispositivo. Los datos capturados nunca se nos envían a nosotros ni a terceros. Las únicas solicitudes de red que hace la extensión son cargas de imágenes de cdn.discordapp.com, media.discordapp.net y el proxy de imágenes de vistas previas de Discord (images-ext-1.discordapp.net, images-ext-2.discordapp.net) para avatares, iconos de servidores, emoji personalizados de reacciones, miniaturas y vistas previas de enlaces. No hay analítica ni cuentas adicionales. El plazo de conservación es configurable, con un valor predeterminado de 14 días; puedes eliminar todos los datos capturados desde el menú del lector. Al desinstalarla se eliminan todos los datos almacenados.

La captura de actividad desde el navegador no está autorizada por Discord y puede infringir sus condiciones de servicio. Tu cuenta podría sufrir restricciones o ser suspendida. Úsala bajo tu responsabilidad. Consulta las [condiciones de Discord](https://discord.com/terms).

ManyCords is not affiliated with or endorsed by Discord Inc.

## Categoría sugerida

Productividad / Flujo de trabajo y planificación

## Finalidad única

Ofrecer un lector local de los mensajes que la propia pestaña de Discord del usuario recibe para los canales elegidos en sus colecciones.

## Justificación de permisos

- `storage`: guarda las colecciones, las preferencias del lector y el estado local en el dispositivo mediante la API de almacenamiento de extensiones del navegador.
- `unlimitedStorage`: permite que el archivo local de mensajes en IndexedDB del origen de la extensión supere las cuotas normales de almacenamiento. No sube ni sincroniza datos.
- Acceso al sitio `https://discord.com/*`: observa los mensajes y la información de canales y servidores que ya recibe la propia pestaña de Discord del usuario y envía la actividad seleccionada por las colecciones al lector local. No se solicita acceso a otros sitios web.
- `alarms`: ejecuta en el dispositivo comprobaciones cada minuto (salud de la captura y limpieza por antigüedad) y cierra la ventana de 30 segundos que agrupa las notificaciones. No envía nada por la red.
- `notifications`: muestra una notificación local del sistema cuando un mensaje capturado menciona al usuario, responde a un mensaje suyo o contiene una de sus palabras clave. Se puede desactivar desde el menú del lector.

No se carga código ejecutable remoto; los scripts y las fuentes se incluyen en la extensión.

## Declaraciones de uso de datos

- Finalidad: leer localmente los canales seleccionados mediante las colecciones del usuario.
- Datos tratados en el dispositivo: mensajes (comunicaciones personales y contenido de sitios web) con su recuento de reacciones (solo emoji y número, sin identidades de quien reacciona), nombres e identificadores de autores e identificadores de avatares (información de identificación personal), y nombres de canales y servidores (contenido de sitios web). El tratamiento local no significa que no se traten datos del usuario.
- Almacenamiento: solo en el almacenamiento de la extensión del navegador en el dispositivo, incluido IndexedDB del origen de la extensión; sin almacenamiento en servidores ni sincronización.
- Transmisión: los datos capturados nunca se envían al desarrollador ni a terceros. Las únicas solicitudes de red de la extensión son cargas de imágenes de la CDN de Discord (cdn.discordapp.com, media.discordapp.net y el proxy de imágenes de vistas previas de Discord (images-ext-1.discordapp.net, images-ext-2.discordapp.net)) para avatares, iconos de servidores, emoji personalizados de reacciones, miniaturas y vistas previas de enlaces. Estas solicitudes de imágenes llegan a Discord; los mensajes capturados no se suben.
- Conservación y eliminación: plazo configurable, de 14 días de forma predeterminada; eliminación de todos los datos capturados desde el menú del lector; desinstalar elimina todos los datos almacenados.
- Sin analítica ni cuentas de la extensión. Los datos no se venden ni se usan para publicidad, fines ajenos al lector o evaluación crediticia. Solo se usan para la finalidad indicada.
- Política de privacidad: publica docs/privacy.es.html en GitHub Pages e introduce su URL pública real en el campo de privacidad de la tienda. Versión en inglés: docs/privacy.html. Contacto: los issues del repositorio (https://github.com/MarioPayan/manycords/issues).

Comprobación antes del envío: la política y la ficha describen la conservación y la eliminación completa exigidas por el encargo de publicación. Desde la v0.2.2 el código implementa ambas: la conservación se configura en el menú del lector y **Borrar todo** elimina todos los datos capturados, las colecciones, las palabras clave y los ajustes (**Borrar todos los mensajes** conserva las colecciones y los metadatos de canales). Comprueba ambas en la versión final antes de certificar.

Para las declaraciones de tipos de datos, indica información de identificación personal, comunicaciones personales y contenido de sitios web. Certifica las limitaciones de uso indicadas solo tras verificar la versión que se va a subir. Código remoto: no. La [guía oficial de privacidad de Chrome](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) explica los campos y exige coherencia con la política de privacidad.
