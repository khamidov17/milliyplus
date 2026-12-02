import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/useApp';
import { SubjectId } from '../../types';
import { Plus, Users, Edit3, Trash2, UserPlus, Camera, X, AlertCircle, Loader2, Check, ImagePlus, Edit2, Upload } from 'lucide-react';
import { TeacherBulkImportModal } from './TeacherBulkImportModal';
import { UserPhoneSearch } from '../UserPhoneSearch';
import { TeacherAttendanceTracking } from './TeacherAttendanceTracking';
import { TeacherPaymentTracking } from './TeacherPaymentTracking';
import { TeacherGroupAnnouncements } from './TeacherGroupAnnouncements';
import { TeacherGroupMaterials } from './TeacherGroupMaterials';

// The group detail panel is one screen with five plain-language sections;
// a non-technical tutoring-centre teacher picks one by name, not by icon.
const GROUP_PANELS = [
  { id: 'students', label: "O'quvchilar" },
  { id: 'schedule', label: 'Dars va davomat' },
  { id: 'payments', label: "To'lovlar" },
  { id: 'announcements', label: "E'lonlar" },
  { id: 'materials', label: 'Materiallar' },
] as const;

type GroupPanelId = (typeof GROUP_PANELS)[number]['id'];

export const TeacherGroups: React.FC = () => {
  const {
    b2bGroups,
    createB2BGroup,
    updateB2BGroup,
    deleteB2BGroup,
    addStudentToGroup,
    removeStudentFromGroup,
    reassignStudentToGroup,
    uploadGroupCover,
    subjects,
    getSubjectInfo
  } = useApp();

  const [selectedGroupId, setSelectedGroupId] = useState<string>(b2bGroups[0]?.id ?? '');
  const activeGroup = b2bGroups.find((g) => g.id === selectedGroupId) ?? b2bGroups[0];

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupSubject, setNewGroupSubject] = useState<SubjectId>('mathematics');
  const [groupFormError, setGroupFormError] = useState<string | null>(null);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);
  const [studentPhone, setStudentPhone] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentTelegram, setStudentTelegram] = useState('');
  const [isAddingStudent, setIsAddingStudent] = useState(false);
  const [pendingDeleteGroupConfirm, setPendingDeleteGroupConfirm] = useState(false);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);
  const [pendingDeleteStudentId, setPendingDeleteStudentId] = useState<string | null>(null);
  const [isDeletingStudent, setIsDeletingStudent] = useState(false);

  const [reassignStudentId, setReassignStudentId] = useState<string | null>(null);
  const [reassignNewGroupId, setReassignNewGroupId] = useState('');
  const [isReassigning, setIsReassigning] = useState(false);

  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<GroupPanelId>('students');

  useEffect(() => {
    if (b2bGroups.length === 0) {
      if (selectedGroupId) setSelectedGroupId('');
      return;
    }
    if (!b2bGroups.some((group) => group.id === selectedGroupId)) {
      setSelectedGroupId(b2bGroups[0].id);
    }
  }, [b2bGroups, selectedGroupId]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setGroupFormError(null);
    setIsCreatingGroup(true);
    try {
      await createB2BGroup(newGroupName.trim(), newGroupSubject);
      setNewGroupName('');
      setIsCreateOpen(false);
    } catch (err) {
      setGroupFormError(err instanceof Error ? err.message : "Guruhni yaratib bo'lmadi.");
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const handleRename = async () => {
    if (!activeGroup || !renameValue.trim()) return;
    setActionError(null);
    try {
      await updateB2BGroup(activeGroup.id, renameValue.trim());
      setIsRenaming(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Guruh nomini o\'zgartirib bo\'lmadi.');
    }
  };

  const handleDeleteGroup = async () => {
    if (!activeGroup) return;
    if (!pendingDeleteGroupConfirm) {
      setPendingDeleteGroupConfirm(true);
      return;
    }
    setActionError(null);
    setIsDeletingGroup(true);
    try {
      await deleteB2BGroup(activeGroup.id);
      setSelectedGroupId('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Guruhni o\'chirib bo\'lmadi.');
    } finally {
      setIsDeletingGroup(false);
      setPendingDeleteGroupConfirm(false);
    }
  };

  const handleCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeGroup) return;
    setActionError(null);
    setIsUploadingCover(true);
    try {
      await uploadGroupCover(activeGroup.id, file);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Muqova rasmini yuklab bo\'lmadi.');
    } finally {
      setIsUploadingCover(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    if (!studentPhone.trim()) {
      setActionError('Telefon raqamini kiriting yoki qidiruvdan o\'quvchini tanlang.');
      return;
    }
    setActionError(null);
    setIsAddingStudent(true);
    try {
      await addStudentToGroup(activeGroup.id, studentPhone.trim(), studentName.trim() || 'O\'quvchi', studentTelegram.trim());
      setStudentPhone('');
      setStudentName('');
      setStudentTelegram('');
      setIsAddStudentOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'O\'quvchini qo\'shib bo\'lmadi.');
    } finally {
      setIsAddingStudent(false);
    }
  };

  const handleRemoveStudent = async (studentId: string) => {
    if (!activeGroup) return;
    if (pendingDeleteStudentId !== studentId) {
      setPendingDeleteStudentId(studentId);
      return;
    }
    setActionError(null);
    setIsDeletingStudent(true);
    try {
      await removeStudentFromGroup(activeGroup.id, studentId);
      setPendingDeleteStudentId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'O\'quvchini o\'chirib bo\'lmadi.');
    } finally {
      setIsDeletingStudent(false);
    }
  };

  const handleReassignStudent = async () => {
    if (!activeGroup || !reassignStudentId || !reassignNewGroupId) return;
    setActionError(null);
    setIsReassigning(true);
    try {
      await reassignStudentToGroup(activeGroup.id, reassignStudentId, reassignNewGroupId);
      setReassignStudentId(null);
      setReassignNewGroupId('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'O\'quvchini ko\'chirib bo\'lmadi.');
    } finally {
      setIsReassigning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-3xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600">Sinf boshqaruvi</p>
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">Guruhlarim</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">O'quvchilar, davomat, to'lovlar va materiallarni bitta joyda boshqaring.</p>
        </div>
        <button
          onClick={() => { setGroupFormError(null); setIsCreateOpen(true); }}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white transition hover:bg-brand-700"
        >
          <Plus className="w-4 h-4" /> Guruh yaratish
        </button>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {actionError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="lg:col-span-1 space-y-2">
          {b2bGroups.map((group) => {
            const isSelected = group.id === activeGroup?.id;
            const subject = getSubjectInfo(group.subjectId);
            return (
              <button
                key={group.id}
                onClick={() => {
                  setSelectedGroupId(group.id);
                  setIsRenaming(false);
                }}
                className={`w-full text-left p-3 rounded-2xl border transition-all overflow-hidden ${
                  isSelected ? 'bg-white dark:bg-gray-900 border-brand-700 dark:border-brand-700 shadow-sm ring-1 ring-brand-700 dark:ring-brand-700/20' : 'bg-gray-50 dark:bg-gray-800/60 border-gray-200 dark:border-gray-800 hover:bg-gray-50'
                }`}
              >
                <div
                  className="h-16 -m-3 mb-2 bg-cover bg-center"
                  style={{
                    backgroundImage: group.coverImageUrl ? `url(${group.coverImageUrl})` : undefined,
                    backgroundColor: group.coverImageUrl ? undefined : subject?.color ?? '#2B5B84'
                  }}
                />
                <span className="text-[10px] font-bold text-white px-2 py-0.5 rounded-full" style={{ backgroundColor: subject?.color || '#2B5B84' }}>
                  {subject?.name || group.subjectId}
                </span>
                <h4 className="font-bold text-xs text-gray-800 dark:text-white/90 line-clamp-1 mt-1">{group.name}</h4>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">{group.students?.length || 0} o'quvchi</p>
              </button>
            );
          })}
          {b2bGroups.length === 0 && (
            <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-5 text-center dark:border-gray-700 dark:bg-gray-900">
              <Users className="mx-auto mb-2 h-6 w-6 text-brand-500" />
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">Hozircha guruh yo'q</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Birinchi guruhingizni yuqoridagi tugma orqali yarating.</p>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-6 shadow-sm space-y-4">
          {activeGroup ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 dark:border-gray-800 pb-4">
                <div className="flex items-center gap-3">
                  <div>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingCover}
                      className="mb-2 px-3 py-1.5 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 text-gray-500 dark:text-gray-400 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      {isUploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                      Muqovani o'zgartirish
                    </button>
                    <div
                      className="w-16 h-16 rounded-2xl bg-cover bg-center border border-gray-200 dark:border-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400"
                      style={{
                        backgroundImage: activeGroup.coverImageUrl ? `url(${activeGroup.coverImageUrl})` : undefined,
                        backgroundColor: activeGroup.coverImageUrl ? undefined : getSubjectInfo(activeGroup.subjectId)?.color ?? '#2B5B84'
                      }}
                    >
                      {!activeGroup.coverImageUrl && <Camera className="w-6 h-6 text-white/60" />}
                    </div>
                  </div>
                  <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleCoverChange} />
                  <div>
                    {isRenaming ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="p-1.5 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-sm font-bold text-gray-800 dark:text-white/90"
                        />
                        <button onClick={handleRename} className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setIsRenaming(false)} className="p-1.5 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div>
                        <h2 className="font-serif font-bold text-xl text-gray-800 dark:text-white/90">{activeGroup.name}</h2>
                        <button
                          onClick={() => {
                            setRenameValue(activeGroup.name);
                            setIsRenaming(true);
                          }}
                          className="mt-1 px-2.5 py-1 rounded-lg bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 text-gray-500 dark:text-gray-400 text-xs font-bold flex items-center gap-1 transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Nomini o'zgartirish
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-gray-500 dark:text-gray-400">Yaratilgan sana: {new Date(activeGroup.createdAt).toLocaleDateString()}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <button
                    onClick={() => setIsAddStudentOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-brand-700 dark:bg-brand-700 hover:bg-gray-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <UserPlus className="w-4 h-4" /> O'quvchi qo'shish
                  </button>
                  <button
                    onClick={() => setIsBulkImportOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-brand-700 dark:bg-brand-700 hover:bg-gray-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Upload className="w-4 h-4" /> CSV import
                  </button>
                  <button
                    onClick={handleDeleteGroup}
                    disabled={isDeletingGroup}
                    className={`p-2 rounded-xl transition-colors ${
                      pendingDeleteGroupConfirm ? 'bg-rose-500 text-white' : 'bg-rose-50 hover:bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:text-rose-400'
                    } disabled:opacity-50`}
                    title={pendingDeleteGroupConfirm ? 'Tasdiqlash uchun qayta bosing' : 'Guruhni o\'chirish'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {pendingDeleteGroupConfirm && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-rose-900">"{activeGroup.name}" guruhini o'chirishni tasdiqlaysizmi?</span>
                    <div className="flex gap-2">
                      <button
                        onClick={handleDeleteGroup}
                        disabled={isDeletingGroup}
                        className="px-3 py-1 bg-rose-600 text-white text-xs font-bold rounded hover:bg-rose-700 transition-colors disabled:opacity-50"
                      >
                        {isDeletingGroup ? 'O\'chirilmoqda...' : 'O\'chirish'}
                      </button>
                      <button
                        onClick={() => setPendingDeleteGroupConfirm(false)}
                        disabled={isDeletingGroup}
                        className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-white/90 text-xs font-bold rounded hover:bg-gray-200 transition-colors disabled:opacity-50"
                      >
                        Bekor qilish
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-800 pb-3">
                {GROUP_PANELS.map((panel) => (
                  <button
                    key={panel.id}
                    onClick={() => setActivePanel(panel.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      activePanel === panel.id
                        ? 'bg-brand-500 dark:bg-brand-500 text-white'
                        : 'bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 text-gray-800 dark:text-white/90 hover:bg-gray-100'
                    }`}
                  >
                    {panel.label}
                  </button>
                ))}
              </div>

              {activePanel === 'schedule' && (
                <TeacherAttendanceTracking groupId={activeGroup.id} students={activeGroup.students ?? []} />
              )}
              {activePanel === 'payments' && (
                <TeacherPaymentTracking groupId={activeGroup.id} students={activeGroup.students ?? []} />
              )}
              {activePanel === 'announcements' && <TeacherGroupAnnouncements groupId={activeGroup.id} />}
              {activePanel === 'materials' && <TeacherGroupMaterials groupId={activeGroup.id} />}

              <div className={`space-y-2 ${activePanel === 'students' ? '' : 'hidden'}`}>
                {(activeGroup.students ?? []).map((student) => (
                  <div key={student.id} className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 flex items-center justify-between">
                    <div className="flex-1">
                      <p className="text-xs font-bold text-gray-800 dark:text-white/90">{student.name}</p>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 font-mono">{student.phoneNumber}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {reassignStudentId === student.id ? (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={reassignNewGroupId}
                            onChange={(e) => setReassignNewGroupId(e.target.value)}
                            className="text-[11px] p-1.5 rounded-lg bg-white border border-gray-300 dark:border-gray-700 dark:bg-white/[0.03]"
                          >
                            <option value="">Guruh tanlang...</option>
                            {b2bGroups.filter((g) => g.id !== activeGroup.id).map((g) => (
                              <option key={g.id} value={g.id}>{g.name}</option>
                            ))}
                          </select>
                          <button
                            onClick={handleReassignStudent}
                            disabled={isReassigning || !reassignNewGroupId}
                            className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => { setReassignStudentId(null); setReassignNewGroupId(''); }}
                            disabled={isReassigning}
                            className="p-1.5 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-100 transition-colors disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            onClick={() => setReassignStudentId(student.id)}
                            className="p-1.5 rounded-lg text-brand-700 dark:text-brand-400 hover:bg-gray-200/30 transition-colors"
                            title="Boshqa guruhga ko'chirish"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleRemoveStudent(student.id)}
                            disabled={isDeletingStudent}
                            className={`p-1.5 rounded-lg transition-colors disabled:opacity-50 ${
                              pendingDeleteStudentId === student.id
                                ? 'bg-rose-600 text-white hover:bg-rose-700'
                                : 'text-rose-600 hover:bg-rose-50'
                            }`}
                            title={pendingDeleteStudentId === student.id ? "O'chirishni tasdiqlash uchun qayta bosing" : "O'quvchini guruhdan chiqarish"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
                {(activeGroup.students ?? []).length === 0 && <p className="text-xs text-gray-400 dark:text-gray-500 italic">Bu guruhda hali o'quvchilar yo'q.</p>}
              </div>
            </>
          ) : (
            <div className="flex min-h-72 flex-col items-center justify-center px-6 text-center">
              <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10"><Users className="h-6 w-6" /></span>
              <h3 className="text-base font-bold text-gray-900 dark:text-white">Guruh tanlanmagan</h3>
              <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">Guruh yaratilgach, o'quvchilar va dars jarayonini shu yerda boshqarasiz.</p>
            </div>
          )}
        </div>
      </div>

      {isCreateOpen && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 sm:p-6 rounded-2xl sm:rounded-3xl w-full max-w-sm sm:max-w-md my-4 sm:my-0 space-y-4 shadow-2xl">
            <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">Yangi guruh yaratish</h3>
            {groupFormError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {groupFormError}
              </div>
            )}
            <form onSubmit={handleCreateGroup} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Guruh nomi</label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="masalan, Matematika Milliy Sertifikat 10-A"
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                />
              </div>
              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Fan</label>
                <select
                  value={newGroupSubject}
                  onChange={(e) => setNewGroupSubject(e.target.value as SubjectId)}
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.uzName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" disabled={isCreatingGroup} onClick={() => setIsCreateOpen(false)} className="px-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-bold disabled:opacity-50">
                  Bekor qilish
                </button>
                <button type="submit" disabled={isCreatingGroup} className="px-4 py-2 rounded-xl bg-brand-700 dark:bg-brand-700 text-white font-bold disabled:opacity-50 flex items-center gap-2">
                  {isCreatingGroup && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isCreatingGroup ? 'Yaratilmoqda...' : 'Guruh yaratish'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {isAddStudentOpen && activeGroup && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4 sm:p-6 rounded-2xl sm:rounded-3xl w-full max-w-sm sm:max-w-md my-4 sm:my-0 space-y-4 shadow-2xl">
            <h3 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">{activeGroup.name} guruhiga o'quvchi qo'shish</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Agar bu telefon raqamida allaqachon hisob mavjud bo'lsa, u ulanadi — dublikat yaratilmaydi.
            </p>
            {actionError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> {actionError}
              </div>
            )}
            <form onSubmit={handleAddStudent} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Telefon raqami (Majburiy)</label>
                <UserPhoneSearch
                  value={studentPhone}
                  onChange={setStudentPhone}
                  placeholder="+998 90 000 00 00 yoki ism bo'yicha qidiring"
                  onSelect={(user) => {
                    setStudentPhone(user.phoneNumber ?? '');
                    if (user.name && user.name !== '.') setStudentName(user.name);
                    if (user.telegramUsername) setStudentTelegram(user.telegramUsername);
                  }}
                />
              </div>
              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">O'quvchining to'liq ismi</label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="masalan, Jasur Umarov"
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                />
              </div>
              <div>
                <label className="block text-gray-500 dark:text-gray-400 font-bold mb-1">Telegram foydalanuvchi nomi (Ixtiyoriy)</label>
                <input
                  type="text"
                  value={studentTelegram}
                  onChange={(e) => setStudentTelegram(e.target.value)}
                  placeholder="@jasur_math"
                  className="w-full p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" disabled={isAddingStudent} onClick={() => setIsAddStudentOpen(false)} className="px-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-bold disabled:opacity-50">
                  Bekor qilish
                </button>
                <button type="submit" disabled={isAddingStudent} className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50">
                  {isAddingStudent && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isAddingStudent ? "Qo'shilmoqda..." : "O'quvchi qo'shish"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {activeGroup && (
        <TeacherBulkImportModal
          groupId={activeGroup.id}
          isOpen={isBulkImportOpen}
          onClose={() => setIsBulkImportOpen(false)}
          onSuccess={() => {
            // Reload group to show new students
            setSelectedGroupId(activeGroup.id);
          }}
        />
      )}
    </div>
  );
};
