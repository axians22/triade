import type { SelectHTMLAttributes } from 'react';
import { languageOptions } from '../lib/languages.ts';
import { SelectField } from './ui.tsx';

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange' | 'children'> & { label: string; hint?: string; error?: string; value: string; onChange: (tag: string) => void };

export function LanguageSelect({ value, onChange, ...rest }: Props) {
  return (
    <SelectField {...rest} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a language…</option>
      {languageOptions(value).map((o) => (
        <option key={o.tag} value={o.tag}>
          {o.label}
        </option>
      ))}
    </SelectField>
  );
}
