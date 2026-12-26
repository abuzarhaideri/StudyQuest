import { bodyLimit as honoBodyLimit } from 'hono/body-limit';
import { ApiError } from '../utils/errors.ts';

export const MAX_BODY_BYTES = 16 * 1024;

export const bodyLimit = honoBodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => {
    throw new ApiError('VALIDATION_ERROR', {
      status: 413,
      message: 'The request body is too large.',
    });
  },
});
