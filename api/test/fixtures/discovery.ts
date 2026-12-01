import type { NicheDraft } from '../../src/discovery/discovery-draft.js';

/** A valid AI draft of a discovered niche. */
export const DRAFT: NicheDraft = {
  nicheName: 'Forgotten empires explained',
  summary: 'Small channels get 5x their usual views with calm long explainers about lost empires.',
  format: 'long',
  north: {
    narrator: 'A calm storyteller who speaks to the listener; never claims to be a historian or a real person.',
    theme: 'Lost empires and why they fell',
    promise: 'One forgotten empire, told clearly, in 20 minutes.',
    structure: 'Hook in the present -> rise -> peak -> fall -> what it leaves us -> open question.',
    tone: 'Concrete, everyday words, short sentences.',
    audience: 'Adults who like history documentaries before sleep.',
    forbidden: ['partisan politics', 'health claims'],
  },
};
