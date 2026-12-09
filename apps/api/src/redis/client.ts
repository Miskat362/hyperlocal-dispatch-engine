import Redis from 'ioredis';

const url = process.env.REDIS_URL;
if (!url) {
  throw new Error('REDIS_URL is required');
}

const opts = url.startsWith('rediss://') ? { tls: {} } : {};

export const redis = new Redis(url, opts);
export const redisSub = new Redis(url, opts);
