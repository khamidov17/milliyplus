import React, { useEffect, useRef, useState } from 'react';
import { Search, Loader2, User } from 'lucide-react';
import { api } from '../lib/api';

export interface UserSearchResult {
  id: string;
  name: string;
  phoneNumber: string | null;
  telegramUsername: string | null;
  role: string;
  centerName: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  student: "O'quvchi",
  teacher: "O'qituvchi",
  center_admin: 'Markaz admini',
  superadmin: 'Superadmin',
};

/**
 * Live name-or-phone search over the real user database (GET
 * /api/b2b/users/search) — used anywhere an admin needs to add/invite an
 * existing person by phone (add teacher, add student) instead of blindly
 * typing a number that may not match what's actually stored (see
 * findProfileByPhoneTail on the server for why an exact-typed number is
 * unreliable). Typing shows real matching accounts (name + phone) to pick
 * from; selecting one fills the phone field. The field stays a free-typing
 * input too — picking a suggestion is optional, for someone genuinely new
 * to the platform who won't show up in any search.
 */
export const UserPhoneSearch: React.FC<{
  value: string;
  onChange: (value: string) => void;
  onSelect: (user: UserSearchResult) => void;
  placeholder?: string;
  autoFocus?: boolean;
}> = ({ value, onChange, onSelect, placeholder, autoFocus }) => {
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // Defensive: `value` should always be a string, but a selected search
    // result with no phone on file (profiles.phone_number can be null) fed
    // straight into a parent's setXPhone(user.phoneNumber) would make this
    // `null` — crashing here with no error boundary above it and blanking
    // the whole app. Fixed at the source too (every onSelect below now
    // falls back to ''), this is just a second line of defense.
    const q = (value ?? '').trim();
    if (q.length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await api.get<{ items: UserSearchResult[] }>(`/api/b2b/users/search?q=${encodeURIComponent(q)}`);
        setResults(res.items);
      } catch (err) {
        console.error('Failed to search users', err);
        setResults([]);
      } finally {
        setIsLoading(false);
      }
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [value]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const showDropdown = isOpen && value.trim().length >= 2;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
        <input
          type="text"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder ?? "Ism yoki telefon raqami bo'yicha qidiring..."}
          className="w-full pl-9 pr-9 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-white/90 focus:outline-none focus:border-brand-500"
        />
        {isLoading && (
          <Loader2 className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 animate-spin" />
        )}
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded-xl shadow-2xl z-50 max-h-72 overflow-y-auto">
          {results.length === 0 && !isLoading && (
            <p className="p-3 text-xs text-gray-500 dark:text-gray-400 text-center">
              Mos foydalanuvchi topilmadi — yangi telefon raqami sifatida davom eting.
            </p>
          )}
          {results.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => {
                onSelect(user);
                setIsOpen(false);
              }}
              className="w-full flex items-center gap-3 p-3 text-left hover:bg-gray-50 border-b border-gray-200 dark:border-gray-800/60 last:border-b-0 transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-brand-50 dark:bg-brand-500/15 text-brand-500 dark:text-brand-400 flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-gray-800 dark:text-white/90 truncate">{user.name}</span>
                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 shrink-0">
                    {ROLE_LABELS[user.role] ?? user.role}
                  </span>
                </div>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-mono truncate">
                  {user.phoneNumber || 'Telefon raqami yo\'q'}
                  {user.centerName && ` • ${user.centerName}`}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
