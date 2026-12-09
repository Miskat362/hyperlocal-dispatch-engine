import { useEffect } from 'react';
import { MapView } from './components/MapView';
import { OrderForm } from './components/OrderForm';
import { SimulatorPanel } from './components/SimulatorPanel';
import { AuditLog } from './components/AuditLog';
import { socket, SocketEvents } from './lib/socket';
import { useStore } from './state/store';
import { spawnRiders } from './lib/api';

export default function App() {
  const setRider = useStore((s) => s.setRider);
  const setOrder = useStore((s) => s.setOrder);
  const addAuditEvent = useStore((s) => s.addAuditEvent);
  const orders = useStore((s) => s.orders);
  const selectedOrderId = useStore((s) => s.selectedOrderId);

  useEffect(() => {
    socket.on(SocketEvents.RIDER_LOCATION, (p: any) => {
      setRider(p.riderId, { lat: p.lat, lng: p.lng });
    });
    socket.on(SocketEvents.ORDER_STATE_CHANGED, (p: any) => {
      const existing = useStore.getState().orders[p.orderId];
      if (existing) setOrder({ ...existing, state: p.state, riderId: p.riderId, updatedAt: p.updatedAt });
    });
    socket.on(SocketEvents.ORDER_EVENT, (p: any) => {
      addAuditEvent(p);
    });
    return () => {
      socket.off(SocketEvents.RIDER_LOCATION);
      socket.off(SocketEvents.ORDER_STATE_CHANGED);
      socket.off(SocketEvents.ORDER_EVENT);
    };
  }, [setRider, setOrder, addAuditEvent]);

  const selected = selectedOrderId ? orders[selectedOrderId] : null;

  return (
    <div className="h-screen flex flex-col">
      <header className="p-3 bg-slate-900 text-white flex items-center justify-between">
        <h1 className="font-bold">Logistics Dispatch Engine</h1>
        <button
          className="bg-emerald-600 px-3 py-1 rounded text-sm"
          onClick={() => void spawnRiders(10)}
        >
          Spawn 10 Riders (Dhaka)
        </button>
      </header>
      <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2 p-2">
        <div className="md:col-span-2 rounded overflow-hidden border">
          <MapView />
        </div>
        <div className="space-y-2 overflow-auto">
          <OrderForm />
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
