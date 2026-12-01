import { HttpStatus, Injectable } from '@nestjs/common';
import { youtube, type youtube_v3 } from '@googleapis/youtube';
import { OAuth2Client } from 'google-auth-library';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { GoogleClientService } from '../google/google-client.service.js';

export { OAUTH_CALLBACK_PATH } from '../google/google-client.service.js';
/** Per request to Google (token exchange, YouTube metadata calls). Uploads set their own. */
export const GOOGLE_API_TIMEOUT_MS = 15_000;

/** Builds the Google OAuth and YouTube clients for the channel connection and the uploads. */
@Injectable()
export class GoogleOAuth {
  constructor(private readonly googleClient: GoogleClientService) {}

  /** PUBLIC_URL/api/channels/oauth/callback: fixed by the configuration, never taken from a request. */
  get redirectUri(): string {
    return this.googleClient.redirectUri;
  }

  async configured(): Promise<boolean> {
    return (await this.googleClient.get()) !== null;
  }

  /** A fresh OAuth client (one per channel or request: credentials are per client), with the client saved in Settings. */
  async client(): Promise<OAuth2Client> {
    const creds = await this.googleClient.get();
    if (!creds) {
      throw new AppException(ErrorCode.GOOGLE_NOT_CONFIGURED, 'Set the Google OAuth client in Settings to connect YouTube channels', HttpStatus.SERVICE_UNAVAILABLE);
    }
    return new OAuth2Client({ clientId: creds.clientId, clientSecret: creds.clientSecret, redirectUri: this.redirectUri });
  }

  youtube(auth: OAuth2Client): youtube_v3.Youtube {
    return youtube({ version: 'v3', auth, timeout: GOOGLE_API_TIMEOUT_MS, retry: false });
  }
}
