import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/useApp';
import { SubjectId } from '../../types';
import {
  Plus,
  NotebookPen,
  Trash2,
  Upload,
  FileText,
  Sparkles,
  AlertCircle,
  Loader2,
  Users,
  Clock,
  CheckCircle2,
  Edit3,
  X
} from 'lucide-react';

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const TeacherHomework: React.FC = () => {
  const { homework, createHomework, updateHomework, deleteHomework, b2bGroups, allQuestions, allMockExams, subjects, getSubjectInfo } = useApp();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<'topic_practice' | 'mock_exam'>('topic_practice');
  const [subjectId, setSubjectId] = useState<SubjectId>('mathematics');
  const [source, setSource] = useState<'existing' | 'upload'>('existing');
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());
  const [selectedMockId, setSelectedMockId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set());
  const [visibleFrom, setVisibleFrom] = useState(() => toLocalInputValue(new Date()));
  const [visibleUntil, setVisibleUntil] = useState(() => toLocalInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)));
  const [hasClosingTime, setHasClosingTime] = useState(true);
  const [groupDurationMinutes, setGroupDurationMinutes] = useState<Record<string, number | null>>({});
  const [questionSearch, setQuestionSearch] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isDeletingHomework, setIsDeletingHomework] = useState(false);
  const [isUploadProcessing, setIsUploadProcessing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const subjectQuestions = useMemo(
    () =>
      allQuestions.filter(
        (q) =>
          q.subjectId === subjectId &&
          (questionSearch.trim() === '' || q.questionText.toLowerCase().includes(questionSearch.toLowerCase()))
      ),
    [allQuestions, subjectId, questionSearch]
  );
  const subjectMocks = useMemo(() => allMockExams.filter((m) => m.subjectId === subjectId || m.subjectId === 'all'), [allMockExams, subjectId]);

  const toggleQuestion = (id: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleGroup = (id: string) => {
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setKind('topic_practice');
    setSubjectId('mathematics');
    setSource('existing');
    setSelectedQuestionIds(new Set());
    setSelectedMockId('');
    setFile(null);
    setSelectedGroupIds(new Set());
    setVisibleFrom(toLocalInputValue(new Date()));
    setVisibleUntil(toLocalInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)));
    setHasClosingTime(true);
    setGroupDurationMinutes({});
    setQuestionSearch('');
    setFormError(null);
    setEditingId(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Sarlavha kiritilishi shart.');
      return;
    }
    if (selectedGroupIds.size === 0) {
      setFormError('Kamida bitta guruhni tanlang.');
      return;
    }
    const startsAt = new Date(visibleFrom).getTime();
    const endsAt = hasClosingTime ? new Date(visibleUntil).getTime() : null;
    if (!Number.isFinite(startsAt) || (endsAt !== null && (!Number.isFinite(endsAt) || endsAt <= startsAt))) {
      setFormError("Tugash vaqti boshlanish vaqtidan keyin bo'lishi kerak.");
      return;
    }
    if (!editingId && source === 'upload' && !file) {
      setFormError('Savollarni olish uchun PDF yoki Word fayl tanlang.');
      return;
    }
    if (!editingId && source === 'existing' && kind === 'topic_practice' && selectedQuestionIds.size === 0) {
      setFormError('Kamida bitta savolni tanlang yoki fayl yuklashga o\'ting.');
      return;
    }
    if (!editingId && source === 'existing' && kind === 'mock_exam' && !selectedMockId) {
      setFormError('Mavjud mock testni tanlang yoki fayl yuklashga o\'ting.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingId) {
        // Update mode - only allow updating title, description, and visibility
        await updateHomework(editingId, {
          title: title.trim(),
          description: description.trim(),
          visibleFrom: new Date(visibleFrom).toISOString(),
          visibleUntil: hasClosingTime ? new Date(visibleUntil).toISOString() : null,
          groupIds: Array.from(selectedGroupIds),
          groupDurationMinutes,
        });
      } else {
        // Create mode
        const formData = new FormData();
        formData.append('title', title.trim());
        formData.append('description', description.trim());
        formData.append('kind', kind);
        formData.append('subjectId', subjectId);
        formData.append('groupIds', JSON.stringify(Array.from(selectedGroupIds)));
        formData.append('visibleFrom', new Date(visibleFrom).toISOString());
        if (hasClosingTime) formData.append('visibleUntil', new Date(visibleUntil).toISOString());
        formData.append('groupDurationMinutes', JSON.stringify(groupDurationMinutes));
        if (source === 'upload' && file) {
          setIsUploadProcessing(true);
          formData.append('file', file);
        } else if (kind === 'topic_practice') {
          formData.append('questionIds', JSON.stringify(Array.from(selectedQuestionIds)));
        } else {
          formData.append('mockExamId', selectedMockId);
        }
        await createHomework(formData);
      }
      resetForm();
      setIsCreateOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : editingId ? 'Uy vazifasini yangilashda xato' : 'Uy vazifasini yaratib bo\'lmadi.');
    } finally {
      setIsSubmitting(false);
      setIsUploadProcessing(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      return;
    }
    setIsDeletingHomework(true);
    setActionError(null);
    try {
      await deleteHomework(id);
      setPendingDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Uy vazifasini o'chirishda xato yuz berdi.");
    } finally {
      setIsDeletingHomework(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-3xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Topshiriqlar</p>
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">Uy vazifasi</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Mashq yoki mock testni bir nechta guruh uchun aniq muddat bilan rejalashtiring.</p>
        </div>
        <button
          onClick={() => { resetForm(); setIsCreateOpen(true); }}
          disabled={b2bGroups.length === 0}
          title={b2bGroups.length === 0 ? "Avval guruh yarating" : undefined}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Uy vazifasi berish
        </button>
      </div>

      {actionError && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-error-200 bg-error-50 p-4 text-sm font-medium text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          <AlertCircle className="h-4 w-4 shrink-0" /> {actionError}
        </div>
      )}

      <div className="space-y-3">
        {homework.map((hw) => {
          const now = Date.now();
          const isActive = now >= new Date(hw.visibleFrom).getTime() && (!hw.visibleUntil || now <= new Date(hw.visibleUntil).getTime());
          const isUpcoming = now < new Date(hw.visibleFrom).getTime();
          return (
            <div key={hw.id} className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full text-white" style={{ backgroundColor: getSubjectInfo(hw.subjectId).color }}>
                    {getSubjectInfo(hw.subjectId).name}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-800">
                    {hw.kind === 'mock_exam' ? 'To\'liq mock' : 'Mavzu bo\'yicha mashq'}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isActive ? 'bg-emerald-100 text-emerald-800' : isUpcoming ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {isActive ? 'Faol' : isUpcoming ? 'Rejalashtirilgan' : 'Yopilgan'}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => {
                      setEditingId(hw.id);
                      setSubjectId(hw.subjectId);
                      setKind(hw.kind);
                      setTitle(hw.title);
                      setDescription(hw.description);
                      setVisibleFrom(toLocalInputValue(new Date(hw.visibleFrom)));
                      setHasClosingTime(Boolean(hw.visibleUntil));
                      if (hw.visibleUntil) setVisibleUntil(toLocalInputValue(new Date(hw.visibleUntil)));
                      setSelectedGroupIds(new Set(hw.groups.map((g) => g.groupId)));
                      setGroupDurationMinutes(Object.fromEntries(hw.groups.map((g) => [g.groupId, g.durationMinutesOverride ?? null])));
                      setIsCreateOpen(true);
                    }}
                    className="p-1.5 rounded-lg text-brand-700 dark:text-brand-400 hover:bg-gray-200/30 disabled:opacity-50"
                    title="Tahrirlash"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(hw.id)}
                    disabled={isDeletingHomework}
                    className={`p-1.5 rounded-lg transition-colors ${
                      pendingDeleteId === hw.id ? 'bg-rose-500 text-white' : 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15'
                    } disabled:opacity-50`}
                    title={pendingDeleteId === hw.id ? 'Tasdiqlash uchun qayta bosing' : 'O\'chirish'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {pendingDeleteId === hw.id && (
                <div className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs font-semibold text-rose-900">Uy vazifasini o'chirishni tasdiqlaysizmi? Barcha o'quvchi topshirishlari o'chiriladi.</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDelete(hw.id)}
                      disabled={isDeletingHomework}
                      className="px-3 py-1 bg-rose-600 text-white text-xs font-bold rounded hover:bg-rose-700 transition-colors disabled:opacity-50"
                    >
                      {isDeletingHomework ? 'O\'chirilmoqda...' : 'O\'chirish'}
                    </button>
                    <button
                      onClick={() => setPendingDeleteId(null)}
                      disabled={isDeletingHomework}
                      className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-white/90 text-xs font-bold rounded hover:bg-gray-200 transition-colors disabled:opacity-50"
                    >
                      Bekor qilish
                    </button>
                  </div>
                </div>
              )}
              <h4 className="font-bold text-sm text-gray-800 dark:text-white/90">{hw.title}</h4>
              {hw.description && <p className="text-xs text-gray-500 dark:text-gray-400">{hw.description}</p>}
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500 dark:text-gray-400 pt-1">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {new Date(hw.visibleFrom).toLocaleDateString()} → {hw.visibleUntil ? new Date(hw.visibleUntil).toLocaleDateString() : 'muddat belgilanmagan'}
                </span>
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  {hw.groups.map((g) => g.groupName).join(', ')}
                </span>
                {hw.kind === 'mock_exam' && hw.groups.some((g) => g.durationMinutesOverride) && (
                  <span className="flex items-center gap-1 text-brand-700 dark:text-brand-300">
                    <Clock className="w-3.5 h-3.5" /> Guruh vaqti sozlangan
                  </span>
                )}
                {typeof hw.assignedCount === 'number' && (
                  <span className="flex items-center gap-1 font-bold text-gray-800 dark:text-white/90">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                    {hw.completedCount}/{hw.assignedCount} bajarilgan
                  </span>
                )}
                {hw.sourceFileUrl && (
                  <a href={hw.sourceFileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-brand-700 dark:text-brand-400 font-bold underline">
                    <FileText className="w-3.5 h-3.5" /> Asl fayl
                  </a>
                )}
              </div>
            </div>
          );
        })}
        {homework.length === 0 && (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-3xl border border-dashed border-gray-300 bg-white px-6 py-10 text-center dark:border-gray-700 dark:bg-gray-900">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10"><NotebookPen className="h-6 w-6" /></span>
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Hali uy vazifasi berilmagan</h3>
            <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">{b2bGroups.length ? "Savollar bankidan mashq tanlang yoki tayyor fayl yuklang." : "Uy vazifasi berish uchun avval guruh yarating."}</p>
          </div>
        )}
      </div>

      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 sm:p-6 md:p-8 rounded-2xl sm:rounded-3xl w-full max-w-sm sm:max-w-md md:max-w-2xl my-4 sm:my-8 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90 flex items-center gap-2">
                <NotebookPen className="w-5 h-5 text-brand-700 dark:text-brand-400" /> {editingId ? 'Uy vazifasini tahrirlash' : 'Uy vazifasi berish'}
              </h3>
              <button disabled={isSubmitting} onClick={() => { resetForm(); setIsCreateOpen(false); }} className="text-gray-500 dark:text-gray-400 hover:text-gray-800 disabled:opacity-50">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Sarlavha</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="masalan, 3-hafta Algebra mashqi"
                    className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                  />
                </div>
                <div>
                  <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Fan</label>
                  <select
                    value={subjectId}
                    disabled={Boolean(editingId)}
                    onChange={(e) => {
                      setSubjectId(e.target.value as SubjectId);
                      setSelectedQuestionIds(new Set());
                      setSelectedMockId('');
                    }}
                    className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90 disabled:cursor-not-allowed disabled:opacity-70"
                    title={editingId ? "Mavjud uy vazifasining fanini o'zgartirib bo'lmaydi" : undefined}
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Tavsif (ixtiyoriy)</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                />
              </div>

              {!editingId && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-gray-500 dark:text-gray-400 font-bold mb-2">Uy vazifasi turi</label>
                    <div className="flex gap-2">
                      {(['topic_practice', 'mock_exam'] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setKind(k);
                            setSelectedQuestionIds(new Set());
                            setSelectedMockId('');
                          }}
                          className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-colors ${
                            kind === k ? 'bg-brand-700 dark:bg-brand-700 text-white border-brand-700 dark:border-brand-700' : 'bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-white/90 border-gray-300 dark:border-gray-700'
                          }`}
                        >
                          {k === 'topic_practice' ? 'Mavzu bo\'yicha mashq' : 'To\'liq mock'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-gray-500 dark:text-gray-400 font-bold mb-2">Savollar manbai</label>
                    <div className="flex gap-2">
                      {(['existing', 'upload'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSource(s)}
                          className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-colors flex items-center justify-center gap-1.5 ${
                            source === s ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-white/90 border-gray-300 dark:border-gray-700'
                          }`}
                        >
                          {s === 'existing' ? 'Mavjuddan tanlash' : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" /> Fayl yuklash (AI)
                            </>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {!editingId && source === 'upload' ? (
                <div className="space-y-3">
                  {isUploadProcessing ? (
                    <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50 space-y-3">
                      <div className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 text-amber-600 animate-spin" />
                        <p className="text-sm font-bold text-amber-900">
                          Fayl yuborilmoqda va savollar ajratilmoqda...
                        </p>
                      </div>
                      <div className="w-full bg-amber-200 rounded-full h-2 overflow-hidden" aria-label="Jarayon davom etmoqda">
                        <div className="bg-amber-600 h-2 rounded-full w-1/3 animate-pulse"></div>
                      </div>
                      <p className="text-xs text-amber-800">Yuborish tugaguncha oynani yopmang. Bu so'rovni xavfsiz bekor qilib bo'lmaydi.</p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 text-center space-y-2">
                      <Upload className="w-6 h-6 text-brand-700 dark:text-brand-400 mx-auto" />
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx"
                        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                        className="text-xs mx-auto"
                        disabled={isSubmitting}
                      />
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        Savollar PDF/Word fayldan AI yordamida avtomatik ravishda ajratib olinadi. Katta fayllar yoki yuklama yuqori bo'lganda biroz vaqt olishi mumkin.
                      </p>
                      {file && <p className="text-xs font-bold text-gray-800 dark:text-white/90">{file.name}</p>}
                    </div>
                  )}
                </div>
              ) : !editingId && kind === 'topic_practice' ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-gray-500 dark:text-gray-400 font-bold">Savollarni tanlash ({selectedQuestionIds.size} ta tanlangan)</label>
                    <input
                      value={questionSearch}
                      onChange={(e) => setQuestionSearch(e.target.value)}
                      placeholder="Qidirish…"
                      className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-[11px]"
                    />
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1.5 border border-gray-200 dark:border-gray-800 rounded-xl p-2">
                    {subjectQuestions.map((q) => (
                      <label key={q.id} className="flex items-start gap-2 p-1.5 rounded-lg hover:bg-gray-50 cursor-pointer">
                        <input type="checkbox" checked={selectedQuestionIds.has(q.id)} onChange={() => toggleQuestion(q.id)} className="mt-0.5" />
                        <span className="text-[11px] text-gray-800 dark:text-white/90 line-clamp-2">{q.questionText}</span>
                      </label>
                    ))}
                    {subjectQuestions.length === 0 && <p className="text-[11px] text-gray-400 dark:text-gray-500 italic p-2">Ushbu fan uchun savollar topilmadi.</p>}
                  </div>
                </div>
              ) : !editingId && kind === 'mock_exam' ? (
                <div>
                  <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Mock testni tanlash</label>
                  <select
                    value={selectedMockId}
                    onChange={(e) => setSelectedMockId(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                  >
                    <option value="">Mock testni tanlang…</option>
                    {subjectMocks.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Guruhlarga biriktirish</label>
                <div className="flex flex-wrap gap-2">
                  {b2bGroups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGroup(g.id)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors ${
                        selectedGroupIds.has(g.id) ? 'bg-brand-700 dark:bg-brand-700 text-white border-brand-700 dark:border-brand-700' : 'bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-white/90 border-gray-300 dark:border-gray-700'
                      }`}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
                {kind === 'mock_exam' && selectedGroupIds.size > 0 && (
                  <div className="mt-3 rounded-xl border border-brand-100 bg-brand-50/50 p-3 dark:border-brand-900 dark:bg-brand-950/20">
                    <p className="font-bold text-brand-800 dark:text-brand-200">Guruh bo'yicha test vaqti <span className="font-normal">(ixtiyoriy)</span></p>
                    <p className="mt-0.5 text-[11px] text-gray-600 dark:text-gray-400">Bo'sh qoldirilsa, testning odatiy vaqti ishlatiladi.</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {b2bGroups.filter((group) => selectedGroupIds.has(group.id)).map((group) => (
                        <label key={group.id} className="flex items-center justify-between gap-3 rounded-lg bg-white px-2.5 py-2 text-[11px] font-semibold text-gray-700 shadow-sm dark:bg-gray-900 dark:text-gray-200">
                          <span className="truncate">{group.name}</span>
                          <span className="flex shrink-0 items-center gap-1"><input type="number" min={1} max={300} value={groupDurationMinutes[group.id] ?? ''} onChange={(event) => setGroupDurationMinutes((current) => ({ ...current, [group.id]: event.target.value === '' ? null : Number(event.target.value) }))} className="w-16 rounded-md border border-gray-300 bg-white px-1.5 py-1 text-right outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-950" aria-label={`${group.name} uchun vaqt`} /> daq.</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Ko'rinish boshlanishi</label>
                  <input
                    type="datetime-local"
                    value={visibleFrom}
                    onChange={(e) => setVisibleFrom(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-2 text-gray-500 dark:text-gray-400 font-bold"><input type="checkbox" checked={hasClosingTime} onChange={(event) => setHasClosingTime(event.target.checked)} /> Tugash vaqtini belgilash</label>
                  <input
                    type="datetime-local"
                    value={visibleUntil}
                    onChange={(e) => setVisibleUntil(e.target.value)}
                    disabled={!hasClosingTime}
                    className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                  />
                  <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">Belgilanmasa, topshiriq ochiq qoladi.</p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setIsCreateOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-bold"
                >
                  Bekor qilish
                </button>
                <button type="submit" disabled={isSubmitting} className="px-4 py-2 rounded-xl bg-brand-700 dark:bg-brand-700 text-white font-bold disabled:opacity-60 flex items-center gap-2">
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingId ? 'O\'zgarishlarni saqlash' : 'Uy vazifasi berish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
