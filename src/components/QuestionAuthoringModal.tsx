import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BookOpen,
  Check,
  FileAudio,
  Headphones,
  ImagePlus,
  PenLine,
  Save,
  X,
} from 'lucide-react';
import { useApp } from '../context/useApp';
import type {
  AuthoredQuestionType,
  EnglishQuestionModule,
  Question,
  QuestionAuthoringContext,
  QuestionDifficulty,
  SubjectId,
} from '../types';
import { TopicPicker } from './TopicPicker';
import { api } from '../lib/api';

interface QuestionAuthoringModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuestion?: Question | null;
  scopeLabel?: string;
}

const fieldClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 dark:border-gray-700 dark:bg-gray-900 dark:text-white';
const labelClass = 'mb-1.5 block text-xs font-semibold text-gray-700 dark:text-gray-300';

const MODULES: Array<{ id: EnglishQuestionModule; label: string; detail: string; icon: typeof BookOpen }> = [
  { id: 'reading', label: "O'qish", detail: 'Matn + savollar', icon: BookOpen },
  { id: 'listening', label: 'Tinglash', detail: 'Audio + savollar', icon: Headphones },
  { id: 'writing', label: 'Yozish', detail: 'Prompt + mezonlar', icon: PenLine },
];

function inferModule(topicId?: string | null): EnglishQuestionModule {
  if (topicId === 'eng_listening') return 'listening';
  if (topicId === 'eng_writing') return 'writing';
  return 'reading';
}

export const QuestionAuthoringModal: React.FC<QuestionAuthoringModalProps> = ({
  isOpen,
  onClose,
  initialQuestion,
  scopeLabel = 'Savollar banki',
}) => {
  const { subjects, getSubjectInfo, addCustomQuestion, updateQuestion } = useApp();
  const [subjectId, setSubjectId] = useState<SubjectId>('mathematics');
  const [topicId, setTopicId] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>('medium');
  const [questionText, setQuestionText] = useState('');
  const [explanation, setExplanation] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [formulaHint, setFormulaHint] = useState('');
  const [diagramType, setDiagramType] = useState<Question['svgDiagramType'] | ''>('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [correctOptionId, setCorrectOptionId] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [module, setModule] = useState<EnglishQuestionModule>('reading');
  const [questionType, setQuestionType] = useState<AuthoredQuestionType>('multiple_choice');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [passageText, setPassageText] = useState('');
  const [audioStoragePath, setAudioStoragePath] = useState('');
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [pendingAudioPath, setPendingAudioPath] = useState<string | null>(null);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [pendingImagePath, setPendingImagePath] = useState<string | null>(null);
  const audioObjectUrl = useRef<string | null>(null);
  const [transcript, setTranscript] = useState('');
  const [taskType, setTaskType] = useState('');
  const [minWords, setMinWords] = useState(120);
  const [maxWords, setMaxWords] = useState(150);
  const [rubric, setRubric] = useState('');
  const [acceptedAnswers, setAcceptedAnswers] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'center'>('private');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEnglish = subjectId === 'english';
  const isChoice = questionType === 'multiple_choice';
  const subjectInfo = getSubjectInfo(subjectId);

  const cleanupPendingAudio = async () => {
    if (!pendingAudioPath) return;
    const path = pendingAudioPath;
    setPendingAudioPath(null);
    try {
      await api.post('/api/questions/english-audio-delete', { storagePath: path });
    } catch {
      // The bucket is private and save validates that an object exists, so a
      // failed best-effort cleanup cannot expose teaching material.
    }
  };

  const cleanupPendingImage = async () => {
    if (!pendingImagePath) return;
    const path = pendingImagePath;
    setPendingImagePath(null);
    try {
      await api.post('/api/questions/image-delete', { storagePath: path });
    } catch {
      // Orphaned diagram in a bucket we control; nothing is exposed by it.
    }
  };

  /**
   * questions.image_url is stored but no student view reads it — every
   * surface (practice, mock, both review screens) renders the question
   * through MathText, whose only image sink is the inline `![](url)` form in
   * the question text. So attaching means writing the markdown too, or the
   * diagram is invisible to the people it is for.
   */
  const attachImage = (url: string) => {
    setImageUrl(url);
    setQuestionText((current) => (current.includes(url) ? current : `${current.trimEnd()}\n\n![](${url})`.trimStart()));
  };

  const uploadImage = async (file: File | null) => {
    if (!file) return;
    setError(null);
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('PNG, JPEG yoki WebP rasm faylini tanlang.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Rasm 5 MB dan katta bo'lmasligi kerak.");
      return;
    }
    setIsUploadingImage(true);
    try {
      await cleanupPendingImage();
      const intent = await api.post<{ storagePath: string; uploadUrl: string; publicUrl: string }>('/api/questions/image-upload-intent', {
        mimeType: file.type,
        sizeBytes: file.size,
      });
      const uploaded = await fetch(intent.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type, 'x-upsert': 'false' },
        body: file,
      });
      if (!uploaded.ok) throw new Error('Rasm Supabase Storage ga yuklanmadi.');
      attachImage(intent.publicUrl);
      setPendingImagePath(intent.storagePath);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Rasmni yuklab bo'lmadi.");
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Recreated every render on purpose: the Escape listener below re-binds each
  // render so it always sees the latest saving/uploading flags.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- see above; memoising would change when the listener re-binds
  const handleClose = () => {
    if (isSaving || isUploadingAudio || isUploadingImage) return;
    void cleanupPendingAudio();
    void cleanupPendingImage();
    onClose();
  };

  const uploadAudio = async (file: File | null) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('audio/')) {
      setError('MP3, M4A, WAV, OGG yoki WebM audio faylini tanlang.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("Audio fayl 25 MB dan katta bo'lmasligi kerak.");
      return;
    }
    setIsUploadingAudio(true);
    try {
      await cleanupPendingAudio();
      const intent = await api.post<{ storagePath: string; uploadUrl: string }>('/api/questions/english-audio-upload-intent', {
        mimeType: file.type,
        sizeBytes: file.size,
      });
      const uploaded = await fetch(intent.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.type, 'x-upsert': 'false' },
        body: file,
      });
      if (!uploaded.ok) throw new Error('Audio Supabase Storage ga yuklanmadi.');
      if (audioObjectUrl.current) URL.revokeObjectURL(audioObjectUrl.current);
      audioObjectUrl.current = URL.createObjectURL(file);
      setAudioPreviewUrl(audioObjectUrl.current);
      setAudioStoragePath(intent.storagePath);
      setPendingAudioPath(intent.storagePath);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Audio faylni yuklab bo'lmadi.");
    } finally {
      setIsUploadingAudio(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const context = initialQuestion?.authoringContext;
    const nextSubject = initialQuestion?.subjectId ?? 'mathematics';
    const nextTopic = initialQuestion?.topicId ?? null;
    const nextModule = context?.module ?? inferModule(nextTopic);
    setSubjectId(nextSubject);
    setTopicId(nextTopic);
    setDifficulty(initialQuestion?.difficulty ?? 'medium');
    setQuestionText(initialQuestion?.questionText ?? '');
    setExplanation(initialQuestion?.explanation ?? '');
    setImageUrl(initialQuestion?.imageUrl ?? '');
    setFormulaHint(initialQuestion?.formulaHint ?? '');
    setDiagramType(initialQuestion?.svgDiagramType ?? '');
    setOptions(['A', 'B', 'C', 'D'].map((id) => initialQuestion?.options.find((option) => option.id === id)?.text ?? ''));
    setCorrectOptionId(initialQuestion?.correctOptionId ?? 'A');
    setModule(nextModule);
    setQuestionType(context?.questionType ?? (nextModule === 'writing' ? 'essay' : 'multiple_choice'));
    setTitle(context?.title ?? '');
    setInstructions(context?.instructions ?? '');
    setPassageText(context?.passageText ?? '');
    setAudioStoragePath(context?.audioStoragePath ?? '');
    setAudioPreviewUrl(null);
    setPendingAudioPath(null);
    setPendingImagePath(null);
    setTranscript(context?.transcript ?? '');
    setTaskType(context?.taskType ?? '');
    setMinWords(context?.minWords ?? 120);
    setMaxWords(context?.maxWords ?? 150);
    setRubric(context?.rubric ?? '');
    setAcceptedAnswers((context?.acceptedAnswers ?? []).join('\n'));
    setVisibility(initialQuestion?.visibility ?? 'private');
    setError(null);
  }, [initialQuestion, isOpen]);

  useEffect(() => {
    if (!isOpen || !initialQuestion?.id || !initialQuestion.authoringContext?.audioStoragePath) return;
    let active = true;
    void api.get<{ url: string }>(`/api/questions/${initialQuestion.id}/audio-url`)
      .then(({ url }) => { if (active) setAudioPreviewUrl(url); })
      .catch(() => { /* Missing legacy asset does not block editing the question. */ });
    return () => { active = false; };
  }, [initialQuestion?.id, initialQuestion?.authoringContext?.audioStoragePath, isOpen]);

  useEffect(() => () => {
    if (audioObjectUrl.current) URL.revokeObjectURL(audioObjectUrl.current);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSaving) handleClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isOpen, isSaving, handleClose]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isEnglish) return;
    const nextModule = inferModule(topicId);
    setModule(nextModule);
    if (nextModule === 'writing') setQuestionType('essay');
    else if (questionType === 'essay') setQuestionType('multiple_choice');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to topic changes only; re-running on questionType would override the author's manual type pick
  }, [isEnglish, topicId]);

  useEffect(() => {
    if (module === 'writing') setQuestionType('essay');
    else if (questionType === 'essay') setQuestionType('multiple_choice');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to module changes only; re-running on questionType would override the author's manual type pick
  }, [module]);

  const filledOptions = useMemo(
    () => options
      .map((text, index) => ({ id: (['A', 'B', 'C', 'D'] as const)[index], text: text.trim() }))
      .filter((option) => option.text),
    [options]
  );

  if (!isOpen) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!topicId || !questionText.trim()) {
      setError("Mavzu va savol matnini to'ldiring.");
      return;
    }
    if (isChoice && (filledOptions.length < 2 || !filledOptions.some((option) => option.id === correctOptionId))) {
      setError("Kamida 2 ta variant kiriting va mavjud to'g'ri javobni tanlang.");
      return;
    }
    if (questionType === 'short_answer' && !acceptedAnswers.split(/\r?\n|;/).some((answer) => answer.trim())) {
      setError("Ochiq savol uchun kamida bitta qabul qilinadigan javob kiriting.");
      return;
    }
    if (isEnglish && module === 'reading' && !passageText.trim()) {
      setError("O'qish savoli uchun matnni kiriting.");
      return;
    }
    if (isEnglish && module === 'listening' && !audioStoragePath) {
      setError('Tinglash savoli uchun audio faylni yuklang.');
      return;
    }
    if (isEnglish && module === 'writing' && (minWords < 1 || maxWords < minWords)) {
      setError("So'z chegaralarini to'g'ri kiriting.");
      return;
    }

    const context: QuestionAuthoringContext | undefined = isEnglish
      ? {
          module,
          questionType,
          title: title.trim() || undefined,
          instructions: instructions.trim() || undefined,
          passageText: module === 'reading' ? passageText.trim() : undefined,
          audioStoragePath: module === 'listening' ? audioStoragePath : undefined,
          transcript: module === 'listening' ? transcript.trim() || undefined : undefined,
          taskType: module === 'writing' ? taskType.trim() || undefined : undefined,
          minWords: module === 'writing' ? minWords : undefined,
          maxWords: module === 'writing' ? maxWords : undefined,
          rubric: module === 'writing' ? rubric.trim() || undefined : undefined,
          acceptedAnswers:
            questionType === 'short_answer'
              ? acceptedAnswers.split(/\r?\n|;/).map((answer) => answer.trim()).filter(Boolean)
              : undefined,
        }
      : questionType === 'short_answer'
        ? { questionType, acceptedAnswers: acceptedAnswers.split(/\r?\n|;/).map((answer) => answer.trim()).filter(Boolean) }
        : undefined;

    const payload: Omit<Question, 'id'> = {
      subjectId,
      topicId,
      difficulty,
      questionText: questionText.trim(),
      options: isChoice ? filledOptions : [],
      correctOptionId: isChoice ? correctOptionId : undefined,
      explanation: explanation.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      formulaHint: formulaHint.trim() || undefined,
      svgDiagramType: diagramType || undefined,
      isOpenQuestion: !isChoice,
      openAnswerType: questionType === 'essay' || questionType === 'short_answer' ? 'text' : undefined,
      authoringContext: context,
      visibility,
    };

    setIsSaving(true);
    try {
      if (initialQuestion) await updateQuestion(initialQuestion.id, payload);
      else await addCustomQuestion(payload);
      setPendingAudioPath(null);
      setPendingImagePath(null);
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Savolni saqlab bo'lmadi.");
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-950/60 p-0 backdrop-blur-sm sm:p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="question-authoring-title"
        className="flex h-full w-full max-w-7xl flex-col overflow-hidden bg-white shadow-2xl dark:bg-gray-950 sm:h-[94vh] sm:rounded-2xl sm:border sm:border-gray-200 sm:dark:border-gray-800"
      >
        <header className="flex min-h-16 items-center justify-between border-b border-gray-200 px-4 sm:px-6 dark:border-gray-800">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">{scopeLabel}</p>
            <h2 id="question-authoring-title" className="text-lg font-bold text-gray-900 dark:text-white">
              {initialQuestion ? 'Savolni tahrirlash' : 'Yangi savol yaratish'}
            </h2>
          </div>
          <button type="button" onClick={handleClose} aria-label="Yopish" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:hover:bg-gray-800">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <form id="question-authoring-form" onSubmit={handleSubmit} className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,.95fr)]">
          <div className="overflow-y-auto px-4 py-5 sm:px-6">
            {error && (
              <div role="alert" className="mb-5 flex gap-2 rounded-lg border border-error-200 bg-error-50 p-3 text-sm font-medium text-error-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </div>
            )}

            <section className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-900/30">1</span>
                <div><h3 className="text-sm font-bold text-gray-900 dark:text-white">Asosiy ma'lumot</h3><p className="text-xs text-gray-500">Fan, mavzu va qiyinlik</p></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={labelClass}>Fan</label>
                  <select value={subjectId} onChange={(event) => { setSubjectId(event.target.value as SubjectId); setTopicId(null); }} className={fieldClass}>
                    {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.uzName}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Mavzu</label>
                  <TopicPicker subject={subjectInfo} selectedTopicId={topicId} onTopicSelect={setTopicId} />
                </div>
                <div>
                  <label className={labelClass}>Qiyinlik</label>
                  <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as QuestionDifficulty)} className={fieldClass}>
                    <option value="easy">Oson</option><option value="medium">O'rtacha</option><option value="hard">Qiyin</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Ko'rinish</label>
                  <select value={visibility} onChange={(event) => setVisibility(event.target.value as 'private' | 'center')} className={fieldClass}>
                    <option value="private">Faqat men</option>
                    <option value="center">Markaz bilan ulashish</option>
                  </select>
                  <p className="mt-1 text-[11px] text-gray-500">Shaxsiy savol boshqa o'qituvchilar bankida ko'rinmaydi.</p>
                </div>
              </div>
            </section>

            {!isEnglish && (
              <section className="mt-7 space-y-3 border-t border-gray-200 pt-6 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-900/30">2</span>
                  <div><h3 className="text-sm font-bold text-gray-900 dark:text-white">Savol turi</h3><p className="text-xs text-gray-500">Variantli yoki erkin javob</p></div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setQuestionType('multiple_choice')} className={`rounded-xl border p-3 text-left text-sm font-bold ${questionType === 'multiple_choice' ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600 dark:border-gray-800'}`}>Variantli savol</button>
                  <button type="button" onClick={() => setQuestionType('short_answer')} className={`rounded-xl border p-3 text-left text-sm font-bold ${questionType === 'short_answer' ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600 dark:border-gray-800'}`}>Ochiq javob</button>
                </div>
              </section>
            )}

            {isEnglish && (
              <section className="mt-7 space-y-4 border-t border-gray-200 pt-6 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-900/30">2</span>
                  <div><h3 className="text-sm font-bold text-gray-900 dark:text-white">Ingliz tili formati</h3><p className="text-xs text-gray-500">Har bir ko'nikma uchun kerakli materiallar alohida</p></div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {MODULES.map(({ id, label, detail, icon: Icon }) => (
                    <button key={id} type="button" onClick={() => { setModule(id); setTopicId(id === 'listening' ? 'eng_listening' : id === 'writing' ? 'eng_writing' : 'eng_reading'); }} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${module === id ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-900/25 dark:text-brand-200' : 'border-gray-200 text-gray-700 hover:border-gray-300 dark:border-gray-800 dark:text-gray-300'}`}>
                      <Icon className="h-5 w-5 shrink-0" /><span><span className="block text-sm font-bold">{label}</span><span className="block text-xs opacity-70">{detail}</span></span>
                    </button>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className={labelClass}>Bo'lim nomi</label><input value={title} onChange={(e) => setTitle(e.target.value)} className={fieldClass} placeholder="Masalan: Part 1 — Daily life" /></div>
                  <div><label className={labelClass}>Savol turi</label><select value={questionType} onChange={(e) => setQuestionType(e.target.value as AuthoredQuestionType)} disabled={module === 'writing'} className={fieldClass}><option value="multiple_choice">Variantli savol</option><option value="short_answer">Qisqa javob</option>{module === 'writing' && <option value="essay">Yozma javob</option>}</select></div>
                </div>
                <div><label className={labelClass}>Ko'rsatma</label><textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} className={fieldClass} placeholder="O'quvchi nima qilishi kerak?" /></div>

                {module === 'reading' && <div><label className={labelClass}>O'qish matni</label><textarea rows={10} value={passageText} onChange={(e) => setPassageText(e.target.value)} className={fieldClass} placeholder="Sarlavha, paragraflar va kerakli belgilar bilan to'liq matnni kiriting..." /></div>}
                {module === 'listening' && <>
                  <div>
                    <label className={labelClass}>Audio fayl</label>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-brand-300 bg-brand-50/50 p-4 transition hover:border-brand-500 dark:border-brand-700 dark:bg-brand-950/20">
                      <FileAudio className="h-6 w-6 shrink-0 text-brand-600" />
                      <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-gray-800 dark:text-gray-100">{isUploadingAudio ? 'Audio yuklanmoqda…' : audioStoragePath ? 'Audio biriktirilgan — almashtirish uchun bosing' : 'Audio faylini tanlang'}</span><span className="mt-0.5 block text-xs text-gray-500">MP3, M4A, WAV, OGG yoki WebM · max 25 MB · xususiy saqlanadi</span></span>
                      <input type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav,audio/wave,audio/ogg,audio/webm,.mp3,.m4a,.wav,.ogg,.webm" className="sr-only" disabled={isUploadingAudio} onChange={(event) => { void uploadAudio(event.target.files?.[0] ?? null); event.currentTarget.value = ''; }} />
                    </label>
                    {audioPreviewUrl && <audio className="mt-3 w-full" controls preload="metadata" src={audioPreviewUrl}>Brauzeringiz audio ijrosini qo'llab-quvvatlamaydi.</audio>}
                    <p className="mt-1.5 text-[11px] text-gray-500">Audio manzili saqlanmaydi: fayl xususiy Supabase Storage’da turadi va o'quvchiga faqat ruxsatli, qisqa muddatli ijro havolasi beriladi.</p>
                  </div>
                  <div><label className={labelClass}>Transkript (ixtiyoriy)</label><textarea rows={7} value={transcript} onChange={(e) => setTranscript(e.target.value)} className={fieldClass} placeholder="Audio transkriptini kiriting..." /></div>
                </>}
                {module === 'writing' && <>
                  <div><label className={labelClass}>Topshiriq turi</label><input value={taskType} onChange={(e) => setTaskType(e.target.value)} className={fieldClass} placeholder="Masalan: Task 1.2 — Formal letter" /></div>
                  <div className="grid gap-4 sm:grid-cols-2"><div><label className={labelClass}>Minimum so'z</label><input type="number" min={1} value={minWords} onChange={(e) => setMinWords(Number(e.target.value))} className={fieldClass}/></div><div><label className={labelClass}>Maksimum so'z</label><input type="number" min={1} value={maxWords} onChange={(e) => setMaxWords(Number(e.target.value))} className={fieldClass}/></div></div>
                  <div><label className={labelClass}>Baholash mezonlari</label><textarea rows={5} value={rubric} onChange={(e) => setRubric(e.target.value)} className={fieldClass} placeholder="Task achievement, coherence, vocabulary, grammar..." /></div>
                </>}
              </section>
            )}

            <section className="mt-7 space-y-4 border-t border-gray-200 pt-6 dark:border-gray-800">
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 dark:bg-brand-900/30">{isEnglish ? 3 : 2}</span>
                <div><h3 className="text-sm font-bold text-gray-900 dark:text-white">Savol va javob</h3><p className="text-xs text-gray-500">O'quvchi ko'radigan aniq matn</p></div>
              </div>
              <div><label className={labelClass}>{module === 'writing' && isEnglish ? 'Yozish prompti' : 'Savol matni'}</label><textarea rows={4} value={questionText} onChange={(e) => setQuestionText(e.target.value)} className={fieldClass} placeholder="Savolni kiriting..." /></div>
              {!isEnglish && (
                <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900/60">
                  <p className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">Qo'shimcha material (ixtiyoriy)</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Rasm</label>
                      <input type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} onBlur={(event) => { const url = event.target.value.trim(); if (url.startsWith('https://')) attachImage(url); }} className={fieldClass} placeholder="https://.../diagram.png" />
                      <label className={`mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs font-semibold text-gray-600 transition hover:border-brand-500 hover:text-brand-600 dark:border-gray-700 dark:text-gray-300 ${isUploadingImage ? 'pointer-events-none opacity-60' : ''}`}>
                        <ImagePlus className="h-4 w-4" />
                        {isUploadingImage ? 'Yuklanmoqda...' : 'Rasm yuklash (PNG, JPEG, WebP · 5 MB)'}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={isUploadingImage} onChange={(event) => { void uploadImage(event.target.files?.[0] ?? null); event.target.value = ''; }} />
                      </label>
                      <p className="mt-1 text-[11px] text-gray-500">Rasm savol matniga <code>![](manzil)</code> ko‘rinishida qo‘shiladi — o‘quvchi uni shunday ko‘radi.</p>
                    </div>
                    <div><label className={labelClass}>Tayyor diagramma</label><select value={diagramType} onChange={(event) => setDiagramType(event.target.value as Question['svgDiagramType'] | '')} className={fieldClass}><option value="">Diagrammasiz</option><option value="geometry_triangle">Geometriya uchburchagi</option><option value="physics_circuit">Elektr zanjiri</option><option value="chemistry_molecule">Kimyoviy molekula</option><option value="biology_cell">Biologik hujayra</option><option value="math_function">Funksiya grafigi</option><option value="physics_vectors">Fizik vektorlar</option></select></div>
                    <div className="sm:col-span-2"><label className={labelClass}>Formula yoki yechim eslatmasi</label><textarea rows={2} value={formulaHint} onChange={(event) => setFormulaHint(event.target.value)} className={fieldClass} placeholder="Masalan: x^2 + y^2 = r^2 yoki qisqa formula izohi" /></div>
                  </div>
                </div>
              )}
              {isChoice ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(['A','B','C','D'] as const).map((id, index) => <div key={id}><label className={labelClass}>{id} varianti {index > 1 && '(ixtiyoriy)'}</label><div className="flex gap-2"><button type="button" title="To'g'ri javob" onClick={() => setCorrectOptionId(id)} className={`h-10 w-10 shrink-0 rounded-lg border text-xs font-bold ${correctOptionId === id ? 'border-success-500 bg-success-50 text-success-700' : 'border-gray-300 text-gray-500 dark:border-gray-700'}`}>{correctOptionId === id ? <Check className="mx-auto h-4 w-4"/> : id}</button><input value={options[index]} onChange={(e) => setOptions((current) => current.map((value, optionIndex) => optionIndex === index ? e.target.value : value))} className={fieldClass} placeholder={`${id} javob matni`} /></div></div>)}
                </div>
              ) : questionType === 'short_answer' ? <div><label className={labelClass}>Qabul qilinadigan javoblar</label><textarea rows={4} value={acceptedAnswers} onChange={(e) => setAcceptedAnswers(e.target.value)} className={fieldClass} placeholder={'Har bir muqobil javobni yangi qatorda yozing\nMasalan: 12,5\n25/2'} /><p className="mt-1 text-[11px] text-gray-500">Har bir javobni yangi qatorda yoki nuqtali vergul bilan ajrating. 25/2, 12.5 va 12,5 son jihatdan teng hisoblanadi.</p></div> : null}
              <div><label className={labelClass}>Javob izohi (ixtiyoriy)</label><textarea rows={3} value={explanation} onChange={(e) => setExplanation(e.target.value)} className={fieldClass} placeholder="Natijadan keyin ko'rsatiladigan tushuntirish..." /></div>
            </section>
          </div>

          <aside className="hidden min-h-0 border-l border-gray-200 bg-gray-50 lg:flex lg:flex-col dark:border-gray-800 dark:bg-gray-900/50">
            <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800"><p className="text-xs font-bold uppercase tracking-[0.14em] text-gray-500">O'quvchi ko'rinishi</p><p className="mt-1 text-xs text-gray-500">Saqlashdan oldin mazmunni tekshiring</p></div>
            <div className="grid min-h-0 flex-1 grid-rows-2 overflow-hidden">
              <div className="overflow-y-auto border-b border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-950">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-brand-600">{isEnglish ? module : subjectInfo.uzName}</p>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">{title || 'Bo‘lim nomi'}</h3>
                {instructions && <p className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">{instructions}</p>}
                <div className="mt-5 whitespace-pre-wrap text-sm leading-7 text-gray-800 dark:text-gray-200">{module === 'reading' && isEnglish ? passageText || "O'qish matni shu yerda ko'rinadi." : module === 'listening' && isEnglish ? transcript || 'Audio va transkript shu yerda ko‘rinadi.' : module === 'writing' && isEnglish ? rubric || 'Topshiriq mezonlari shu yerda ko‘rinadi.' : 'Savol uchun qo‘shimcha material talab qilinmaydi.'}</div>
              </div>
              <div className="overflow-y-auto bg-white p-6 dark:bg-gray-950">
                <p className="text-xs font-semibold text-gray-500">Savol</p><p className="mt-2 text-base font-semibold text-gray-900 dark:text-white">{questionText || 'Savol matni shu yerda ko‘rinadi.'}</p>
                {imageUrl && <img src={imageUrl} alt="Savol uchun biriktirilgan rasm" className="mt-4 max-h-48 w-full rounded-lg border border-gray-200 object-contain dark:border-gray-800" />}
                {formulaHint && <div className="mt-3 rounded-lg border border-brand-100 bg-brand-50 p-3 font-mono text-sm text-brand-900 dark:border-brand-500/20 dark:bg-brand-500/10 dark:text-brand-100">{formulaHint}</div>}
                {isChoice && <div className="mt-5 space-y-2">{filledOptions.map((option) => <div key={option.id} className="flex items-center gap-3 rounded-lg border border-gray-200 px-3 py-2.5 text-sm dark:border-gray-800"><span className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-300 text-xs font-bold dark:border-gray-700">{option.id}</span>{option.text}</div>)}</div>}
                {!isChoice && <div className="mt-5 rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700">{questionType === 'essay' ? `${minWords}–${maxWords} so‘zli yozma javob maydoni` : 'Qisqa javob maydoni'}</div>}
              </div>
            </div>
          </aside>
        </form>

        <footer className="flex min-h-16 items-center justify-between gap-3 border-t border-gray-200 px-4 sm:px-6 dark:border-gray-800">
          <p className="hidden text-xs text-gray-500 sm:block">Majburiy maydonlar saqlashdan oldin tekshiriladi.</p>
          <div className="ml-auto flex gap-2"><button type="button" onClick={handleClose} disabled={isSaving || isUploadingAudio} className="rounded-lg px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-800">Bekor qilish</button><button type="submit" form="question-authoring-form" disabled={isSaving || isUploadingAudio} className="flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50"><Save className="h-4 w-4"/>{isUploadingAudio ? 'Audio yuklanmoqda...' : isSaving ? 'Saqlanmoqda...' : initialQuestion ? 'O‘zgarishlarni saqlash' : 'Savolni saqlash'}</button></div>
        </footer>
      </div>
    </div>,
    document.body
  );
};
