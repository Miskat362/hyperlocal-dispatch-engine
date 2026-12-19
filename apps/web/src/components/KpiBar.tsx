import { useMemo } from 'react';
import { useStore } from '../state/store';

export function KpiBar() {
  const riders = useStore((s) => s.riders);
  const orders = useStore((s) => s.orders);
  const dispatchTimes = useStore((s) => s.dispatchTimes);

  const metrics = useMemo(() => {
    const onlineRiders = Object.keys(riders).length;
    const activeDeliveries = Object.values(orders).filter((o) =>
      o.state === 'DISPATCHING' || o.state === 'OFFERED' || o.state === 'ACCEPTED' || o.state === 'PICKED_UP'
    ).length;
    const completed = Object.values(orders).filter((o) => o.state === 'DELIVERED').length;
    const avg = dispatchTimes.length
      ? Math.round(dispatchTimes.reduce((a, b) => a + b, 0) / dispatchTimes.length / 1000)
      : 0;
    return { onlineRiders, activeDeliveries, completed, avg };
  }, [riders, orders, dispatchTimes]);

  const cards = [
    { label: 'Online Riders', value: metrics.onlineRiders, color: 'text-emerald-600' },
    { label: 'Active Deliveries', value: metrics.activeDeliveries, color: 'text-blue-600' },
    { label: 'Completed Orders', value: metrics.completed, color: 'text-indigo-600' },
    { label: 'Avg Dispatch Time', value: `${metrics.avg}s`, color: 'text-amber-600' },
  ];

  return (
    <div className="flex gap-2 p-2 bg-slate-900/95 text-white rounded-lg shadow-lg">
      {cards.map((c) => (
        <div key={c.label} className="flex-1 bg-slate-800 rounded px-3 py-2 text-center">
          <div className={`text-xl font-bold ${c.color}`}>{c.value}</div>
          <div className="text-[10px] uppercase tracking-wide text-slate-300">{c.label}</div>
        </div>
      ))}
    </div>
  );
}