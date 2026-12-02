import { useEffect, useState } from 'react';
import { api } from '../../lib/api';

type Ticket = { id: string; kind: string; status: string; created_at: string };
export function SupportRequests() {
  const [kind, setKind] = useState('help');
  const [message, setMessage] = useState('');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    api.get<{ items: Ticket[] }>('/api/support').then((data) => { if (active) { setTickets(data.items); setError(null); } })
      .catch(() => { if (active) setError('Murojaatlarni yuklab bo‘lmadi. Qayta urinib ko‘ring.'); });
    return () => { active = false; };
  }, [reload]);
  return <section className="neu-raised rounded-[24px] p-5 sm:p-6 dark:border dark:border-gray-800 dark:bg-gray-900">
    <h3 className="font-bold">Yordam va hisob ma’lumotlari</h3>
    <p className="mt-2 text-sm text-gray-500">Savolingizni yoki hisobni o‘chirish so‘rovini yuboring. Hisob avtomatik o‘chirilmaydi; murojaatingiz ko‘rib chiqish uchun saqlanadi. Parol yoki kirish kodini yozmang.</p>
    <form className="mt-4 space-y-3" onSubmit={async (event) => {
      event.preventDefault(); if (busy) return; setBusy(true); setError(null); setSaved(false);
      try { const ticket = await api.post<Ticket>('/api/support', { kind, message }); setTickets((prev) => [ticket, ...prev]); setMessage(''); setSaved(true); }
      catch { setError('Murojaat saqlanmadi. Qayta urinib ko‘ring.'); }
      finally { setBusy(false); }
    }}>
      <label className="block text-sm">Murojaat turi<select value={kind} onChange={(e) => setKind(e.target.value)} className="neu-inset mt-1 block w-full rounded-xl p-3 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border dark:border-gray-700 dark:bg-transparent"><option value="help">Yordam kerak</option><option value="account_deletion">Hisobni o‘chirishni so‘rash</option></select></label>
      <label className="block text-sm">Xabaringiz<textarea required minLength={10} maxLength={4000} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} className="neu-inset mt-1 block w-full rounded-xl p-3 focus-visible:outline-2 focus-visible:outline-brand-500 dark:border dark:border-gray-700 dark:bg-transparent" /></label>
      {error && <p role="alert" className="text-sm text-red-600">{error} <button type="button" onClick={() => setReload((v) => v+1)} className="underline">Qayta yuklash</button></p>}
      {saved && <p role="status" className="text-sm text-emerald-700">Murojaatingiz saqlandi. Holati quyida ko‘rsatiladi.</p>}
      <button disabled={busy || message.trim().length<10} className="rounded-xl bg-brand-500 px-4 py-3 text-sm font-bold text-white neu-primary-shadow hover:bg-brand-600 disabled:opacity-50 disabled:shadow-none">{busy ? 'Saqlanmoqda…' : 'Murojaat yuborish'}</button>
    </form>
    {tickets.length>0 && <ul className="mt-4 space-y-2 text-sm">{tickets.map((t) => <li key={t.id} className="neu-raised-sm rounded-2xl p-3 dark:border dark:border-gray-800">{t.kind==='account_deletion' ? 'Hisobni o‘chirish' : 'Yordam'} · {t.status==='open' ? 'Ko‘rib chiqish kutilmoqda' : 'Yakunlangan'} · {new Date(t.created_at).toLocaleDateString('uz-UZ')}<span className="block text-xs text-gray-500">#{t.id.slice(0,8)}</span></li>)}</ul>}
  </section>;
}
