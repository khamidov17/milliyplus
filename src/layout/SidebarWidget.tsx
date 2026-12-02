import { useApp } from "../context/useApp";

const ROLE_LABELS: Record<string, string> = {
  teacher: "O'qituvchi",
  center_admin: "Markaz admini",
  superadmin: "Superadmin",
};

/**
 * The signed-in user's card at the foot of the sidebar (design: avatar, name,
 * one line under it). Students get today's goal progress on that line;
 * staff get their role.
 */
export default function SidebarWidget({ collapsed = false }: { collapsed?: boolean }) {
  const { userRole, userProfile, telegramUser } = useApp();
  const name = userProfile?.name || telegramUser?.name || "Foydalanuvchi";
  const avatarEmoji = userProfile?.avatarEmoji || telegramUser?.avatarEmoji;
  const avatarUrl = userProfile?.avatar || telegramUser?.avatar;
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?";

  const isStudent = userRole === "student";
  const goal = userProfile?.dailyGoal || 0;
  const done = userProfile?.todayQuestionsSolved || 0;
  const pct = goal > 0 ? Math.min(100, Math.round((done / goal) * 100)) : 0;

  return (
    <div
      className={`neu-raised mb-6 flex shrink-0 items-center gap-3 rounded-[20px] dark:border dark:border-gray-800 dark:bg-gray-900 ${
        collapsed ? "justify-center p-2" : "p-4"
      }`}
    >
      <span
        className="neu-inset-sm flex h-[42px] w-[42px] shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-bold text-success-700 dark:bg-success-500/15 dark:text-success-400"
        title={collapsed ? name : undefined}
      >
        {avatarEmoji ? (
          <span aria-hidden="true" className="text-xl leading-none">{avatarEmoji}</span>
        ) : avatarUrl ? (
          <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden="true">{initials}</span>
        )}
      </span>
      {!collapsed && (
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-gray-900 dark:text-white">{name}</span>
          {isStudent && goal > 0 ? (
            <>
              <span className="truncate text-[13px] text-gray-500 dark:text-gray-400">
                Bugun: {done}/{goal} savol
              </span>
              <span
                className="neu-inset-sm mt-1.5 block h-1.5 w-full overflow-hidden rounded-full dark:bg-gray-800"
                role="progressbar"
                aria-label="Bugungi maqsad"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span className="block h-full rounded-full bg-success-500 transition-[width] duration-500 ease-out" style={{ width: `${pct}%` }} />
              </span>
            </>
          ) : (
            userRole &&
            ROLE_LABELS[userRole] && (
              <span className="truncate text-[13px] text-gray-500 dark:text-gray-400">{ROLE_LABELS[userRole]}</span>
            )
          )}
        </div>
      )}
    </div>
  );
}
