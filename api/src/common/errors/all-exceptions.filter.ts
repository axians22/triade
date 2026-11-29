import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppException, codeForStatus, type ErrorBody, ErrorCode } from './error-codes.js';
import { describePrismaError, prismaToAppException } from './prisma-errors.js';

const GENERIC_MESSAGES: Record<number, string> = {
  // Plain 400s only come from Express/body-parser (malformed JSON, bad URL encoding): ours are AppExceptions.
  400: 'Malformed request body',
  401: 'Authentication required',
  403: 'Forbidden',
  404: 'Not found',
  405: 'Method not allowed',
  409: 'Conflict',
  410: 'Gone',
  413: 'Payload too large',
  415: 'Unsupported media type',
  429: 'Too many requests',
};

/** Where the error happened, for the log line: method and route path, never the query string or body. */
export interface ErrorContext {
  method?: string;
  path?: string;
}

/** An error body with the HTTP status to answer it with. */
export interface ErrorResponse {
  status: number;
  body: ErrorBody;
}

/** Turns any error into the API error body. Logs what the client must not see; never returns internals. */
export function toErrorResponse(exception: unknown, logger: Logger, context: ErrorContext = {}): ErrorResponse {
  if (exception instanceof AppException) {
    return {
      status: exception.getStatus(),
      body: {
        error: exception.code,
        message: exception.message,
        ...(exception.details === undefined ? {} : { details: exception.details }),
      },
    };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    if (status >= 500) logServerError(logger, exception, context);
    return {
      status,
      body: { error: codeForStatus(status), message: status >= 500 ? 'Internal server error' : (GENERIC_MESSAGES[status] ?? 'Request failed') },
    };
  }
  const mapped = prismaToAppException(exception);
  if (mapped) {
    const where = context.method ? ` on ${context.method} ${context.path ?? ''}` : '';
    // Outages are expected now and then: one warning, no stack. Conflicts/not-found races are worth a warning too.
    logger.warn(`${describePrismaError(exception)}${where} answered ${mapped.code}`);
    return toErrorResponse(mapped, logger, context);
  }
  logServerError(logger, exception, context);
  return { status: HttpStatus.INTERNAL_SERVER_ERROR, body: { error: ErrorCode.INTERNAL, message: 'Internal server error' } };
}

function logServerError(logger: Logger, exception: unknown, context: ErrorContext): void {
  const where = context.method ? ` on ${context.method} ${context.path ?? ''}` : '';
  const prisma = describePrismaError(exception);
  if (prisma) {
    // Prisma messages and stacks quote the query arguments (texts, e-mails): class and code only.
    logger.error(`Unhandled ${prisma}${where}`);
    return;
  }
  const name = exception instanceof Error ? exception.name : typeof exception;
  const stack = exception instanceof Error ? exception.stack : undefined;
  logger.error(`Unhandled ${name}${where}`, stack);
}

/**
 * Turns every error into { error, message, details? }. Unknown errors become a 500 with a
 * generic message: stacks, SQL and driver messages go only to the log, never to the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request | undefined>();
    const { status, body } = toErrorResponse(exception, this.logger, { method: req?.method, path: req?.route?.path ?? req?.path });
    if (res.headersSent) {
      if (!res.writableEnded) res.end();
      return;
    }
    res.status(status).json(body);
  }
}
