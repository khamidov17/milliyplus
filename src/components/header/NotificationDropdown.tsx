import { Award, Bell, Calendar, Check, Flame, Target, X } from "lucide-react";
import { useState } from "react";
import { useApp } from "../../context/useApp";
import type { NotificationItem } from "../../types";
import { Dropdown } from "../ui/dropdown/Dropdown";

const notificationIcon = (type: NotificationItem["type"]) => {
  if (type === "streak") return <Flame className="h-4 w-4 text-warning-600" />;
  if (type === "exam" || type === "mock") return <Calendar className="h-4 w-4 text-brand-500" />;
  if (type === "goal") return <Target className="h-4 w-4 text-success-600" />;
  return <Award className="h-4 w-4 text-brand-500" />;
};

export default function NotificationDropdown() {
  const [isOpen, setIsOpen] = useState(false);
  const {
    notifications,
    unreadNotificationCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    setActiveTab,
  } = useApp();

  const openNotification = (item: NotificationItem) => {
    markNotificationAsRead(item.id);
    if (item.linkTo) setActiveTab(item.linkTo);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Bildirishnomalar${unreadNotificationCount ? `, ${unreadNotificationCount} ta o'qilmagan` : ""}`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className="relative flex h-11 w-11 items-center justify-center rounded-full neu-raised-sm text-gray-500 transition-colors hover:text-brand-900 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
      >
        {unreadNotificationCount > 0 && (
          <span className="absolute right-0 top-0 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-warning-500 px-1 text-[9px] font-bold leading-none text-white">
            {unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}
          </span>
        )}
        <Bell className="h-5 w-5" />
      </button>

      <Dropdown
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        className="absolute -right-[210px] mt-4 flex max-h-[min(480px,75vh)] w-[340px] flex-col overflow-hidden rounded-[24px] neu-raised dark:border dark:border-gray-800 dark:bg-gray-900 sm:w-[380px] lg:right-0"
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-4 dark:border-gray-800">
          <div>
            <h2 className="font-semibold text-gray-900 dark:text-white">Bildirishnomalar</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {unreadNotificationCount ? `${unreadNotificationCount} ta o'qilmagan` : "Hammasi o'qilgan"}
            </p>
          </div>
          <button type="button" aria-label="Yopish" onClick={() => setIsOpen(false)} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        {notifications.length > 0 && unreadNotificationCount > 0 && (
          <button type="button" onClick={markAllNotificationsAsRead} className="mx-4 mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg neu-raised-sm active:neu-inset-sm px-3 py-2 dark:border text-xs font-semibold text-brand-600 hover:bg-brand-50 dark:border-gray-700 dark:text-brand-400 dark:hover:bg-brand-500/10">
            <Check className="h-3.5 w-3.5" /> Barchasini o'qilgan deb belgilash
          </button>
        )}

        <div className="flex-1 overflow-y-auto p-3">
          {notifications.length === 0 ? (
            <div className="py-12 text-center">
              <Bell className="mx-auto mb-3 h-8 w-8 text-gray-300 dark:text-gray-600" />
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Hozircha bildirishnoma yo'q</p>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Yangi natija va topshiriqlar shu yerda ko'rinadi.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {notifications.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => openNotification(item)} className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${item.isRead ? "border-gray-100 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800" : "border-brand-100 bg-brand-50/60 hover:bg-brand-50 dark:border-brand-500/20 dark:bg-brand-500/10"}`}>
                    <span className="mt-0.5 rounded-lg neu-inset-sm p-2 dark:border dark:border-gray-700 dark:bg-gray-900">{notificationIcon(item.type)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-gray-900 dark:text-white">{item.title}</span>
                        {!item.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-gray-600 dark:text-gray-400">{item.message}</span>
                      <span className="mt-1.5 block text-[11px] text-gray-400">{item.timestamp}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Dropdown>
    </div>
  );
}
