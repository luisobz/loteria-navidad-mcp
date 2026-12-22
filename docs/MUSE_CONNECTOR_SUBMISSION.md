# Dossier de envío al directorio de conectores de Muse

Portal: https://platform.muse.ai/ (opción **Submit a connector**)

## Datos del conector

- **Nombre:** Agent Repo Lotería
- **Categoría / ámbito:** Consulta informativa de resultados del Sorteo Extraordinario de la Lotería de Navidad de España (sin venta, sin apuestas, sin promociones y sin cobros).
- **URL del servidor MCP (Streamable HTTP, HTTPS):** `https://agentrepo.dev/api/loteria/mcp`
- **URL de esquema OpenAPI 3.1 (respaldo de solo lectura):** `https://agentrepo.dev/api/loteria/openapi.json`
- **Web pública del comprobador:** `https://agentrepo.dev/es/loteria`
- **Repositorio de código abierto:** `https://github.com/luisobz/loteria-navidad-mcp`
- **Política de privacidad:** `https://agentrepo.dev/privacy`
- **Términos de uso:** `https://agentrepo.dev/terms`

## Autenticación y permisos

- **Tipo de acceso:** Público de solo lectura (sin cuenta ni credenciales en el chat).
- **Permisos declarados:** Exclusivamente **Read** (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`).
- **Privacidad:** No accede a contactos, conversaciones, fotos ni pagos. No almacena números ni importes consultados.

## Herramientas expuestas

1. `validar_numero`: consulta un número de 5 cifras con importe jugado y pagado.
2. `validar_numeros`: consulta un lote de entre 1 y 100 participaciones, calculando premios proporcionales, donativos/recargos y retención fiscal estimada, diferenciando resultados provisionales (`pending`) de definitivos (`complete`).

## Ejemplos de prueba para revisión

1. Consulta provisional (conservando cero inicial y donativo):
   - Entrada: `validar_numero(numero="03842", importe_jugado="2.40", importe_pagado="3")`
   - Resultado esperado: `donationOrFee: "0.60"`, estado `pending` si el sorteo no está cerrado, `net: null` (nunca `0 €`).
2. Consulta por lote:
   - Entrada: `validar_numeros(participaciones=[{"number":"11076","played":"2.40","paid":"3.00"},{"number":"00001","played":"20.00","paid":"20.00"}])`
   - Resultado esperado: detalle individual por participación, retención estimada del 20% sobre el exceso proporcional de 40.000 € por décimo, `knownNet` agregado y campo `final` booleano.

## Declaración de admisibilidad

Este conector ofrece exclusivamente consulta informativa de premios publicados para el Sorteo Extraordinario de la Lotería de Navidad de España. No vende boletos, no facilita apuestas, no tramita pagos ni gestiona cobros.
