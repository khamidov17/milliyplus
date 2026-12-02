import React, { useCallback, useEffect, useState } from 'react';
import { NotebookPen, Sparkles, RefreshCw, AlertCircle, Lightbulb, TrendingDown, Clock3 } from 'lucide-react';
import { api } from '../lib/api';

interface StudyPlanTopic {
  topicId: string;
  topicName: string;
  subjectName: string;
  accuracy: number;
  attempted: number;
  suggestion: string | null;
}

interface StudyPlanResponse {
  overallSummary: string | null;
  topics: StudyPlanTopic[];
  generatedAt: string | null;
  stale: boolean;
  hasEnoughData: boolean;
}

/**
 * Study Plan is personalized AI feedback, NOT a practice launcher — it has
 * no "start practicing" buttons anywhere. It shows real weak topics (from
 * actual mistakes across every subject) and Gemini-generated suggestions
 * for what to review, sourced from GET /api/study-plan. Solving questions
 * happens in Question Bank / Course Challenge / Mock Tests, not here.
 */
export const StudyPlan: React.FC = () => {
  const [plan, setPlan] = useState<StudyPlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback((refresh: boolean) => {
    setError(null);
    if (refresh) setRefreshing(true);
    api
      .get<StudyPlanResponse>(`/api/study-plan${refresh ? '?refresh=1' : ''}`)
      .then((res) => setPlan(res))
      .catch((err) => setError(err instanceof Error ? err.message : "O'quv rejangizni yuklab bo'lmadi."))
      .finally(() => setRefreshing(false));
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const generatedLabel = plan?.generatedAt
    ? new Date(plan.generatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : null;

  return (
    <div className="space-y-6 animate-fade-in pb-12 max-w-3xl mx-auto">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-gray-800 dark:text-white/90 flex items-center gap-2">
            <NotebookPen className="w-5 h-5 text-brand-500 dark:text-brand-400" /> O'quv rejasi
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Haqiqiy mashq tarixingizga asoslangan shaxsiy tavsiyalar — bu yerda test yo'q, faqat keyingi qadamlar.
          </p>
        </div>
        {plan?.hasEnoughData && (
          <button
            onClick={() => load(true)}
            disabled={refreshing}
            className="shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-500 text-xs font-bold text-gray-800 dark:text-white/90 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
        )}
      </div>

      {plan === null && !error && (
        <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 p-10 text-center">
          <div className="w-8 h-8 mx-auto border-3 border-gray-200 dark:border-gray-800 border-t-[#2563EB] rounded-full animate-spin mb-3" />
          <p className="text-xs text-gray-500 dark:text-gray-400 font-semibold">Mashq tarixingiz tahlil qilinmoqda…</p>
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-rose-800">O'quv rejangizni yuklab bo'lmadi</p>
            <p className="text-xs text-rose-700 mt-0.5">{error}</p>
            <button onClick={() => load(false)} className="mt-2 text-xs font-bold text-rose-800 underline">
              Qayta urinish
            </button>
          </div>
        </div>
      )}

      {plan && !plan.hasEnoughData && (
        <div className="bg-white dark:bg-gray-900 rounded-3xl border border-gray-200 dark:border-gray-800 p-10 text-center space-y-2">
          <Sparkles className="w-8 h-8 text-brand-500 dark:text-brand-400 mx-auto" />
          <p className="text-sm font-bold text-gray-800 dark:text-white/90">Hozircha mashq tarixi yetarli emas</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
            Savollar bankida yoki Kurs sinovida yana bir nechta savol yeching — yetarlicha savolga javob
            berganingizdan so'ng, shaxsiy tavsiyalaringiz shu yerda paydo bo'ladi.
          </p>
        </div>
      )}

      {plan && plan.hasEnoughData && (
        <>
          {plan.stale && (
            <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              Hozir yangilab bo'lmadi — so'nggi yaratilgan reja ko'rsatilmoqda.
            </div>
          )}

          <div className="bg-gradient-to-br from-white dark:from-gray-900 to-gray-50 dark:to-gray-800 rounded-3xl border border-gray-200 dark:border-gray-800 p-6 shadow-sm">
            <div className="flex items-center gap-2 text-brand-500 dark:text-brand-400 text-xs font-bold uppercase tracking-wider mb-2">
              <Sparkles className="w-4 h-4" />
              AI tahlili
            </div>
            <p className="text-sm text-gray-800 dark:text-white/90 leading-relaxed font-medium">{plan.overallSummary}</p>
            {generatedLabel && (
              <p className="text-[10px] text-gray-400 dark:text-gray-500 font-semibold mt-3 flex items-center gap-1">
                <Clock3 className="w-3 h-3" /> Yaratilgan sana: {generatedLabel}
              </p>
            )}
          </div>

          {plan.topics.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold text-gray-800 dark:text-white/90 flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-brand-500 dark:text-brand-400" /> Takrorlash kerak bo'lgan mavzular
              </h3>
              {plan.topics.map((topic) => (
                <div key={topic.topicId} className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <p className="text-xs font-semibold text-brand-500 dark:text-brand-400 uppercase tracking-wide">{topic.subjectName}</p>
                      <h4 className="text-sm font-extrabold text-gray-800 dark:text-white/90">{topic.topicName}</h4>
                    </div>
                    <span className="shrink-0 text-xs font-extrabold px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                      {topic.accuracy}% aniqlik
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 font-medium mb-2">{topic.attempted} ta savolga javob berilgan</p>
                  {topic.suggestion && (
                    <div className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800 rounded-xl p-3">
                      <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span className="font-medium">{topic.suggestion}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
