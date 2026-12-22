# Dossier de envío al directorio de conectores de Muse

Portal: https://platform.muse.ai/ (opción **Submit a connector**)

## Datos del conector

- **Nombre:** Agent Repo Lotería
- **Categoría / ámbito:** Consulta informativa de resultados del Sorteo Extraordinario de la Lotería de Navidad de España (sin venta, sin apuestas, sin promociones y sin cobros).
- **URL del servidor MCP (Streamable HTTP, HTTPS):** `https://loteria.agentrepo.dev/mcp`
- **URL de esquema OpenAPI 3.1 (respaldo de solo lectura):** `https://loteria.agentrepo.dev/openapi.json`
- **Web pública del comprobador:** `https://loteria.agentrepo.dev/`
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

## Declaración de admisibilidad

Este conector ofrece exclusivamente consulta informativa de premios publicados para el Sorteo Extraordinario de la Lotería de Navidad de España. No vende boletos, no facilita apuestas, no tramita pagos ni gestiona cobros.
