import { countriesOf, countryName, countryOf, flagOf } from './country.ts';

describe('country of a language', () => {
  it('uses the region of the tag, or the usual country of the language', () => {
    expect(countryOf('pt-BR')).toBe('BR');
    expect(countryOf('pt-PT')).toBe('PT');
    expect(countryOf('en-gb')).toBe('GB');
    expect(countryOf('zh-Hant-TW')).toBe('TW');
    expect(countryOf('pt')).toBe('BR');
    expect(countryOf('EN')).toBe('US');
    expect(countryOf('es')).toBe('MX');
    expect(countryOf('ja')).toBeNull();
    expect(countryOf('')).toBeNull();
  });

  it('names and flags a country, and removes duplicates', () => {
    expect(countryName('BR')).toBe('Brazil');
    expect(countryName('US')).toBe('United States');
    expect(flagOf('BR')).toBe('🇧🇷');
    expect(flagOf('mx')).toBe('🇲🇽');
    expect(countriesOf(['pt', 'pt-BR', 'en', 'ja'])).toEqual(['BR', 'US']);
  });
});
