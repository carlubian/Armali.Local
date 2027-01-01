import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StorageValidationError } from '@armali/storage';
import { z } from 'zod';
import { formatValidationError } from './validation-error.js';

describe('formatValidationError', () => {
  it('formats StorageValidationError with bounded issue summary and recovery hint', () => {
    const schema = z.object({
      a: z.number(),
      b: z.string(),
      c: z.boolean(),
      d: z.array(z.string()),
    });
    const parsed = schema.safeParse({ a: 'x', b: 1, c: 'no', d: 42 });
    assert.equal(parsed.success, false);

    const err = new StorageValidationError('C:\\tmp\\static-universe.json', parsed.error.issues);
    const msg = formatValidationError(
      'static-universe.json',
      err,
      'Usa "Refrescar datos" para regenerarlo.',
    );

    assert.ok(msg.includes('static-universe.json'));
    assert.ok(msg.includes('formato inválido'));
    assert.ok(msg.includes('(+1 más)'));
    assert.ok(msg.includes('Refrescar datos'));
    assert.equal(msg.includes('C:\\tmp'), false);
  });

  it('formats SyntaxError for broken JSON cleanly', () => {
    let syntaxErr: unknown;
    try {
      JSON.parse('{ broken');
    } catch (e) {
      syntaxErr = e;
    }

    const msg = formatValidationError('fenrir.local.json', syntaxErr);
    assert.ok(msg.includes('JSON inválido'));
    assert.ok(msg.includes('fenrir.local.json'));
  });
});
