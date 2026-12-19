import { describe, it, expect } from 'vitest';
import { transition, isTerminal } from './state-machine.js';

describe('state machine', () => {
  it('CREATED -> DISPATCHING on DISPATCH', () => {
    expect(transition('CREATED', 'DISPATCH')).toBe('DISPATCHING');
  });
  it('OFFERED -> ACCEPTED on ACCEPT', () => {
    expect(transition('OFFERED', 'ACCEPT')).toBe('ACCEPTED');
  });
  it('OFFERED -> DISPATCHING on TIMEOUT', () => {
    expect(transition('OFFERED', 'TIMEOUT')).toBe('DISPATCHING');
  });
  it('OFFERED -> DISPATCHING on DECLINE', () => {
    expect(transition('OFFERED', 'DECLINE')).toBe('DISPATCHING');
  });
  it('DISPATCHING -> NO_RIDER_FOUND on EXHAUST', () => {
    expect(transition('DISPATCHING', 'EXHAUST')).toBe('NO_RIDER_FOUND');
  });
  it('terminal states reject all events', () => {
    for (const s of ['ACCEPTED', 'NO_RIDER_FOUND', 'CANCELLED'] as const) {
      expect(transition(s, 'DISPATCH')).toBeNull();
      expect(transition(s, 'ACCEPT')).toBeNull();
    }
  });
  it('invalid transition returns null', () => {
    expect(transition('CREATED', 'ACCEPT')).toBeNull();
  });
  it('isTerminal', () => {
    expect(isTerminal('DELIVERED')).toBe(true);
    expect(isTerminal('ACCEPTED')).toBe(false);
    expect(isTerminal('CREATED')).toBe(false);
  });
});
