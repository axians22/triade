import { describe, expect, it } from 'vitest';
import { VideoState } from '../generated/prisma/enums.js';
import { canCancel, canRetry, InvalidTransitionError, nextState } from './video-state.js';

const ALL = Object.values(VideoState);
const allowed: [VideoState, VideoState][] = [
  ['QUEUED', 'SCRIPTING'],
  ['QUEUED', 'RENDERING'],
  ['QUEUED', 'UPLOADING'],
  ['QUEUED', 'FAILED'],
  ['QUEUED', 'CANCELLED'],
  ['SCRIPTING', 'SCRIPTED'],
  ['SCRIPTING', 'FAILED'],
  ['SCRIPTED', 'RENDERING'],
  ['SCRIPTED', 'FAILED'],
  ['RENDERING', 'RENDERED'],
  ['RENDERING', 'FAILED'],
  ['RENDERED', 'UPLOADING'],
  ['RENDERED', 'FAILED'],
  ['RENDERED', 'CANCELLED'],
  ['UPLOADING', 'RENDERED'],
  ['UPLOADING', 'UPLOADED'],
  ['UPLOADING', 'FAILED'],
  ['FAILED', 'QUEUED'],
  ['FAILED', 'CANCELLED'],
];
const key = (from: VideoState, to: VideoState) => `${from}->${to}`;
const allowedKeys = new Set(allowed.map(([f, t]) => key(f, t)));
const table = ALL.flatMap((from) => ALL.map((to) => [from, to, allowedKeys.has(key(from, to))] as const));

describe('nextState', () => {
  it.each(table.filter(([, , ok]) => ok))('%s -> %s is allowed', (from, to) => {
    expect(nextState(from, to)).toBe(to);
  });

  it.each(table.filter(([, , ok]) => !ok))('%s -> %s throws', (from, to) => {
    expect(() => nextState(from, to)).toThrow(InvalidTransitionError);
  });

  it('only FAILED can be retried; QUEUED, FAILED and a waiting RENDERED video can be cancelled', () => {
    expect(ALL.filter(canRetry)).toEqual(['FAILED']);
    expect(ALL.filter(canCancel).toSorted()).toEqual(['FAILED', 'QUEUED', 'RENDERED']);
  });
});
