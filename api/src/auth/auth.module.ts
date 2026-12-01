import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { LocalUserService } from './local-user.service.js';
import { GoogleTokenVerifier } from './google-verifier.js';
import { SessionService } from './session.service.js';

@Module({
  controllers: [AuthController],
  providers: [GoogleTokenVerifier, SessionService, LocalUserService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [SessionService, LocalUserService],
})
export class AuthModule {}
