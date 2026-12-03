import { redis, redisSub } from './client.js';

export const Channels = {
  RIDER_LOCATION: 'rider:location',
  ORDER_STATE_CHANGED: 'order:state_changed',
  ORDER_EVENT: 'order:event',
  DISPATCH_OFFER: 'dispatch:offer',
} as const;

export type ChannelName = (typeof Channels)[keyof typeof Channels];

export async function publish(channel: string, payload: unknown): Promise<void> {
  await redis.publish(channel, JSON.stringify(payload));
}

export function subscribe(channel: string, handler: (payload: unknown) => void): void {
  void redisSub.subscribe(channel);
  redisSub.on('message', (ch: string, msg: string) => {
    if (ch !== channel) return;
    try {
      handler(JSON.parse(msg));
    } catch {
      // ignore malformed
    }
  });
}
