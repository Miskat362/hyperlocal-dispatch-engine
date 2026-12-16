import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { useStore } from '../state/store';
import { API_URL } from '../lib/socket';
import type { Order } from '@logistics/shared';

const BIKE_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="M5 17l4-8h6l2 5M9 9h4"/></svg>`;
const PICKUP_SVG = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M4 2v20" stroke="#065f46" stroke-width="2"/><path d="M4 2h12l-3 4 3 4H4z" fill="#10b981" stroke="#065f46" stroke-width="1.5"/></svg>`;
const DROPOFF_SVG = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M4 2v20" stroke="#7f1d1d" stroke-width="2"/><path d="M4 2h12l-3 4 3 4H4z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.5"/></svg>`;

type RiderStatus = 'IDLE' | 'OFFERED' | 'ON_DELIVERY';

const ACTIVE_ORDER_STATES = new Set(['CREATED', 'DISPATCHING', 'OFFERED', 'ACCEPTED', 'PICKED_UP']);

function riderStatusFor(id: string, orders: Record<string, Order>): RiderStatus {
  for (const o of Object.values(orders)) {
    if (o.riderId === id && o.state === 'OFFERED') return 'OFFERED';
    if (o.riderId === id && (o.state === 'ACCEPTED' || o.state === 'PICKED_UP')) return 'ON_DELIVERY';
  }
  return 'IDLE';
}

function riderOrderFor(id: string, orders: Record<string, Order>): Order | null {
  for (const o of Object.values(orders)) {
    if (o.riderId === id && (o.state === 'OFFERED' || o.state === 'ACCEPTED' || o.state === 'PICKED_UP')) return o;
  }
  return null;
}

function statusColor(s: RiderStatus): string {
  if (s === 'IDLE') return '#10b981';
  if (s === 'OFFERED') return '#f59e0b';
  return '#3b82f6';
}

async function fetchBackendRoute(lat1: number, lng1: number, lat2: number, lng2: number): Promise<[number, number][] | null> {
  try {
    const url = `${API_URL}/route?lat=${lat1}&lng=${lng1}&tLat=${lat2}&tLng=${lng2}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as { route?: [number, number][] | null };
    const coords = data.route;
    if (!coords || coords.length === 0) return null;
    return coords;
  } catch {
    return null;
  }
}

function straightLine(lat1: number, lng1: number, lat2: number, lng2: number): [number, number][] {
  const steps = 12;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    pts.push([lng1 + (lng2 - lng1) * f, lat1 + (lat2 - lat1) * f]);
  }
  return pts;
}

export function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const riderMarkersRef = useRef<Record<string, { marker: maplibregl.Marker; icon: HTMLDivElement }>>({});
  const pickupMarkersRef = useRef<Record<string, maplibregl.Marker>>({});
  const dropoffMarkersRef = useRef<Record<string, maplibregl.Marker>>({});
  const routeCacheRef = useRef<Record<string, [number, number][]>>({});
  const mapReadyRef = useRef(false);

  const riders = useStore((s) => s.riders);
  const orders = useStore((s) => s.orders);
  const mapMode = useStore((s) => s.mapMode);
  const setDraftPickup = useStore((s) => s.setDraftPickup);
  const setDraftDropoff = useStore((s) => s.setDraftDropoff);
  const draftPickup = useStore((s) => s.draftPickup);
  const draftDropoff = useStore((s) => s.draftDropoff);

  // init map
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [90.4125, 23.8103],
      zoom: 12,
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');

    map.on('load', () => {
      mapReadyRef.current = true;
      map.addSource('routes', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'route-solid',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'kind'], 'solid'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#2563eb', 'line-width': 4, 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'route-dashed',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'kind'], 'dashed'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#f59e0b',
          'line-width': 3,
          'line-opacity': 0.9,
          'line-dasharray': [2, 2],
        },
      });
      updateRoutes(map);
    });

    map.on('click', (e) => {
      const coord = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      const mode = useStore.getState().mapMode;
      if (mode === 'pickup') setDraftPickup(coord);
      else if (mode === 'dropoff') setDraftDropoff(coord);
      else {
        const p = useStore.getState().draftPickup;
        if (!p) setDraftPickup(coord);
        else setDraftDropoff(coord);
      }
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      mapReadyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateRoutes(map: maplibregl.Map) {
    const src = map.getSource('routes') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features: any[] = [];
    Object.values(orders).forEach((o) => {
      if (!ACTIVE_ORDER_STATES.has(o.state)) {
        delete routeCacheRef.current[o.id];
        return;
      }
      const solidCoords = routeCacheRef.current[o.id] ?? straightLine(o.pickupLat, o.pickupLng, o.dropoffLat, o.dropoffLng);
      features.push({
        type: 'Feature',
        properties: { kind: 'solid', orderId: o.id },
        geometry: { type: 'LineString', coordinates: solidCoords },
      });
      // fetch osrm if not cached
      if (!routeCacheRef.current[o.id]) {
        void fetchBackendRoute(o.pickupLat, o.pickupLng, o.dropoffLat, o.dropoffLng).then((coords) => {
          if (coords) {
            routeCacheRef.current[o.id] = coords;
            updateRoutes(map);
          }
        });
      }
      const rider = o.riderId ? riders[o.riderId] : undefined;
      if (rider && (o.state === 'DISPATCHING' || o.state === 'OFFERED' || o.state === 'ACCEPTED' || o.state === 'PICKED_UP')) {
        const targetLat = o.state === 'PICKED_UP' ? o.dropoffLat : o.pickupLat;
        const targetLng = o.state === 'PICKED_UP' ? o.dropoffLng : o.pickupLng;
        features.push({
          type: 'Feature',
          properties: { kind: 'dashed', orderId: o.id },
          geometry: {
            type: 'LineString',
            coordinates: straightLine(rider.lat, rider.lng, targetLat, targetLng),
          },
        });
      }
    });
    src.setData({ type: 'FeatureCollection', features });
  }

  // update rider markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    Object.entries(riders).forEach(([id, pos]) => {
      const status = riderStatusFor(id, orders);
      const color = statusColor(status);
      const current = riderMarkersRef.current[id];
      if (!current) {
        const el = document.createElement('div');
        el.style.cssText = 'display:flex;flex-direction:column;align-items:center;cursor:pointer;';
        const ring = document.createElement('div');
        ring.style.cssText = `width:34px;height:34px;border-radius:50%;border:3px solid ${color};background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.35);transition:border-color .2s;`;
        const icon = document.createElement('div');
        icon.style.cssText = 'transition:transform .3s linear;color:#1f2937;';
        icon.innerHTML = BIKE_SVG;
        icon.style.transform = `rotate(${pos.heading}deg)`;
        ring.appendChild(icon);
        const label = document.createElement('div');
        label.style.cssText = 'font-size:10px;font-weight:700;margin-top:2px;background:rgba(255,255,255,.85);padding:0 4px;border-radius:4px;color:#111827;';
        label.textContent = id.slice(0, 6);
        el.appendChild(ring);
        el.appendChild(label);

        const marker = new maplibregl.Marker({ element: el, rotationAlignment: 'viewport', pitchAlignment: 'viewport' })
          .setLngLat([pos.lng, pos.lat])
          .addTo(map);

        const popup = new maplibregl.Popup({ closeButton: true, closeOnClick: true, offset: 16 });
        el.addEventListener('click', () => {
          const o = riderOrderFor(id, orders);
          const html = `
            <div style="font-size:12px;line-height:1.4">
              <div style="font-weight:700;margin-bottom:4px">Rider ${id.slice(0, 6)}</div>
              <div>Status: <b>${status}</b></div>
              <div>Order: ${o ? o.id.slice(0, 8) + ' (' + o.state + ')' : 'none'}</div>
            </div>`;
          popup.setLngLat(marker.getLngLat()).setHTML(html).addTo(map);
        });

        riderMarkersRef.current[id] = { marker, icon };
      } else {
        current.marker.setLngLat([pos.lng, pos.lat]);
        current.marker.setRotation(pos.heading);
        const ring = current.marker.getElement().querySelector('div') as HTMLDivElement | null;
        if (ring) ring.style.borderColor = color;
        current.icon.style.transform = `rotate(${pos.heading}deg)`;
      }
    });
    Object.keys(riderMarkersRef.current).forEach((id) => {
      if (!riders[id]) {
        riderMarkersRef.current[id]!.marker.remove();
        delete riderMarkersRef.current[id];
      }
    });
  }, [riders, orders]);

  // update order pins + routes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // pickup/dropoff markers (only active orders)
    Object.values(orders).forEach((o) => {
      if (!ACTIVE_ORDER_STATES.has(o.state)) {
        if (pickupMarkersRef.current[o.id]) {
          pickupMarkersRef.current[o.id]!.remove();
          delete pickupMarkersRef.current[o.id];
        }
        if (dropoffMarkersRef.current[o.id]) {
          dropoffMarkersRef.current[o.id]!.remove();
          delete dropoffMarkersRef.current[o.id];
        }
        delete routeCacheRef.current[o.id];
        return;
      }
      if (!pickupMarkersRef.current[o.id]) {
        const el = document.createElement('div');
        el.innerHTML = PICKUP_SVG;
        const m = new maplibregl.Marker({ element: el }).setLngLat([o.pickupLng, o.pickupLat]).addTo(map);
        pickupMarkersRef.current[o.id] = m;
      } else {
        pickupMarkersRef.current[o.id]!.setLngLat([o.pickupLng, o.pickupLat]);
      }
      if (!dropoffMarkersRef.current[o.id]) {
        const el = document.createElement('div');
        el.innerHTML = DROPOFF_SVG;
        const m = new maplibregl.Marker({ element: el }).setLngLat([o.dropoffLng, o.dropoffLat]).addTo(map);
        dropoffMarkersRef.current[o.id] = m;
      } else {
        dropoffMarkersRef.current[o.id]!.setLngLat([o.dropoffLng, o.dropoffLat]);
      }
    });
    // remove markers for removed or inactive orders
    Object.keys(pickupMarkersRef.current).forEach((id) => {
      const o = orders[id];
      if (!o || !ACTIVE_ORDER_STATES.has(o.state)) {
        pickupMarkersRef.current[id]!.remove();
        delete pickupMarkersRef.current[id];
        dropoffMarkersRef.current[id]?.remove();
        delete dropoffMarkersRef.current[id];
        delete routeCacheRef.current[id];
      }
    });

    if (mapReadyRef.current) updateRoutes(map);
  }, [orders, riders]);

  // draft markers
  useEffect(() => {
    // no-op placeholder; draft shown via form
  }, [draftPickup, draftDropoff]);

  return (
    <div className="relative w-full h-full min-h-[400px]">
      <div ref={containerRef} className="w-full h-full min-h-[400px]" />
      <div className="absolute bottom-3 left-3 z-10 bg-white/80 backdrop-blur rounded-lg shadow px-3 py-2 text-xs space-y-1.5">
        <div className="font-semibold text-gray-800">Legend</div>
        <div className="text-[10px] text-gray-500 uppercase tracking-wide">Rider Status</div>
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />Idle</div>
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />Offered</div>
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-blue-500" />On Delivery</div>
        <div className="text-[10px] text-gray-500 uppercase tracking-wide pt-1">Route Lines</div>
        <div className="flex items-center gap-2">
          <span className="inline-block w-6 border-t-2 border-dashed border-amber-500" />
          Dashed: To Pickup
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block w-6 border-t-2 border-solid border-blue-600" />
          Solid: To Dropoff
        </div>
      </div>
    </div>
  );
}