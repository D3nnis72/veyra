import { afterEach, describe, expect, it } from 'vitest';
import { createVeyraServer, type VeyraServerInstance } from '../src/app.js';

let server: VeyraServerInstance | null = null;

afterEach(async () => {
  if (server) {
    await server.stop();
    server = null;
  }
});

describe('HTTP /api/blocks priority contract', () => {
  it('persists, updates, filters, and validates block priority', async () => {
    server = createVeyraServer({ dbPath: ':memory:', port: 0, host: '127.0.0.1' });
    const { url } = await server.start();

    // Create default (normal), high, and low blocks
    const rNormal = await fetch(`${url}/api/blocks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Normal task' }),
    });
    expect(rNormal.status).toBe(201);
    const { block: normalBlock } = (await rNormal.json()) as {
      block: { id: string; priority: string };
    };
    expect(normalBlock.priority).toBe('normal');

    const rHigh = await fetch(`${url}/api/blocks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'High task', priority: 'high' }),
    });
    expect(rHigh.status).toBe(201);
    const { block: highBlock } = (await rHigh.json()) as {
      block: { id: string; priority: string };
    };
    expect(highBlock.priority).toBe('high');

    // Filter by priority=high
    const listHigh = await fetch(`${url}/api/blocks?priority=high`);
    expect(listHigh.status).toBe(200);
    const { blocks: highList } = (await listHigh.json()) as { blocks: Array<{ id: string }> };
    expect(highList.map((b) => b.id)).toEqual([highBlock.id]);

    // Update normal -> low
    const patchRes = await fetch(`${url}/api/blocks/${normalBlock.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ priority: 'low' }),
    });
    expect(patchRes.status).toBe(200);
    const { block: updated } = (await patchRes.json()) as { block: { priority: string } };
    expect(updated.priority).toBe('low');

    // Reject invalid priority query param with 400
    const badRes = await fetch(`${url}/api/blocks?priority=urgent`);
    expect(badRes.status).toBe(400);
  });
});
