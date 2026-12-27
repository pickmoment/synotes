import { test } from 'node:test';
import assert from 'node:assert/strict';

test('Missing client IDs keep manual cloud actions disabled without making requests', async () => {
  const previous = globalThis.fetch;
  let requests = 0;
  Object.assign(globalThis, { __DRIVE__: true, __DROPBOX__: true });
  globalThis.fetch = () => {
    requests++;
    throw new Error('Unexpected HTTP request');
  };
  try {
    const { providers } = await import('../src/cloud/index.ts');
    assert.deepEqual(
      providers.map((p) => p.id),
      ['drive', 'dropbox'],
    );
    for (const provider of providers) {
      assert.equal(provider.configured, false);
      if (provider.id === 'dropbox') {
        await assert.rejects(provider.start({ kind: 'backup', json: '{}' }), /설정/);
        await assert.rejects(provider.start({ kind: 'restore' }), /설정/);
      } else {
        await assert.rejects(provider.backup('{}'), /설정/);
        await assert.rejects(provider.restore(), /설정/);
      }
    }
    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = previous;
    Reflect.deleteProperty(globalThis, '__DRIVE__');
    Reflect.deleteProperty(globalThis, '__DROPBOX__');
  }
});
