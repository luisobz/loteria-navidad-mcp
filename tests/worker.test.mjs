import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.mjs';
import { validateBatch, validateNumber } from '../src/engine.mjs';
import { handleMcpJsonRpc } from '../src/mcp.mjs';

const PROVISIONAL_SNAPSHOT = {
  year: 2026,
  verified: true,
  complete: false,
  source: 'SELAE',
  updated_at: '2026-12-22T11:00:00+01:00',
  prizes: [{ number: '11076', kind: 'first' }],
};

test('engine preserves leading zeros and keeps pending net null', () => {
  const res = validateNumber(
    { number: '03842', played: '2.40', paid: '3' },
    PROVISIONAL_SNAPSHOT,
  );
  assert.equal(res.number, '03842');
  assert.equal(res.status, 'pending');
  assert.equal(res.donationOrFee, '0.60');
  assert.equal(res.net, null);
});

test('engine computes proportional prize and 20% tax above 40k', () => {
  const batch = validateBatch(
    [
      { number: '11076', played: '2.40', paid: '3.00' },
      { number: '00001', played: '20.00', paid: '20.00' },
    ],
    PROVISIONAL_SNAPSHOT,
  );
  assert.equal(batch.knownNet, '39360.00');
  assert.equal(batch.final, false);
  assert.equal(batch.results[0].status, 'prize_confirmed');
  assert.equal(batch.results[1].status, 'pending');
});

test('mcp handler initialize, notifications, tools/list and tools/call', () => {
  const init = handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
    PROVISIONAL_SNAPSHOT,
  );
  assert.equal(init.result.serverInfo.name, 'agentrepo-loteria');

  const notif = handleMcpJsonRpc(
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    PROVISIONAL_SNAPSHOT,
  );
  assert.equal(notif, null);

  const tools = handleMcpJsonRpc(
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    PROVISIONAL_SNAPSHOT,
  );
  assert.deepEqual(
    tools.result.tools.map((t) => t.name),
    ['validar_numero', 'validar_numeros'],
  );

  const call = handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'validar_numero',
        arguments: { numero: '11076', importe_jugado: '2.40', importe_pagado: '3.00' },
      },
    },
    PROVISIONAL_SNAPSHOT,
  );
  assert.equal(call.result.structuredContent.net, '39360.00');
});

test('worker serves health, openapi.json and rejects forbidden MCP host', async () => {
  const health = await worker.fetch(new Request('https://loteria.agentrepo.dev/health'), {});
  assert.equal(health.status, 200);

  const oa = await worker.fetch(new Request('https://loteria.agentrepo.dev/openapi.json'), {});
  assert.equal(oa.status, 200);
  const spec = await oa.json();
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(spec.components.securitySchemes.ApiKeyAuth.name, 'X-API-Key');

  const validKey = await worker.fetch(
    new Request('https://loteria.agentrepo.dev/mcp', {
      method: 'POST',
      headers: {
        Host: 'loteria.agentrepo.dev',
        'Content-Type': 'application/json',
        'X-API-Key': 'loteria-2026-public',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    }),
    {},
  );
  assert.equal(validKey.status, 200);

  const badKey = await worker.fetch(
    new Request('https://loteria.agentrepo.dev/mcp', {
      method: 'POST',
      headers: {
        Host: 'loteria.agentrepo.dev',
        'Content-Type': 'application/json',
        'X-API-Key': 'invalid-key',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    }),
    {},
  );
  assert.equal(badKey.status, 401);

  const badHost = await worker.fetch(
    new Request('https://evil.example/mcp', {
      method: 'POST',
      headers: { Host: 'evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    }),
    {},
  );
  assert.equal(badHost.status, 403);

  const mcpSseGet = await worker.fetch(
    new Request('https://loteria.agentrepo.dev/mcp', {
      method: 'GET',
      headers: { Accept: 'text/event-stream' },
    }),
    {},
  );
  assert.equal(mcpSseGet.status, 405);

  const badCheck = await worker.fetch(
    new Request('https://loteria.agentrepo.dev/api/check?n=123'),
    {},
  );
  assert.equal(badCheck.status, 422);
});
