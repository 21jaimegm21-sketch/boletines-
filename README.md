# Boletines Pro — diseño profesional para GitHub Pages

Versión estática renovada con panel de control, indicadores, distribución por estados, últimos boletines, accesos rápidos y actividad reciente. Está preparada para publicarse directamente en GitHub Pages, sin Node.js ni servidor propio.

## Actualizar tu web actual
1. Descomprime el ZIP.
2. Abre la carpeta `boletines-pages`.
3. Sube a la raíz de tu repositorio los tres archivos: `index.html`, `styles.css` y `app.js`, sustituyendo los anteriores.
4. En GitHub, confirma los cambios con **Commit changes**.
5. Espera a que termine el despliegue de Pages y recarga la web. Si Safari muestra la versión anterior, cierra la pestaña y vuelve a abrirla.

No borres ni cambies el nombre del repositorio. Los datos que ya estuvieran guardados en el mismo navegador se conservan porque esta versión mantiene las claves de almacenamiento local existentes (`bp_records` y `bp_companies`).

## Funciones incluidas
- Crear y editar boletines.
- Campos de referencia, empresa, cliente, tipo de instalación, fecha, dirección, ruta documental, enlace y observaciones.
- Cinco estados: **Para preparar, Revisar, Para tramitar, En trámite y Facturación**.
- Panel con indicadores, gráfico de distribución por estados, últimos boletines y actividad reciente.
- Accesos rápidos a creación, listado y directorio.
- Búsqueda global y filtros por estado.
- Directorio de empresas y clientes.
- Diseño adaptable a ordenador, iPad en vertical y horizontal, y móvil.

## Limitaciones importantes
GitHub Pages solo aloja archivos estáticos. Los datos se guardan en `localStorage` del navegador, por lo que no se sincronizan entre distintos ordenadores ni entre compañeros. Tampoco permite que una web pública acceda directamente a carpetas compartidas de Windows, como `\\SERVIDOR\Boletines`.

Para el uso multiusuario real de la empresa hará falta un backend/API, una base de datos central y un servicio seguro para consultar los documentos de la red de la empresa. No publiques credenciales, rutas internas sensibles ni documentación privada en un repositorio público.
