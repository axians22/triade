import { HttpStatus } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { AppException, ErrorCode } from './error-codes.js';

/**
 * Prisma codes that mean "the database cannot answer right now" (unreachable, auth, timeouts, pool exhausted):
 * https://www.prisma.io/docs/orm/reference/error-reference
 */
const UNAVAILABLE_CODES = new Set(['P1000', 'P1001', 'P1002', 'P1003', 'P1008', 'P1010', 'P1011', 'P1017', 'P2024', 'P2037']);
/** Driver adapter (pg) failure kinds with the same meaning, for errors that arrive without one of the codes above. */
const UNAVAILABLE_KINDS = new Set([
  'DatabaseNotReachable',
  'DatabaseDoesNotExist',
  'DatabaseAccessDenied',
  'AuthenticationFailed',
  'ConnectionClosed',
  'SocketTimeout',
  'TlsConnectionError',
  'TooManyConnections',
]);

function adapterKind(err: Prisma.PrismaClientKnownRequestError): string | undefined {
  const meta = err.meta as { driverAdapterError?: { cause?: { kind?: unknown } } } | undefined;
  const kind = meta?.driverAdapterError?.cause?.kind;
  return typeof kind === 'string' ? kind : undefined;
}

/** True when the error means the database is down or unreachable (not a bug in the query). */
export function isDatabaseUnavailable(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientInitializationError) return true;
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return UNAVAILABLE_CODES.has(err.code) || UNAVAILABLE_KINDS.has(adapterKind(err) ?? '');
  }
  return false;
}

export function databaseUnavailable(): AppException {
  return new AppException(ErrorCode.DATABASE_UNAVAILABLE, 'The database is unavailable. Try again in a moment.', HttpStatus.SERVICE_UNAVAILABLE);
}

/**
 * Maps the Prisma errors that describe a predictable situation to a coded HTTP error; null for the rest
 * (a real bug: the filter answers INTERNAL). Never copies Prisma's message, which can carry query arguments.
 */
export function prismaToAppException(err: unknown): AppException | null {
  if (isDatabaseUnavailable(err)) return databaseUnavailable();
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return null;
  switch (err.code) {
    case 'P2025':
      return AppException.notFound();
    case 'P2002':
      return new AppException(ErrorCode.CONFLICT, 'This already exists', HttpStatus.CONFLICT);
    case 'P2003':
      return new AppException(ErrorCode.CONFLICT, 'A related record no longer exists', HttpStatus.CONFLICT);
    case 'P2034':
      // A serializable transaction lost to a concurrent one (e.g. two role changes at once).
      return new AppException(ErrorCode.CONFLICT, 'Someone else changed this at the same time. Try again.', HttpStatus.CONFLICT);
    default:
      return null;
  }
}

/** A log line for a Prisma error: class, code and model only (the message can embed query arguments). */
export function describePrismaError(err: unknown): string | null {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const model = (err.meta as { modelName?: unknown } | undefined)?.modelName;
    const kind = adapterKind(err);
    return `${err.name} ${err.code}${typeof model === 'string' ? ` on ${model}` : ''}${kind ? ` (${kind})` : ''}`;
  }
  if (
    err instanceof Prisma.PrismaClientInitializationError ||
    err instanceof Prisma.PrismaClientValidationError ||
    err instanceof Prisma.PrismaClientUnknownRequestError ||
    err instanceof Prisma.PrismaClientRustPanicError
  ) {
    const code = (err as { errorCode?: unknown }).errorCode;
    return `${err.name}${typeof code === 'string' ? ` ${code}` : ''}`;
  }
  return null;
}
