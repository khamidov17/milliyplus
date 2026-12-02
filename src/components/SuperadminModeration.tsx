import React, { useState, useEffect } from 'react';
import { Shield, AlertTriangle, Trash2, RefreshCw, Loader2, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';

interface QuestionReport {
  id: string;
  questionId: string;
  questionText: string;
  reportedBy: string;
  reason: string;
  flaggedAt: string;
  count: number;
}

interface SuspendedAccount {
  id: string;
  name: string;
  role: string;
  suspendedAt: string;
}

interface SuperadminModerationProps {
  onIssueCountChange?: (count: number) => void;
}

export const SuperadminModeration: React.FC<SuperadminModerationProps> = ({ onIssueCountChange }) => {
  const [reports, setReports] = useState<QuestionReport[]>([]);
  const [suspended, setSuspended] = useState<SuspendedAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingActionId, setPendingActionId] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [reportsData, suspendedData] = await Promise.all([
        api.get<{ items: QuestionReport[] }>('/api/superadmin/question-reports'),
        api.get<{ items: SuspendedAccount[] }>('/api/superadmin/suspended-accounts'),
      ]);

      setReports(reportsData.items || []);
      setSuspended(suspendedData.items || []);
      onIssueCountChange?.((reportsData.items?.length ?? 0) + (suspendedData.items?.length ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error loading moderation data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount; fetchData is recreated every render, so depending on it would refetch in a loop
  }, []);

  const handleResolveReport = async (reportId: string) => {
    try {
      setError(null);
      setPendingActionId(reportId);
      await api.patch(`/api/superadmin/question-reports/${reportId}`, { resolved: true });
      setReports((current) => {
        const next = current.filter((report) => report.id !== reportId);
        onIssueCountChange?.(next.length + suspended.length);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bayonnomani yopib bo\'lmadi.');
    } finally {
      setPendingActionId(null);
    }
  };

  const handleRestoreAccount = async (accountId: string, role: string) => {
    try {
      setError(null);
      setPendingActionId(accountId);
      const endpoint = role === 'student' ? `/api/superadmin/students/${accountId}/suspend` : `/api/superadmin/teachers/${accountId}/suspend`;
      await api.patch(endpoint, { suspended: false });
      setSuspended((current) => {
        const next = current.filter((account) => account.id !== accountId);
        onIssueCountChange?.(reports.length + next.length);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hisobni tiklab bo\'lmadi.');
    } finally {
      setPendingActionId(null);
    }
  };

  if (loading) {
    return <div className="text-center py-8 text-gray-500 dark:text-gray-400">Yuklanimoqda...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
        <Shield className="w-5 h-5 text-error-600 dark:text-error-500" />
        <div><h2 className="font-serif font-bold text-lg text-gray-800 dark:text-white/90">Tahliliy nazorat</h2><p className="text-xs text-gray-500 dark:text-gray-400">Faqat amaliy javob talab qiladigan holatlar.</p></div>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${reports.length + suspended.length > 0 ? 'bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-200' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-200'}`}>
          {reports.length + suspended.length > 0 ? <AlertTriangle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {reports.length + suspended.length > 0 ? `${reports.length + suspended.length} ta ochiq` : 'Hammasi joyida'}
        </span>
      </div>

      {error && (
        <div className="flex flex-wrap items-center gap-2 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-600" role="alert">
          <span className="flex-1">{error}</span>
          <button type="button" disabled={pendingActionId !== null} onClick={() => void fetchData()} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Qayta urinish</button>
        </div>
      )}

      {/* Flagged Questions */}
      <div className="space-y-3">
        <h3 className="font-bold text-sm text-gray-800 dark:text-white/90 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-error-600 dark:text-error-500" />
          Bayonnomaga olingan savollar ({reports.length})
        </h3>

        {reports.length === 0 ? (
          <div className="p-4 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-center text-xs text-gray-500 dark:text-gray-400">
            Bayonnoma qilingan savollar yo'q ✓
          </div>
        ) : (
          <div className="space-y-2">
            {reports.map((report) => (
              <div key={report.id} className="p-4 rounded-xl bg-warning-50 dark:bg-warning-500/15 border border-warning-200 dark:border-warning-500/30">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 space-y-1">
                    <p className="text-xs font-bold text-warning-600 dark:text-warning-500 line-clamp-2">{report.questionText}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      <span className="font-medium">Sabab:</span> {report.reason}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      <span className="font-medium">Axborot berdi:</span> {report.reportedBy}
                    </p>
                  </div>
                  <button
                    onClick={() => handleResolveReport(report.id)}
                    disabled={pendingActionId !== null}
                    className="px-3 py-1 rounded-lg bg-warning-600 dark:bg-warning-600 text-white text-xs font-bold hover:bg-warning-700 transition-colors whitespace-nowrap"
                  >
                    {pendingActionId === report.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Yopish'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Suspended Accounts */}
      <div className="space-y-3 pt-4 border-t border-gray-200 dark:border-gray-800">
        <h3 className="font-bold text-sm text-gray-800 dark:text-white/90 flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-error-600 dark:text-error-500" />
          Vaqtincha bloklangan hisoblar ({suspended.length})
        </h3>

        {suspended.length === 0 ? (
          <div className="p-4 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-center text-xs text-gray-500 dark:text-gray-400">
            Vaqtincha bloklangan hisoblar yo'q ✓
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="text-left py-3 px-4 font-bold text-xs uppercase text-gray-500 dark:text-gray-400">Ism</th>
                  <th className="text-left py-3 px-4 font-bold text-xs uppercase text-gray-500 dark:text-gray-400">Rol</th>
                    <th className="text-left py-3 px-4 font-bold text-xs uppercase text-gray-500 dark:text-gray-400">Bloklangan vaqti</th>
                  <th className="text-center py-3 px-4 font-bold text-xs uppercase text-gray-500 dark:text-gray-400">Harakat</th>
                </tr>
              </thead>
              <tbody>
                {suspended.map((account) => (
                  <tr key={account.id} className="border-b border-gray-200 dark:border-gray-800 hover:bg-warning-50">
                    <td className="py-3 px-4 font-medium text-gray-800 dark:text-white/90">{account.name}</td>
                    <td className="py-3 px-4 text-xs text-gray-500 dark:text-gray-400">{account.role}</td>
                    <td className="py-3 px-4 text-xs text-gray-500 dark:text-gray-400">
                      {new Date(account.suspendedAt).toLocaleDateString('uz-UZ')}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        onClick={() => handleRestoreAccount(account.id, account.role)}
                        disabled={pendingActionId !== null}
                        className="px-3 py-1 rounded-lg bg-success-500 dark:bg-success-500 text-white text-xs font-bold hover:bg-success-600 transition-colors"
                      >
                        {pendingActionId === account.id ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : 'Tiklash'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
