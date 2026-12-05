import type { VideoState, VideoStep } from '../generated/prisma/enums.js';

/** Every allowed state change (plan section 2). Anything else is a bug and throws. */
export const TRANSITIONS: Readonly<Record<VideoState, readonly VideoState[]>> = {
  // A retried video goes back to QUEUED and resumes at the step that failed, so it may start any step.
  QUEUED: ['SCRIPTING', 'RENDERING', 'UPLOADING', 'FAILED', 'CANCELLED'],
  SCRIPTING: ['SCRIPTED', 'FAILED'],
  SCRIPTED: ['RENDERING', 'FAILED'],
  RENDERING: ['RENDERED', 'FAILED'],
  // A rendered video may wait long (no YouTube account yet, daily cap): it can be given up.
  RENDERED: ['UPLOADING', 'FAILED', 'CANCELLED'],
  UPLOADING: ['UPLOADED', 'FAILED', 'RENDERED'],
  UPLOADED: [],
  FAILED: ['QUEUED', 'CANCELLED'],
  CANCELLED: [],
};

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: VideoState,
    readonly to: VideoState,
  ) {
    super(`A video cannot go from ${from} to ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export function canTransition(from: VideoState, to: VideoState): boolean {
  return TRANSITIONS[from].includes(to);
}

/** The state after the change, or InvalidTransitionError. */
export function nextState(from: VideoState, to: VideoState): VideoState {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
  return to;
}

/** The state while a step runs, and once it is done. */
export const RUNNING_STATE: Readonly<Record<VideoStep, VideoState>> = { SCRIPT: 'SCRIPTING', RENDER: 'RENDERING', UPLOAD: 'UPLOADING' };
export const DONE_STATE: Readonly<Record<VideoStep, VideoState>> = { SCRIPT: 'SCRIPTED', RENDER: 'RENDERED', UPLOAD: 'UPLOADED' };
/** The step queued once a step is done; null after the last one. */
export const NEXT_STEP: Readonly<Record<VideoStep, VideoStep | null>> = { SCRIPT: 'RENDER', RENDER: 'UPLOAD', UPLOAD: null };

/** Staff may retry a failed video and cancel one that is not being worked on. */
export const canRetry = (s: VideoState) => canTransition(s, 'QUEUED');
export const canCancel = (s: VideoState) => canTransition(s, 'CANCELLED');
/** Being made right now (queued or in a step): it can be neither deleted nor replaced. */
export const IN_PROGRESS_STATES: readonly VideoState[] = ['QUEUED', 'SCRIPTING', 'SCRIPTED', 'RENDERING', 'RENDERED', 'UPLOADING'];
export const isInProgress = (s: VideoState) => IN_PROGRESS_STATES.includes(s);
