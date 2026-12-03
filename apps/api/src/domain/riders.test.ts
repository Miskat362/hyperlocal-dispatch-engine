import { describe, it, expect } from 'vitest';

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)('riders', () => {
  it('placeholder', () => {
    expect(true).toBe(true);
  });
});
