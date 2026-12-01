import { useState } from 'react';
import { Button } from '../components/ui.tsx';

/** Same rules as the API (api/src/google/google-client.service.ts), so mistakes show before the request. */
export function validateGoogleClient(clientId: string, clientSecret: string): Record<string, string> {
  const errors: Record<string, string> = {};
  const id = clientId.trim();
  const secret = clientSecret.trim();
  if (id.length < 8 || id.length > 300 || !/^[A-Za-z0-9._-]+$/.test(id)) {
    errors.clientId = 'Paste the client id from Google Cloud (it ends in .apps.googleusercontent.com).';
  }
  if (secret.length < 8 || secret.length > 300 || /\s/.test(secret)) {
    errors.clientSecret = 'Paste the whole client secret: at least 8 characters, no spaces.';
  }
  return errors;
}

function CopyValue({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <li className="flex flex-wrap items-center gap-2">
      <code className="min-w-0 break-all rounded bg-sunken px-2 py-1 text-sm">{value}</code>
      <Button variant="ghost" onClick={() => void copy()} aria-label={`Copy ${value}`}>
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </li>
  );
}

/** What to register on the OAuth client in Google Cloud (APIs & Services › Credentials). */
export function GoogleRegistration({ javascriptOrigins, redirectUri }: { javascriptOrigins: readonly string[]; redirectUri: string }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <h3 className="font-medium">Authorized JavaScript origins</h3>
        <ul className="mt-1 flex flex-col gap-1" aria-label="Authorized JavaScript origins">
          {javascriptOrigins.map((o) => (
            <CopyValue key={o} value={o} />
          ))}
        </ul>
      </div>
      <div>
        <h3 className="font-medium">Authorized redirect URI</h3>
        <ul className="mt-1" aria-label="Authorized redirect URI">
          <CopyValue value={redirectUri} />
        </ul>
      </div>
    </div>
  );
}
