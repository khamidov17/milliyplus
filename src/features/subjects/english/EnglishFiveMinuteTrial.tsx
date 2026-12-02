import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock3, LoaderCircle, LockKeyhole, ShieldCheck, XCircle } from 'lucide-react';
import { api, ApiError } from '../../../lib/api';

const TRIAL_STORAGE_KEY = 'milliy:english-five-minute-trial:v1';

type OptionId = 'A' | 'B' | 'C' | 'D';
type TrialQuestion = {
  id: string;
  skill: 'reading' | 'language';
  prompt: string;
  passage?: string;
  options: { id: OptionId; text: string }[];
};
type TrialState = {
  version: 1;
  trialToken: string;
  loginRequiredAt: string;
  questions: TrialQuestion[];
  answers: Partial<Record<string, OptionId>>;
};
type TrialStartResponse = Omit<TrialState, 'version' | 'answers'> & { durationSeconds: number; startedAt: string };
type ClaimedResult = {
  answeredCount: number;
  totalQuestions: number;
  correctCount: number;
  percentage: number;
  /** Optional per-question key, returned only for an already-claimed trial. */
  breakdown?: { questionId: string; correctOptionId: OptionId }[];
};

function loadTrial(): TrialState | null {
  try {
    const raw = localStorage.getItem(TRIAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TrialState;
    if (parsed.version !== 1 || !parsed.trialToken || !parsed.loginRequiredAt || !Array.isArray(parsed.questions) || !parsed.answers) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveTrial(state: TrialState): void {
  try { localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(state)); } catch { /* Private browsing/storage quota: the trial still works in memory. */ }
}

function remainingSeconds(loginRequiredAt: string): number {
  return Math.max(0, Math.ceil((new Date(loginRequiredAt).getTime() - Date.now()) / 1000));
}

function formatRemaining(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * A self-contained public trial. It can be placed on the English landing page
 * without giving that page access to the actual English question bank. The
 * server supplies only the small original prompt set and signs the deadline.
 */
export function EnglishFiveMinuteTrial({ onLogin }: { onLogin: () => void }) {
  const [trial, setTrial] = useState<TrialState | null>(() => loadTrial());
  const [remaining, setRemaining] = useState(() => trial ? remainingSeconds(trial.loginRequiredAt) : 0);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loginGateOpen, setLoginGateOpen] = useState(() => Boolean(trial && remainingSeconds(trial.loginRequiredAt) === 0));

  useEffect(() => {
    if (!trial || loginGateOpen) return;
    const tick = () => {
      const next = remainingSeconds(trial.loginRequiredAt);
      setRemaining(next);
      if (next === 0) setLoginGateOpen(true);
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [trial, loginGateOpen]);

  const currentQuestion = useMemo(() => {
    if (!trial) return null;
    if (activeId) return trial.questions.find((question) => question.id === activeId) ?? null;
    return trial.questions.find((question) => !trial.answers[question.id]) ?? trial.questions.at(-1) ?? null;
  }, [trial, activeId]);
  const answeredCount = trial ? Object.keys(trial.answers).length : 0;
  const allAnswered = Boolean(trial && trial.questions.length > 0 && answeredCount === trial.questions.length);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const response = await fetch('/api/public/english-trial/start', { method: 'POST', credentials: 'omit' });
      if (!response.ok) throw new Error(response.status === 429 ? 'Biroz kutib, keyin qayta urinib ko‘ring.' : 'Namuna hozir boshlanmadi. Iltimos, qayta urinib ko‘ring.');
      const data = await response.json() as TrialStartResponse;
      const next: TrialState = { version: 1, trialToken: data.trialToken, loginRequiredAt: data.loginRequiredAt, questions: data.questions, answers: {} };
      saveTrial(next);
      setTrial(next);
      setActiveId(null);
      setRemaining(remainingSeconds(next.loginRequiredAt));
      setLoginGateOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Namuna boshlanmadi.');
    } finally {
      setStarting(false);
    }
  };

  const choose = (questionId: string, optionId: OptionId) => {
    if (!trial || loginGateOpen) return;
    const next = { ...trial, answers: { ...trial.answers, [questionId]: optionId } };
    saveTrial(next);
    setTrial(next);
    // Auto-advance only while the learner is still working through the set;
    // once everything is answered, keep them on the question they just edited.
    const nextUnanswered = next.questions.find((question) => !next.answers[question.id]);
    setActiveId(nextUnanswered ? null : questionId);
  };

  if (!trial) {
    return (
      <section className="rounded-[28px] border border-indigo-100 bg-white p-6 shadow-[0_22px_55px_rgba(43,59,157,0.12)] sm:p-8">
        <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-700"><Clock3 className="h-4 w-4" /> 5 daqiqalik bepul sinov</span>
        <h2 className="mt-5 text-2xl font-black tracking-[-0.04em] text-slate-950">Avval tajribani his qiling.</h2>
        <p className="mt-3 max-w-xl leading-7 text-slate-600">Original Reading va Language savollarini yeching. Hammasiga javob berishingiz bilan yakunlab, natijangizni olishingiz mumkin — besh daqiqa kutish shart emas.</p>
        <div className="mt-5 flex flex-wrap gap-3 text-sm font-semibold text-slate-600"><span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Javoblar qurilmangizda saqlanadi</span><span className="inline-flex items-center gap-2"><LockKeyhole className="h-4 w-4 text-indigo-600" /> Javob kaliti ochiq emas</span></div>
        {error && <p role="alert" className="mt-4 text-sm font-semibold text-rose-700">{error}</p>}
        <button type="button" disabled={starting} onClick={start} className="mt-7 inline-flex min-h-12 items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-70"><>{starting && <LoaderCircle className="h-4 w-4 animate-spin" />}</> {starting ? 'Boshlanmoqda…' : '5 daqiqalik sinovni boshlash'} <ArrowRight className="h-4 w-4" /></button>
      </section>
    );
  }

  return (
    <section className="relative rounded-[28px] border border-indigo-100 bg-white p-5 shadow-[0_22px_55px_rgba(43,59,157,0.12)] sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-700"><Clock3 className="h-4 w-4" /> Bepul English preview</span>
        <span className="font-mono text-sm font-black text-slate-700" aria-live="polite">{formatRemaining(remaining)} qolgan</span>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm font-semibold text-slate-500">
        <span>{currentQuestion?.skill === 'reading' ? 'Reading' : 'Language in use'}</span>
        <div className="flex items-center gap-3">
          <span>{answeredCount} / {trial.questions.length} javob</span>
          <div className="flex gap-1.5">{trial.questions.map((question, position) => {
            const isActive = currentQuestion?.id === question.id;
            const isAnswered = Boolean(trial.answers[question.id]);
            return <button key={question.id} type="button" onClick={() => setActiveId(question.id)} aria-label={`${position + 1}-savol`} aria-current={isActive} className={`h-7 w-7 rounded-lg border text-xs font-extrabold transition ${isActive ? 'border-indigo-600 bg-indigo-600 text-white' : isAnswered ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-500 hover:border-indigo-200'}`}>{position + 1}</button>;
          })}</div>
        </div>
      </div>
      {currentQuestion && <div className="mt-5">
        {currentQuestion.passage && <blockquote className="rounded-2xl border-l-4 border-indigo-300 bg-indigo-50/60 p-4 text-sm leading-6 text-slate-700">{currentQuestion.passage}</blockquote>}
        <h3 className="mt-5 text-lg font-extrabold leading-7 text-slate-950">{currentQuestion.prompt}</h3>
        <div className="mt-4 grid gap-2.5">{currentQuestion.options.map((option) => {
          const chosen = trial.answers[currentQuestion.id] === option.id;
          return <button key={option.id} type="button" onClick={() => choose(currentQuestion.id, option.id)} className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${chosen ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-700 hover:border-indigo-200'}`}><span className={`grid h-5 w-5 place-items-center rounded-full border ${chosen ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>{chosen && <CheckCircle2 className="h-3.5 w-3.5" />}</span>{option.id}. {option.text}</button>;
        })}</div>
      </div>}
      {allAnswered && !loginGateOpen && <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-600">Hammasiga javob berdingiz. Vaqt tugashini kutish shart emas.</p>
        <button type="button" onClick={() => setLoginGateOpen(true)} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700">Yakunlash va natijani olish <ArrowRight className="h-4 w-4" /></button>
      </div>}
      {loginGateOpen && <div role="dialog" aria-modal="true" aria-labelledby="trial-login-heading" className="absolute inset-0 z-10 grid place-items-center rounded-[28px] bg-slate-950/70 p-5 backdrop-blur-sm"><div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-700"><LockKeyhole className="h-6 w-6" /></span><h3 id="trial-login-heading" className="mt-4 text-xl font-black tracking-[-0.035em] text-slate-950">{answeredCount} / {trial.questions.length} javob saqlandi.</h3><p className="mt-2 leading-6 text-slate-600">Telegram orqali kiring — batafsil natijangiz tayyor bo‘lishi bilan avtomatik ochiladi va English mashqlarini shu yerdan davom ettirasiz.</p><button type="button" onClick={onLogin} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-indigo-700">Kirish va natijani ko‘rish <ArrowRight className="h-4 w-4" /></button>{remaining > 0 && <button type="button" onClick={() => setLoginGateOpen(false)} className="mt-3 text-sm font-bold text-slate-500 underline-offset-4 hover:underline">Javoblarni qayta ko‘rib chiqaman</button>}<p className="mt-3 text-xs leading-5 text-slate-400">Kirish oynasi ochilganda ham ushbu qurilmadagi javoblaringiz yo‘qolmaydi.</p></div></div>}
    </section>
  );
}

const SKILL_LABEL: Record<TrialQuestion['skill'], string> = { reading: 'Reading', language: 'Language in use' };

/** Mount only after the regular application has an authenticated user. */
export function EnglishFiveMinuteTrialRecovery() {
  const [result, setResult] = useState<ClaimedResult | null>(null);
  const [snapshot, setSnapshot] = useState<TrialState | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const timerRef = useRef(0);

  useEffect(() => {
    const trial = loadTrial();
    if (!trial) return;
    let cancelled = false;

    const claim = () => {
      void api.post<ClaimedResult>('/api/public/english-trial/claim', { trialToken: trial.trialToken, answers: trial.answers })
        .then((next) => {
          if (cancelled) return;
          try { localStorage.removeItem(TRIAL_STORAGE_KEY); } catch { /* no-op */ }
          setSnapshot(trial);
          setResult(next);
        })
        .catch((cause: unknown) => {
          if (cancelled || !(cause instanceof ApiError)) return;
          if (cause.code === 'trial_expired') {
            setMessage('Sinov muddati tugagan. Yangi English mashqidan boshlashingiz mumkin.');
            return;
          }
          // The server unlocks the score only once the signed five-minute
          // window has elapsed. A student who logs in at minute 2 used to see
          // nothing until a full page reload — wait it out in place instead.
          if (cause.code === 'trial_still_active') {
            const unlockAt = typeof cause.body?.loginRequiredAt === 'string' ? new Date(cause.body.loginRequiredAt).getTime() : 0;
            const wait = unlockAt ? unlockAt - Date.now() + 1000 : 15_000;
            timerRef.current = window.setTimeout(claim, Math.min(Math.max(wait, 1_000), 6 * 60_000));
          }
          // Any other (transient/offline) failure keeps the trial state so the
          // next login retries it.
        });
    };

    const delay = new Date(trial.loginRequiredAt).getTime() - Date.now() + 1000;
    if (delay <= 0) claim();
    else timerRef.current = window.setTimeout(claim, Math.min(delay, 6 * 60_000));

    return () => { cancelled = true; window.clearTimeout(timerRef.current); };
  }, []);

  if (dismissed || (!result && !message)) return null;

  if (!result) {
    return <div role="status" className="fixed bottom-5 right-5 z-[60] max-w-sm rounded-2xl border border-indigo-100 bg-white p-4 shadow-2xl dark:border-gray-800 dark:bg-gray-900"><button type="button" aria-label="Yopish" onClick={() => setDismissed(true)} className="float-right text-slate-400 hover:text-slate-700 dark:hover:text-white">×</button><p className="pr-5 text-sm font-semibold text-slate-700 dark:text-gray-200">{message}</p></div>;
  }

  const keyById = new Map((result.breakdown ?? []).map((item) => [item.questionId, item.correctOptionId]));
  const questions = snapshot?.questions ?? [];

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="trial-result-heading" className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-gray-200 bg-white p-6 shadow-2xl dark:border-gray-800 dark:bg-gray-900 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[.16em] text-brand-500 dark:text-brand-400">English preview natijasi</p>
            <h2 id="trial-result-heading" className="mt-2 text-3xl font-black tracking-[-0.04em] text-gray-900 dark:text-white">{result.correctCount} / {result.totalQuestions} to‘g‘ri</h2>
            <p className="mt-1 text-sm font-semibold text-gray-500 dark:text-gray-400">{result.percentage}% · {result.answeredCount} ta savolga javob berdingiz</p>
          </div>
          <button type="button" aria-label="Yopish" onClick={() => setDismissed(true)} className="rounded-lg px-2 text-2xl leading-none text-gray-400 hover:text-gray-700 dark:hover:text-white">×</button>
        </div>

        <div className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
          <div className="h-full rounded-full bg-brand-500 transition-[width] duration-700" style={{ width: `${result.percentage}%` }} />
        </div>

        {questions.length > 0 && <ol className="mt-6 space-y-3">
          {questions.map((question, position) => {
            const chosen = snapshot?.answers[question.id];
            const correctOptionId = keyById.get(question.id);
            const chosenText = question.options.find((option) => option.id === chosen)?.text;
            const isCorrect = correctOptionId ? chosen === correctOptionId : null;
            return (
              <li key={question.id} className="rounded-2xl border border-gray-200 p-4 dark:border-gray-800">
                <div className="flex items-start gap-3">
                  {isCorrect === null
                    ? <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-gray-300 text-[10px] font-extrabold text-gray-500 dark:border-gray-700 dark:text-gray-400">{position + 1}</span>
                    : isCorrect
                      ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                      : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />}
                  <div className="min-w-0">
                    <p className="text-[11px] font-extrabold uppercase tracking-wide text-gray-400">{SKILL_LABEL[question.skill]}</p>
                    <p className="mt-1 text-sm font-semibold leading-6 text-gray-900 dark:text-white">{question.prompt}</p>
                    <p className="mt-1.5 text-sm text-gray-600 dark:text-gray-300">{chosen ? <>Javobingiz: <span className="font-bold">{chosen}. {chosenText}</span></> : 'Javob bermadingiz'}</p>
                    {correctOptionId && isCorrect === false && <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">To‘g‘ri javob: {correctOptionId}. {question.options.find((option) => option.id === correctOptionId)?.text}</p>}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>}

        <button type="button" onClick={() => setDismissed(true)} className="mt-7 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-brand-600">English mashqlarini boshlash <ArrowRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
