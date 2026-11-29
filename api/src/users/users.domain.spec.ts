import { describe, expect, it } from 'vitest';
import { removesLastAdmin } from './users.domain.js';

describe('removesLastAdmin', () => {
  it('is true only when the one admin left would lose the role', () => {
    expect(removesLastAdmin('admin', 'moderator', 1)).toBe(true);
    expect(removesLastAdmin('admin', 'user', 1)).toBe(true);
    expect(removesLastAdmin('admin', 'user', 2)).toBe(false);
    expect(removesLastAdmin('admin', 'admin', 1)).toBe(false);
    expect(removesLastAdmin('moderator', 'user', 1)).toBe(false);
    expect(removesLastAdmin('user', 'admin', 0)).toBe(false);
  });
});
