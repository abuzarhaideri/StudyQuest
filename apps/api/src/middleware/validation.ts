import { zValidator } from '@hono/zod-validator';
import type { ApiErrorCode } from '@studyquest/shared';
import type { ZodType, core } from 'zod';
import { ApiError } from '../utils/errors.ts';

/** First message per field, keyed by dotted path ('' never appears for our schemas). */
function fieldErrors(issues: readonly core.$ZodIssue[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const names =
      issue.code === 'unrecognized_keys'
        ? issue.keys.map((key) => [...issue.path, key].join('.'))
        : [issue.path.join('.')];
    for (const name of names) {
      fields[name] ??=
        issue.code === 'unrecognized_keys' ? 'Unknown field.' : issue.message;
    }
  }
  return fields;
}

/**
 * Validates one part of the request and exposes it as `c.req.valid(target)`.
 * Failures answer 400 with field-level errors (13.3) under `code`.
 */
export function validate<
  Target extends 'json' | 'query' | 'param',
  Schema extends ZodType,
>(target: Target, schema: Schema, code: ApiErrorCode = 'VALIDATION_ERROR') {
  return zValidator(target, schema, (result) => {
    if (!result.success) {
      throw new ApiError(code, { fields: fieldErrors(result.error.issues) });
    }
  });
}
