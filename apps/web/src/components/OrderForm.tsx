import { useEffect, useState } from 'react';
import { createOrder } from '../lib/api';
import { useStore } from '../state/store';

const HOTSPOTS: Record<string, [number, number]> = {
  'Gulshan 2 Circle': [23.7947, 90.4143],
  'Banani (Kemal Ataturk)': [23.7937, 90.4043],
  'Badda Link Road': [23.7805, 90.4267],
  'Dhanmondi 27': [23.7465, 90.376],
  'Mirpur 10 Circle': [23.8069, 90.3687],
  'Uttara (Jasimuddin)': [23.8682, 90.3985],
};

export function OrderForm() {
  const [pickupLat, setPickupLat] = useState('23.8103');
  const [pickupLng, setPickupLng] = useState('90.4125');
  const [dropoffLat, setDropoffLat] = useState('23.8203');
  const [dropoffLng, setDropoffLng] = useState('90.4225');
  const [customerId, setCustomerId] = useState('customer-1');
  const [loading, setLoading] = useState(false);
  const setOrder = useStore((s) => s.setOrder);
  const mapMode = useStore((s) => s.mapMode);
  const setMapMode = useStore((s) => s.setMapMode);
  const draftPickup = useStore((s) => s.draftPickup);
  const draftDropoff = useStore((s) => s.draftDropoff);
  const clearDraft = useStore((s) => s.clearDraft);

  useEffect(() => {
    if (draftPickup) {
      setPickupLat(draftPickup.lat.toFixed(6));
      setPickupLng(draftPickup.lng.toFixed(6));
    }
  }, [draftPickup]);
  useEffect(() => {
    if (draftDropoff) {
      setDropoffLat(draftDropoff.lat.toFixed(6));
      setDropoffLng(draftDropoff.lng.toFixed(6));
    }
  }, [draftDropoff]);

  function applyHotspot(which: 'pickup' | 'dropoff', name: string) {
    const h = HOTSPOTS[name];
    if (!h) return;
    if (which === 'pickup') {
      setPickupLat(String(h[0]));
      setPickupLng(String(h[1]));
    } else {
      setDropoffLat(String(h[0]));
      setDropoffLng(String(h[1]));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const order = await createOrder({
        pickupLat: Number(pickupLat),
        pickupLng: Number(pickupLng),
        dropoffLat: Number(dropoffLat),
        dropoffLng: Number(dropoffLng),
        customerId,
      });
      if (order?.id) {
        setOrder(order);
        clearDraft();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 p-4 bg-white rounded shadow">
      <h3 className="font-semibold">Create Order</h3>
      <input className="border p-1 w-full" value={customerId} onChange={(e) => setCustomerId(e.target.value)} placeholder="customer id" />
      <div className="flex gap-2 items-center">
        <span className="text-xs font-medium w-14">Pickup</span>
        <select className="border p-1 flex-1 text-xs" onChange={(e) => applyHotspot('pickup', e.target.value)}>
          <option value="">Hotspot…</option>
          {Object.keys(HOTSPOTS).map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
        <button type="button" onClick={() => setMapMode(mapMode === 'pickup' ? 'none' : 'pickup')} className={`text-xs px-2 py-1 rounded ${mapMode === 'pickup' ? 'bg-emerald-600 text-white' : 'bg-gray-200'}`}>
          Map
        </button>
      </div>
      <div className="flex gap-2">
        <input className="border p-1 w-1/2" value={pickupLat} onChange={(e) => setPickupLat(e.target.value)} placeholder="pickup lat" />
        <input className="border p-1 w-1/2" value={pickupLng} onChange={(e) => setPickupLng(e.target.value)} placeholder="pickup lng" />
      </div>
      <div className="flex gap-2 items-center">
        <span className="text-xs font-medium w-14">Dropoff</span>
        <select className="border p-1 flex-1 text-xs" onChange={(e) => applyHotspot('dropoff', e.target.value)}>
          <option value="">Hotspot…</option>
          {Object.keys(HOTSPOTS).map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
        <button type="button" onClick={() => setMapMode(mapMode === 'dropoff' ? 'none' : 'dropoff')} className={`text-xs px-2 py-1 rounded ${mapMode === 'dropoff' ? 'bg-red-600 text-white' : 'bg-gray-200'}`}>
          Map
        </button>
      </div>
      <div className="flex gap-2">
        <input className="border p-1 w-1/2" value={dropoffLat} onChange={(e) => setDropoffLat(e.target.value)} placeholder="dropoff lat" />
        <input className="border p-1 w-1/2" value={dropoffLng} onChange={(e) => setDropoffLng(e.target.value)} placeholder="dropoff lng" />
      </div>
      {mapMode !== 'none' && (
        <div className="text-xs text-blue-600">Click on the map to set {mapMode} coordinates.</div>
      )}
      <button type="submit" disabled={loading} className="bg-blue-600 text-white px-3 py-1 rounded">
        {loading ? 'Creating...' : 'Create Order'}
      </button>
    </form>
  );
}