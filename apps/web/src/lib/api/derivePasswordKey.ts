import { ApiError } from './errors';
import type { PasswordKeyRequest } from './passwordWorker';

/** `computePasswordKey` off the main thread: it takes a second or more on a slow phone. */
export function derivePasswordKey(username: string, password: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL('./passwordWorker.ts', import.meta.url));
    const finish = (settle: () => void) => {
      worker.terminate();
      settle();
    };
    worker.onmessage = ({ data }: MessageEvent<string>) => finish(() => resolve(data));
    // In practice: the script could not be loaded because the connection is gone.
    worker.onerror = () => finish(() => reject(new ApiError('NETWORK_ERROR')));
    worker.postMessage({ username, password } satisfies PasswordKeyRequest);
  });
}
