import {
  DEFAULT_RESULTS_URL,
  LotteryValidationError,
  loadLotterySnapshot,
  validateBatch,
  validateNumber,
} from './engine.mjs';
import {
  MCP_DEFAULT_PROTOCOL,
  handleMcpJsonRpc,
  isAllowedMcpHost,
  isAllowedMcpOrigin,
} from './mcp.mjs';

const PUBLIC_API_KEY = 'loteria-2026-public';

const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'AgentRepo Lotería de Navidad 2026 API',
    version: '1.2.0',
    description:
      'API pública de solo lectura para comprobar décimos y participaciones de la Lotería de Navidad 2026 de España (1.807 premios oficiales). Clave API pública gratuita para conectores personalizados: X-API-Key: loteria-2026-public.',
  },
  servers: [{ url: 'https://loteria.agentrepo.dev' }],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
        description:
          'Clave pública gratuita de solo lectura: loteria-2026-public',
      },
    },
  },
  security: [{ ApiKeyAuth: [] }],
  paths: {
    '/api/check': {
      get: {
        operationId: 'checkSingleLoteriaTicket',
        summary: 'Comprobar un número de 5 cifras vía GET',
        parameters: [
          {
            name: 'n',
            in: 'query',
            required: true,
            schema: { type: 'string', pattern: '^[0-9]{5}$' },
            description: 'Número de 5 cifras conservando ceros iniciales.',
          },
          {
            name: 'played',
            in: 'query',
            required: false,
            schema: { type: 'string', default: '20' },
            description: 'Importe jugado en euros.',
          },
          {
            name: 'paid',
            in: 'query',
            required: false,
            schema: { type: 'string' },
            description: 'Importe pagado en euros (opcional).',
          },
        ],
        responses: {
          200: { description: 'Resultado del número consultado' },
          422: { description: 'Número o importes inválidos' },
        },
      },
    },
    '/api/results': {
      get: {
        operationId: 'getLoteriaResults',
        summary: 'Obtener snapshot actual de premios confirmados 2026',
        responses: {
          200: { description: 'Snapshot de resultados 2026' },
        },
      },
    },
    '/api/validate': {
      post: {
        operationId: 'validateLoteriaTickets',
        summary: 'Validar entre 1 y 100 décimos o participaciones',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['items'],
                properties: {
                  items: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 100,
                    items: {
                      type: 'object',
                      required: ['number'],
                      properties: {
                        number: { type: 'string', pattern: '^[0-9]{5}$' },
                        played: { type: 'string', default: '20' },
                        paid: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Resultado detallado por participación' },
          422: { description: 'Error de validación en números o importes' },
        },
      },
    },
  },
};

const MCP_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Authorization, X-API-Key',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version',
  'Cache-Control': 'no-store',
  'MCP-Protocol-Version': MCP_DEFAULT_PROTOCOL,
};

function isValidOptionalApiKey(request) {
  const apiKey = request.headers.get('x-api-key');
  if (apiKey !== null && apiKey.trim() !== '') {
    return apiKey.trim() === PUBLIC_API_KEY;
  }
  const auth = request.headers.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token !== '') return token === PUBLIC_API_KEY;
  }
  return true;
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const resultsUrl = env?.RESULTS_URL || DEFAULT_RESULTS_URL;

    if (url.pathname === '/health') {
      return jsonResponse({ status: 'ok' }, 200, { 'Cache-Control': 'no-store' });
    }

    if (url.pathname === '/openapi.json') {
      return jsonResponse(OPENAPI_SPEC, 200, {
        'Cache-Control': 'public, max-age=300',
        'Access-Control-Allow-Origin': '*',
      });
    }

    if (url.pathname === '/api/results' && request.method === 'GET') {
      if (!isValidOptionalApiKey(request)) {
        return jsonResponse({ error: 'API key inválida. Usa X-API-Key: loteria-2026-public' }, 401);
      }
      const snapshot = await loadLotterySnapshot(resultsUrl);
      if (!snapshot) {
        return jsonResponse(
          {
            year: 2026,
            verified: false,
            complete: false,
            source: null,
            updated_at: null,
            prizes: [],
          },
          200,
          { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' },
        );
      }
      return jsonResponse(snapshot, 200, {
        'Cache-Control': 'public, max-age=60',
        'Access-Control-Allow-Origin': '*',
      });
    }

    if (
      (url.pathname === '/api/check' || url.pathname.startsWith('/check/')) &&
      request.method === 'GET'
    ) {
      if (!isValidOptionalApiKey(request)) {
        return jsonResponse({ error: 'API key inválida. Usa X-API-Key: loteria-2026-public' }, 401);
      }
      const numFromPath = url.pathname.startsWith('/check/')
        ? url.pathname.slice('/check/'.length).replace(/\/+$/, '')
        : '';
      const number = (
        url.searchParams.get('n') ||
        url.searchParams.get('numero') ||
        url.searchParams.get('number') ||
        numFromPath
      ).trim();
      const played =
        url.searchParams.get('played') ||
        url.searchParams.get('jugado') ||
        '20';
      const paid =
        url.searchParams.get('paid') ||
        url.searchParams.get('pagado') ||
        undefined;
      try {
        const snapshot = await loadLotterySnapshot(resultsUrl);
        const result = validateNumber({ number, played, paid }, snapshot);
        return jsonResponse(result, 200, {
          'Cache-Control': 'public, max-age=60',
          'Access-Control-Allow-Origin': '*',
        });
      } catch (err) {
        if (err instanceof LotteryValidationError) {
          return jsonResponse({ error: err.message }, 422, {
            'Access-Control-Allow-Origin': '*',
          });
        }
        return jsonResponse(
          { error: 'No se pudo comprobar en este momento' },
          500,
        );
      }
    }

    if (url.pathname === '/api/validate' && request.method === 'POST') {
      if (!isValidOptionalApiKey(request)) {
        return jsonResponse({ error: 'API key inválida. Usa X-API-Key: loteria-2026-public' }, 401);
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Cuerpo JSON inválido' }, 400);
      }
      const items = Array.isArray(body)
        ? body
        : Array.isArray(body?.items)
          ? body.items
          : [];
      try {
        const snapshot = await loadLotterySnapshot(resultsUrl);
        const result = validateBatch(items, snapshot);
        return jsonResponse(result, 200, {
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
      } catch (err) {
        if (err instanceof LotteryValidationError) {
          return jsonResponse({ error: err.message }, 422);
        }
        return jsonResponse(
          { error: 'No se pudo comprobar en este momento' },
          500,
        );
      }
    }

    if (url.pathname === '/mcp' || url.pathname === '/mcp/') {
      const host = request.headers.get('host');
      const origin = request.headers.get('origin');

      if (request.method === 'OPTIONS') {
        if (!isAllowedMcpOrigin(origin)) {
          return new Response(null, { status: 403 });
        }
        return new Response(null, { status: 204, headers: MCP_HEADERS });
      }

      if (request.method === 'GET') {
        const accept = (request.headers.get('accept') || '').toLowerCase();
        if (accept.includes('text/event-stream')) {
          return jsonResponse(
            {
              error:
                'Streamable HTTP stateless endpoint: use POST with JSON-RPC 2.0 payloads.',
            },
            405,
            { ...MCP_HEADERS, Allow: 'POST, OPTIONS' },
          );
        }
        const snapshot = await loadLotterySnapshot(resultsUrl);
        const majorPrizes = Array.isArray(snapshot?.prizes)
          ? snapshot.prizes.filter((p) => p.kind !== 'pedrea')
          : [];
        return jsonResponse(
          {
            name: 'AgentRepo Lotería de Navidad 2026',
            protocol: 'MCP Streamable HTTP (POST JSON-RPC 2.0)',
            mcp_endpoint: 'https://loteria.agentrepo.dev/mcp',
            auth: {
              type: 'apiKey',
              header: 'X-API-Key',
              public_read_only_key: PUBLIC_API_KEY,
              optional: true,
            },
            tools: ['validar_numero', 'validar_numeros'],
            http_fallback_for_chats_without_mcp:
              'https://loteria.agentrepo.dev/api/check?n={5_digit_number}&played={euros_played}&paid={euros_paid}',
            example_check:
              'https://loteria.agentrepo.dev/api/check?n=11076&played=20',
            openapi: 'https://loteria.agentrepo.dev/openapi.json',
            draw_year: 2026,
            final: Boolean(snapshot?.complete),
            total_prizes_loaded: Array.isArray(snapshot?.prizes)
              ? snapshot.prizes.length
              : 0,
            major_prizes: majorPrizes,
            source: snapshot?.source ?? null,
            updated_at: snapshot?.updated_at ?? null,
          },
          200,
          {
            'Cache-Control': 'public, max-age=60',
            'Access-Control-Allow-Origin': '*',
          },
        );
      }

      if (request.method === 'DELETE') {
        return jsonResponse(
          {
            error:
              'Streamable HTTP stateless endpoint: use POST with JSON-RPC 2.0 payloads.',
          },
          405,
          { ...MCP_HEADERS, Allow: 'POST, OPTIONS' },
        );
      }

      if (request.method === 'POST') {
        if (!isValidOptionalApiKey(request)) {
          return jsonResponse(
            {
              jsonrpc: '2.0',
              id: null,
              error: {
                code: -32001,
                message: 'Invalid API key. Use X-API-Key: loteria-2026-public',
              },
            },
            401,
            MCP_HEADERS,
          );
        }
        if (!isAllowedMcpHost(host) || !isAllowedMcpOrigin(origin)) {
          return jsonResponse(
            {
              jsonrpc: '2.0',
              id: null,
              error: { code: -32000, message: 'Forbidden host or origin' },
            },
            403,
            MCP_HEADERS,
          );
        }

        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse(
            {
              jsonrpc: '2.0',
              id: null,
              error: { code: -32700, message: 'Parse error' },
            },
            400,
            MCP_HEADERS,
          );
        }

        const requests = Array.isArray(body) ? body : [body];
        if (requests.length === 0 || requests.length > 20) {
          return jsonResponse(
            {
              jsonrpc: '2.0',
              id: null,
              error: { code: -32600, message: 'Invalid batch size' },
            },
            400,
            MCP_HEADERS,
          );
        }

        const needsSnapshot = requests.some((r) => r?.method === 'tools/call');
        const snapshot = needsSnapshot
          ? await loadLotterySnapshot(resultsUrl)
          : null;

        const responses = [];
        for (const rpcReq of requests) {
          const rpcRes = handleMcpJsonRpc(rpcReq, snapshot);
          if (rpcRes !== null) responses.push(rpcRes);
        }

        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: MCP_HEADERS });
        }

        return jsonResponse(
          Array.isArray(body) ? responses : responses[0],
          200,
          MCP_HEADERS,
        );
      }
    }

    if (env?.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
