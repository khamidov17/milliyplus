import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Languages,
  Menu,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';

type PublicLandingPageProps = {
  onLogin: () => void;
};

type OptionId = 'A' | 'B' | 'C' | 'D';
type SampleQuestion = {
  subjectLabel: string;
  prompt: string;
  options: { id: OptionId; text: string }[];
  correctOptionId: OptionId;
};
/** GET /api/public/daily-question deliberately ships no answer key to anonymous visitors. */
type DailyQuestion = {
  subjectLabel: string;
  prompt: string;
  options: { id: OptionId; text: string }[];
  source: 'scheduled' | 'fallback';
};
type LivePulse = { activeLearners5m: number; answersToday: number };

const SUBJECT_LABELS: Record<string, string> = {
  math: 'Matematika',
  english: 'Ingliz tili',
  physics: 'Fizika',
  chemistry: 'Kimyo',
  biology: 'Biologiya',
  history: 'Tarix',
  native_language: 'Ona tili',
};

// 5a − b = 5 and 3a + 2b = 16 give a = 2, b = 5, so a − b = −3.
const BUILTIN_SAMPLE: SampleQuestion = {
  subjectLabel: 'Matematika',
  prompt: 'Agar 5a − b = 5 va 3a + 2b = 16 bo‘lsa, a − b ning qiymatini toping.',
  options: [
    { id: 'A', text: '−3' },
    { id: 'B', text: '2' },
    { id: 'C', text: '3' },
    { id: 'D', text: '4' },
  ],
  correctOptionId: 'A',
};

const feedbackSlides = [
  {
    icon: Target,
    tone: 'bg-blue-50 text-brand-600',
    eyebrow: 'Aniq yo‘nalish',
    title: 'Qaysi mavzudan boshlashni biling.',
    body: 'Fan, mavzu va darajani o‘zingiz tanlang. Keyingi qadam doim tushunarli bo‘ladi.',
    points: ['Mavzu bo‘yicha mashq', '5–20 savol', 'Osondan qiyinga'],
  },
  {
    icon: CircleHelp,
    tone: 'bg-violet-50 text-violet-600',
    eyebrow: 'Xatodan o‘sish',
    title: 'Xato — keyingi mashq uchun yo‘l-yo‘riq.',
    body: 'Tugallaganingizdan keyin natija, vaqt va qayta ko‘rish kerak bo‘lgan savollar bir joyda.',
    points: ['Xatolarni qayta ko‘rish', 'Mavzu tavsiyasi', 'Haqiqiy natija'],
  },
  {
    icon: BarChart3,
    tone: 'bg-emerald-50 text-emerald-600',
    eyebrow: 'Ko‘rinadigan rivoj',
    title: 'Har bir mashq sizni oldinga siljitadi.',
    body: 'Natijalaringizni vaqt o‘tishi bilan kuzating va qaysi mavzu e’tibor so‘rashini ko‘ring.',
    points: ['Aniqlik va vaqt', 'Kuchli mavzular', 'Tayyorlanish sur’ati'],
  },
];

const steps = [
  { icon: BookOpen, title: 'Faningizni tanlang', body: 'Siz uchun muhim fan va mavzularni belgilang.' },
  { icon: Play, title: 'Har kuni mashq qiling', body: 'Qisqa mashqlar bilan odatni bosqichma-bosqich yarating.' },
  { icon: BarChart3, title: 'Natijani tushuning', body: 'Xatolar va keyingi tavsiyalar orqali yo‘nalishni biling.' },
];

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5 text-slate-950">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-lg font-black text-white shadow-[0_8px_20px_rgba(70,95,255,0.25)]">M</span>
      <span className="text-[17px] font-extrabold tracking-[-0.035em]">Milliy Sertifikat</span>
    </div>
  );
}

function FeedbackCarousel() {
  const [active, setActive] = useState(0);
  const regionId = useId();
  const timerRef = useRef<number | null>(null);

  const stopTimer = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;
    timerRef.current = window.setInterval(() => setActive((current) => (current + 1) % feedbackSlides.length), 7000);
    return stopTimer;
  }, []);

  const move = (direction: 1 | -1) => setActive((current) => (current + direction + feedbackSlides.length) % feedbackSlides.length);
  const slide = feedbackSlides[active];
  const SlideIcon = slide.icon;

  return (
    <section aria-labelledby="why-milliy" className="py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="mb-9 flex flex-col gap-3 sm:mb-11 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-brand-600">Tayyorgarlik sizniki</p>
            <h2 id="why-milliy" className="max-w-xl text-3xl font-extrabold tracking-[-0.05em] text-slate-950 sm:text-4xl">Har kuni nimaga e’tibor berishni aniq biling.</h2>
          </div>
          <p className="max-w-sm text-[15px] leading-6 text-slate-500">Bosim emas — har bir qadamda tushunarli yo‘nalish va natija.</p>
        </div>

        <div
          className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-[0_22px_60px_rgba(27,39,94,0.08)]"
          onMouseEnter={stopTimer}
          onMouseLeave={() => {
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && timerRef.current === null) {
              timerRef.current = window.setInterval(() => setActive((current) => (current + 1) % feedbackSlides.length), 7000);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') move(-1);
            if (event.key === 'ArrowRight') move(1);
          }}
          tabIndex={0}
          aria-roledescription="carousel"
          aria-label="Milliy Sertifikat imkoniyatlari"
        >
          <div id={regionId} className="grid min-h-[332px] md:grid-cols-[1.05fr_0.95fr]">
            <div className="relative overflow-hidden bg-slate-950 p-7 text-white sm:p-10">
              <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-500/30 blur-3xl" />
              <div className="absolute -bottom-28 left-16 h-52 w-52 rounded-full bg-violet-500/20 blur-3xl" />
              <div className="relative flex h-full flex-col justify-between">
                <div>
                  <div className="mb-7 grid h-13 w-13 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                    <SlideIcon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold text-blue-200">{slide.eyebrow}</p>
                  <h3 className="mt-2 max-w-md text-2xl font-extrabold tracking-[-0.04em] sm:text-3xl">{slide.title}</h3>
                </div>
                <div className="mt-8 flex gap-2" aria-label="Slaydni tanlash">
                  {feedbackSlides.map((item, index) => (
                    <button
                      key={item.title}
                      type="button"
                      aria-label={`${index + 1}-slaydni ko‘rsatish`}
                      aria-controls={regionId}
                      aria-current={active === index}
                      onClick={() => setActive(index)}
                      className={`h-2.5 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${active === index ? 'w-8 bg-white' : 'w-2.5 bg-white/35 hover:bg-white/60'}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between p-7 sm:p-10">
              <p className="max-w-md text-lg leading-8 text-slate-600">{slide.body}</p>
              <ul className="mt-8 grid gap-3" aria-live="polite">
                {slide.points.map((point) => (
                  <li key={point} className="flex items-center gap-3 text-sm font-semibold text-slate-800">
                    <span className={`grid h-8 w-8 place-items-center rounded-xl ${slide.tone}`}><Check className="h-4 w-4" aria-hidden="true" /></span>
                    {point}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex gap-2">
                <button type="button" onClick={() => move(-1)} className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:border-brand-200 hover:text-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" aria-label="Oldingi slayd"><ChevronLeft className="h-5 w-5" /></button>
                <button type="button" onClick={() => move(1)} className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:border-brand-200 hover:text-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" aria-label="Keyingi slayd"><ChevronRight className="h-5 w-5" /></button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function PublicLandingPage({ onLogin }: PublicLandingPageProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [selectedAnswer, setSelectedAnswer] = useState<OptionId | null>(null);
  const [daily, setDaily] = useState<DailyQuestion | null>(null);
  const [pulse, setPulse] = useState<LivePulse | null>(null);
  const sample = BUILTIN_SAMPLE;
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/public/live', { credentials: 'omit' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: LivePulse | null) => {
        if (cancelled || !data) return;
        setPulse({ activeLearners5m: Number(data.activeLearners5m) || 0, answersToday: Number(data.answersToday) || 0 });
      })
      .catch(() => { /* The pulse strip is decorative; a dead endpoint just hides it. */ });
    return () => { cancelled = true; };
  }, []);

  // The public endpoint never includes correctOptionId — there is no answer
  // key for anonymous visitors by design. So the real daily question is shown
  // as a separate, honestly-unkeyed taste below the hero, and the interactive
  // graded card stays the built-in sample that does carry a key.
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/public/daily-question', { credentials: 'omit' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { source?: string; question?: { subjectId?: string; questionUzText?: string; questionText?: string; options?: { id: OptionId; text: string }[] } } | null) => {
        const question = data?.question;
        const prompt = question?.questionUzText || question?.questionText || '';
        if (cancelled || !prompt || !question?.options?.length) return;
        setDaily({
          subjectLabel: SUBJECT_LABELS[question.subjectId ?? ''] ?? 'Savollar bazasi',
          prompt,
          options: question.options,
          source: data?.source === 'scheduled' ? 'scheduled' : 'fallback',
        });
      })
      .catch(() => { /* The section simply doesn't render. */ });
    return () => { cancelled = true; };
  }, []);

  const isCorrect = selectedAnswer !== null && selectedAnswer === sample.correctOptionId;

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#fbfcff] font-outfit text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[76px] max-w-6xl items-center justify-between px-5 sm:px-8">
          <BrandMark />
          <nav className="hidden items-center gap-7 text-sm font-semibold text-slate-500 lg:flex" aria-label="Asosiy navigatsiya">
            <button type="button" onClick={() => scrollTo('how-it-works')} className="transition hover:text-brand-600">Qanday ishlaydi</button>
            <button type="button" onClick={() => scrollTo('formats')} className="transition hover:text-brand-600">Mashq turlari</button>
            <button type="button" onClick={() => scrollTo('why-milliy')} className="transition hover:text-brand-600">Imkoniyatlar</button>
            <a href="/english" className="transition hover:text-brand-600">Ingliz tili sinovi</a>
          </nav>
          <div className="hidden items-center gap-3 sm:flex">
            <button type="button" onClick={onLogin} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-brand-600 transition hover:border-brand-200 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">Kirish</button>
            <button type="button" onClick={onLogin} className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-bold text-white shadow-[0_10px_25px_rgba(70,95,255,0.25)] transition hover:bg-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"><Send className="h-4 w-4" /> Telegram orqali kirish</button>
          </div>
          <button type="button" onClick={() => setIsMenuOpen((open) => !open)} className="grid h-10 w-10 place-items-center rounded-xl text-slate-700 sm:hidden" aria-label="Menyuni ochish" aria-expanded={isMenuOpen}>{isMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
        {isMenuOpen && <nav className="border-t border-slate-100 bg-white px-5 py-4 sm:hidden" aria-label="Mobil navigatsiya"><div className="grid gap-2"><button type="button" onClick={() => { scrollTo('how-it-works'); setIsMenuOpen(false); }} className="rounded-lg px-3 py-2 text-left font-semibold text-slate-700">Qanday ishlaydi</button><button type="button" onClick={() => { scrollTo('formats'); setIsMenuOpen(false); }} className="rounded-lg px-3 py-2 text-left font-semibold text-slate-700">Mashq turlari</button><a href="/english" className="rounded-lg px-3 py-2 text-left font-semibold text-slate-700">Ingliz tili sinovi</a><button type="button" onClick={onLogin} className="mt-1 rounded-xl bg-brand-500 px-4 py-3 font-bold text-white">Telegram orqali kirish</button></div></nav>}
      </header>

      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-x-0 top-0 -z-10 h-[480px] bg-[radial-gradient(circle_at_78%_23%,rgba(194,214,255,.6),transparent_26%),radial-gradient(circle_at_15%_12%,rgba(237,243,255,.9),transparent_25%)]" />
        <div className="mx-auto grid max-w-6xl gap-12 px-5 pb-16 pt-14 sm:px-8 lg:grid-cols-[0.94fr_1.06fr] lg:items-center lg:pb-24 lg:pt-24">
          <div className="max-w-xl">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-sm font-bold text-brand-600"><Sparkles className="h-4 w-4" /> Milliy Sertifikatga ongli tayyorgarlik</p>
            <h1 className="text-4xl font-extrabold leading-[1.02] tracking-[-0.065em] text-slate-950 sm:text-5xl lg:text-[59px]">Bugun bir savol — <span className="text-brand-500">ertangi natijangiz uchun.</span></h1>
            <p className="mt-6 max-w-lg text-lg leading-8 text-slate-600">Reja tuzing, mashq qiling va har safar nimani yaxshilash kerakligini aniq biling.</p>
            <div className="mt-8 flex flex-wrap gap-3 text-sm font-semibold text-slate-600"><span className="inline-flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-brand-500" /> Javoblaringiz saqlanadi</span><span className="inline-flex items-center gap-2"><BarChart3 className="h-5 w-5 text-brand-500" /> Natijani tushunasiz</span></div>
            <button type="button" onClick={() => scrollTo('try-question')} className="mt-8 inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-3.5 text-sm font-bold text-white shadow-[0_14px_28px_rgba(70,95,255,0.28)] transition hover:bg-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"><Play className="h-4 w-4 fill-current" /> 1 daqiqalik namunani ko‘rish</button>
            <p className="mt-3 text-xs font-medium text-slate-400">Bepul · boshlash uchun ro‘yxatdan o‘tish shart emas</p>
            <a href="/english" className="mt-6 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-brand-600 transition hover:border-brand-200 hover:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"><Languages className="h-4 w-4" /> Ingliz tili: 5 daqiqalik bepul sinov <ArrowRight className="h-4 w-4" /></a>
            {pulse && (pulse.activeLearners5m > 0 || pulse.answersToday > 0) && <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-slate-500" aria-live="polite">{pulse.activeLearners5m > 0 && <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-500" />Hozir {pulse.activeLearners5m} o‘quvchi mashq qilmoqda</span>}{pulse.answersToday > 0 && <span>Bugun {pulse.answersToday.toLocaleString('uz-UZ')} ta javob</span>}</p>}
          </div>

          <div id="try-question" className="scroll-mt-24 rounded-[28px] border border-slate-200 bg-white p-4 shadow-[0_24px_70px_rgba(35,51,121,0.12)] sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4"><span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-600"><Clock3 className="h-4 w-4" /> 1 daqiqalik namuna</span><span className="text-sm font-bold text-slate-500">1 / 1</span></div>
            <div className="py-5"><p className="text-sm font-bold text-brand-600">{sample.subjectLabel}</p><p className="mt-2 text-[17px] font-semibold leading-7 text-slate-900">{sample.prompt}</p></div>
            <div className="grid gap-2.5">{sample.options.map((option) => {
              const chosen = selectedAnswer === option.id;
              const isKey = option.id === sample.correctOptionId;
              const tone = selectedAnswer === null
                ? (chosen ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:border-brand-200 hover:bg-slate-50')
                : isKey ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                : chosen ? 'border-rose-400 bg-rose-50 text-rose-700'
                : 'border-slate-200 text-slate-400';
              return <button key={option.id} type="button" onClick={() => setSelectedAnswer(option.id)} aria-pressed={chosen} className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${tone}`}><span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${selectedAnswer !== null && isKey ? 'border-emerald-600 bg-emerald-600 text-white' : chosen ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-300'}`}>{selectedAnswer !== null && isKey ? <Check className="h-3.5 w-3.5" /> : chosen ? <X className="h-3.5 w-3.5" /> : null}</span>{option.id}) {option.text}</button>;
            })}</div>
            {selectedAnswer !== null && <p role="status" className={`mt-4 rounded-xl px-4 py-3 text-sm font-bold ${isCorrect ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>{isCorrect ? 'To‘g‘ri! Shu sur’atda davom eting.' : `Bu safar emas — to‘g‘ri javob ${sample.correctOptionId}.`}</p>}
            <button type="button" onClick={onLogin} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2">Kirish va mashqni boshlash <ArrowRight className="h-4 w-4" /></button>
            <p className="mt-3 text-center text-xs leading-5 text-slate-400">Bu tanishuv namunasi. To‘liq mashq va natijalaringizni saqlash uchun Telegram orqali kiring.</p>
          </div>
        </div>
      </section>

      {daily && (
        <section id="daily-question" className="scroll-mt-20 border-t border-slate-100 bg-white py-14 sm:py-18">
          <div className="mx-auto max-w-3xl px-5 sm:px-8">
            <div className="rounded-[28px] border border-slate-200 bg-[#fbfcff] p-6 shadow-[0_18px_50px_rgba(35,51,121,0.08)] sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-600">
                  <Sparkles className="h-4 w-4" /> {daily.source === 'scheduled' ? 'Bugungi namunaviy savol' : 'Savollar bazamizdan namuna'}
                </span>
                <span className="text-sm font-bold text-slate-400">{daily.subjectLabel}</span>
              </div>
              <p className="mt-5 text-[17px] font-semibold leading-7 text-slate-900">{daily.prompt}</p>
              <ul className="mt-5 grid gap-2.5">
                {daily.options.map((option) => (
                  <li key={option.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-slate-300 text-[11px] font-bold text-slate-400">{option.id}</span>
                    {option.text}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-sm leading-6 text-slate-500">
                Bu bizning bazamizdagi haqiqiy mashq savoli. To‘g‘ri javob va yechim izohi faqat hisobingizda ochiladi — shunda javobingiz saqlanadi va tahlilga qo‘shiladi.
              </p>
              <button type="button" onClick={onLogin} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2">
                Javobni tekshirish uchun kiring <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="border-y border-slate-100 bg-white py-7"><div className="mx-auto grid max-w-6xl gap-5 px-5 sm:grid-cols-3 sm:px-8"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><BookOpen className="h-5 w-5" /></span><p className="text-sm font-semibold text-slate-600">Mavzu bo‘yicha<br /><strong className="text-slate-900">aniq mashqlar</strong></p></div><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-600"><Clock3 className="h-5 w-5" /></span><p className="text-sm font-semibold text-slate-600">O‘zingizga mos<br /><strong className="text-slate-900">sur’atda tayyorgarlik</strong></p></div><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><ShieldCheck className="h-5 w-5" /></span><p className="text-sm font-semibold text-slate-600">Yutuqlaringiz<br /><strong className="text-slate-900">hisobingizda saqlanadi</strong></p></div></div></section>

      <section id="how-it-works" className="scroll-mt-20 py-16 sm:py-24"><div className="mx-auto max-w-6xl px-5 sm:px-8"><div className="mx-auto max-w-2xl text-center"><p className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-brand-600">Qanday ishlaydi?</p><h2 className="text-3xl font-extrabold tracking-[-0.05em] text-slate-950 sm:text-4xl">Tayyorgarlikni murakkablashtirmang.</h2><p className="mt-4 text-slate-500">Bir reja, bir kichik qadam, keyin esa tushunarli natija.</p></div><div className="mt-12 grid gap-5 md:grid-cols-3">{steps.map((step, index) => { const Icon = step.icon; return <article key={step.title} className="relative rounded-3xl border border-slate-200 bg-white p-7 shadow-[0_12px_35px_rgba(26,36,80,0.04)]"><span className="absolute right-6 top-6 text-sm font-extrabold text-brand-200">0{index + 1}</span><span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><Icon className="h-6 w-6" /></span><h3 className="mt-6 text-lg font-extrabold tracking-[-0.03em] text-slate-900">{step.title}</h3><p className="mt-2 leading-6 text-slate-500">{step.body}</p></article>; })}</div></div></section>

      <section id="formats" className="scroll-mt-20 bg-white py-16 sm:py-24"><div className="mx-auto max-w-6xl px-5 sm:px-8"><div className="max-w-2xl"><p className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-brand-600">Sizga mos format</p><h2 className="text-3xl font-extrabold tracking-[-0.05em] text-slate-950 sm:text-4xl">Bugun qanday mashq qilamiz?</h2></div><div className="mt-10 grid gap-4 lg:grid-cols-3">{[{ icon: BookOpen, color: 'text-brand-600 bg-brand-50', title: 'Mavzu bo‘yicha mashq', text: 'Kerakli mavzuni tanlang va maqsadli mashq qiling.', meta: '5–20 savol · Oson, o‘rta, qiyin' }, { icon: Sparkles, color: 'text-violet-600 bg-violet-50', title: 'Tezkor diagnostika', text: '15–20 savol orqali bilimdagi bo‘shliqlarni aniqlang.', meta: 'Aralash mavzular · Qisqa tahlil' }, { icon: Target, color: 'text-emerald-600 bg-emerald-50', title: 'Fan bo‘yicha sinov imtihoni', text: 'Tanlagan faningiz bo‘yicha vaqti cheklangan sinov imtihonidan o‘ting.', meta: 'Bitta fan · Vaqtli format · Batafsil natija' }].map((format) => { const Icon = format.icon; return <article key={format.title} className="group rounded-3xl border border-slate-200 p-6 transition hover:-translate-y-1 hover:border-brand-200 hover:shadow-[0_18px_40px_rgba(42,49,216,0.09)]"><span className={`grid h-12 w-12 place-items-center rounded-2xl ${format.color}`}><Icon className="h-6 w-6" /></span><h3 className="mt-7 text-xl font-extrabold tracking-[-0.035em]">{format.title}</h3><p className="mt-2 min-h-12 leading-6 text-slate-500">{format.text}</p><p className="mt-5 text-sm font-semibold text-slate-400">{format.meta}</p></article>; })}</div></div></section>

      <FeedbackCarousel />

      <section className="px-5 pb-16 sm:px-8 sm:pb-24"><div className="mx-auto max-w-6xl overflow-hidden rounded-[30px] bg-slate-950 px-6 py-14 text-center text-white shadow-[0_24px_65px_rgba(14,23,58,0.22)] sm:px-12 sm:py-18"><p className="text-sm font-bold uppercase tracking-[0.16em] text-blue-200">Birinchi qadam juda kichik</p><h2 className="mx-auto mt-3 max-w-xl text-3xl font-extrabold tracking-[-0.05em] sm:text-4xl">Bugun boshlang. Ertaga natijani ko‘ring.</h2><p className="mx-auto mt-4 max-w-lg leading-7 text-slate-300">Telegram orqali bir daqiqada kiring va o‘zingizga mos tayyorgarlikni boshlang.</p><button type="button" onClick={onLogin} className="mt-8 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3.5 text-sm font-bold text-brand-600 transition hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"><Send className="h-4 w-4" /> Bepul boshlash</button></div></section>

      <footer className="border-t border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-7 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8"><BrandMark /><p>© {new Date().getFullYear()} Milliy Sertifikat</p></div></footer>
    </main>
  );
}
