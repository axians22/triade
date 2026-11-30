import { describe, expect, it } from 'vitest';
import { classifyUploadError } from './resumable-upload.js';

describe('classifyUploadError', () => {
  it('daily limits wait for the quota reset whatever the 4xx status (uploadLimitExceeded comes as 400)', () => {
    expect(classifyUploadError(400, 'uploadLimitExceeded')).toBe('quota');
    expect(classifyUploadError(403, 'quotaExceeded')).toBe('quota');
    expect(classifyUploadError(403, 'dailyLimitExceeded')).toBe('quota');
  });

  it('rate limits are transient', () => {
    expect(classifyUploadError(403, 'rateLimitExceeded')).toBe('unavailable');
    expect(classifyUploadError(403, 'userRateLimitExceeded')).toBe('unavailable');
    expect(classifyUploadError(429, '')).toBe('unavailable');
  });

  it('keeps the other statuses', () => {
    expect(classifyUploadError(401, 'authError')).toBe('unauthorized');
    expect(classifyUploadError(403, 'forbidden')).toBe('forbidden');
    expect(classifyUploadError(400, 'invalidTags')).toBe('rejected');
    expect(classifyUploadError(408, '')).toBe('unavailable');
    expect(classifyUploadError(503, 'backendError')).toBe('unavailable');
  });
});
