import React, { useEffect, useState } from 'react';
import { HardDrive, Users, TrendingUp, Zap, Clock, AlertTriangle } from 'lucide-react';
import { api } from '../../lib/api';

interface TierInfo {
  centerId: string;
  tier: {
    tier: string;
    max_students_allowed: number;
    max_teachers_allowed: number;
    storage_limit_gb: number;
    api_rps_limit: number;
    concurrent_request_limit: number;
    can_bulk_upload: boolean;
    can_schedule_reports: boolean;
    can_api_access: boolean;
    max_api_tokens: number;
    students_overage_used?: number;
    teachers_overage_used?: number;
    max_students_overage?: number;
    max_teachers_overage?: number;
  };
  usage: {
    teachers: number;
    students: number;
    groups: number;
    storageGb: number;
  };
  limits: {
    maxTeachers: number;
    maxStudents: number;
    maxStorageGb: number;
    apiRpsLimit: number;
    concurrentLimit: number;
  };
  features: {
    bulkUpload: boolean;
    scheduleReports: boolean;
    apiAccess: boolean;
    maxApiTokens: number;
  };
}

export const CenterAdminStats: React.FC = () => {
  const [tierInfo, setTierInfo] = useState<TierInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchTier = async () => {
      try {
        setTierInfo(await api.get<TierInfo>('/api/b2b/tier'));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Statistika yuklashda xato');
      } finally {
        setIsLoading(false);
      }
    };

    fetchTier();
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="p-4 bg-gray-50 dark:bg-gray-800 rounded-lg animate-pulse h-20" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !tierInfo) {
    return null;
  }

  const getTierColor = (tier: string) => {
    switch (tier) {
      case 'starter':
        return { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-900', badge: 'bg-emerald-100 text-emerald-800' };
      case 'professional':
        return { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-900', badge: 'bg-blue-100 text-blue-800' };
      case 'enterprise':
        return { bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-900', badge: 'bg-purple-100 text-purple-800' };
      default:
        return { bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-900', badge: 'bg-gray-100 text-gray-800' };
    }
  };

  const getTierLabel = (tier: string) => {
    switch (tier) {
      case 'starter':
        return 'Starter';
      case 'professional':
        return 'Professional';
      case 'enterprise':
        return 'Enterprise';
      default:
        return tier;
    }
  };

  const getUsagePercent = (used: number, limit: number) => {
    if (limit === 0) return 0;
    return Math.round((used / limit) * 100);
  };

  const getUsageColor = (percent: number) => {
    if (percent >= 90) return 'bg-red-500';
    if (percent >= 70) return 'bg-yellow-500';
    return 'bg-emerald-500';
  };

  const colors = getTierColor(tierInfo.tier.tier);
  const studentPercent = getUsagePercent(tierInfo.usage.students, tierInfo.limits.maxStudents);
  const teacherPercent = getUsagePercent(tierInfo.usage.teachers, tierInfo.limits.maxTeachers);
  const storagePercent = getUsagePercent(tierInfo.usage.storageGb, tierInfo.limits.maxStorageGb);

  const studentOverage = (tierInfo.tier.students_overage_used ?? 0);
  const teacherOverage = (tierInfo.tier.teachers_overage_used ?? 0);
  const maxStudentOverage = tierInfo.tier.max_students_overage || 50;
  const maxTeacherOverage = tierInfo.tier.max_teachers_overage || 5;

  return (
    <div className="space-y-6">
      {/* Tier Badge */}
      <div className={`p-6 rounded-lg border ${colors.bg} ${colors.border}`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-lg text-gray-800 dark:text-white/90">Markazning Paket</h3>
          <span className={`px-3 py-1 rounded-full text-xs font-black border ${colors.badge}`}>
            {getTierLabel(tierInfo.tier.tier)}
          </span>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">Sizning o'quv markazining resurslar va limitlari</p>
      </div>

      {/* Main Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <Users className="w-4 h-4 text-error-700 dark:text-error-500" />
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">O'quvchilar</span>
          </div>
          <p className="text-2xl font-black text-gray-800 dark:text-white/90">{tierInfo.usage.students}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Limit: {tierInfo.limits.maxStudents}</p>
        </div>

        <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <TrendingUp className="w-4 h-4 text-brand-700 dark:text-brand-400" />
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">O'qituvchilar</span>
          </div>
          <p className="text-2xl font-black text-gray-800 dark:text-white/90">{tierInfo.usage.teachers}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Limit: {tierInfo.limits.maxTeachers}</p>
        </div>

        <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <HardDrive className="w-4 h-4 text-purple-600" />
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">Storage</span>
          </div>
          <p className="text-2xl font-black text-gray-800 dark:text-white/90">{tierInfo.usage.storageGb}GB</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Limit: {tierInfo.limits.maxStorageGb}GB</p>
        </div>

        <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <Zap className="w-4 h-4 text-yellow-600" />
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">API Limit</span>
          </div>
          <p className="text-2xl font-black text-gray-800 dark:text-white/90">{tierInfo.limits.apiRpsLimit}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">RPS</p>
        </div>
      </div>

      {/* Usage Bars */}
      <div className="space-y-4">
        {/* Students */}
        <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold text-gray-600 dark:text-gray-300">O'quvchilar Foydalanishi</label>
            <span className={`text-xs font-bold ${studentPercent >= 90 ? 'text-red-600' : 'text-gray-500 dark:text-gray-400'}`}>
              {tierInfo.usage.students} / {tierInfo.limits.maxStudents}
            </span>
          </div>
          <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden mb-2">
            <div
              className={`h-full ${getUsageColor(studentPercent)} transition-all`}
              style={{ width: `${Math.min(studentPercent, 100)}%` }}
            />
          </div>
          {studentOverage > 0 && (
            <p className="text-xs text-amber-600 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              Qo'shimcha {studentOverage}/{maxStudentOverage} o'quvchi qo'shildi
            </p>
          )}
        </div>

        {/* Teachers */}
        <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold text-gray-600 dark:text-gray-300">O'qituvchilar Foydalanishi</label>
            <span className={`text-xs font-bold ${teacherPercent >= 90 ? 'text-red-600' : 'text-gray-500 dark:text-gray-400'}`}>
              {tierInfo.usage.teachers} / {tierInfo.limits.maxTeachers}
            </span>
          </div>
          <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden mb-2">
            <div
              className={`h-full ${getUsageColor(teacherPercent)} transition-all`}
              style={{ width: `${Math.min(teacherPercent, 100)}%` }}
            />
          </div>
          {teacherOverage > 0 && (
            <p className="text-xs text-amber-600 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              Qo'shimcha {teacherOverage}/{maxTeacherOverage} o'qituvchi qo'shildi
            </p>
          )}
        </div>

        {/* Storage */}
        <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-bold text-gray-600 dark:text-gray-300">Storage Foydalanishi</label>
            <span className={`text-xs font-bold ${storagePercent >= 90 ? 'text-red-600' : 'text-gray-500 dark:text-gray-400'}`}>
              {tierInfo.usage.storageGb} / {tierInfo.limits.maxStorageGb} GB
            </span>
          </div>
          <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
            <div
              className={`h-full ${getUsageColor(storagePercent)} transition-all`}
              style={{ width: `${Math.min(storagePercent, 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Features */}
      <div className="p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg">
        <p className="text-xs font-bold text-gray-600 dark:text-gray-300 mb-3">Mavjud Xususiyatlar</p>
        <div className="grid grid-cols-2 gap-3">
          <div className={`flex items-center gap-2 text-xs ${tierInfo.features.bulkUpload ? 'text-emerald-700' : 'text-gray-400 dark:text-gray-500'}`}>
            <div className={`w-3 h-3 rounded border ${tierInfo.features.bulkUpload ? 'bg-emerald-500 border-emerald-500' : 'border-gray-300 dark:border-gray-700'}`} />
            Bulk yuklash
          </div>
          <div className={`flex items-center gap-2 text-xs ${tierInfo.features.scheduleReports ? 'text-emerald-700' : 'text-gray-400 dark:text-gray-500'}`}>
            <div className={`w-3 h-3 rounded border ${tierInfo.features.scheduleReports ? 'bg-emerald-500 border-emerald-500' : 'border-gray-300 dark:border-gray-700'}`} />
            Statistika va Hisobotlar
          </div>
          <div className={`flex items-center gap-2 text-xs ${tierInfo.features.apiAccess ? 'text-emerald-700' : 'text-gray-400 dark:text-gray-500'}`}>
            <div className={`w-3 h-3 rounded border ${tierInfo.features.apiAccess ? 'bg-emerald-500 border-emerald-500' : 'border-gray-300 dark:border-gray-700'}`} />
            API kirish
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <Clock className="w-3 h-3" />
            Qo'llaniladigan Tokenlar: {tierInfo.features.maxApiTokens}
          </div>
        </div>
      </div>

      {/* Warnings */}
      {(studentPercent >= 80 || teacherPercent >= 80 || storagePercent >= 80 || studentOverage > 0 || teacherOverage > 0) && (
        <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-yellow-600 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-bold text-yellow-900">E'tibor bering</p>
              <ul className="text-xs text-yellow-800 mt-1 space-y-1">
                {studentPercent >= 80 && <li>• O'quvchi limitiga yaqinlashyapti</li>}
                {teacherPercent >= 80 && <li>• O'qituvchi limitiga yaqinlashyapti</li>}
                {storagePercent >= 80 && <li>• Storage limitiga yaqinlashyapti</li>}
                {studentOverage > 0 && <li>• Qo'shimcha {studentOverage} o'quvchi (overage) foydalanmoqda</li>}
                {teacherOverage > 0 && <li>• Qo'shimcha {teacherOverage} o'qituvchi (overage) foydalanmoqda</li>}
              </ul>
              <p className="text-xs text-yellow-800 mt-2">Paketni yukshatirish uchun platform superadminga murojaat qiling.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
