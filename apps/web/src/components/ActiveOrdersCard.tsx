import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import type { Order } from '@logistics/shared';

const STATE_COLOR: Record<string, string> = {
  CREATED: 'bg-gray-200 text-gray-800',
  DISPATCHING: 'bg-indigo-100 text-indigo-800',
  OFFERED: 'bg-amber-100 text-amber-800',
  ACCEPTED: 'bg-emerald-100 text-emerald-800',
  PICKED_UP: 'bg-blue-100 text-blue-800',
  DELIVERED: 'bg-gray-100 text-gray-800',
  NO_RIDER_FOUND: 'bg-red-100 text-red-800',
  CANCELLED: 'bg-red-100 text-red-800',
};

export function ActiveOrdersCard() {
  const orders = useStore((s) => s.orders);
  const orderOfferExpires = useStore((s) => s.orderOfferExpires);
  const setSelectedOrder = useStore((s) => s.setSelectedOrder);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const list = Object.values(orders).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  return (
    <div className="p-3 bg-white rounded shadow space-y-2">
      <h3 className="font-semibold text-sm">Active Orders</h3>
      {list.length === 0 && <div className="text-xs text-gray-400">No orders yet</div>}
      <div className="space-y-2 max-h-64 overflow-auto">
        {list.map((o: Order) => {
          const expires = orderOfferExpires[o.id];
          const remaining = expires ? Math.max(0, Date.parse(expires) - now) : 0;
          const pct = expires ? Math.min(100, (remaining / 15000) * 100) : 0;
          return (
            <div
              key={o.id}
              className="border rounded p-2 text-xs cursor-pointer hover:bg-gray-50"
              onClick={() => setSelectedOrder(o.id)}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold">{o.id.slice(0, 8)}</span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${STATE_COLOR[o.state] ?? 'bg-gray-100'}`}>
                  {o.state}
                </span>
              </div>
              <div className="text-gray-600 mt-1">
                Rider: {o.riderId ? o.riderId.slice(0, 6) : '—'}
              </div>
              {o.state === 'OFFERED' && expires && (
                <div className="mt-1">
                  <div className="h-1.5 bg-gray-200 rounded overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-gray-500 mt-0.5">{Math.ceil(remaining / 1000)}s left</div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}