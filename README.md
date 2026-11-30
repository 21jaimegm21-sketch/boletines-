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

La sección **Asociados** mantiene ahora un directorio propio en la tabla `public.asociados`. El botón **Añadir asociado** abre un formulario real y guarda el nombre en Supabase para que lo vean todos los trabajadores. La zona muestra únicamente asociados y el número de boletines de cada uno; ya no muestra una lista de clientes.

Antes de publicar esta versión, entra en **Supabase → SQL Editor → New query**, pega y ejecuta el contenido de `supabase/asociados.sql`. Este script crea la tabla y sus permisos, habilita Realtime e importa automáticamente los nombres de empresa que ya existen en los boletines. No borra ni modifica boletines.

El campo **Cliente** se conserva dentro de cada boletín porque sigue siendo un dato del expediente; simplemente deja de aparecer como sublista en el directorio de asociados.
