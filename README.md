# Boletines Pro · Diseño original + trabajo compartido

Esta versión parte del diseño de `boletines-pro-diseno-profesional-corregido`: mantiene la misma interfaz, estructura, colores y CSS responsive. Se sustituye el almacenamiento local por Supabase para que los trabajadores compartan los mismos expedientes.

## Qué incorpora
- Inicio de sesión por correo y contraseña (cuentas creadas por el administrador; no hay registro público).
- Base de datos central compartida entre ordenadores y trabajadores.
- Los cinco estados acordados: **Para preparar**, **Revisar**, **Para tramitar**, **En trámite** y **Facturación**.
- Identificación de quién preparó, revisó y quién tiene el expediente en trámite.
- Botón **Coger boletín** para que cualquier trabajador autenticado pueda recoger un expediente en «Para tramitar».
- Recogida atómica en PostgreSQL: si dos trabajadores pulsan a la vez, solo uno lo consigue.
- El responsable puede enviar su expediente a «Facturación».
- Comentarios internos e historial de movimientos.
- Actualización en tiempo real entre navegadores.
- Conserva la referencia/ruta/enlace del documento original; no copia documentos a esta aplicación.
- Diseño responsive para ordenador, iPad vertical/horizontal y móvil.

## Instalación (una sola vez)
1. Entra en [Supabase](https://supabase.com/) y crea un proyecto.
2. Abre **SQL Editor → New query**, pega todo `supabase/schema.sql` y pulsa **Run**.
3. En **Authentication → Users**, crea una cuenta por trabajador (correo y contraseña). Desactiva el registro público si aparece habilitado. El perfil de cada cuenta se crea automáticamente.
4. En **Project Settings → API**, copia el **Project URL** y la clave **publishable** (o `anon` heredada).
5. Haz una copia de `config.example.js` llamada `config.js`. Rellena `SUPABASE_URL` y `SUPABASE_ANON_KEY` con esos dos valores.
6. Sube a la raíz del repositorio GitHub Pages los archivos `index.html`, `styles.css`, `app.js`, `config.js` y la carpeta `supabase` (esta última se conserva como copia del SQL ejecutado).
7. En GitHub, abre **Settings → Pages** y comprueba que publica desde la rama/carpeta correcta. Recarga la web.

## Seguridad importante
- **Nunca** pongas la clave `service_role` o una clave `secret` en `config.js` ni en GitHub. Solo clave `publishable`/`anon`.
- La clave pública puede verse en el navegador; el acceso a datos lo controlan las políticas RLS del SQL.
- Las cuentas deben crearse manualmente para los trabajadores autorizados. No compartas un mismo usuario entre varias personas.
- El SQL permite que cualquier usuario autenticado de este proyecto lea y cree/edite boletines y empresas; es un espacio de trabajo compartido. Los comentarios e historial solo se pueden añadir con el usuario autenticado.
- Antes de cargar datos reales, prueba con expedientes ficticios y revisa que la política de acceso de la empresa sea adecuada.

## Documentos y carpetas de red
La web almacena metadatos y referencias documentales, no los archivos originales. Una URL web puede abrirse desde los dispositivos que tengan permiso. Una ruta como `\\SERVIDOR\Boletines\...` no puede ser leída automáticamente desde GitHub Pages; para eso haría falta un servicio interno seguro o un enlace documental accesible en la red de la empresa.

## Estado de conexión
El paquete queda preparado, pero **no está conectado todavía a un proyecto Supabase real**. `config.js` contiene marcadores de posición hasta que introduzcas los datos de tu proyecto.
