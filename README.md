# AgentRepo · Lotería de Navidad 2026 MCP

Servidor MCP de solo lectura (stdio y Streamable HTTP) y API REST para comprobar décimos y participaciones del Sorteo Extraordinario de la Lotería de Navidad 2026 de España, separando donativos/recargos y retención fiscal estimada.

## Endpoints públicos en producción (AgentRepo.dev)

- **Comprobador web (ES):** https://agentrepo.dev/es/loteria
- **Comprobador web (EN):** https://agentrepo.dev/en/loteria
- **Servidor MCP remoto (Streamable HTTP):** `https://agentrepo.dev/api/loteria/mcp`
- **Esquema OpenAPI 3.1 (solo lectura):** `https://agentrepo.dev/api/loteria/openapi.json`
- **Snapshot JSON de resultados 2026:** `https://media.agentrepo.dev/loteria/2026-results.json`

## Herramientas MCP (solo lectura)

1. `validar_numero(numero, importe_jugado="20", importe_pagado=None)`: comprueba un número de 5 cifras conservando ceros iniciales, separa donativo/recargo y calcula bruto, retención estimada (20% sobre el exceso proporcional de 40.000 € por décimo) y neto.
2. `validar_numeros(participaciones)`: comprueba un lote de 1 a 100 participaciones y devuelve el detalle por número y el neto conocido total.

### Reglas de integridad
- Con estado `pending` o `source_unavailable` nunca devuelve `0 €` como resultado definitivo.
- Solo devuelve `no_prize` cuando el snapshot tiene `verified: true` y `complete: true` con las 1.807 extracciones completas.
- No guarda números ni importes del usuario.

## Uso con Muse (WhatsApp), Claude y ChatGPT

- **Muse (WhatsApp / web):** abre https://agentrepo.dev/es/loteria y pulsa **Compartir instrucciones** o **Copiar instrucciones** en el bloque *Usar con Muse*, o envía a Muse la URL `https://agentrepo.dev/api/loteria/mcp`.
- **Claude:** en *Conectores > Añadir conector personalizado*, introduce `https://agentrepo.dev/api/loteria/mcp`.
- **ChatGPT:** en *Modo desarrollador > Crear app*, introduce `https://agentrepo.dev/api/loteria/mcp`.

Dossier completo para el directorio de Muse en `docs/MUSE_CONNECTOR_SUBMISSION.md`.

## Ejecución local

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 1. Modo stdio (Claude Desktop, Cursor, Codex)
```bash
python server.py
```

### 2. Modo remoto Streamable HTTP (Muse, Claude remoto, ChatGPT)
```bash
uvicorn remote:app --host 127.0.0.1 --port 8137
```

Verificar en otra terminal con el cliente oficial MCP:
```bash
python verify.py http://127.0.0.1:8137/mcp
# O contra producción:
python verify.py https://agentrepo.dev/api/loteria/mcp
```

### 3. Tests
```bash
pytest -q
```

## Licencia

MIT
