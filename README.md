# AgentRepo · Lotería de Navidad 2026 (Cloudflare Worker + MCP)

Aplicación web independiente, API REST y servidor MCP de solo lectura (Streamable HTTP + stdio) para comprobar décimos y participaciones del Sorteo Extraordinario de la Lotería de Navidad 2026 de España, separando donativos/recargos y retención fiscal estimada.

## Endpoints públicos en producción

- **Comprobador web + guía Muse:** https://loteria.agentrepo.dev/
- **Servidor MCP remoto (Streamable HTTP):** `https://loteria.agentrepo.dev/mcp`
- **Esquema OpenAPI 3.1 (solo lectura):** `https://loteria.agentrepo.dev/openapi.json`
- **API de resultados:** `https://loteria.agentrepo.dev/api/results`
- **API de validación:** `POST https://loteria.agentrepo.dev/api/validate`
- **Snapshot JSON de resultados 2026 (R2):** `https://media.agentrepo.dev/loteria/2026-results.json`

## Herramientas MCP (solo lectura)

1. `validar_numero(numero, importe_jugado="20", importe_pagado=None)`: comprueba un número de 5 cifras conservando ceros iniciales, separa donativo/recargo y calcula bruto, retención estimada (20% sobre el exceso proporcional de 40.000 € por décimo) y neto.
2. `validar_numeros(participaciones)`: comprueba un lote de 1 a 100 participaciones y devuelve el detalle por número y el neto conocido total.

## Uso con Muse (WhatsApp), Claude y ChatGPT

- **Muse (WhatsApp / web):** abre https://loteria.agentrepo.dev/ y pulsa **Compartir instrucciones** o **Copiar instrucciones**, o indica a Muse la URL `https://loteria.agentrepo.dev/mcp`.
- **Claude:** en *Conectores > Añadir conector personalizado*, introduce `https://loteria.agentrepo.dev/mcp`.
- **ChatGPT:** en *Modo desarrollador > Crear app*, introduce `https://loteria.agentrepo.dev/mcp`.

Dossier completo para el directorio de Muse en `docs/MUSE_CONNECTOR_SUBMISSION.md`.

## Desarrollo y tests

```bash
# Tests del Worker (Node 22+)
npm test

# Tests Python + verificación contra producción
pytest -q
python verify.py https://loteria.agentrepo.dev/mcp
```

## Licencia

MIT
