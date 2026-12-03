import { useState } from 'react';
import { createOrder } from '../lib/api';
import { useStore } from '../state/store';

export function OrderForm() {
  const [pickupLat, setPickupLat] = useState('23.8103');
  const [pickupLng, setPickupLng] = useState('90.4125');
  const [dropoffLat, setDropoffLat] = useState('23.8203');
  const [dropoffLng, setDropoffLng] = useState('90.4225');
  const [customerId, setCustomerId] = useState('customer-1');
  const [loading, setLoading] = useState(false);
  const setOrder = useStore((s) => s.setOrder);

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
      if (order?.id) setOrder(order);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 p-4 bg-white rounded shadow">
      <h3 className="font-semibold">Create Order</h3>
      <input className="border p-1 w-full" value={customerId} onChange={(e) => setCustomerId(e.target.value)} placeholder="customer id" />
      <div className="flex gap-2">
        <input className="border p-1 w-1/2" value={pickupLat} onChange={(e) => setPickupLat(e.target.value)} placeholder="pickup lat" />
        <input className="border p-1 w-1/2" value={pickupLng} onChange={(e) => setPickupLng(e.target.value)} placeholder="pickup lng" />
      </div>
      <div className="flex gap-2">
        <input className="border p-1 w-1/2" value={dropoffLat} onChange={(e) => setDropoffLat(e.target.value)} placeholder="dropoff lat" />
        <input className="border p-1 w-1/2" value={dropoffLng} onChange={(e) => setDropoffLng(e.target.value)} placeholder="dropoff lng" />
      </div>
      <button type="submit" disabled={loading} className="bg-blue-600 text-white px-3 py-1 rounded">
        {loading ? 'Creating...' : 'Create Order'}
      </button>
    </form>
  );
}
