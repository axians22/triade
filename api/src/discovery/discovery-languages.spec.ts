import { describe, expect, it } from 'vitest';
import { baseLanguage, guessTitleLanguage, videoInLanguage } from './discovery-languages.js';

describe('discovery languages', () => {
  it('reduces a language tag to its base', () => {
    expect(baseLanguage('pt-BR')).toBe('pt');
    expect(baseLanguage('EN_us')).toBe('en');
    expect(baseLanguage('')).toBeNull();
    expect(baseLanguage(null)).toBeNull();
  });

  it('guesses the language of a title', () => {
    expect(guessTitleLanguage('Obsession Never Stops🔥#motivation #discipline')).toBe('en');
    expect(guessTitleLanguage('Why the Roman Empire really fell')).toBe('en');
    expect(guessTitleLanguage('Por que você não consegue parar de procrastinar')).toBe('pt');
    expect(guessTitleLanguage('A queda do império romano')).toBe('pt');
    expect(guessTitleLanguage('¿Por qué el imperio romano cayó?')).toBe('es');
    expect(guessTitleLanguage('La historia más extraña del mundo')).toBe('es');
    expect(guessTitleLanguage('INFJ 🔥 #shorts')).toBeNull();
  });

  it('keeps a video only in its own language: declared first, then the title, unknown left out', () => {
    expect(videoInLanguage({ language: 'pt-BR', title: 'The empire that vanished' }, 'pt')).toBe(true);
    expect(videoInLanguage({ language: 'en', title: 'A queda de Roma' }, 'pt')).toBe(false);
    expect(videoInLanguage({ language: 'hi', title: 'The empire that vanished' }, 'en')).toBe(false);
    expect(videoInLanguage({ language: null, title: 'Obsession Never Stops' }, 'pt')).toBe(false);
    expect(videoInLanguage({ language: null, title: 'Obsession Never Stops' }, 'en')).toBe(true);
    expect(videoInLanguage({ language: null, title: 'INFJ 🔥 #shorts' }, 'en')).toBe(false);
  });
});
