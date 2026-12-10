// GET /api/server → { url, lan, online, updatedAt }  — ilova shu yerdan server manzilini oladi
import { getServer, storageKind } from '../lib/store.js';

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  try {
    const v = await getServer();
    const age = v ? Date.now() - v.at : null;
    res.status(200).json({ url: v?.url ?? null, lan: v?.lan ?? [], version: v?.version ?? null, updatedAt: v?.at ?? null, online: age !== null && age < 10 * 60_000, storage: storageKind() });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
}
