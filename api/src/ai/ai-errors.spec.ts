import { describe, expect, it } from 'vitest';
import { failureCode, noAiAnswer, noAiKey } from './ai-errors.js';
import { AiProviderError } from './ai.types.js';

describe('noAiAnswer says what failed', () => {
  it.each([
    [['ai_timeout', 'TimeoutError'], 'ai_timeout', 504],
    [['ai_rate_limited', 'ai_rate_limited'], 'ai_rate_limited', 503],
    [['ai_bad_output'], 'ai_bad_output', 502],
    [['ai_key_invalid', 'ai_key_invalid'], 'ai_key_invalid', 503],
  ])('%j -> %s', (failures, code, status) => {
    const err = noAiAnswer(failures);
    expect(err.code).toBe(code);
    expect(err.getStatus()).toBe(status);
  });

  it('mixed causes, unknown ones or none stay "the AI did not answer"', () => {
    expect(noAiAnswer(['ai_timeout', 'ai_rate_limited']).code).toBe('ai_unavailable');
    expect(noAiAnswer(['ai_unavailable']).code).toBe('ai_unavailable');
    expect(noAiAnswer([]).code).toBe('ai_unavailable');
  });

  it('no key anywhere is 503 ai_key_missing', () => {
    expect(noAiKey()).toMatchObject({ code: 'ai_key_missing', status: 503 });
  });
});

describe('failureCode', () => {
  it('reads the provider code, else the error name', () => {
    expect(failureCode(new AiProviderError('ai_timeout', 'slow'))).toBe('ai_timeout');
    expect(failureCode(new TypeError('x'))).toBe('TypeError');
    expect(failureCode('weird')).toBe('error');
  });
});
