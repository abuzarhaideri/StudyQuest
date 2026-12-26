import { ApiClient } from './client';
import { createCloudApi } from './cloudApi';

/** The app's one client. Without a base URL StudyQuest is purely local. */
export const apiClient = new ApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? '',
});

export const cloudApi = createCloudApi(apiClient);

export { ApiError, apiErrorMessage } from './errors';
export type { CloudApi } from './cloudApi';
