import { create } from 'zustand';
import type { Order } from '@logistics/shared';

interface RiderInfo {
  lat: number;
  lng: number;
  heading: number;
}

interface StoreState {
  riders: Record<string, RiderInfo>;
  orders: Record<string, Order>;
  orderOfferExpires: Record<string, string>;
  selectedOrderId: string | null;
  auditEvents: unknown[];
  mapMode: 'none' | 'pickup' | 'dropoff';
  draftPickup: { lat: number; lng: number } | null;
  draftDropoff: { lat: number; lng: number } | null;
  dispatchTimes: number[];
  simulatorRunning: boolean;
  setSimulatorRunning: (running: boolean) => void;
  setRider: (id: string, pos: { lat: number; lng: number; heading?: number }) => void;
  removeRider: (id: string) => void;
  clearRiders: () => void;
  setOrder: (order: Order) => void;
  setSelectedOrder: (id: string | null) => void;
  addAuditEvent: (e: unknown) => void;
  setOrderOfferExpires: (orderId: string, expiresAt: string) => void;
  clearOrderOfferExpires: (orderId: string) => void;
  setMapMode: (mode: 'none' | 'pickup' | 'dropoff') => void;
  setDraftPickup: (p: { lat: number; lng: number } | null) => void;
  setDraftDropoff: (p: { lat: number; lng: number } | null) => void;
  clearDraft: () => void;
  recordDispatchTime: (ms: number) => void;
}

function bearing(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = Math.PI / 180;
  const y = Math.sin((lng2 - lng1) * toRad) * Math.cos(lat2 * toRad);
  const x =
    Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
    Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lng2 - lng1) * toRad);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

export const useStore = create<StoreState>((set) => ({
  riders: {},
  orders: {},
  orderOfferExpires: {},
  selectedOrderId: null,
  auditEvents: [],
  mapMode: 'none',
  draftPickup: null,
  draftDropoff: null,
  dispatchTimes: [],
  simulatorRunning: false,
  setSimulatorRunning: (running) => set({ simulatorRunning: running }),
  setRider: (id, pos) =>
    set((s) => {
      const prev = s.riders[id];
      let heading = pos.heading ?? prev?.heading ?? 0;
      if (pos.heading === undefined && prev && !(prev.lat === pos.lat && prev.lng === pos.lng)) {
        heading = bearing(prev.lat, prev.lng, pos.lat, pos.lng);
      }
      return {
        riders: {
          ...s.riders,
          [id]: { lat: pos.lat, lng: pos.lng, heading },
        },
      };
    }),
  removeRider: (id) =>
    set((s) => {
      const { [id]: _, ...rest } = s.riders;
      return { riders: rest };
    }),
  clearRiders: () => set({ riders: {} }),
  setOrder: (order) =>
    set((s) => ({ orders: { ...s.orders, [order.id]: order } })),
  setSelectedOrder: (id) => set({ selectedOrderId: id }),
  addAuditEvent: (e) => set((s) => ({ auditEvents: [e, ...s.auditEvents].slice(0, 200) })),
  setOrderOfferExpires: (orderId, expiresAt) =>
    set((s) => ({ orderOfferExpires: { ...s.orderOfferExpires, [orderId]: expiresAt } })),
  clearOrderOfferExpires: (orderId) =>
    set((s) => {
      const { [orderId]: _, ...rest } = s.orderOfferExpires;
      return { orderOfferExpires: rest };
    }),
  setMapMode: (mode) => set({ mapMode: mode }),
  setDraftPickup: (p) => set({ draftPickup: p }),
  setDraftDropoff: (p) => set({ draftDropoff: p }),
  clearDraft: () => set({ draftPickup: null, draftDropoff: null }),
  recordDispatchTime: (ms) => set((s) => ({ dispatchTimes: [...s.dispatchTimes, ms] })),
}));