// Shifrlangan zaxira: kalit (parol) faqat egasida. Server shifrlangan baytlarni saqlaydi, o'qiy olmaydi.
const enc = new TextEncoder(), dec = new TextDecoder();

async function key(pass: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function encrypt(obj: unknown, pass: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pass, salt), enc.encode(JSON.stringify(obj)));
  const out = new Uint8Array(4 + 16 + 12 + data.byteLength);
  out.set(enc.encode('NVY1')); out.set(salt, 4); out.set(iv, 20); out.set(new Uint8Array(data), 32);
  return out;
}
export async function decrypt<T>(buf: ArrayBuffer, pass: string): Promise<T> {
  const u = new Uint8Array(buf) as Uint8Array<ArrayBuffer>;
  if (dec.decode(u.slice(0, 4)) !== 'NVY1') throw new Error('Fayl noto‘g‘ri');
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(20, 32) }, await key(pass, u.slice(4, 20)), u.slice(32));
    return JSON.parse(dec.decode(plain));
  } catch { throw new Error('Parol noto‘g‘ri'); }
}
