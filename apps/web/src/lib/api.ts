import { API_URL } from './socket';

export async function createOrder(input: {
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  customerId: string;
}): Promise<any> {
  const res = await fetch(`${API_URL}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return res.json();
}

export async function spawnRiders(count: number): Promise<any> {
  const res = await fetch(`${API_URL}/simulate/spawn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ count }),
  });
  return res.json();
}

export async function startSimulator(count: number, acceptRate: number): Promise<any> {
  const res = await fetch(`${API_URL}/simulate/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ count, acceptRate }),
  });
  return res.json();
}

export async function stopSimulator(): Promise<any> {
  const res = await fetch(`${API_URL}/simulate/stop`, { method: 'POST' });
  return res.json();
}

export async function setAcceptRate(rate: number): Promise<any> {
  const res = await fetch(`${API_URL}/simulate/accept-rate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ acceptRate: rate }),
  });
  return res.json();
}

export async function registerRider(name: string, lat: number, lng: number): Promise<any> {
  const res = await fetch(`${API_URL}/riders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, lat, lng }),
  });
  return res.json();
}

export async function setRiderStatus(id: string, status: string): Promise<any> {
  const res = await fetch(`${API_URL}/riders/${id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return res.json();
}
