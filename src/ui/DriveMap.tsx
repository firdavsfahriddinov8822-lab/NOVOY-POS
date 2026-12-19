import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed } from 'lucide-react';

export interface Pin { id: string; lat: number; lng: number; name: string; kind: 'next' | 'order' | 'idle' | 'done'; n?: number }
export const TILES: string = import.meta.env.VITE_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

// Nom matn sifatida qo'yiladi (HTML emas): do'kon nomini begona odam yozishi mumkin
function pinIcon(p: Pin) {
  const el = document.createElement('div'); el.className = 'dpin dpin-' + p.kind;
  const dot = document.createElement('span'); dot.className = 'dpin-dot'; dot.textContent = p.kind === 'done' ? '✓' : p.n ? String(p.n) : '';
  const name = document.createElement('span'); name.className = 'dpin-name'; name.textContent = p.name;
  el.append(dot, name);
  return L.divIcon({ className: '', html: el, iconSize: [0, 0] });
}

/** Yo'lda doim ochiq turadigan xarita: belgilar qayta chizilmaydi, faqat o'zgargani yangilanadi */
export default function DriveMap({ pins, me, onTap }: { pins: Pin[]; me: { lat: number; lng: number } | null; onTap: (id: string) => void }) {
  const el = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null);
  const marks = useRef(new Map<string, { m: L.Marker; key: string }>()), car = useRef<L.Marker | null>(null);
  const tap = useRef(onTap); tap.current = onTap;
  const placed = useRef(false);
  const [follow, setFollow] = useState(true);

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, fadeAnimation: false }).setView([41.3111, 69.2797], 12);
    L.tileLayer(TILES, { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    m.on('dragstart', () => setFollow(false));
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize()); ro.observe(el.current!);
    return () => { ro.disconnect(); map.current = null; marks.current.clear(); car.current = null; m.remove(); };
  }, []);

  useEffect(() => {
    const m = map.current; if (!m) return;
    const seen = new Set<string>();
    for (const p of pins) {
      seen.add(p.id);
      const key = [p.name, p.kind, p.n].join('|'), o = marks.current.get(p.id);
      if (!o) marks.current.set(p.id, { key, m: L.marker([p.lat, p.lng], { icon: pinIcon(p), zIndexOffset: p.kind === 'next' ? 500 : 0 }).on('click', () => tap.current(p.id)).addTo(m) });
      else {
        o.m.setLatLng([p.lat, p.lng]);
        if (o.key !== key) { o.m.setIcon(pinIcon(p)).setZIndexOffset(p.kind === 'next' ? 500 : 0); o.key = key; }
      }
    }
    for (const [id, o] of marks.current) if (!seen.has(id)) { o.m.remove(); marks.current.delete(id); }
    if (!placed.current && !me && pins.length) { placed.current = true; m.fitBounds(L.latLngBounds(pins.map(p => [p.lat, p.lng] as [number, number])), { padding: [50, 50], maxZoom: 15, animate: false }); }
  }, [pins]);

  useEffect(() => {
    const m = map.current; if (!m || !me) return;
    if (!car.current) {
      car.current = L.marker([me.lat, me.lng], { icon: L.divIcon({ className: '', html: '<div class="dcar live-dot">🚚</div>', iconSize: [40, 40], iconAnchor: [20, 20] }), zIndexOffset: 1000, interactive: false }).addTo(m);
      m.setView([me.lat, me.lng], 16, { animate: false });
    } else { car.current.setLatLng([me.lat, me.lng]); if (follow) m.panTo([me.lat, me.lng]); }
  }, [me?.lat, me?.lng, follow]);

  return (
    <div className="absolute inset-0">
      <div ref={el} className="absolute inset-0 bg-base-200" style={{ borderRadius: 0 }} />
      {!follow && me && <button className="btn btn-circle size-13 shadow-lg absolute right-3 top-18 z-10" aria-label="Mening joyim" onClick={() => setFollow(true)}><LocateFixed size={22} /></button>}
    </div>
  );
}
