import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Headphones,
  Menu,
  PenLine,
  Play,
  ShieldCheck,
  Sparkles,
  TimerReset,
  X,
} from 'lucide-react';
import { EnglishFiveMinuteTrial } from '../../features/subjects/english/EnglishFiveMinuteTrial';

type EnglishLandingPageProps = {
  onLogin: () => void;
};


function EnglishBrand() {
  return (
    <div className="flex items-center gap-3 text-[#172235]">
      <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-[#193b6e] text-lg font-black text-[#f4be72] shadow-[0_10px_22px_rgba(25,59,110,0.25)]">E</span>
      <span>
        <span className="block text-[17px] font-extrabold tracking-[-0.04em]">English Route</span>
        <span className="block text-[10px] font-bold uppercase tracking-[0.17em] text-[#8e7254]">by Milliy Sertifikat</span>
      </span>
    </div>
  );
}

function Tryout({ onLogin, onBack }: EnglishLandingPageProps & { onBack: () => void }) {
  return <main className="min-h-screen bg-[#f7f3ed] font-outfit text-[#172235]"><header className="border-b border-[#e6ddd2] bg-[#fffdf9]/95"><div className="mx-auto flex h-[74px] max-w-5xl items-center justify-between px-5 sm:px-8"><button type="button" onClick={onBack}><EnglishBrand /></button><button type="button" onClick={onBack} className="text-sm font-bold text-[#193b6e]">Landing page</button></div></header><section className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-20"><p className="text-center text-sm font-bold uppercase tracking-[.16em] text-[#a55f3d]">English Route · free preview</p><h1 className="mx-auto mt-3 max-w-xl text-center text-3xl font-extrabold tracking-[-.055em] sm:text-4xl">See how English practice feels before you sign in.</h1><div className="mt-9"><EnglishFiveMinuteTrial onLogin={onLogin} /></div></section></main>;
}

export default function EnglishLandingPage({ onLogin }: EnglishLandingPageProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isTryout, setIsTryout] = useState(() => window.location.pathname === '/english/tryout');
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const openTryout = () => { window.history.pushState({}, '', '/english/tryout'); setIsTryout(true); window.scrollTo(0, 0); };
  const returnToLanding = () => { window.history.pushState({}, '', '/english'); setIsTryout(false); window.scrollTo(0, 0); };

  useEffect(() => {
    const onPopState = () => setIsTryout(window.location.pathname === '/english/tryout');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (isTryout) return <Tryout onLogin={onLogin} onBack={returnToLanding} />;

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#f7f3ed] font-outfit text-[#172235]">
      <header className="sticky top-0 z-30 border-b border-[#e9dfd4] bg-[#fffdf9]/90 backdrop-blur-xl"><div className="mx-auto flex h-[78px] max-w-6xl items-center justify-between px-5 sm:px-8"><EnglishBrand /><nav className="hidden items-center gap-7 text-sm font-bold text-[#626b76] lg:flex"><button onClick={() => scrollTo('experience')} type="button" className="hover:text-[#c46c42]">Experience</button><button onClick={() => scrollTo('practice')} type="button" className="hover:text-[#c46c42]">How it works</button><button onClick={() => scrollTo('formats')} type="button" className="hover:text-[#c46c42]">English practice</button></nav><div className="hidden items-center gap-3 sm:flex"><button onClick={onLogin} type="button" className="rounded-xl px-4 py-2.5 text-sm font-extrabold text-[#193b6e] hover:bg-[#edf2f8]">Sign in</button><button onClick={openTryout} type="button" className="rounded-xl bg-[#c46c42] px-4 py-2.5 text-sm font-extrabold text-white shadow-[0_10px_22px_rgba(196,108,66,.22)] hover:bg-[#ae5935]">Try 5 minutes free</button></div><button type="button" onClick={() => setMenuOpen((value) => !value)} className="grid h-10 w-10 place-items-center rounded-xl text-[#193b6e] sm:hidden" aria-label="Open menu">{menuOpen ? <X /> : <Menu />}</button></div>{menuOpen && <nav className="grid gap-1 border-t border-[#e9dfd4] bg-[#fffdf9] px-5 py-4 sm:hidden"><button type="button" onClick={() => { scrollTo('experience'); setMenuOpen(false); }} className="rounded-lg px-3 py-2 text-left font-bold">Experience</button><button type="button" onClick={openTryout} className="mt-2 rounded-xl bg-[#c46c42] px-4 py-3 font-extrabold text-white">Try 5 minutes free</button></nav>}</header>

      <section className="relative isolate overflow-hidden"><div className="absolute inset-x-0 top-0 -z-10 h-[650px] bg-[radial-gradient(circle_at_86%_24%,rgba(243,207,151,.55),transparent_23%),radial-gradient(circle_at_13%_8%,rgba(215,230,241,.82),transparent_29%)]" /><div className="mx-auto grid max-w-6xl gap-12 px-5 pb-16 pt-14 sm:px-8 lg:grid-cols-[.92fr_1.08fr] lg:items-center lg:pb-24 lg:pt-24"><div><p className="inline-flex items-center gap-2 rounded-full border border-[#e7d9cc] bg-[#fffaf4] px-3 py-1.5 text-sm font-bold text-[#a55f3d]"><Sparkles className="h-4 w-4" /> English preparation, made human</p><h1 className="mt-5 max-w-xl text-4xl font-extrabold leading-[1.01] tracking-[-.07em] sm:text-5xl lg:text-[62px]">Build calm confidence for your <span className="text-[#c46c42]">English exam.</span></h1><p className="mt-6 max-w-lg text-lg leading-8 text-[#5d6672]">One clear route for Reading, Listening and Writing—built around focused practice, saved progress and honest feedback.</p><div className="mt-8 flex flex-wrap gap-3"><button type="button" onClick={openTryout} className="inline-flex items-center gap-2 rounded-xl bg-[#c46c42] px-5 py-3.5 text-sm font-extrabold text-white shadow-[0_14px_28px_rgba(196,108,66,.28)] hover:bg-[#ae5935]"><Play className="h-4 w-4 fill-current" /> Start a 5-minute tryout</button><button type="button" onClick={() => scrollTo('experience')} className="inline-flex items-center gap-2 rounded-xl border border-[#d9d2c9] bg-white px-5 py-3.5 text-sm font-extrabold text-[#31445d] hover:border-[#c7b69f]">See the experience <ChevronRight className="h-4 w-4" /></button></div><p className="mt-4 flex items-center gap-2 text-sm text-[#76777a]"><ShieldCheck className="h-4 w-4 text-[#4a8a6a]" /> No account needed to start your tryout</p></div>
        <div id="experience" className="rounded-[32px] border border-white/80 bg-[#fffdf9] p-4 shadow-[0_28px_70px_rgba(69,54,33,.15)] sm:p-5"><div className="rounded-[25px] border border-[#e7ded3] bg-white"><div className="flex items-center justify-between border-b border-[#eee6dc] px-5 py-4"><span className="text-sm font-extrabold text-[#193b6e]">Today’s English route</span><span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1e7] px-3 py-1.5 text-xs font-bold text-[#a85a35]"><TimerReset className="h-3.5 w-3.5" /> 24 min left</span></div><div className="p-5"><p className="text-sm font-bold text-[#9a6246]">Keep the flow simple</p><h2 className="mt-1 text-2xl font-extrabold tracking-[-.045em]">What would you like to improve today?</h2><div className="mt-5 grid gap-3">{[{ icon: BookOpen, label: 'Reading practice', meta: 'Original passage · 8 questions', color: 'bg-[#fff0e9] text-[#be6040]' }, { icon: Headphones, label: 'Listening practice', meta: 'Secure audio · answer at your pace', color: 'bg-[#edf2fb] text-[#315a91]' }, { icon: PenLine, label: 'Writing task', meta: 'Word target · saved draft', color: 'bg-[#edf5ee] text-[#40805c]' }].map(({ icon: Icon, label, meta, color }) => <div key={label} className="flex items-center gap-4 rounded-2xl border border-[#eae4dc] p-4 transition hover:border-[#d9ae96]"><span className={`grid h-11 w-11 place-items-center rounded-2xl ${color}`}><Icon className="h-5 w-5" /></span><div className="min-w-0 flex-1"><strong className="block">{label}</strong><span className="mt-0.5 block text-sm text-[#747a82]">{meta}</span></div><ChevronRight className="h-5 w-5 text-[#9da3a9]" /></div>)}</div><div className="mt-5 flex items-center gap-3 rounded-2xl bg-[#193b6e] p-4 text-white"><span className="grid h-9 w-9 place-items-center rounded-xl bg-white/10"><Award className="h-5 w-5 text-[#f4c77f]" /></span><p className="text-sm leading-5 text-blue-50"><strong className="block">Progress you can trust</strong>Answers, timer and writing drafts are saved after sign-in.</p></div></div></div></div></div></section>

      <section id="practice" className="border-y border-[#e6ded4] bg-[#fffdf9] py-16 sm:py-22"><div className="mx-auto max-w-6xl px-5 sm:px-8"><div className="mx-auto max-w-2xl text-center"><p className="text-sm font-bold uppercase tracking-[.16em] text-[#a55f3d]">No noisy dashboard</p><h2 className="mt-3 text-3xl font-extrabold tracking-[-.055em] sm:text-4xl">A route that shows the next useful step.</h2><p className="mt-4 text-[#68717c]">Not a collection of random tests. A calm, repeatable way to prepare.</p></div><div className="mt-12 grid gap-4 md:grid-cols-3">{[{ number: '01', icon: BookOpen, title: 'Choose a skill', text: 'Start with Reading, Listening or Writing—never all at once.' }, { number: '02', icon: Clock3, title: 'Stay in the moment', text: 'A visible timer, answer review and drafts that do not vanish on refresh.' }, { number: '03', icon: Award, title: 'Know your next move', text: 'See what you completed and what to practice next.' }].map(({ number, icon: Icon, title, text }) => <article key={number} className="rounded-3xl border border-[#e9e0d6] bg-[#fdfaf6] p-7"><span className="text-sm font-extrabold text-[#c46c42]">{number}</span><span className="mt-5 grid h-12 w-12 place-items-center rounded-2xl bg-[#f1e4d3] text-[#a55f3d]"><Icon className="h-6 w-6" /></span><h3 className="mt-5 text-xl font-extrabold tracking-[-.04em]">{title}</h3><p className="mt-2 leading-7 text-[#69727c]">{text}</p></article>)}</div></div></section>

      <section id="formats" className="py-16 sm:py-24"><div className="mx-auto max-w-6xl px-5 sm:px-8"><div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="text-sm font-bold uppercase tracking-[.16em] text-[#a55f3d]">One English project</p><h2 className="mt-3 max-w-xl text-3xl font-extrabold tracking-[-.055em] sm:text-4xl">Everything that matters. Nothing pretending to be a score.</h2></div><button type="button" onClick={openTryout} className="inline-flex items-center gap-2 text-sm font-extrabold text-[#193b6e] hover:text-[#c46c42]">Try the experience <ArrowRight className="h-4 w-4" /></button></div><div className="mt-10 grid gap-4 lg:grid-cols-3">{[{ icon: BookOpen, title: 'Reading', text: 'Clear passages, focused question sets, and a record of what you have completed.', tint: 'bg-[#fff0e9] text-[#bd5e3d]' }, { icon: Headphones, title: 'Listening', text: 'Audio-backed practice with protected playback for active learners.', tint: 'bg-[#edf2fb] text-[#315a91]' }, { icon: PenLine, title: 'Writing', text: 'Structured prompts, word targets and a draft that remains there when you return.', tint: 'bg-[#edf5ee] text-[#40805c]' }].map(({ icon: Icon, title, text, tint }) => <article key={title} className="rounded-[28px] border border-[#e7ded3] bg-white p-7 shadow-[0_12px_30px_rgba(62,51,36,.04)]"><span className={`grid h-13 w-13 place-items-center rounded-2xl ${tint}`}><Icon className="h-6 w-6" /></span><h3 className="mt-7 text-2xl font-extrabold tracking-[-.045em]">{title}</h3><p className="mt-3 min-h-20 leading-7 text-[#68717c]">{text}</p><span className="mt-6 inline-flex items-center gap-2 text-sm font-extrabold text-[#193b6e]">Designed for steady progress <Check className="h-4 w-4 text-[#4a8a6a]" /></span></article>)}</div></div></section>

      <section className="px-5 pb-16 sm:px-8 sm:pb-24"><div className="mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-[#193b6e] px-6 py-14 text-center text-white shadow-[0_28px_65px_rgba(25,59,110,.24)] sm:px-12"><p className="text-sm font-bold uppercase tracking-[.17em] text-[#f4c77f]">Your first step is five minutes</p><h2 className="mx-auto mt-3 max-w-2xl text-3xl font-extrabold tracking-[-.055em] sm:text-4xl">Start before you feel completely ready.</h2><p className="mx-auto mt-4 max-w-xl leading-7 text-blue-100">Try four original questions now. When you choose to sign in, your preparation can become a route you return to.</p><button type="button" onClick={openTryout} className="mt-8 inline-flex items-center gap-2 rounded-xl bg-[#f4c77f] px-5 py-3.5 text-sm font-extrabold text-[#172235] shadow-[0_12px_25px_rgba(0,0,0,.15)] hover:bg-[#f0b75d]"><Play className="h-4 w-4 fill-current" /> Try English for 5 minutes</button></div></section>
      <footer className="border-t border-[#e7ded3] bg-[#fffdf9]"><div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-7 text-sm text-[#74777d] sm:flex-row sm:items-center sm:justify-between sm:px-8"><EnglishBrand /><span>English Route · an independent English practice surface by Milliy Sertifikat</span></div></footer>
    </main>
  );
}
