import React, { useEffect, useState } from 'react';
import { Search, X, BookOpen, Sparkles, ArrowRight } from 'lucide-react';
import { useApp } from '../context/useApp';
import { useIsB2C } from '../hooks/useProductMode';
import { SubjectId } from '../types';
import { MathText } from './MathText';

export const SearchModal: React.FC = () => {
  const { isSearchOpen, setIsSearchOpen, setActiveTab, setPracticePreset, subjects, allQuestions, userProfile, userRole, getSubjectInfo } = useApp();
  const isB2C = useIsB2C();
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!isSearchOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSearchOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isSearchOpen, setIsSearchOpen]);

  if (!isSearchOpen) return null;

  const normalized = searchTerm.toLowerCase().trim();

  // In b2c every account is a learner, so enrolment scopes search regardless
  // of the role claim — a stale non-student role must not widen it.
  const searchableSubjects = isB2C || userRole === 'student'
    ? subjects.filter((subject) => userProfile.enrolledSubjects.includes(subject.id))
    : subjects;
  const searchableSubjectIds = new Set(searchableSubjects.map((subject) => subject.id));

  // Search results
  const matchingSubjects = searchableSubjects.filter(
    (s) => s.name.toLowerCase().includes(normalized) || s.uzName.toLowerCase().includes(normalized) || s.description.toLowerCase().includes(normalized)
  );

  const matchingTopics: { topicName: string; subjectName: string; subjectId: SubjectId; topicId: string }[] = [];
  searchableSubjects.forEach((subject) => {
    subject.topics.forEach((topic) => {
      if (
        topic.name.toLowerCase().includes(normalized) ||
        topic.description.toLowerCase().includes(normalized) ||
        topic.subtopics.some((st) => st.toLowerCase().includes(normalized))
      ) {
        matchingTopics.push({
          topicName: topic.name,
          subjectName: subject.name,
          subjectId: subject.id,
          topicId: topic.id
        });
      }
    });
  });

  const matchingQuestions = allQuestions.filter(
    (q) =>
      searchableSubjectIds.has(q.subjectId) &&
      q.questionText.toLowerCase().includes(normalized) ||
      (q.questionUzText && q.questionUzText.toLowerCase().includes(normalized)) ||
      (q.explanation && q.explanation.toLowerCase().includes(normalized))
  );

  const handleSelectSubject = (subjectId: SubjectId) => {
    setPracticePreset({ subjectId });
    setActiveTab('practice');
    setIsSearchOpen(false);
  };

  const handleSelectTopic = (subjectId: SubjectId, topicId: string) => {
    setPracticePreset({ subjectId, topicId });
    setActiveTab('practice');
    setIsSearchOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-gray-800/60 dark:bg-gray-950/70 backdrop-blur-sm animate-fade-in" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsSearchOpen(false); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="global-search-title" className="w-full max-w-2xl neu-modal dark:bg-gray-900 rounded-[28px] dark:border dark:border-gray-800 overflow-hidden flex flex-col max-h-[80vh]">
        {/* Search Header Input */}
        <div className="mx-4 mt-4 px-4 py-3 rounded-[18px] neu-inset flex items-center gap-3 focus-within:outline-2 focus-within:outline-brand-500 focus-within:outline-offset-[-2px] dark:bg-gray-800">
          <Search className="w-5 h-5 text-brand-500 dark:text-brand-400" />
          <h2 id="global-search-title" className="sr-only">Platforma bo'ylab qidiruv</h2>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Fanlar, mavzular, savollar, formulalarni qidiring..."
            aria-label="Qidiruv matni"
            className="flex-1 bg-transparent text-gray-800 dark:text-white/90 placeholder-gray-500 outline-none text-base font-medium"
            autoFocus
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              aria-label="Qidiruvni tozalash"
              className="p-1 rounded-full neu-raised-sm active:neu-inset-sm text-gray-500 dark:text-gray-400 dark:bg-gray-700 transition-shadow"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => setIsSearchOpen(false)}
            aria-label="Qidiruvni yopish"
            className="px-2.5 py-1 text-xs font-semibold rounded-lg neu-raised-sm active:neu-inset-sm dark:bg-gray-700 text-gray-800 dark:text-white/90 transition-shadow"
          >
            ESC
          </button>
        </div>

        {/* Results Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-6">
          {normalized === '' ? (
            <div className="py-8 text-center text-gray-500 dark:text-gray-400 space-y-2">
              <Sparkles className="w-8 h-8 text-gray-500 dark:text-gray-500 mx-auto animate-pulse" />
              <p className="text-sm font-medium">Milliy Sertifikat fanlari, mavzulari yoki formulalarini qidirish uchun yozing</p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {searchableSubjects.flatMap((subject) => subject.topics.slice(0, 1)).slice(0, 4).map((topic) => (
                  <button
                    key={topic.id}
                    onClick={() => setSearchTerm(topic.name)}
                    className="px-3 py-1 rounded-full neu-raised-sm active:neu-inset-sm dark:bg-gray-800 dark:border dark:border-gray-800 text-xs text-brand-500 dark:text-brand-400 font-medium transition-shadow"
                  >
                    {topic.name}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Matching Subjects */}
              {matchingSubjects.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">Fanlar</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {matchingSubjects.map((sub) => (
                      <button
                        key={sub.id}
                        onClick={() => handleSelectSubject(sub.id)}
                        className="p-3 rounded-[16px] neu-raised-sm active:neu-inset-sm dark:border dark:border-gray-800 dark:bg-gray-800 hover:outline-1 hover:outline-brand-500/40 hover:outline-offset-[-1px] dark:hover:border-brand-500 text-left transition-all flex items-center justify-between group"
                      >
                        <div>
                          <p className="text-sm font-bold text-gray-800 dark:text-white/90">{sub.name} ({sub.uzName})</p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">{sub.topics.length} ta mavzu • {sub.totalQuestions} ta savol</p>
                        </div>
                        <ArrowRight className="w-4 h-4 text-brand-500 dark:text-brand-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Topics */}
              {matchingTopics.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">Mavzular va bo'limlar</h4>
                  <div className="space-y-2">
                    {matchingTopics.slice(0, 6).map((tp) => (
                      <button
                        key={tp.topicId}
                        onClick={() => handleSelectTopic(tp.subjectId, tp.topicId)}
                        className="w-full p-3 rounded-[16px] neu-raised-sm active:neu-inset-sm dark:border dark:border-gray-800 dark:bg-gray-900 hover:outline-1 hover:outline-brand-500/40 hover:outline-offset-[-1px] text-left transition-all flex items-center justify-between group"
                      >
                        <div className="flex items-center gap-3">
                          <BookOpen className="w-4 h-4 text-brand-500 dark:text-brand-400" />
                          <div>
                            <p className="text-sm font-semibold text-gray-800 dark:text-white/90">{tp.topicName}</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">{tp.subjectName}</p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-brand-500 dark:text-brand-400 group-hover:underline flex items-center gap-1">
                          Mavzuni mashq qilish <ArrowRight className="w-3 h-3" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Questions */}
              {matchingQuestions.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">Savollar ({matchingQuestions.length})</h4>
                  <div className="space-y-2">
                    {matchingQuestions.slice(0, 5).map((q) => (
                      <button
                        key={q.id}
                        onClick={() => handleSelectTopic(q.subjectId, q.topicId)}
                        className="w-full p-3 rounded-[16px] neu-raised-sm active:neu-inset-sm dark:border dark:border-gray-800 dark:bg-gray-900 hover:outline-1 hover:outline-brand-500/40 hover:outline-offset-[-1px] text-left transition-all"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md neu-inset-sm dark:bg-gray-700/30 text-brand-500 dark:text-brand-400">
                            {getSubjectInfo(q.subjectId).name}{q.difficulty ? ` • ${q.difficulty}` : ''}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-gray-800 dark:text-white/90 line-clamp-2"><MathText text={q.questionText} /></p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchingSubjects.length === 0 && matchingTopics.length === 0 && matchingQuestions.length === 0 && (
                <div className="py-12 text-center text-gray-500 dark:text-gray-400">
                  <p className="text-base font-semibold">"{searchTerm}" bo'yicha natija topilmadi</p>
                  <p className="text-xs mt-1">Matematika, Fizika, Algebra, Mexanika yoki Organik kimyo bo'yicha qidirib ko'ring.</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
