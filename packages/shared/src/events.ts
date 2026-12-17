export const SocketEvents = {
  RIDER_LOCATION: 'rider:location',
  ORDER_STATE_CHANGED: 'order:state_changed',
  ORDER_EVENT: 'order:event',
  DISPATCH_OFFER: 'dispatch:offer',
  DISPATCH_TIMEOUT: 'dispatch:timeout',
} as const;

export type SocketEventName = (typeof SocketEvents)[keyof typeof SocketEvents];

export interface RiderLocationPayload {
  riderId: string;
  lat: number;
  lng: number;
  heading: number;
  status: string;
  timestamp: string;
}

export interface OrderStateChangedPayload {
  orderId: string;
  state: string;
  riderId: string | null;
  updatedAt: string;
}

export interface OrderEventPayload {
  id: string;
  orderId: string;
  fromState: string | null;
  toState: string;
  event: string;
  riderId: string | null;
  createdAt: string;
}

export interface DispatchOfferPayload {
  orderId: string;
  riderId: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  expiresAt: string;
}
