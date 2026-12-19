import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { TILES } from './DriveMap.tsx';

export interface Marker { id: string; lat: number; lng: number; color: string; emoji: string; label: string; pulse?: boolean }

export default function MapView({ markers, height = 320, onPick, picked, fit = true }: { markers: Marker[]; height?: number | string; onPick?: (lat: number, lng: number) => void; picked?: { lat: number; lng: number } | null; fit?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const fitted = useRef(false);
  const pickRef = useRef(onPick); pickRef.current = onPick;

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: false, attributionControl: true, fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false }).setView([41.3111, 69.2797], 12);
    L.tileLayer(TILES, { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', ev => pickRef.current?.(ev.latlng.lat, ev.latlng.lng));
    map.current = m;
    const t = setTimeout(() => { if (map.current) m.invalidateSize(); }, 200);
    return () => { clearTimeout(t); map.current = null; m.stop(); m.off(); m.remove(); };
  }, []);

  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return;
    g.clearLayers();
    const all = [...markers];
    if (picked) all.push({ id: 'picked', lat: picked.lat, lng: picked.lng, color: '#d23c34', emoji: '📍', label: 'Tanlangan joy' });
    for (const k of all) {
      const icon = L.divIcon({ className: '', html: `<div class="pin ${k.pulse ? 'live-dot' : ''}" style="background:${k.color}"><span>${k.emoji}</span></div>`, iconSize: [34, 34], iconAnchor: [17, 34] });
      const tip = document.createElement('span'); tip.textContent = k.label; // matn, HTML emas
      const drag = k.id === 'picked' && !!pickRef.current;
      const mk = L.marker([k.lat, k.lng], { icon, draggable: drag }).bindTooltip(tip, { direction: 'top', offset: [0, -30] }).addTo(g);
      if (drag) mk.on('dragend', () => { const p = mk.getLatLng(); pickRef.current?.(p.lat, p.lng); });
    }
    if (fit && all.length && !fitted.current) {
      fitted.current = true;
      if (all.length === 1) m.setView([all[0].lat, all[0].lng], 15, { animate: false });
      else m.fitBounds(L.latLngBounds(all.map(k => [k.lat, k.lng] as [number, number])), { padding: [40, 40], maxZoom: 15, animate: false });
    }
  }, [markers, picked]);

  return <div ref={el} style={{ height }} className="w-full rounded-2xl overflow-hidden bg-base-200" />;
}
