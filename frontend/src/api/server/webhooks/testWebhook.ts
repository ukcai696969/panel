import { z } from 'zod';
import { axiosInstance } from '@/api/axios.ts';
import {
  serverWebhookTestResultSchema,
  serverWebhookTestSchema,
} from '@/lib/schemas/server/webhooks.ts';
import { parseFromApi, serializeForApi } from '@/lib/serialization/api-transform.ts';

export default async (
  uuid: string,
  webhookUuid: string,
  testData: z.infer<typeof serverWebhookTestSchema>,
): Promise<z.infer<typeof serverWebhookTestResultSchema>> => {
  const { data } = await axiosInstance.post(
    `/api/client/servers/${uuid}/webhooks/${webhookUuid}/test`,
    serializeForApi(serverWebhookTestSchema, testData),
  );
  return parseFromApi(serverWebhookTestResultSchema, data);
};
