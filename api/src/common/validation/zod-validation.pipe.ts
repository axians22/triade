import { Injectable, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { AppException } from '../errors/error-codes.js';

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Flattens zod issues into { path, message } pairs for the error "details". */
export function toValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
}

/**
 * Validates a route argument against a zod schema: `@Body(new ZodValidationPipe(schema))`.
 * Use strict object schemas so unknown keys are rejected.
 */
@Injectable()
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw AppException.validation(toValidationIssues(result.error));
    return result.data;
  }
}
