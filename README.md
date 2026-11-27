# Boletines Pro — versión GitHub Pages

Esta es una versión **estática** que GitHub Pages puede publicar directamente. No necesita Node.js ni un proceso de servidor: GitHub sirve `index.html`, `styles.css` y `app.js`.

## Publicar
1. Sube el contenido de esta carpeta a la raíz de tu repositorio GitHub (debe quedar `index.html` en la raíz).
2. En GitHub abre **Settings → Pages**.
3. En **Build and deployment**, selecciona **Deploy from a branch**.
4. Elige la rama `main` y la carpeta `/ (root)`, y pulsa **Save**.
5. Espera a que termine el despliegue. GitHub mostrará la URL en esa misma sección, normalmente `https://TU-USUARIO.github.io/NOMBRE-REPOSITORIO/`.

## Qué hace esta versión
- Crear y editar boletines.
- Campos de referencia, empresa, cliente, tipo, fecha, dirección, ruta documental, enlace y observaciones.
- Cambiar el estado entre Para preparar, Revisar, Para tramitar, En trámite y Facturación.
- Panel por estados, buscador y directorio de empresas/clientes.
- Guarda los datos en `localStorage` del navegador.

## Limitaciones importantes
GitHub Pages **solo aloja archivos estáticos**. Esta versión guarda los datos en el navegador y por eso no sincroniza automáticamente entre ordenadores ni entre compañeros. Tampoco puede acceder directamente a carpetas compartidas de Windows (por ejemplo `\\SERVIDOR\Boletines`) desde una página web pública.

Para el uso real multiusuario de la empresa hace falta añadir un backend/API, una base de datos central y un servicio seguro instalado o accesible desde la red de la empresa para consultar los documentos. No publiques credenciales, rutas internas sensibles ni documentación privada en un repositorio público. Usa un repositorio privado para el código si contiene configuración interna.
