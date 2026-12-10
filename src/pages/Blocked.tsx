import { engine } from '../lib/engine.ts';
import { Lock } from 'lucide-react';

export default function Blocked({ reason }: { reason: string }) {
  return (
    <div className="min-h-full grid place-items-center p-6">
      <div className="panel max-w-sm w-full p-8 text-center rise">
        <div className="size-16 rounded-3xl bg-error/12 text-error grid place-items-center mx-auto mb-4"><Lock size={30} /></div>
        <h1 className="text-xl font-extrabold">Kirish yopilgan</h1>
        <p className="opacity-70 mt-2">{reason}</p>
        <p className="text-xs opacity-50 mt-4">Ma’lumotlaringiz telefoningizda saqlanib qoladi. Blok ochilgach, hammasi joyida bo‘ladi.</p>
        <div className="flex gap-2 mt-6">
          <button className="btn grow" onClick={() => engine.logout()}>Chiqish</button>
          <button className="btn btn-primary grow" onClick={() => { engine.blocked = null; engine.connect(); engine.changed(); }}>Qayta tekshirish</button>
        </div>
      </div>
    </div>
  );
}
