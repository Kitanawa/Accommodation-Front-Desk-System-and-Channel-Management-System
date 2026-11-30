import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv } from '../src/env.js';

test('.env wins over a system variable; empty values and missing files change nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ai-env-')), file = join(dir, '.env');
  try {
    writeFileSync(file, '# comment\r\nOPENAI_API_KEY=from-file\r\nOPENAI_MODEL=same\r\nLOCAL_MODEL=\r\nAI_PORT="3002"\r\n');
    const env = { OPENAI_API_KEY: 'from-windows', OPENAI_MODEL: 'same', LOCAL_MODEL: 'keep' };
    assert.deepEqual(loadEnv(file, env), ['OPENAI_API_KEY']);
    assert.deepEqual(env, { OPENAI_API_KEY: 'from-file', OPENAI_MODEL: 'same', LOCAL_MODEL: 'keep', AI_PORT: '3002' });
    assert.deepEqual(loadEnv(join(dir, 'missing'), env), []);
    assert.equal(env.OPENAI_API_KEY, 'from-file');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
