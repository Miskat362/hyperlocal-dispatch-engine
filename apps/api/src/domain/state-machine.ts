import type { OrderState, OrderEvent } from '@logistics/shared';

export const transitions: Record<OrderState, Partial<Record<OrderEvent, OrderState>>> = {
  CREATED: { DISPATCH: 'DISPATCHING', CANCEL: 'CANCELLED' },
  DISPATCHING: { OFFER: 'OFFERED', EXHAUST: 'NO_RIDER_FOUND', CANCEL: 'CANCELLED' },
  OFFERED: { ACCEPT: 'ACCEPTED', DECLINE: 'DISPATCHING', TIMEOUT: 'DISPATCHING', CANCEL: 'CANCELLED' },
  ACCEPTED: { PICKUP: 'PICKED_UP' },
  PICKED_UP: { DELIVER: 'DELIVERED' },
  DELIVERED: {},
  NO_RIDER_FOUND: {},
  CANCELLED: {},
};

export function transition(state: OrderState, event: OrderEvent): OrderState | null {
  return transitions[state]?.[event] ?? null;
}

export function isTerminal(state: OrderState): boolean {
  return state === 'DELIVERED' || state === 'NO_RIDER_FOUND' || state === 'CANCELLED';
}
