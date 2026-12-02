import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/useApp';
import { SubjectId } from '../types';
import { DocumentUploadModal } from './DocumentUploadModal';
import { QuestionAuthoringModal } from './QuestionAuthoringModal';
import { SuperadminVisualAnalytics } from './SuperadminVisualAnalytics';
import { SuperadminModeration } from './SuperadminModeration';
import { TeacherProfile } from './Teacher/TeacherProfile';
import { api } from '../lib/api';
import {
  Building2,
  Users,
  Plus,
  ShieldCheck,
  BookOpenCheck,
  BarChart3,
  CheckCircle2,
  Trash2,
  Crown,
  Search,
  Activity,
  AlertTriangle,
  Upload
} from 'lucide-react';

const QUESTIONS_PER_PAGE = 25;

function formatUzbekDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('uz-UZ', { day: 'numeric', month: 'long', year: 'numeric' });
}

export const SuperadminDashboard: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    b2bCenters,
    addB2BCenter,
    updateB2BCenter,
    deleteB2BCenter,
    allTeachers,
    updateTeacherRole,
    removeTeacher,
    updateTeacherSubject,
    allQuestions,
    deleteQuestion,
    telegramUser,
    subjects,
    getSubjectInfo
  } = useApp();

  // Internal tab state synced with activeTab
  const currentTab = ['b2b_overview', 'b2b_centers', 'admin_questions', 'admin_access', 'admin_moderation', 'profile'].includes(activeTab)
    ? activeTab
    : 'b2b_overview';

  // Modals & Forms State
  const [isAddCenterOpen, setIsAddCenterOpen] = useState(false);
  const [centerName, setCenterName] = useState('');
  const [centerCity, setCenterCity] = useState('Tashkent');
  const [centerPhone, setCenterPhone] = useState('');
  const [centerTelegram, setCenterTelegram] = useState('');
  const [centerFormError, setCenterFormError] = useState<string | null>(null);
  const [isAddingCenter, setIsAddingCenter] = useState(false);

  const [moderationIssueCount, setModerationIssueCount] = useState<number | null>(null);
  const [centerActionError, setCenterActionError] = useState<string | null>(null);
  const [pendingCenterId, setPendingCenterId] = useState<string | null>(null);
  const [pendingSuspendCenterId, setPendingSuspendCenterId] = useState<string | null>(null);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [pendingDeleteUserId, setPendingDeleteUserId] = useState<string | null>(null);
  const [pendingSubjectChange, setPendingSubjectChange] = useState<{
    id: string;
    teacherName: string;
    currentSubject: SubjectId | null;
    nextSubject: SubjectId | null;
  } | null>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    id: string;
    teacherName: string;
    currentRole: 'teacher' | 'center_admin';
    nextRole: 'teacher' | 'center_admin';
  } | null>(null);
  const [userActionError, setUserActionError] = useState<string | null>(null);

  const [isAddGlobalQOpen, setIsAddGlobalQOpen] = useState(false);
  const [pendingDeleteQuestionId, setPendingDeleteQuestionId] = useState<string | null>(null);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);
  const [questionDeleteError, setQuestionDeleteError] = useState<string | null>(null);
  const [pendingDeleteCenterId, setPendingDeleteCenterId] = useState<string | null>(null);
  const [isDocumentUploadOpen, setIsDocumentUploadOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      api.get<{ items: unknown[] }>('/api/superadmin/question-reports'),
      api.get<{ items: unknown[] }>('/api/superadmin/suspended-accounts'),
    ]).then(([reports, suspended]) => {
      if (!cancelled) setModerationIssueCount((reports.items?.length ?? 0) + (suspended.items?.length ?? 0));
    }).catch(() => {
      if (!cancelled) setModerationIssueCount(null);
    });
    return () => { cancelled = true; };
  }, []);

  // Search & Filter state
  const [centerSearch, setCenterSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [questionSearch, setQuestionSearch] = useState('');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<SubjectId | 'all'>('all');
  const [questionPage, setQuestionPage] = useState(1);

  // Handle Add Center — real POST /api/b2b/centers via context, no more
  // local-only duplicate object (b2bCenters updates itself on success).
  // Was fire-and-forget with the error just console.logged — a failed
  // create (bad input, network blip, anything) looked identical to a
  // successful one, since the modal closed and the form cleared either way.
  const handleAddCenter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!centerName.trim() || !centerPhone.trim()) return;
    setCenterFormError(null);
    setIsAddingCenter(true);
    try {
      await addB2BCenter({
        centerName: centerName.trim(),
        city: centerCity,
        contactPhone: centerPhone.trim(),
        telegramAdmin: centerTelegram.trim() || '@admin',
      });
      setCenterName('');
      setCenterPhone('');
      setCenterTelegram('');
      setIsAddCenterOpen(false);
    } catch (err) {
      setCenterFormError(err instanceof Error ? err.message : "B2B markazni qo'shib bo'lmadi.");
    } finally {
      setIsAddingCenter(false);
    }
  };

  // Toggle Center Status (Active / Suspended) — real PATCH /api/b2b/centers/:id.
  const toggleCenterStatus = async (id: string, currentStatus: 'active' | 'pending' | 'suspended') => {
    if (currentStatus === 'active' && pendingSuspendCenterId !== id) {
      setPendingSuspendCenterId(id);
      setPendingDeleteCenterId(null);
      return;
    }
    setCenterActionError(null);
    setPendingCenterId(id);
    try {
      await updateB2BCenter(id, { status: currentStatus === 'active' ? 'suspended' : 'active' });
    } catch (err) {
      setCenterActionError(err instanceof Error ? err.message : "Markazni yangilab bo'lmadi.");
    } finally {
      setPendingCenterId(null);
      setPendingSuspendCenterId(null);
    }
  };

  // Delete Center — real DELETE /api/b2b/centers/:id (blocked server-side
  // with a 409 if the center still has any members).
  const handleDeleteCenter = async (id: string) => {
    const center = b2bCenters.find((c) => c.id === id);
    if (!center) return;
    if (pendingDeleteCenterId !== id) {
      setPendingDeleteCenterId(id);
      setPendingSuspendCenterId(null);
      return;
    }
    setCenterActionError(null);
    setPendingCenterId(id);
    try {
      await deleteB2BCenter(id);
    } catch (err) {
      setCenterActionError(err instanceof Error ? err.message : "Markazni o'chirib bo'lmadi.");
    } finally {
      setPendingCenterId(null);
      setPendingDeleteCenterId(null);
    }
  };

  // Toggle User Role (Teacher <-> Center Admin) — real PATCH /api/b2b/teachers/:id/role.
  const confirmUserRoleChange = async () => {
    if (!pendingRoleChange) return;
    setPendingDeleteUserId(null);
    setUserActionError(null);
    setPendingUserId(pendingRoleChange.id);
    try {
      await updateTeacherRole(pendingRoleChange.id, pendingRoleChange.nextRole);
      setPendingRoleChange(null);
    } catch (err) {
      setUserActionError(err instanceof Error ? err.message : "Foydalanuvchini yangilab bo'lmadi.");
    } finally {
      setPendingUserId(null);
    }
  };

  const confirmTeacherSubjectChange = async () => {
    if (!pendingSubjectChange) return;
    setUserActionError(null);
    setPendingUserId(pendingSubjectChange.id);
    try {
      await updateTeacherSubject(pendingSubjectChange.id, pendingSubjectChange.nextSubject);
      setPendingSubjectChange(null);
    } catch (err) {
      setUserActionError(err instanceof Error ? err.message : "O'qituvchi fanini yangilab bo'lmadi.");
    } finally {
      setPendingUserId(null);
    }
  };

  // Revoke/Delete User Access — real DELETE /api/b2b/teachers/:id.
  const handleDeleteUser = async (id: string) => {
    if (pendingDeleteUserId !== id) {
      setPendingDeleteUserId(id);
      return;
    }
    setUserActionError(null);
    setPendingUserId(id);
    try {
      await removeTeacher(id);
      setPendingDeleteUserId(null);
    } catch (err) {
      setUserActionError(err instanceof Error ? err.message : "Foydalanuvchi huquqini bekor qilib bo'lmadi.");
    } finally {
      setPendingUserId(null);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    setQuestionDeleteError(null);
    setIsDeletingQuestion(true);
    try {
      await deleteQuestion(questionId);
      setPendingDeleteQuestionId(null);
    } catch (err) {
      setQuestionDeleteError(err instanceof Error ? err.message : 'Savolni o\'chirib bo\'lmadi.');
    } finally {
      setIsDeletingQuestion(false);
    }
  };

  // Filtered Questions
  const filteredQuestions = allQuestions.filter((q) => {
    const matchesSub = selectedSubjectFilter === 'all' || q.subjectId === selectedSubjectFilter;
    const matchesSearch =
      q.questionText.toLowerCase().includes(questionSearch.toLowerCase()) ||
      (q.explanation ?? '').toLowerCase().includes(questionSearch.toLowerCase());
    return matchesSub && matchesSearch;
  });
  const totalQuestionPages = Math.max(1, Math.ceil(filteredQuestions.length / QUESTIONS_PER_PAGE));
  const visibleQuestions = filteredQuestions.slice(
    (questionPage - 1) * QUESTIONS_PER_PAGE,
    questionPage * QUESTIONS_PER_PAGE,
  );

  useEffect(() => {
    setQuestionPage(1);
  }, [questionSearch, selectedSubjectFilter]);

  useEffect(() => {
    setQuestionPage((page) => Math.min(page, totalQuestionPages));
  }, [totalQuestionPages]);

  return (
    <div className="w-full space-y-4 sm:space-y-5 md:space-y-6 animate-fade-in pb-16 px-2 sm:px-3 md:px-4 lg:px-6 py-3 sm:py-4 md:py-6">
      {/* Compact control header */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600 dark:text-brand-400">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
                <Crown className="h-4 w-4" />
              </span>
              <span>Superadmin · {telegramUser?.name ?? '—'}</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-2xl">
              Platforma boshqaruvi
            </h1>
            <p className="max-w-3xl text-xs leading-relaxed text-gray-500 dark:text-gray-400 sm:text-sm">
              Markazlar, foydalanuvchi ruxsatlari, savollar banki va platforma natijalarini bir joydan boshqaring.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => setIsAddCenterOpen(true)}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-brand-700"
            >
              <Building2 className="h-4 w-4" />
              <span>B2B markaz qo'shish</span>
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-2xl border border-gray-200 bg-white p-1 dark:border-gray-800 dark:bg-gray-900">
        <button
          onClick={() => setActiveTab('b2b_overview')}
          className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            currentTab === 'b2b_overview'
              ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Platforma umumiy ko'rinishi</span>
        </button>

        <button
          onClick={() => setActiveTab('b2b_centers')}
          className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            currentTab === 'b2b_centers'
              ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>B2B markazlar ({b2bCenters.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('admin_questions')}
          className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            currentTab === 'admin_questions'
              ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50'
          }`}
        >
          <BookOpenCheck className="w-4 h-4" />
          <span>Umumiy savollar banki ({allQuestions.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('admin_access')}
          className={`flex items-center space-x-2 px-3 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            currentTab === 'admin_access'
              ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Kirish va ruxsatlar ({allTeachers.length})</span>
        </button>

      </div>
        <button
          onClick={() => setActiveTab('admin_moderation')}
          aria-label={moderationIssueCount === null ? "Tahliliy nazorat holatini ochish" : `Tahliliy nazorat: ${moderationIssueCount} ta ochiq masala`}
          className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors ${
            currentTab === 'admin_moderation'
              ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-200'
              : moderationIssueCount && moderationIssueCount > 0
                ? 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50 dark:border-rose-400/25 dark:bg-gray-900 dark:text-rose-200'
                : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-gray-900 dark:text-emerald-200'
          }`}
        >
          {moderationIssueCount && moderationIssueCount > 0 ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          <span>Nazorat</span>
          <span className={`min-w-5 rounded-full px-1.5 py-0.5 text-[10px] ${moderationIssueCount && moderationIssueCount > 0 ? 'bg-rose-600 text-white' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-300/15 dark:text-emerald-100'}`}>
            {moderationIssueCount ?? '—'}
          </span>
        </button>
      </div>

      {/* TAB 1: PLATFORM OVERVIEW */}
      {currentTab === 'b2b_overview' && (
        <div className="space-y-6">
          {/* Overview Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-900 flex items-center justify-center font-bold">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">Faol B2B markazlar</p>
                <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90">{b2bCenters.length}</h3>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-100 text-brand-700 dark:text-brand-400 flex items-center justify-center font-bold">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">Ro'yxatdan o'tgan o'qituvchilar</p>
                <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90">{allTeachers.length}</h3>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                <BarChart3 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">Jami o'quvchilar</p>
                <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90">{b2bCenters.reduce((sum, c) => sum + c.studentCount, 0)}</h3>
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                <BookOpenCheck className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">Savollar bankidagi savollar</p>
                <h3 className="font-serif font-black text-2xl text-gray-800 dark:text-white/90">{allQuestions.length}</h3>
              </div>
            </div>
          </div>

          {/* Interactive Visual Graphs */}
          <SuperadminVisualAnalytics centers={b2bCenters} />

          {/* Quick Actions */}
          <div className="grid grid-cols-1 gap-6">
            <div className="max-w-md p-6 rounded-3xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-sm space-y-4">
              <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">Superadmin tezkor amallari</h3>
              <div className="space-y-2.5 text-xs">
                <button
                  onClick={() => setIsAddCenterOpen(true)}
                  className="w-full p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 hover:bg-purple-50 border border-gray-300 dark:border-gray-700 text-left font-bold text-gray-800 dark:text-white/90 flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center space-x-2.5">
                    <Building2 className="w-4 h-4 text-purple-800" />
                    <span>Yangi B2B ta'lim markazi qo'shish</span>
                  </div>
                  <Plus className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                </button>

                <button
                  onClick={() => setActiveTab('b2b_centers')}
                  className="w-full p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 hover:bg-blue-50 border border-gray-300 dark:border-gray-700 text-left font-bold text-gray-800 dark:text-white/90 flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center space-x-2.5">
                    <Building2 className="w-4 h-4 text-brand-600" />
                    <span>Markazlar va ularning jamoalarini boshqarish</span>
                  </div>
                  <span className="text-brand-600">→</span>
                </button>

                <button
                  onClick={() => setIsAddGlobalQOpen(true)}
                  className="w-full p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800 hover:bg-amber-50 border border-gray-300 dark:border-gray-700 text-left font-bold text-gray-800 dark:text-white/90 flex items-center justify-between transition-colors"
                >
                  <div className="flex items-center space-x-2.5">
                    <BookOpenCheck className="w-4 h-4 text-amber-800" />
                    <span>Umumiy savol qo'shish</span>
                  </div>
                  <Plus className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: B2B LEARNING CENTERS */}
      {currentTab === 'b2b_centers' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-4">
            <div>
              <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">B2B hamkor markazlar ro'yxati</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">Milliy Sertifikatdan foydalanuvchi litsenziyalangan ta'lim muassasalari.</p>
            </div>

            <button
              onClick={() => setIsAddCenterOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-purple-900 hover:bg-purple-950 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>B2B markaz qo'shish</span>
            </button>
          </div>

          {/* Search Centers */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-gray-500 dark:text-gray-400" />
            <input
              type="text"
              value={centerSearch}
              onChange={(e) => setCenterSearch(e.target.value)}
              placeholder="Markazni nomi, shahri, telefon raqami bo'yicha qidiring..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-xs text-gray-800 dark:text-white/90 focus:outline-none"
            />
          </div>

          {centerActionError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {centerActionError}
            </div>
          )}

          {/* Centers Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {b2bCenters
              .filter(
                (c) =>
                  c.name.toLowerCase().includes(centerSearch.toLowerCase()) ||
                  c.city.toLowerCase().includes(centerSearch.toLowerCase()) ||
                  c.contactPhone.includes(centerSearch)
              )
              .map((center) => {
                const isPending = pendingCenterId === center.id;
                const isConfirmingDelete = pendingDeleteCenterId === center.id;
                return (
                <div key={center.id} className="p-5 rounded-2xl bg-gray-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-800 space-y-3 flex flex-col justify-between">
                  {isConfirmingDelete && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-rose-900">"{center.name}" markazini o'chirishni tasdiqlaysizmi?</span>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleDeleteCenter(center.id)}
                          disabled={isPending}
                          className="px-3 py-1 bg-rose-600 text-white text-xs font-bold rounded hover:bg-rose-700 transition-colors"
                        >
                          O'chirish
                        </button>
                        <button
                          onClick={() => setPendingDeleteCenterId(null)}
                          disabled={isPending}
                          className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-white/90 text-xs font-bold rounded hover:bg-gray-200 transition-colors"
                        >
                          Bekor qilish
                        </button>
                      </div>
                    </div>
                  )}

                  {centerActionError && pendingDeleteCenterId === center.id && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <p className="text-xs text-rose-900 font-semibold">{centerActionError}</p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase ${
                          center.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {center.status}
                      </span>
                      <span className="text-[11px] text-gray-500 dark:text-gray-400 font-semibold">{center.city}</span>
                    </div>

                    <h4 className="font-serif font-bold text-base text-gray-800 dark:text-white/90">{center.name}</h4>

                    <div className="text-xs text-gray-500 dark:text-gray-400 space-y-1 pt-2 border-t border-gray-200 dark:border-gray-800">
                      <p>📞 Telefon: <strong className="font-mono text-gray-800 dark:text-white/90">{center.contactPhone}</strong></p>
                      <p>✈️ Admin: <strong className="text-[#0088cc]">{center.telegramAdmin}</strong></p>
                      <p>👥 Hajm: {center.teacherCount} o'qituvchi • {center.studentCount} o'quvchi</p>
                      <p className="text-[10px] text-gray-500 dark:text-gray-400">Litsenziya sanasi: {formatUzbekDate(center.createdAt)}</p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2">
                    <button
                      onClick={() => toggleCenterStatus(center.id, center.status)}
                      disabled={isPending}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${
                        center.status === 'active'
                          ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                          : 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                      }`}
                    >
                      {center.status === 'active'
                        ? pendingSuspendCenterId === center.id ? "To'xtatishni tasdiqlang" : "Litsenziyani to'xtatish"
                        : 'Litsenziyani faollashtirish'}
                    </button>

                    <button
                      onClick={() => handleDeleteCenter(center.id)}
                      disabled={isPending}
                      className={`p-1.5 rounded-lg transition-colors ${
                        isConfirmingDelete ? 'bg-rose-500 text-white' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-400'
                      } disabled:opacity-50`}
                      title={isConfirmingDelete ? 'Tasdiqlash uchun qayta bosing' : 'Markazni o\'chirish'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                );
              })}
          </div>
        </div>
      )}

      {/* TAB 3: GLOBAL QUESTION BANK */}
      {currentTab === 'admin_questions' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-4">
            <div>
              <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">Umumiy savollar banki inspektori</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Matematika, Fizika, Kimyo va Biologiya bo'yicha barcha rasmiy va maxsus savollarni ko'rib chiqing.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsAddGlobalQOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-purple-900 hover:bg-purple-950 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Umumiy savol qo'shish</span>
              </button>
              <button
                onClick={() => setIsDocumentUploadOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold flex items-center space-x-1.5 transition-colors shadow-xs"
              >
                <Upload className="w-4 h-4" />
                <span>Fayl yuklash</span>
              </button>
            </div>
          </div>

          {/* Search & Subject Filter */}
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-gray-500 dark:text-gray-400" />
              <input
                type="text"
                value={questionSearch}
                onChange={(e) => setQuestionSearch(e.target.value)}
                aria-label="Savollarni qidirish"
                placeholder="Savollarni kalit so'z yoki formula bo'yicha qidiring..."
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-xs text-gray-800 dark:text-white/90 focus:outline-none"
              />
            </div>

            <select
              value={selectedSubjectFilter}
              onChange={(e) => setSelectedSubjectFilter(e.target.value as SubjectId | 'all')}
              aria-label="Fan bo'yicha filtrlash"
              className="px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-xs text-gray-800 dark:text-white/90 font-bold focus:outline-none"
            >
              <option value="all">Barcha fanlar</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.uzName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400" aria-live="polite">
            <span>{filteredQuestions.length.toLocaleString()} ta savol topildi</span>
            <span>{questionPage} / {totalQuestionPages} sahifa</span>
          </div>

          {/* Questions List */}
          <div className="space-y-3">
            {visibleQuestions.map((q) => {
              const subject = getSubjectInfo(q.subjectId);
              const isConfirmingDelete = pendingDeleteQuestionId === q.id;
              return (
                <div key={q.id} className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 space-y-2">
                  {isConfirmingDelete && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-rose-900">Savolni o'chirishni tasdiqlaysizmi?</span>
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleDeleteQuestion(q.id)}
                          disabled={isDeletingQuestion}
                          className="px-3 py-1 bg-rose-600 text-white text-xs font-bold rounded hover:bg-rose-700 transition-colors disabled:opacity-50"
                        >
                          {isDeletingQuestion ? 'O\'chirilmoqda...' : 'O\'chirish'}
                        </button>
                        <button
                          onClick={() => setPendingDeleteQuestionId(null)}
                          disabled={isDeletingQuestion}
                          className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-white/90 text-xs font-bold rounded hover:bg-gray-200 transition-colors disabled:opacity-50"
                        >
                          Bekor qilish
                        </button>
                      </div>
                    </div>
                  )}

                  {questionDeleteError && pendingDeleteQuestionId === q.id && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <p className="text-xs text-rose-900 font-semibold">{questionDeleteError}</p>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 rounded-full font-bold text-[10px] text-white" style={{ backgroundColor: subject?.color || '#2563EB' }}>
                        {subject?.uzName || q.subjectId}
                      </span>
                      <span className="text-gray-500 dark:text-gray-400 font-semibold">Qiyinlik: {q.difficulty}</span>
                      {q.isB2BCustom && (
                        <span className="bg-purple-100 text-purple-900 px-2 py-0.5 rounded-full text-[10px] font-bold">
                          O'qituvchi tomonidan
                        </span>
                      )}
                      {!q.createdById && (
                        <span className="bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded-full text-[10px] font-bold dark:bg-emerald-500/15 dark:text-emerald-300">
                          Rasmiy savol
                        </span>
                      )}
                      {q.authoringContext?.module && (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold capitalize text-brand-700 dark:bg-brand-900/30 dark:text-brand-300">
                          {q.authoringContext.module} · {q.authoringContext.questionType?.replace('_', ' ')}
                        </span>
                      )}
                    </div>

                    {q.createdById && (
                      <button
                        onClick={() => setPendingDeleteQuestionId(isConfirmingDelete ? null : q.id)}
                        disabled={isDeletingQuestion}
                        aria-label={`Savolni o'chirish: ${q.questionText.slice(0, 80)}`}
                        className="text-rose-600 hover:text-rose-800 text-xs font-bold flex items-center space-x-1 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isConfirmingDelete ? 'Bekor qilish' : 'O\'chirish'}</span>
                      </button>
                    )}
                  </div>

                  <p className="font-bold text-xs text-gray-800 dark:text-white/90">{q.questionText}</p>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    {q.options.map((opt) => (
                      <div
                        key={opt.id}
                        className={`p-2 rounded-xl border text-[11px] ${
                          opt.id === q.correctOptionId
                            ? 'bg-emerald-50 border-emerald-400 font-bold text-emerald-950'
                            : 'bg-white border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        <strong>{opt.id}:</strong> {opt.text}
                      </div>
                    ))}
                  </div>
                  {q.isOpenQuestion && q.options.length === 0 && (
                    <div className="rounded-xl border border-dashed border-gray-300 bg-white p-3 text-[11px] font-semibold text-gray-500 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-400">
                      Ochiq javob · {q.authoringContext?.minWords && q.authoringContext?.maxWords
                        ? `${q.authoringContext.minWords}–${q.authoringContext.maxWords} so'z`
                        : 'matnli javob'}
                    </div>
                  )}

                  {q.explanation && (
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 bg-white p-2 rounded-xl border border-gray-200 dark:border-gray-800/70 italic dark:bg-white/[0.03]">
                      <strong>Yechim:</strong> {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
            {visibleQuestions.length === 0 && (
              <div className="rounded-2xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                Bu qidiruvga mos savol topilmadi.
              </div>
            )}
          </div>

          {totalQuestionPages > 1 && (
            <nav className="flex items-center justify-between gap-3 border-t border-gray-200 pt-4 dark:border-gray-800" aria-label="Savollar sahifalari">
              <button
                type="button"
                onClick={() => setQuestionPage((page) => Math.max(1, page - 1))}
                disabled={questionPage === 1}
                className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-bold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                Oldingi
              </button>
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                {questionPage} / {totalQuestionPages}
              </span>
              <button
                type="button"
                onClick={() => setQuestionPage((page) => Math.min(totalQuestionPages, page + 1))}
                disabled={questionPage === totalQuestionPages}
                className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-bold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
              >
                Keyingi
              </button>
            </nav>
          )}
        </div>
      )}

      {/* TAB 4: ACCESS & PERMISSIONS */}
      {currentTab === 'admin_access' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-4">
            <div>
              <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">Ruxsat berilgan o'qituvchi va admin ro'yxati</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Faqat shu yerda ro'yxatdan o'tgan telefon raqamlari Telegram orqali O'qituvchi yoki Superadmin sifatida kirishi mumkin.
              </p>
            </div>

            <button onClick={() => setActiveTab('b2b_centers')} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
              <Building2 className="h-4 w-4 text-brand-500" /> Markazlar orqali boshqarish
            </button>
          </div>

          {/* User Search */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-gray-500 dark:text-gray-400" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Foydalanuvchini ism, telefon raqami, telegram nomi bo'yicha qidiring..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-xs text-gray-800 dark:text-white/90 focus:outline-none"
            />
          </div>

          {userActionError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {userActionError}
            </div>
          )}

          {/* User Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400 font-semibold bg-gray-50 dark:bg-gray-800">
                  <th className="p-3 rounded-l-xl">Foydalanuvchi ismi</th>
                  <th className="p-3">Telefon raqami</th>
                  <th className="p-3">Telegram nomi</th>
                  <th className="p-3">Biriktirilgan markaz</th>
                  <th className="p-3">Fan</th>
                  <th className="p-3">Rol</th>
                  <th className="p-3 rounded-r-xl text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-800/60">
                {allTeachers
                  .filter(
                    (u) =>
                      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
                      u.phoneNumber.includes(userSearch) ||
                      u.telegramUsername.toLowerCase().includes(userSearch.toLowerCase())
                  )
                  .map((user) => {
                    const isPending = pendingUserId === user.id;
                    return (
                      <tr key={user.id} className="hover:bg-gray-50/40 transition-colors">
                        <td className="p-3 font-bold text-gray-800 dark:text-white/90">{user.name}</td>
                        <td className="p-3 font-mono text-gray-500 dark:text-gray-400">{user.phoneNumber}</td>
                        <td className="p-3 font-semibold text-[#0088cc]">{user.telegramUsername}</td>
                        <td className="p-3 text-gray-800 dark:text-white/90">{user.centerName ?? '—'}</td>
                        <td className="p-3">
                          <select
                            value={user.teachingSubject ?? ''}
                            disabled={isPending}
                            onChange={(e) => {
                              const nextSubject = (e.target.value || null) as SubjectId | null;
                              if (nextSubject === (user.teachingSubject ?? null)) return;
                              setPendingSubjectChange({
                                id: user.id,
                                teacherName: user.name,
                                currentSubject: user.teachingSubject ?? null,
                                nextSubject,
                              });
                            }}
                            className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-[11px] text-gray-800 dark:text-white/90 disabled:opacity-50"
                          >
                            <option value="">O'rnatilmagan</option>
                            {subjects.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3 font-bold">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] ${
                              user.role === 'center_admin'
                                ? 'bg-purple-100 text-purple-950 font-extrabold border border-purple-200'
                                : 'bg-blue-100 text-blue-900 font-bold'
                            }`}
                          >
                            {user.role === 'center_admin' ? 'Markaz admini' : "O'qituvchi"}
                          </span>
                        </td>
                        <td className="p-3 text-right space-x-2">
                          <button
                            onClick={() => {
                              setPendingDeleteUserId(null);
                              setPendingSubjectChange(null);
                              setUserActionError(null);
                              setPendingRoleChange({
                                id: user.id,
                                teacherName: user.name,
                                currentRole: user.role,
                                nextRole: user.role === 'center_admin' ? 'teacher' : 'center_admin',
                              });
                            }}
                            disabled={isPending}
                            className="px-2.5 py-1 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 hover:bg-gray-100 text-[11px] font-bold text-gray-800 dark:text-white/90 transition-colors disabled:opacity-50"
                          >
                            {user.role === 'center_admin' ? "O'qituvchiga o'tkazish" : "Markaz adminiga o'tkazish"}
                          </button>

                          <button
                            onClick={() => handleDeleteUser(user.id)}
                            disabled={isPending}
                            className={`px-2 py-1 rounded-lg transition-colors disabled:opacity-50 ${
                              pendingDeleteUserId === user.id ? 'bg-rose-600 text-white hover:bg-rose-700' : 'text-rose-600 hover:bg-rose-50'
                            }`}
                            title={pendingDeleteUserId === user.id ? 'Kirish huquqini bekor qilishni tasdiqlang' : 'Kirish huquqini bekor qilish'}
                          >
                            {isPending ? <span className="text-[11px] font-bold">Kutilmoqda...</span> : pendingDeleteUserId === user.id ? <span className="text-[11px] font-bold">Tasdiqlash?</span> : <Trash2 className="w-4 h-4 inline" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                {allTeachers.length === 0 && (
                  <tr>
                <td colSpan={7} className="p-6 text-center text-gray-400 dark:text-gray-500 italic">
                      Hozircha o'qituvchilar ro'yxatdan o'tmagan. Ularni tegishli markaz administratori qo'shadi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: MODERATION */}
      {currentTab === 'admin_moderation' && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm">
          <SuperadminModeration onIssueCountChange={setModerationIssueCount} />
        </div>
      )}

      {pendingSubjectChange && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="subject-change-title">
          <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-6 shadow-2xl dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 id="subject-change-title" className="font-bold text-gray-900 dark:text-white">O'qituvchi fanini o'zgartirasizmi?</h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  <strong className="text-gray-800 dark:text-gray-200">{pendingSubjectChange.teacherName}</strong> uchun fan
                  {' '}{pendingSubjectChange.currentSubject ? getSubjectInfo(pendingSubjectChange.currentSubject).name : "belgilanmagan"}
                  {' '}dan{' '}
                  {pendingSubjectChange.nextSubject ? getSubjectInfo(pendingSubjectChange.nextSubject).name : "belgilanmagan"}
                  {' '}ga o'zgaradi. O'qituvchiga ilova ichida va Telegram orqali xabar yuboriladi.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" onClick={() => setPendingSubjectChange(null)} className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">Bekor qilish</button>
              <button type="button" onClick={() => void confirmTeacherSubjectChange()} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700">Tasdiqlash va xabar yuborish</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {pendingRoleChange && createPortal(
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="role-change-title">
          <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-6 shadow-2xl dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 id="role-change-title" className="font-bold text-gray-900 dark:text-white">Foydalanuvchi rolini o'zgartirasizmi?</h3>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  <strong className="text-gray-800 dark:text-gray-200">{pendingRoleChange.teacherName}</strong>
                  {' '}uchun rol{' '}
                  {pendingRoleChange.currentRole === 'center_admin' ? 'markaz administratori' : "o'qituvchi"}
                  {' '}dan{' '}
                  {pendingRoleChange.nextRole === 'center_admin' ? 'markaz administratori' : "o'qituvchi"}
                  {' '}ga o'zgaradi. Bu markaz va jamoa boshqaruvi ruxsatlariga darhol ta'sir qiladi.
                </p>
                {userActionError && (
                  <div className="mt-4 rounded-xl border border-error-200 bg-error-50 p-3 text-xs font-semibold text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400" role="alert">
                    {userActionError}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" disabled={pendingUserId === pendingRoleChange.id} onClick={() => setPendingRoleChange(null)} className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800">Bekor qilish</button>
              <button type="button" disabled={pendingUserId === pendingRoleChange.id} onClick={() => void confirmUserRoleChange()} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50">
                {pendingUserId === pendingRoleChange.id ? 'Saqlanmoqda…' : "Rolni o'zgartirish"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* PROFILE — the sidebar's profile card sets activeTab='profile' for
          every role; this used to have no destination here at all, so the
          click looked broken (main area just went blank). */}
      {currentTab === 'profile' && <TeacherProfile />}

      {/* MODAL 1: ADD B2B CENTER — portal to <body>: this page's root has
          animate-fade-in (a transform), which breaks position:fixed
          descendants' viewport anchoring (see PracticeSetup.tsx's identical
          fix for the full explanation). Applies to all 3 modals below. */}
      {isAddCenterOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 rounded-3xl max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">B2B hamkor markaz qo'shish</h3>
            {centerFormError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {centerFormError}
              </div>
            )}
            <form onSubmit={handleAddCenter} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Markaz nomi</label>
                <input
                  type="text"
                  required
                  value={centerName}
                  onChange={(e) => setCenterName(e.target.value)}
                  placeholder="masalan, Target Education Tashkent"
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                />
              </div>

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Shahar / Manzil</label>
                <input
                  type="text"
                  value={centerCity}
                  onChange={(e) => setCenterCity(e.target.value)}
                  placeholder="Toshkent, Farg'ona, Samarqand..."
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                />
              </div>

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Aloqa telefoni</label>
                <input
                  type="text"
                  required
                  value={centerPhone}
                  onChange={(e) => setCenterPhone(e.target.value)}
                  placeholder="+998 71 000 00 00"
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 font-mono text-gray-800 dark:text-white/90"
                />
              </div>

              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Telegram admin nomi</label>
                <input
                  type="text"
                  value={centerTelegram}
                  onChange={(e) => setCenterTelegram(e.target.value)}
                  placeholder="@center_admin"
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isAddingCenter}
                  onClick={() => {
                    setIsAddCenterOpen(false);
                    setCenterFormError(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-bold disabled:opacity-50"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isAddingCenter}
                  className="px-4 py-2 rounded-xl bg-purple-900 text-white font-bold disabled:opacity-50"
                >
                  {isAddingCenter ? 'Saqlanmoqda...' : 'B2B markazni saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <QuestionAuthoringModal
        isOpen={isAddGlobalQOpen}
        onClose={() => setIsAddGlobalQOpen(false)}
        scopeLabel="Platform savollar banki"
      />

      <DocumentUploadModal
        isOpen={isDocumentUploadOpen}
        onClose={() => setIsDocumentUploadOpen(false)}
        onSuccess={() => window.location.reload()}
      />
    </div>
  );
};
