import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Edit3,
  FileUp,
  Filter,
  ListChecks,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/useApp';
import type { Question, SubjectId } from '../../types';
import { DocumentUploadModal } from '../DocumentUploadModal';
import { QuestionAuthoringModal } from '../QuestionAuthoringModal';

const difficultyLabels: Record<Question['difficulty'], string> = {
  easy: 'Oson',
  medium: "O'rtacha",
  hard: 'Qiyin',
};

const difficultyClasses: Record<Question['difficulty'], string> = {
  easy: 'bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400',
  medium: 'bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400',
  hard: 'bg-error-50 text-error-700 dark:bg-error-500/10 dark:text-error-400',
};

export const TeacherQuestionBank: React.FC = () => {
  const { allQuestions, createCustomMockExam, deleteQuestion, subjects, getSubjectInfo, telegramUser } = useApp();
  const [isAuthoringOpen, setIsAuthoringOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [isDocumentUploadOpen, setIsDocumentUploadOpen] = useState(false);
  const [filterSubject, setFilterSubject] = useState<SubjectId | 'all'>('all');
  const [filterTopic, setFilterTopic] = useState('all');
  const [query, setQuery] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isTestBuilderOpen, setIsTestBuilderOpen] = useState(false);
  const [testStep, setTestStep] = useState<'settings' | 'questions'>('settings');
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());
  const [testTitle, setTestTitle] = useState('');
  const [testDuration, setTestDuration] = useState(30);
  const [isCreatingTest, setIsCreatingTest] = useState(false);

  const teacherQuestions = useMemo(
    () => allQuestions.filter((question) => question.isB2BCustom && question.createdById === telegramUser?.id),
    [allQuestions, telegramUser?.id]
  );

  const filteredQuestions = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('uz');
    return teacherQuestions.filter((question) => {
      if (filterSubject !== 'all' && question.subjectId !== filterSubject) return false;
      if (filterTopic !== 'all' && question.topicId !== filterTopic) return false;
      if (!normalizedQuery) return true;
      return `${question.questionText} ${question.explanation ?? ''}`.toLocaleLowerCase('uz').includes(normalizedQuery);
    });
  }, [filterSubject, filterTopic, query, teacherQuestions]);

  const selectedSubject = filterSubject === 'all' ? null : getSubjectInfo(filterSubject);
  const openNewQuestion = () => {
    setEditingQuestion(null);
    setActionError(null);
    setIsAuthoringOpen(true);
  };

  const handleDelete = async (questionId: string) => {
    if (pendingDeleteId !== questionId) {
      setPendingDeleteId(questionId);
      setActionError(null);
      return;
    }
    setIsDeleting(true);
    setActionError(null);
    try {
      await deleteQuestion(questionId);
      setPendingDeleteId(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Savolni o'chirishda xato yuz berdi.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCreateTest = async () => {
    const selected = teacherQuestions.filter((question) => selectedQuestionIds.has(question.id));
    if (!testTitle.trim() || selected.length < 2) {
      setActionError("Test nomini kiriting va kamida 2 ta variantli savol tanlang.");
      return;
    }
    const subjectIds = [...new Set(selected.map((question) => question.subjectId))];
    if (subjectIds.length !== 1) {
      setActionError('Bitta test faqat bitta fan savollaridan tuziladi. Fan filtrini tanlang.');
      return;
    }
    setIsCreatingTest(true);
    setActionError(null);
    try {
      await createCustomMockExam({
        title: testTitle.trim(),
        subjectId: subjectIds[0],
        type: 'b2b_custom',
        questionCount: selected.length,
        durationMinutes: Math.max(1, testDuration),
        description: "O'qituvchi tanlagan savollardan tuzilgan test",
        passingScore: 60,
        isPublic: false,
        fixedQuestionIds: selected.map((question) => question.id),
      });
      setSelectedQuestionIds(new Set());
      setTestTitle('');
      setTestStep('settings');
      setIsTestBuilderOpen(false);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Testni yaratib bo'lmadi.");
    } finally {
      setIsCreatingTest(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-16">
      <section className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-gray-900">
        <div className="flex flex-col gap-5 border-b border-gray-200 px-4 py-5 dark:border-gray-800 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Kontent boshqaruvi</p>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">Savollar banki</h2>
            <p className="mt-1 max-w-xl text-sm text-gray-500 dark:text-gray-400">
              Savollarni yarating, tekshiring va uy vazifalarida qayta ishlating.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                setIsTestBuilderOpen(true);
                setTestStep('settings');
                setSelectedQuestionIds(new Set());
                setActionError(null);
                if (filterSubject === 'all') setFilterSubject(subjects[0]?.id ?? 'mathematics');
              }}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
            >
              <ListChecks className="h-4 w-4" aria-hidden="true" /> Test tuzish
            </button>
            <button
              type="button"
              onClick={() => setIsDocumentUploadOpen(true)}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" /> Fayldan yuklash
            </button>
            <button
              type="button"
              onClick={openNewQuestion}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white transition hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Yangi savol
            </button>
          </div>
        </div>

        {isTestBuilderOpen && (
          <div className="border-t border-brand-100 bg-brand-50/60 px-4 py-4 dark:border-brand-900 dark:bg-brand-950/20 sm:px-6">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-brand-800 dark:text-brand-200"><span className={`flex h-6 w-6 items-center justify-center rounded-full ${testStep === 'settings' ? 'bg-brand-600 text-white' : 'bg-brand-100 text-brand-700'}`}>1</span> Test sozlamalari <span className="h-px w-5 bg-brand-200" /> <span className={`flex h-6 w-6 items-center justify-center rounded-full ${testStep === 'questions' ? 'bg-brand-600 text-white' : 'bg-brand-100 text-brand-700'}`}>2</span> Savollar</div>
            {testStep === 'settings' ? (
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_150px_auto] md:items-end">
                <div><label className="mb-1 block text-xs font-bold text-gray-700 dark:text-gray-300">Test nomi</label><input value={testTitle} onChange={(event) => setTestTitle(event.target.value)} className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm outline-none focus:border-brand-500" placeholder="Masalan: Algebra — 1 nazorat" autoFocus /></div>
                <div><label className="mb-1 block text-xs font-bold text-gray-700 dark:text-gray-300">Fan</label><select value={filterSubject} onChange={(event) => { setFilterSubject(event.target.value as SubjectId); setFilterTopic('all'); }} className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm outline-none focus:border-brand-500">{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.uzName}</option>)}</select></div>
                <div><label className="mb-1 block text-xs font-bold text-gray-700 dark:text-gray-300">Vaqt (daqiqa)</label><input type="number" min={1} max={300} value={testDuration} onChange={(event) => setTestDuration(Number(event.target.value))} className="min-h-10 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm outline-none focus:border-brand-500" /></div>
                <button type="button" onClick={() => { if (!testTitle.trim()) { setActionError('Avval test nomini kiriting.'); return; } setActionError(null); setTestStep('questions'); }} className="min-h-10 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white">Savollarni tanlash</button>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-gray-700 dark:text-gray-300"><span className="font-bold">{testTitle}</span> · {selectedSubject?.uzName ?? 'Fan'} · {testDuration} daqiqa. Bu test avtomatik baholanadi, shuning uchun faqat variantli savollar tanlanadi. Ochiq savollar mashq topshirig'ida alohida tekshiriladi.</p><div className="flex gap-2"><button type="button" onClick={() => setTestStep('settings')} className="min-h-10 rounded-xl border border-gray-300 bg-white px-3 text-xs font-bold text-gray-700">Sozlamalarni tahrirlash</button><button type="button" onClick={handleCreateTest} disabled={isCreatingTest || selectedQuestionIds.size < 1} className="min-h-10 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white disabled:opacity-40">{isCreatingTest ? 'Saqlanmoqda…' : `Testni saqlash (${selectedQuestionIds.size})`}</button></div></div>
            )}
          </div>
        )}

        <div className="grid gap-3 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_180px_180px]">
          <label className="relative block">
            <span className="sr-only">Savollarni qidirish</span>
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Savol matni bo'yicha qidirish..."
              className="min-h-10 w-full rounded-xl border border-gray-300 bg-white pl-9 pr-9 text-sm text-gray-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-950 dark:text-white"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Qidiruvni tozalash" className="absolute right-2 top-2 rounded-lg p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
          <label className="relative">
            <span className="sr-only">Fan bo'yicha filtr</span>
            <Filter className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" aria-hidden="true" />
            <select
              value={filterSubject}
              onChange={(event) => {
                setFilterSubject(event.target.value as SubjectId | 'all');
                setFilterTopic('all');
              }}
              className="min-h-10 w-full appearance-none rounded-xl border border-gray-300 bg-white pl-9 pr-3 text-sm text-gray-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
            >
              <option value="all">Barcha fanlar</option>
              {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.uzName}</option>)}
            </select>
          </label>
          <select
            aria-label="Mavzu bo'yicha filtr"
            value={filterTopic}
            onChange={(event) => setFilterTopic(event.target.value)}
            disabled={!selectedSubject}
            className="min-h-10 rounded-xl border border-gray-300 bg-white px-3 text-sm text-gray-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100 dark:disabled:bg-gray-900"
          >
            <option value="all">Barcha mavzular</option>
            {selectedSubject?.topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
          </select>
        </div>
      </section>

      {actionError && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-error-200 bg-error-50 p-4 text-sm font-medium text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {actionError}
        </div>
      )}

      <div className="flex items-center justify-between px-1 text-xs text-gray-500 dark:text-gray-400">
        <span>{filteredQuestions.length} ta savol ko'rsatilmoqda</span>
        {(filterSubject !== 'all' || filterTopic !== 'all' || query) && (
          <button type="button" onClick={() => { setFilterSubject('all'); setFilterTopic('all'); setQuery(''); }} className="font-semibold text-brand-600 hover:text-brand-700">
            Filtrlarni tozalash
          </button>
        )}
      </div>

      {filteredQuestions.length === 0 ? (
        <div className="flex min-h-72 flex-col items-center justify-center rounded-3xl border border-dashed border-gray-300 bg-white px-6 py-12 text-center dark:border-gray-700 dark:bg-gray-900">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            <BookOpenCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-gray-900 dark:text-white">{teacherQuestions.length ? 'Mos savol topilmadi' : 'Savollar banki hali bo‘sh'}</h3>
          <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">
            {teacherQuestions.length ? "Filtrlarni o'zgartiring yoki qidiruvni tozalang." : "Birinchi savolni qo'lda yarating yoki tayyor hujjatdan yuklang."}
          </p>
          {!teacherQuestions.length && <button type="button" onClick={openNewQuestion} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white hover:bg-brand-700"><Plus className="h-4 w-4" /> Savol yaratish</button>}
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filteredQuestions.map((question, index) => {
            const subject = getSubjectInfo(question.subjectId);
            const topic = subject.topics.find((item) => item.id === question.topicId);
            const isPendingDelete = pendingDeleteId === question.id;
            return (
              <article key={question.id} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs transition hover:border-gray-300 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-700 sm:p-5">
                <div className="flex items-start gap-3">
                  {isTestBuilderOpen && testStep === 'questions' && !question.isOpenQuestion && (
                    <input
                      type="checkbox"
                      aria-label={`Testga qo'shish: ${question.questionText}`}
                      checked={selectedQuestionIds.has(question.id)}
                      onChange={(event) => setSelectedQuestionIds((current) => {
                        const next = new Set(current);
                        if (event.target.checked) next.add(question.id); else next.delete(question.id);
                        return next;
                      })}
                      className="mt-2 h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                  )}
                  <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-gray-100 text-xs font-bold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-brand-50 px-2 py-1 text-[10px] font-bold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">{subject.uzName}</span>
                      {topic && <span className="rounded-md bg-gray-100 px-2 py-1 text-[10px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{topic.name}</span>}
                      <span className={`rounded-md px-2 py-1 text-[10px] font-bold ${difficultyClasses[question.difficulty]}`}>{difficultyLabels[question.difficulty]}</span>
                      <span className={`rounded-md px-2 py-1 text-[10px] font-bold ${question.visibility === 'center' ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>{question.visibility === 'center' ? 'Markazga ochiq' : 'Shaxsiy'}</span>
                    </div>
                    <h3 className="line-clamp-3 text-sm font-semibold leading-6 text-gray-900 dark:text-white">{question.questionText}</h3>
                    <div className="mt-3 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                      <CheckCircle2 className="h-3.5 w-3.5 text-success-500" />
                      {question.isOpenQuestion ? 'Ochiq javob' : `${question.options.length} ta variant`}
                    </div>
                  </div>
                </div>

                {isPendingDelete ? (
                  <div className="mt-4 flex flex-col gap-3 rounded-xl border border-error-200 bg-error-50 p-3 dark:border-error-500/30 dark:bg-error-500/10 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs font-semibold text-error-700 dark:text-error-400">Bu savolni butunlay o'chirasizmi?</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setPendingDeleteId(null)} disabled={isDeleting} className="min-h-9 rounded-lg px-3 text-xs font-semibold text-gray-700 hover:bg-white disabled:opacity-50 dark:text-gray-200 dark:hover:bg-gray-800">Bekor qilish</button>
                      <button type="button" onClick={() => handleDelete(question.id)} disabled={isDeleting} className="min-h-9 rounded-lg bg-error-600 px-3 text-xs font-bold text-white hover:bg-error-700 disabled:opacity-50">{isDeleting ? "O'chirilmoqda..." : "O'chirish"}</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex justify-end gap-2 border-t border-gray-100 pt-3 dark:border-gray-800">
                    <button type="button" onClick={() => { setEditingQuestion(question); setIsAuthoringOpen(true); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-brand-700 transition hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"><Edit3 className="h-3.5 w-3.5" /> Tahrirlash</button>
                    <button type="button" onClick={() => handleDelete(question.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-error-600 transition hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/10"><Trash2 className="h-3.5 w-3.5" /> O'chirish</button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <QuestionAuthoringModal
        isOpen={isAuthoringOpen}
        onClose={() => { setIsAuthoringOpen(false); setEditingQuestion(null); }}
        initialQuestion={editingQuestion}
        scopeLabel="O'qituvchi savollar banki"
      />

      <DocumentUploadModal
        isOpen={isDocumentUploadOpen}
        onClose={() => setIsDocumentUploadOpen(false)}
        onSuccess={() => window.location.reload()}
      />
    </div>
  );
};
