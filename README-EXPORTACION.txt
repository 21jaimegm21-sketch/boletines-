FUNCIÓN CREAR EXCEL DE FACTURACIÓN

La acción «Exportar facturación» está en el listado de cada módulo, sin necesidad de aplicar un filtro. Incluye solo los registros que estén en el estado de facturación del módulo:
- Boletines: estado «6. Facturación».
- Autoconsumos: estado «5. Facturación».
- Expedientes: estado «10. Facturar».

Cada módulo exporta exclusivamente sus propios registros. El rango Desde/Hasta se aplica a la fecha de facturación (ambos extremos incluidos).

Columnas del informe:
1. Referencia
2. Nombre del cliente
3. Fecha tramitación
4. Registro
5. Expediente
6. Empresa instaladora
7. Petición

Se puede descargar como archivo Excel (.xlsx), con los identificadores guardados como texto para conservar los ceros iniciales. También se puede abrir la vista de impresión y guardarla como PDF.
No requiere cambios SQL.
