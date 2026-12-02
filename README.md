# Boletines Pro · versión corregida para tu Supabase

Esta versión conserva el diseño original y utiliza las cuatro tablas que ya existen en tu proyecto: `boletines`, `comentarios`, `historial_boletines` y `profiles`. No crea tablas paralelas (`bulletins`, `companies`, etc.).

## Qué se ha corregido
- Guardar y editar boletines usando los nombres reales de tus columnas: `referencia`, `empresa`, `cliente`, `direccion_instalacion`, `tipo_instalacion`, `fecha`, `observaciones`, `documento_url` y `estado`.
- Leer el nombre del trabajador desde `profiles.full_name`.
- Comentarios en `comentarios` (`boletin_id`, `trabajador_id`, `comentario`).
- Historial en `historial_boletines` (`boletin_id`, `trabajador_id`, `accion`, `estado_anterior`, `estado_nuevo`).
- Asignación condicional en una única actualización SQL mediante filtros por estado y trabajador sin asignar. Si dos personas intentan cogerlo, solo una actualización puede devolver el registro.
- Mensajes de error visibles si falla el guardado, en lugar de dejar el botón sin respuesta.
- Conserva el diseño, HTML y CSS responsive del paquete original.

## Publicación
1. Descarga y descomprime este ZIP.
2. Sube a la raíz de tu repositorio GitHub los archivos `index.html`, `styles.css`, `app.js` y `config.js`, sustituyendo los anteriores.
3. Mantén la carpeta `supabase` si quieres conservar el SQL de compatibilidad como referencia.
4. Espera a que GitHub Pages termine de publicar y recarga la web completamente.
5. Inicia sesión con el usuario creado en Supabase y prueba primero con un boletín ficticio.

## Supabase y permisos
El archivo `config.js` contiene el Project URL y la clave **publishable** que facilitaste. Esa clave está diseñada para usarse en el navegador; no pongas nunca una clave `secret` o `service_role` en GitHub.

Si al guardar aparecen errores de permisos/RLS, abre `supabase/compatibility.sql` y ejecútalo en SQL Editor. Añade políticas de acceso para usuarios autenticados sin borrar datos ni cambiar columnas. No lo ejecutes si ya tienes políticas propias más restrictivas y no quieres ampliarlas.

## Nota sobre rutas documentales
La tabla existente no muestra una columna separada para la ruta de carpeta. Para no inventar columnas ni alterar tu base de datos, la ruta se conserva dentro de `observaciones` con la etiqueta `[Ruta documental: ...]`. El enlace web se guarda en `documento_url`.

## Importante
He adaptado el código a los nombres de columnas que se ven en las capturas que compartiste. No he podido hacer una prueba de escritura contra tu proyecto desde esta sesión porque la conexión de gestión de Supabase no devuelve proyectos disponibles. Antes de usarlo con expedientes reales, comprueba crear, editar, comentar y coger un boletín con dos cuentas de prueba.


## Directorio de asociados independiente

La sección **Asociados** mantiene ahora un directorio propio en la tabla `public.asociados`. El botón **Añadir asociado** abre una ficha obligatoria con código de empresa, razón social, CIF/NIF, dirección, CP, población, comarca, provincia, teléfono, correo electrónico, número de trabajadores y fecha de creación. Los asociados se guardan en Supabase y los ven todos los trabajadores. Cada ficha permite editar sus datos o eliminar el asociado (con confirmación). La zona muestra únicamente asociados; no hay una lista de clientes.

Antes de publicar esta versión, entra en **Supabase → SQL Editor → New query**, pega y ejecuta el contenido de `supabase/asociados.sql`. Este script amplía la tabla existente con los campos de la ficha, configura permisos de lectura, alta y borrado, habilita Realtime e importa automáticamente los nombres de empresa que ya existen en los boletines. No borra ni modifica boletines ni elimina los asociados existentes. Los asociados importados anteriormente aparecerán con los datos nuevos pendientes; puedes pulsar **Editar** en cada ficha para completarlos.

El campo **Cliente** se conserva dentro de cada boletín porque sigue siendo un dato del expediente; simplemente deja de aparecer como sublista en el directorio de asociados.


## Identificación de quién crea cada boletín

La aplicación guarda el usuario autenticado en `boletines.creado_por` al crear un boletín. El nombre se muestra en la columna **Creado por** del panel general y en el detalle del expediente, separado del responsable actual, de quien lo prepara y de quien lo revisa.

Antes de publicar esta versión, ejecuta una vez `supabase/creado_por.sql` en Supabase → SQL Editor. Los boletines que ya existían antes de añadir este campo no tienen un creador histórico fiable y aparecerán como **No registrado**; los nuevos sí quedarán identificados.


## Corrección de nombres de trabajadores
Antes de publicar esta versión, ejecuta `supabase/nombres_trabajadores.sql` en Supabase SQL Editor. Al iniciar sesión, cada trabajador deberá introducir su nombre y apellidos si su perfil todavía no tiene nombre. El SQL crea la tabla `profiles` si aún no existe y configura permisos para que cada usuario guarde su propio nombre, visible para los demás usuarios autenticados. Si aparece un error, se mostrará el motivo en pantalla.


## Estados de boletines (actualización)
Antes de publicar esta versión, ejecuta una sola vez `supabase/estados_boletines.sql` en el SQL Editor de Supabase. Este script convierte los estados anteriores a los ocho estados nuevos y no elimina boletines ni historial.

Estados disponibles:
0. Falta documentación
1. Preparar
2. En preparación
3. Revisar
4. Para tramitar
5. En trámite
6. Facturación
7. Finalizados

En la barra lateral, cada estado muestra únicamente los boletines que están actualmente en ese estado. Al cambiar el estado de un boletín, deja de aparecer en el apartado anterior y aparece en el nuevo.

## Módulo Autoconsumos
Antes de publicar esta versión, ejecuta una vez `supabase/autoconsumos.sql` en Supabase SQL Editor. Crea tablas independientes para autoconsumos, comentarios e historial, con acceso autenticado y sincronización Realtime. El módulo incluye siete estados, alta/edición, filtros por estado, contadores, seguimiento, comentarios e historial, además de estadísticas propias en el Dashboard General.

## Módulo Expedientes
Ejecuta una sola vez `supabase/expedientes.sql` en Supabase SQL Editor antes de publicar esta versión. Crea tablas independientes para expedientes, comentarios e historial. El módulo incluye los once estados definidos por AIECS, filtros y contadores por estado, alta/edición, seguimiento, comentarios, historial y estadísticas en el Dashboard General.


## Fecha manual para el Dashboard
Ejecuta una sola vez `supabase/fecha_facturacion_dashboard.sql` en Supabase SQL Editor. En la edición de cada boletín, autoconsumo y expediente aparece el campo «Fecha de facturación/finalización». El Dashboard cuenta cada registro una sola vez según ese día.
