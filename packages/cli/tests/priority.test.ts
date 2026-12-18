import { createVeyraServer, type VeyraServerInstance } from '@veyra/server';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/index.js';

let server: VeyraServerInstance | null = null;

afterEach(async () => {
  if (server) {
    await server.stop();
    server = null;
  }
});

async function execCli(serverUrl: string, args: string[]) {
  let stdout = '';
  let stderr = '';
  const exitCode = await runCli(args, {
    env: {
      ...process.env,
      VEYRA_SERVER_URL: serverUrl,
    },
    stdout: (chunk) => {
      stdout += chunk;
    },
    stderr: (chunk) => {
      stderr += chunk;
    },
  });
  return { exitCode, stdout, stderr };
}

describe('CLI priority flags', () => {
  it('supports --priority on add, update, blocks, and inbox commands', async () => {
    server = createVeyraServer({ dbPath: ':memory:', port: 0, host: '127.0.0.1' });
    const { url } = await server.start();

    const added = await execCli(url, [
      '--json',
      'add',
      'Fix critical extraction bug',
      '--priority',
      'high',
    ]);
    expect(added.exitCode).toBe(0);
    const created = JSON.parse(added.stdout) as { id: string; priority: string };
    expect(created.priority).toBe('high');

    const listedHigh = await execCli(url, ['blocks', '--priority', 'high']);
    expect(listedHigh.exitCode).toBe(0);
    expect(listedHigh.stdout).toContain('Fix critical extraction bug');
    expect(listedHigh.stdout).toContain('[high');

    const updated = await execCli(url, [
      '--json',
      'update',
      created.id,
      '--priority',
      'low',
    ]);
    expect(updated.exitCode).toBe(0);
    expect((JSON.parse(updated.stdout) as { priority: string }).priority).toBe('low');

    const listedHighAfter = await execCli(url, ['blocks', '--priority', 'high']);
    expect(listedHighAfter.exitCode).toBe(0);
    expect(listedHighAfter.stdout).toContain('No matching blocks.');

    const listedLow = await execCli(url, ['inbox', '--priority', 'low']);
    expect(listedLow.exitCode).toBe(0);
    expect(listedLow.stdout).toContain('Fix critical extraction bug');
  });
});
