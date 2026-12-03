import { describe, it, expect } from 'vitest';

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)('orders', () => {
  it('placeholder', () => {
    expect(true).toBe(true);
  });
});
