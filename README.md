# Boletines Pro

Aplicación web inicial para gestionar empresas, clientes y boletines por estados.

## Funcionalidades incluidas
- Inicio de sesión y sesión de usuario.
- Empresas y clientes con relación Empresa → Cliente.
- Alta y edición de boletines.
- Estados: Para preparar, Revisar, Para tramitar, En trámite y Facturación.
- Búsqueda y filtros.
- Panel de recuentos y actividad reciente.
- Registro de modificaciones y cambios de estado.
- Campo para asociar una ruta relativa de carpeta del servidor.

## Requisitos
- Node.js 20 o superior.
- Un equipo/servidor de la empresa que pueda permanecer encendido y ser accesible desde la red.

## Instalación
```bash
npm install
```

## Primer arranque
```bash
# Windows PowerShell
$env:ADMIN_PASSWORD="UnaClaveLargaYUnica"
$env:SESSION_SECRET="OtraClaveLargaYUnica"
$env:DOC_ROOT="D:\\Boletines"
npm start
```

En Linux:
```bash
ADMIN_PASSWORD='UnaClaveLargaYUnica' SESSION_SECRET='OtraClaveLargaYUnica' DOC_ROOT='/srv/Boletines' npm start
```

Abrir `http://IP-DEL-SERVIDOR:3000` desde los ordenadores de la red.

## Estructura de carpetas documentales
La ruta de cada boletín se guarda como ruta relativa dentro de `DOC_ROOT`, por ejemplo:
`Empresa A/Cliente Juan/Boletin 001`

**Importante:** esta primera versión guarda la ruta y prepara la validación del directorio en el servidor; todavía no muestra ni descarga los archivos de la carpeta desde el navegador. Para activar esa integración hay que configurar y probar el servidor real, sus permisos y el sistema operativo. No se debe exponer `DOC_ROOT` directamente a Internet.

## Usuarios
El primer arranque crea `admin`. La contraseña inicial es `Cambiar123!` si no se define `ADMIN_PASSWORD`. Cámbiala antes de usarlo. La API permite añadir usuarios mediante `POST /api/users` con sesión de administrador:
```json
{"username":"operario1","password":"UnaClaveDe10Caracteres","role":"usuario"}
```

## Publicación
GitHub almacena el código, no ejecuta por sí solo esta aplicación ni proporciona acceso al servidor de archivos privado. Para uso compartido, despliega el servicio en un servidor interno o VPS con VPN y copias de seguridad. Mantén `data/` y las credenciales fuera de repositorios públicos.
