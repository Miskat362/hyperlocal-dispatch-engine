import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { useStore } from '../state/store';

export function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Record<string, maplibregl.Marker>>({});
  const riders = useStore((s) => s.riders);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [90.4125, 23.8103],
      zoom: 12,
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    Object.entries(riders).forEach(([id, pos]) => {
      if (!markersRef.current[id]) {
        const el = document.createElement('div');
        el.style.width = '14px';
        el.style.height = '14px';
        el.style.borderRadius = '50%';
        el.style.backgroundColor = '#3b82f6';
        el.style.border = '2px solid white';
        markersRef.current[id] = new maplibregl.Marker({ element: el })
          .setLngLat([pos.lng, pos.lat])
          .addTo(map);
      } else {
        markersRef.current[id]!.setLngLat([pos.lng, pos.lat]);
      }
    });
    Object.keys(markersRef.current).forEach((id) => {
      if (!riders[id]) {
        markersRef.current[id]!.remove();
        delete markersRef.current[id];
      }
    });
  }, [riders]);

  return <div ref={containerRef} className="w-full h-full min-h-[400px]" />;
}
