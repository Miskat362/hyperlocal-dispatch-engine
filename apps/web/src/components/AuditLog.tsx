import { useEffect, useRef, useState } from 'react';
import { useStore } from '../state/store';

export function AuditLog() {
  const events = useStore((s) => s.auditEvents);
  const [filter, setFilter] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [events]);

  const filtered = filter
    ? events.filter((e: any) => (e?.orderId ?? '').includes(filter))
    : events;

  return (
    <div className="border rounded bg-white">
      <div className="flex items-center justify-between p-2 border-b">
        <span className="font-semibold text-sm">System Events / Audit Log</span>
        <input
          className="border text-xs p-1"
          placeholder="filter orderId"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div ref={scrollRef} className="h-48 overflow-auto p-2 text-xs font-mono space-y-1">
        {filtered.map((e: any, i: number) => (
          <div key={e?.id ?? i} className="border-b pb-1">
            <span className="text-gray-500">{new Date(e?.createdAt ?? Date.now()).toLocaleTimeString()}</span>{' '}
            <span className="text-blue-600">{(e?.orderId ?? '').slice(0, 8)}</span>{' '}
            <span>{e?.fromState ?? '∅'} → {e?.toState}</span>{' '}
            <span className="text-gray-700">({e?.event})</span>
            {e?.riderId && <span className="text-emerald-600"> rider={e.riderId.slice(0, 6)}</span>}
          </div>
        ))}
        {filtered.length === 0 && <div className="text-gray-400">No events yet</div>}
      </div>
    </div>
  );
}
