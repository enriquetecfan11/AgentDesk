import { describe, expect, it } from 'vitest';

import { summarizeArgs } from './request-args';

describe('summarizeArgs', () => {
  it('keeps short values', () => {
    const args = { taskId: 'abc', limit: 5, done: false, parent: null };
    expect(summarizeArgs(args)).toEqual(args);
  });

  it('cuts long texts and says how long they were', () => {
    const { body } = summarizeArgs({ body: 'x'.repeat(5000) }) as { body: string };
    expect(body).toBe(`${'x'.repeat(120)}… (5000 caracteres)`);
  });

  it('hides secrets, by key and by shape', () => {
    expect(summarizeArgs({ apiKey: 'hola', note: 'usa agt_1a2b3c' })).toEqual({
      apiKey: '[oculto]',
      note: 'usa agt_[oculto]',
    });
  });

  it('limits lists and nesting', () => {
    const out = summarizeArgs({
      ids: Array.from({ length: 30 }, (_, i) => i),
      a: { b: { c: { d: 1 } } },
    });
    expect(out.ids).toHaveLength(11);
    expect(out.a).toEqual({ b: { c: '…' } });
  });
});
