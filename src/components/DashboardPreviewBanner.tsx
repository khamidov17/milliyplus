import React from 'react';
import { Eye, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useApp } from '../context/useApp';

const ROLE_LABELS: Record<string, string> = {
  student: "O'quvchi (B2C)",
  teacher: "O'qituvchi portali (B2B)",
  center_admin: 'Markaz admini (B2B)',
  superadmin: 'Superadmin',
};

/**
 * Shown whenever a superadmin is previewing another role's dashboard UI —
 * makes it unmistakable this isn't their real account view, and that
 * everything shown here is empty/masked, not real student data (see
 * enterDashboardPreview in AppContext.tsx).
 */
export const DashboardPreviewBanner: React.FC = () => {
  const { isDashboardPreview, userRole, exitDashboardPreview } = useApp();
  const navigate = useNavigate();

  if (!isDashboardPreview) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-10 items-center justify-between gap-3 bg-purple-900 px-4 py-2 text-xs font-bold text-white"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Eye aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="truncate sm:whitespace-normal">
          Andoza ko'rinish: {ROLE_LABELS[userRole] ?? userRole} — haqiqiy ma'lumotlar yashirilgan, server amallari bloklangan
        </span>
      </span>
      <button
        type="button"
        onClick={() => {
          exitDashboardPreview();
          navigate('/');
        }}
        className="flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-purple-900"
      >
        <X aria-hidden="true" className="h-3.5 w-3.5" />
        Chiqish
      </button>
    </div>
  );
};
