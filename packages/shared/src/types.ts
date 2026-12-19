export type OrderState =
  | 'CREATED'
  | 'DISPATCHING'
  | 'OFFERED'
  | 'ACCEPTED'
  | 'PICKED_UP'
  | 'DELIVERED'
  | 'NO_RIDER_FOUND'
  | 'CANCELLED';

export type OrderEvent =
  | 'CREATE'
  | 'DISPATCH'
  | 'OFFER'
  | 'ACCEPT'
  | 'PICKUP'
  | 'DELIVER'
  | 'DECLINE'
  | 'TIMEOUT'
  | 'EXHAUST'
  | 'CANCEL';

export type RiderStatus = 'OFFLINE' | 'ONLINE' | 'ON_DELIVERY';

export interface Order {
  id: string;
  customerId: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  state: OrderState;
  riderId: string | null;
  attemptedRiderIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Rider {
  id: string;
  name: string;
  status: RiderStatus;
  lat: number;
  lng: number;
  lastSeen: string | null;
  createdAt: string;
}

export interface OrderEventRecord {
  id: string;
  orderId: string;
  fromState: OrderState | null;
  toState: OrderState;
  event: OrderEvent;
  riderId: string | null;
  createdAt: string;
}
