// Audio qo'ng'iroq (WebRTC). Ovoz telefonlar orasida to'g'ridan-to'g'ri, server faqat signal uzatadi.
import { engine } from './engine.ts';

export type CallState = { peer: string; dir: 'in' | 'out'; phase: 'ringing' | 'connecting' | 'live' | 'ended'; since?: number; muted: boolean; reason?: string } | null;

const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const turn = import.meta.env.VITE_TURN_URL;
if (turn) ICE.push({ urls: turn, username: import.meta.env.VITE_TURN_USER, credential: import.meta.env.VITE_TURN_PASS });

class Calls {
  state: CallState = null;
  private pc: RTCPeerConnection | null = null;
  private stream: MediaStream | null = null;
  private offer: RTCSessionDescriptionInit | null = null;
  private iceQ: RTCIceCandidateInit[] = [];
  private audio = new Audio();
  private ring: { stop: () => void } | null = null;
  private ls = new Set<() => void>();
  subscribe = (l: () => void) => { this.ls.add(l); return () => this.ls.delete(l); };
  private emit() { for (const l of this.ls) l(); engine.changed(); }
  private set(s: CallState) { this.state = s; this.emit(); }

  constructor() {
    this.audio.autoplay = true;
    engine.callHandler = (from, d) => this.onSignal(from, d);
  }

  private async media() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    return this.stream;
  }
  private makePc(peer: string) {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    pc.onicecandidate = e => { if (e.candidate) engine.callSend(peer, { type: 'ice', c: e.candidate.toJSON() }); };
    pc.ontrack = e => { this.audio.srcObject = e.streams[0]; this.audio.play().catch(() => {}); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected' && this.state) this.set({ ...this.state, phase: 'live', since: Date.now() });
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState) && this.state?.phase !== 'ended') this.end(false, pc.connectionState === 'failed' ? 'Aloqa uzildi' : undefined);
    };
    this.pc = pc; return pc;
  }
  async call(peer: string) {
    if (this.state) return;
    this.set({ peer, dir: 'out', phase: 'ringing', muted: false });
    try {
      const s = await this.media();
      const pc = this.makePc(peer);
      s.getTracks().forEach(t => pc.addTrack(t, s));
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      engine.callSend(peer, { type: 'offer', sdp: offer });
      this.ring = tone(440, 1.2);
      setTimeout(() => { if (this.state?.phase === 'ringing' && this.state.dir === 'out') this.end(true, 'Javob berilmadi'); }, 40_000);
    } catch { this.cleanup(); this.set(null); engine.toast('Mikrofonga ruxsat berilmadi', 'err'); }
  }
  async accept() {
    const st = this.state; if (!st || st.dir !== 'in' || !this.offer) return;
    this.ring?.stop();
    this.set({ ...st, phase: 'connecting' });
    try {
      const s = await this.media();
      const pc = this.makePc(st.peer);
      s.getTracks().forEach(t => pc.addTrack(t, s));
      await pc.setRemoteDescription(this.offer);
      for (const c of this.iceQ) await pc.addIceCandidate(c).catch(() => {});
      this.iceQ = [];
      const ans = await pc.createAnswer(); await pc.setLocalDescription(ans);
      engine.callSend(st.peer, { type: 'answer', sdp: ans });
    } catch { this.end(true, 'Mikrofonga ruxsat berilmadi'); }
  }
  toggleMute() {
    if (!this.state || !this.stream) return;
    const muted = !this.state.muted; this.stream.getAudioTracks().forEach(t => (t.enabled = !muted));
    this.set({ ...this.state, muted });
  }
  end(notify = true, reason?: string) {
    const st = this.state;
    if (st && notify) engine.callSend(st.peer, { type: 'end' });
    this.cleanup();
    if (st) { this.set({ ...st, phase: 'ended', reason }); setTimeout(() => { if (this.state?.phase === 'ended') this.set(null); }, 1800); }
  }
  private cleanup() {
    this.ring?.stop(); this.ring = null;
    this.pc?.close(); this.pc = null;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    this.offer = null; this.iceQ = [];
  }
  private async onSignal(from: string, d: any) {
    switch (d.type) {
      case 'offer':
        if (this.state && this.state.phase !== 'ended') { engine.callSend(from, { type: 'busy' }); return; }
        this.offer = d.sdp; this.iceQ = [];
        this.set({ peer: from, dir: 'in', phase: 'ringing', muted: false });
        this.ring = tone(660, 0.8, true);
        navigator.vibrate?.([400, 300, 400, 300, 400]);
        break;
      case 'answer': if (this.pc && this.state?.peer === from) { this.ring?.stop(); this.set({ ...this.state, phase: 'connecting' }); await this.pc.setRemoteDescription(d.sdp); } break;
      case 'ice': if (this.state?.peer !== from) return; if (this.pc?.remoteDescription) await this.pc.addIceCandidate(d.c).catch(() => {}); else this.iceQ.push(d.c); break;
      case 'end': if (this.state?.peer === from) { this.cleanup(); this.set({ ...this.state, phase: 'ended', reason: this.state.phase === 'ringing' && this.state.dir === 'in' ? 'O‘tkazib yuborildi' : 'Qo‘ng‘iroq tugadi' }); setTimeout(() => this.state?.phase === 'ended' && this.set(null), 1800); } break;
      case 'busy': if (this.state?.peer === from) this.end(false, 'Band'); break;
      case 'unavailable': if (this.state?.peer === from) this.end(false, d.reason ?? 'Tarmoqda emas'); break;
    }
  }
}

function tone(freq: number, every: number, loud = false) {
  let ctx: AudioContext | null = null; let t: ReturnType<typeof setInterval> | null = null;
  try {
    ctx = new AudioContext();
    const beep = () => {
      const o = ctx!.createOscillator(), g = ctx!.createGain();
      o.frequency.value = freq; g.gain.value = loud ? 0.15 : 0.06; o.connect(g).connect(ctx!.destination);
      o.start(); o.stop(ctx!.currentTime + 0.35);
    };
    beep(); t = setInterval(beep, every * 1000);
  } catch { /* */ }
  return { stop: () => { if (t) clearInterval(t); ctx?.close().catch(() => {}); } };
}

export const calls = new Calls();
engine.fastPoll = () => !!calls.state && calls.state.phase !== 'ended';
