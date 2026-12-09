import { Queue } from 'bullmq';
import { redis } from '../redis/client.js';

export const dispatchQueue = new Queue('dispatch', { connection: redis.duplicate() });

export async function enqueueTimeout(
  orderId: string,
  attempt: number,
  riderId: string,
): Promise<string> {
  const job = await dispatchQueue.add(
    'offer-timeout',
    { orderId, attempt, riderId },
    { delay: 15000, jobId: `timeout:${orderId}:${attempt}` },
  );
  return job.id ?? `timeout:${orderId}:${attempt}`;
}

export async function cancelTimeout(jobId: string): Promise<void> {
  const job = await dispatchQueue.getJob(jobId);
  if (job) {
    await job.remove().catch(() => undefined);
  }
}
