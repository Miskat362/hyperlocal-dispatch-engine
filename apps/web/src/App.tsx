import { useEffect, useState } from 'react';
import { MapView } from './components/MapView';
import { OrderForm } from './components/OrderForm';
import { SimulatorPanel } from './components/SimulatorPanel';
import { AuditLog } from './components/AuditLog';
import { KpiBar } from './components/KpiBar';
import { ActiveOrdersCard } from './components/ActiveOrdersCard';
import { socket, SocketEvents } from './lib/socket';
import { useStore } from './state/store';
import { spawnRiders } from './lib/api';

export default function App() {
  const setRider = useStore((s) => s.setRider);
  const clearRiders = useStore((s) => s.clearRiders);
  const setOrder = useStore((s) => s.setOrder);
  const addAuditEvent = useStore((s) => s.addAuditEvent);
  const setOrderOfferExpires = useStore((s) => s.setOrderOfferExpires);
  const clearOrderOfferExpires = useStore((s) => s.clearOrderOfferExpires);
  const recordDispatchTime = useStore((s) => s.recordDispatchTime);
  const orders = useStore((s) => s.orders);
  const setSimulatorRunning = useStore((s) => s.setSimulatorRunning);
  const [socketConnected, setSocketConnected] = useState(socket.connected);

  useEffect(() => {
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setSocketConnected(socket.connected);
    const handleRiderLocation = (p: any) => {
      setRider(p.riderId, { lat: p.lat, lng: p.lng, heading: p.heading });
    };
    socket.on(SocketEvents.RIDER_LOCATION, handleRiderLocation);
    socket.on('RIDER_LOCATION_UPDATED', handleRiderLocation);
    socket.on(SocketEvents.ORDER_STATE_CHANGED, (p: any) => {
      const existing = useStore.getState().orders[p.orderId];
      if (existing) {
        const updated = { ...existing, state: p.state, riderId: p.riderId, updatedAt: p.updatedAt };
        setOrder(updated);
        if (p.state === 'ACCEPTED') {
          const ms = Date.parse(p.updatedAt) - Date.parse(existing.createdAt);
          if (Number.isFinite(ms) && ms >= 0) recordDispatchTime(ms);
          clearOrderOfferExpires(p.orderId);
        }
        if (p.state === 'NO_RIDER_FOUND' || p.state === 'CANCELLED' || p.state === 'DELIVERED') {
          clearOrderOfferExpires(p.orderId);
        }
      }
    });
    socket.on(SocketEvents.ORDER_EVENT, (p: any) => {
      addAuditEvent(p);
    });
    socket.on(SocketEvents.DISPATCH_OFFER, (p: any) => {
      if (p?.orderId && p?.expiresAt) setOrderOfferExpires(p.orderId, p.expiresAt);
    });
    return () => {
      socket.off(SocketEvents.RIDER_LOCATION, handleRiderLocation);
      socket.off('RIDER_LOCATION_UPDATED', handleRiderLocation);
      socket.off(SocketEvents.ORDER_STATE_CHANGED);
      socket.off(SocketEvents.ORDER_EVENT);
      socket.off(SocketEvents.DISPATCH_OFFER);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [setRider, setOrder, addAuditEvent, setOrderOfferExpires, clearOrderOfferExpires, recordDispatchTime]);

  const selectedOrderId = useStore((s) => s.selectedOrderId);
  const selected = selectedOrderId ? orders[selectedOrderId] : null;

    async function handleSpawn() {
    clearRiders();
    const res = await spawnRiders(10);
    const list = Array.isArray(res?.riders) ? res.riders : [];
    list.forEach((r: any) => {
      if (r?.id) setRider(r.id, { lat: r.lat, lng: r.lng });
    });
    setSimulatorRunning(true);
  }

  return (
    <div className="h-screen flex flex-col bg-gray-100">
      <header className="p-3 bg-slate-900 text-white flex items-center justify-between gap-3">
        <h1 className="font-bold">Logistics Dispatch Control Center</h1>
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium ${socketConnected ? 'bg-emerald-900/60 text-emerald-200' : 'bg-red-900/60 text-red-200'}`}>
            <span className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
            Socket: {socketConnected ? 'Connected' : 'Disconnected'}
          </div>
          <button
            className="bg-emerald-600 px-3 py-1 rounded text-sm"
            onClick={() => void handleSpawn()}
          >
            Spawn 10 Riders (Dhaka)
          </button>
        </div>
      </header>
      <div className="p-2">
        <KpiBar />
      </div>
      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2 p-2 min-h-0">
        <div className="md:col-span-2 rounded overflow-hidden border bg-white">
          <MapView />
        </div>
        <div className="space-y-2 overflow-auto">
          <OrderForm />
          <ActiveOrdersCard />
          <SimulatorPanel />
          <AuditLog />
          {selected && (
            <div className="p-3 bg-white rounded shadow">
              <div className="font-semibold">Order {selected.id.slice(0, 8)}</div>
              <div>State: {selected.state}</div>
              <div>Rider: {selected.riderId ?? 'none'}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}