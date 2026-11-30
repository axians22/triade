import { HttpStatus, Injectable } from '@nestjs/common';
import { youtube, type youtube_v3 } from '@googleapis/youtube';
import { OAuth2Client } from 'google-auth-library';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AppConfig } from '../config/app-config.service.js';

export const OAUTH_CALLBACK_PATH = '/api/channels/oauth/callback';
/** Per request to Google (token exchange, YouTube metadata calls). Uploads set their own. */
export const GOOGLE_API_TIMEOUT_MS = 15_000;

/** Builds the Google OAuth and YouTube clients for the channel connection and the uploads. */
@Injectable()
export class GoogleOAuth {
  constructor(private readonly config: AppConfig) {}

  /** PUBLIC_URL/api/channels/oauth/callback: fixed by the configuration, never taken from a request. */
  get redirectUri(): string {
    return `${this.config.publicUrl}${OAUTH_CALLBACK_PATH}`;
  }

  get configured(): boolean {
    return this.config.googleClientId !== undefined && this.config.googleClientSecret !== undefined;
  }

  /** A fresh OAuth client (one per channel or request: credentials are per client). */
  client(): OAuth2Client {
    if (!this.configured) {
      throw new AppException(ErrorCode.GOOGLE_NOT_CONFIGURED, 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to connect YouTube channels', HttpStatus.SERVICE_UNAVAILABLE);
    }
    return new OAuth2Client({ clientId: this.config.googleClientId, clientSecret: this.config.googleClientSecret, redirectUri: this.redirectUri });
  }

  youtube(auth: OAuth2Client): youtube_v3.Youtube {
    return youtube({ version: 'v3', auth, timeout: GOOGLE_API_TIMEOUT_MS, retry: false });
  }
}
