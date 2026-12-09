import { create } from 'zustand';
import type { Order } from '@logistics/shared';

interface RiderPos {
  lat: number;
  lng: number;
}

interface StoreState {
  riders: Record<string, RiderPos>;
  orders: Record<string, Order>;
  selectedOrderId: string | null;
  auditEvents: unknown[];
  setRider: (id: string, pos: RiderPos) => void;
  removeRider: (id: string) => void;
  setOrder: (order: Order) => void;
  setSelectedOrder: (id: string | null) => void;
  addAuditEvent: (e: unknown) => void;
}

export const useStore = create<StoreState>((set) => ({
  riders: {},
  orders: {},
  selectedOrderId: null,
  auditEvents: [],
  setRider: (id, pos) => set((s) => ({ riders: { ...s.riders, [id]: pos } })),
  removeRider: (id) => set((s) => {
    const { [id]: _, ...rest } = s.riders;
    return { riders: rest };
  }),
  setOrder: (order) => set((s) => ({ orders: { ...s.orders, [order.id]: order } })),
  setSelectedOrder: (id) => set({ selectedOrderId: id }),
  addAuditEvent: (e) => set((s) => ({ auditEvents: [e, ...s.auditEvents].slice(0, 200) })),
}));
