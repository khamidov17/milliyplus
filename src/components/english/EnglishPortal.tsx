import { lazy, Suspense, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { BarChart3, BookOpen, ClipboardCheck, LogOut, PenLine, UserRound } from 'lucide-react';
import { useApp } from '../../context/useApp';
import ViewSkeleton from '../common/ViewSkeleton';

const PracticeContainer = lazy(() => import('../Practice/PracticeContainer').then((m) => ({ default: m.PracticeContainer })));
const MockExamsContainer = lazy(() => import('../MockExams/MockExamsContainer').then((m) => ({ default: m.MockExamsContainer })));
const History = lazy(() => import('../History').then((m) => ({ default: m.History })));
const Profile = lazy(() => import('../Profile/Profile').then((m) => ({ default: m.Profile })));

type EnglishTab = 'home' | 'practice' | 'mocks' | 'results' | 'profile';

export default function EnglishPortal() {
  const { telegramUser, setActiveTab, setPracticePreset, logoutTelegram } = useApp();
  const [params, setParams] = useSearchParams();
  const selected = params.get('view');
  const tab: EnglishTab = ['home', 'practice', 'mocks', 'results', 'profile'].includes(selected ?? '') ? selected as EnglishTab : 'home';
  const displayName = telegramUser?.name?.split(' ')[0] || 'Learner';
  const go = (next: EnglishTab) => {
    setParams({ view: next });
    if (next === 'practice') {
      setPracticePreset({ subjectId: 'english', mode: 'practice' });
      setActiveTab('practice');
    }
    if (next === 'mocks') setActiveTab('mock_exams');
  };

  useEffect(() => {
    if (tab === 'practice') setPracticePreset({ subjectId: 'english', mode: 'practice' });
  }, [tab, setPracticePreset]);

  const content = useMemo(() => {
    if (tab === 'practice') return <PracticeContainer fixedSubjectId="english" />;
    if (tab === 'mocks') return <MockExamsContainer fixedSubjectId="english" onChooseSubjects={() => go('profile')} />;
    if (tab === 'results') return <History fixedSubjectId="english" onNavigate={go} />;
    if (tab === 'profile') return <Profile />;
    return <div className="mx-auto max-w-5xl p-5 sm:p-8"><p className="text-sm font-bold uppercase tracking-[.16em] text-[#a55f3d]">Today’s English route</p><h1 className="mt-2 text-3xl font-extrabold tracking-[-.055em] text-[#172235] sm:text-4xl">{displayName}, one focused step is enough.</h1><p className="mt-3 max-w-2xl text-lg leading-8 text-[#68717c]">Choose the skill you want to improve. Your real progress is saved as you work.</p><div className="mt-8 grid gap-4 md:grid-cols-3">{[{ icon: BookOpen, title: 'English practice', text: 'Reading, Listening and Writing in one calm flow.', action: () => go('practice'), color: 'bg-[#fff0e9] text-[#bc5e3e]' }, { icon: ClipboardCheck, title: 'Timed mock', text: 'A server-timed English assessment when you are ready.', action: () => go('mocks'), color: 'bg-[#edf2fb] text-[#315a91]' }, { icon: PenLine, title: 'See results', text: 'Review only your completed English practice.', action: () => go('results'), color: 'bg-[#edf5ee] text-[#40805c]' }].map(({ icon: Icon, title, text, action, color }) => <button key={title} type="button" onClick={action} className="rounded-[28px] border border-[#e7ded3] bg-white p-7 text-left shadow-[0_12px_30px_rgba(62,51,36,.04)] transition hover:-translate-y-0.5 hover:border-[#d5a891]"><span className={`grid h-12 w-12 place-items-center rounded-2xl ${color}`}><Icon className="h-6 w-6" /></span><h2 className="mt-7 text-xl font-extrabold tracking-[-.04em]">{title}</h2><p className="mt-2 min-h-14 leading-7 text-[#68717c]">{text}</p><span className="mt-5 inline-block text-sm font-extrabold text-[#193b6e]">Open →</span></button>)}</div><div className="mt-8 rounded-3xl border border-[#e5d8c9] bg-[#fffaf4] p-6"><p className="font-extrabold text-[#193b6e]">Your work stays yours.</p><p className="mt-1 text-sm leading-6 text-[#69727c]">Your answers and completed practice are saved to your account. Writing tasks are saved separately from objective test scores.</p></div></div>;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `go` is recreated each render but only calls setters with absolute values, so a stale copy is safe; depending on it would rebuild the tab content every render
  }, [tab, displayName]);

  return <main className="min-h-screen bg-[#f7f3ed] font-outfit text-[#172235]"><header className="border-b border-[#e7ded3] bg-[#fffdf9]"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8"><div><strong className="text-lg font-extrabold tracking-[-.04em] text-[#193b6e]">English Route</strong><span className="ml-2 text-xs font-bold uppercase tracking-[.14em] text-[#94745b]">by Milliy Sertifikat</span></div><div className="flex items-center gap-3"><span className="hidden text-sm font-bold text-[#6d737d] sm:block">{telegramUser?.name}</span><button type="button" onClick={logoutTelegram} className="inline-flex items-center gap-2 rounded-xl border border-[#ded4c8] px-3 py-2 text-sm font-bold text-[#58636e] hover:bg-[#fff7ef]"><LogOut className="h-4 w-4" /> Sign out</button></div></div></header><div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto border-b border-[#e7ded3] px-3 sm:px-6">{([{ id: 'home', icon: BookOpen, label: 'Home' }, { id: 'practice', icon: PenLine, label: 'Practice' }, { id: 'mocks', icon: ClipboardCheck, label: 'Mocks' }, { id: 'results', icon: BarChart3, label: 'Results' }, { id: 'profile', icon: UserRound, label: 'Profile' }] as const).map(({ id, icon: Icon, label }) => <button key={id} type="button" onClick={() => go(id)} className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-4 text-sm font-extrabold transition ${tab === id ? 'border-[#c46c42] text-[#a04f30]' : 'border-transparent text-[#707781] hover:text-[#193b6e]'}`}><Icon className="h-4 w-4" />{label}</button>)}</div><Suspense fallback={<ViewSkeleton />}>{content}</Suspense></main>;
}
