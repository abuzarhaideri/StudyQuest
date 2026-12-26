import { computePasswordKey } from './passwordKey';

export interface PasswordKeyRequest {
  username: string;
  password: string;
}

self.onmessage = ({ data }: MessageEvent<PasswordKeyRequest>) => {
  self.postMessage(computePasswordKey(data.username, data.password));
};
