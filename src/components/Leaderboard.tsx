import React, { useState, useEffect } from 'react';
import { Flame, Search, RefreshCw, ArrowUp, ArrowDown } from 'lucide-react';
import { useApp } from '../context/useApp';
import { api, ApiError } from '../lib/api';
import { LeaderboardUser } from '../types';
import { Avatar } from './Avatar';

type Scope = 'global' | 'center';
type Period = 'global' | 'daily' | 'weekly' | 'monthly';

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: 'daily', label: 'Bugun' },
  { value: 'weekly', label: 'Shu hafta' },
  { value: 'monthly', label: 'Shu oy' },
  { value: 'global', label: 'Barcha vaqt' },
];

interface LeaderboardResponse {
  items: LeaderboardUser[];
  scope: Scope;
  period: Period;
  myRank: number | null;
  myXp: number;
}

export interface LeaderboardProps {
  /** Places moved since the previous period (positive = up). Omitted, null or 0 → no movement pill. */
  rankChange?: number | null;
}

export const Leaderboard: React.FC<LeaderboardProps> = ({ rankChange }) => {
  const { telegramUser } = useApp();

  const [scope, setScope] = useState<Scope>('global');
  const [period, setPeriod] = useState<Period>('global');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [allItems, setAllItems] = useState<LeaderboardUser[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const isB2B = Boolean(telegramUser?.centerName);
  const LIMIT = 20;

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchTerm.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  // Reset pagination when filters or the debounced server search change.
  useEffect(() => {
    setOffset(0);
    setAllItems([]);
    setHasMore(true);
    setIsLoadingMore(false);
  }, [scope, period, searchQuery]);

  // Fetch initial or paginated data
  useEffect(() => {
    let cancelled = false;
    const isInitial = offset === 0;
    if (isInitial) {
      setIsLoading(true);
    } else {
      setIsLoadingMore(true);
    }
    setError(null);
    const params = new URLSearchParams({ scope, period, offset: String(offset), limit: String(LIMIT) });
    if (searchQuery) params.set('search', searchQuery);
    api
      .get<LeaderboardResponse>(`/api/leaderboard?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        // Append new items to the list
        setAllItems((previous) => {
          if (isInitial) return res.items;
          const existingIds = new Set(previous.map((item) => item.id));
          return [...previous, ...res.items.filter((item) => !existingIds.has(item.id))];
        });
        // Check if there are more items to fetch
        setHasMore(res.items.length === LIMIT);
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof ApiError && err.status === 401
            ? "Reytingni va o’rningizni ko’rish uchun Telegram orqali tizimga kiring."
            : "Reytingni yuklab bo’lmadi. Birozdan so’ng qayta urinib ko’ring.";
        setError(message);
      })
      .finally(() => {
        if (cancelled) return;
        if (isInitial) {
          setIsLoading(false);
        } else {
          setIsLoadingMore(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [offset, scope, period, searchQuery, retryKey]);

  const items = allItems;
  const filteredUsers = items;

  // The podium's #1/#2/#3 badges are literal position labels, not
  // `user.rank` — only valid when filteredUsers is still the untouched,
  // rank-sorted list. While searching, filteredUsers is a subset that can
  // start anywhere in the real ranking, so showing it as a "podium" would
  // mislabel e.g. the real #47 as "#1". Podium is real-top-3-only.
  const isSearching = searchQuery.length > 0;
  const top3 = isSearching ? [] : filteredUsers.slice(0, 3);
  const rest = isSearching ? filteredUsers : filteredUsers.slice(3);

  const currentUserInList = items.some((u) => u.isCurrentUser);
  const showMeRow = !currentUserInList && data && !isSearching;

  const handleLoadMore = () => {
    setOffset((prev) => prev + LIMIT);
  };

  const chip = (active: boolean) =>
    `h-10 rounded-full px-4 text-sm whitespace-nowrap transition-shadow ${
      active
        ? 'neu-inset-sm font-semibold text-brand-500 dark:bg-brand-500 dark:text-white'
        : 'neu-raised-sm text-gray-900 hover:text-brand-500 active:neu-inset-sm dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white/90'
    }`;

  const podiumCard = (user: LeaderboardUser, place: 1 | 2 | 3) => (
    <div
      className={`neu-raised relative flex flex-col items-center gap-3 rounded-[24px] px-3 pb-4 pt-6 text-center sm:px-5 sm:pb-5 dark:border dark:bg-gray-900 ${
        place === 1
          ? 'outline-2 outline-warning-300 outline-offset-[-2px] sm:-translate-y-4 dark:outline-0 dark:border-warning-500/40'
          : 'dark:border-gray-800'
      }`}
    >
      <span
        className={`font-display absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full px-3 py-0.5 text-xs font-bold ${
          place === 1 ? 'bg-warning-500 text-brand-900' : 'bg-brand-900 text-white dark:bg-brand-500'
        }`}
      >
        {place === 1 ? '👑 #1' : `#${place}`}
      </span>
      <Avatar
        src={user.avatar}
        emoji={user.avatarEmoji}
        name={user.name}
        className={`${place === 1 ? 'h-20 w-20 text-xl sm:h-24 sm:w-24' : 'h-16 w-16 text-lg sm:h-20 sm:w-20'} mx-auto rounded-2xl object-cover`}
      />
      <div className="w-full min-w-0">
        <h4 className="truncate text-sm font-semibold text-gray-900 sm:text-base dark:text-white/90">{user.name}</h4>
        <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">{user.badge}</p>
      </div>
      <div className="neu-inset-sm w-full rounded-full py-1.5 dark:border-t dark:border-gray-800 dark:bg-transparent">
        <span className="font-display text-base font-bold tracking-[-0.02em] text-brand-900 sm:text-lg dark:text-white">{user.xp}</span>
        <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">XP</span>
      </div>
    </div>
  );

  const scopeLabel = data?.scope === "center" ? "O’quv markazingiz ichida" : "Butun mamlakat bo’yicha";
  const periodLabel = period === "global" ? "jami" : PERIOD_OPTIONS.find((p) => p.value === period)?.label.toLowerCase();

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6 animate-fade-in pb-16">
      <div className="space-y-1">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-brand-900 sm:text-[32px] dark:text-white/90">Reyting</h1>
        <p className="text-[15px] text-gray-500 dark:text-gray-400">
          {scopeLabel} {periodLabel} XP bo’yicha eng yaxshi o’quvchilar.
        </p>
      </div>

      {/* "My position" card — same Lojuvard hero treatment as the dashboard's countdown */}
      {!isLoading && !error && data && (
        <section className="flex flex-col gap-5 rounded-[28px] bg-brand-900 neu-primary-shadow p-6 text-white sm:flex-row sm:items-end sm:justify-between sm:p-7 dark:border dark:border-gray-800 dark:bg-gray-900">
          <div className="space-y-3">
            <p className="text-[15px] text-brand-200">Sizning o’rningiz</p>
            <div className="flex items-baseline gap-3">
              <span className="font-display text-[56px] font-bold leading-none tracking-[-0.03em] sm:text-[72px]">
                {data.myRank !== null ? data.myRank : '—'}
              </span>
              {data.myRank !== null && <span className="text-lg sm:text-xl">o’rin</span>}
              {rankChange != null && rankChange !== 0 && (
                <span
                  className={`inline-flex items-center gap-1 self-center rounded-full px-2.5 py-0.5 text-sm font-semibold ${
                    rankChange > 0 ? 'bg-success-500/20 text-success-200' : 'bg-error-500/20 text-error-200'
                  }`}
                >
                  {rankChange > 0 ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                  {Math.abs(rankChange)}
                </span>
              )}
            </div>
            {data.myRank === null && <p className="text-sm text-brand-200">Bu davrda hali XP to’planmagan</p>}
          </div>
          <div className="sm:text-right">
            <span className="font-display text-[30px] font-semibold leading-none tracking-[-0.02em]">{data.myXp}</span>
            <span className="ml-1.5 text-base text-brand-200">XP</span>
          </div>
        </section>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {PERIOD_OPTIONS.map((opt) => (
            <button key={opt.value} onClick={() => setPeriod(opt.value)} className={chip(period === opt.value)}>
              {opt.label}
            </button>
          ))}
          <span className="neu-inset-sm mx-1 hidden h-6 w-1 rounded-full sm:block dark:bg-gray-800" aria-hidden="true" />
          <button onClick={() => setScope('global')} className={chip(scope === 'global')}>
            Umumiy
          </button>
          {isB2B && (
            <button onClick={() => setScope('center')} className={chip(scope === 'center')}>
              Mening markazim
            </button>
          )}
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Ism bo‘yicha qidirish..."
            className="neu-inset-sm h-10 w-full rounded-xl pl-10 pr-3 text-sm text-gray-900 outline-none placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-brand-500 focus-visible:outline-offset-[-2px] dark:border-[1.5px] dark:border-gray-800 dark:bg-gray-900 dark:text-white/90 dark:focus:border-brand-500"
          />
        </div>
      </div>

      {/* LOADING STATE */}
      {isLoading && (
        <div className="space-y-4">
          <div className="neu-inset-sm h-36 animate-pulse rounded-[24px] dark:bg-gray-800" />
          <div className="space-y-3 animate-pulse" aria-hidden="true">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="neu-inset-sm h-14 rounded-[18px] dark:bg-gray-800" />
            ))}
          </div>
        </div>
      )}

      {/* ERROR STATE */}
      {!isLoading && error && (
        <div className="neu-raised space-y-2 rounded-[28px] p-8 text-center dark:border dark:border-gray-800 dark:bg-gray-900">
          <p className="text-[15px] font-semibold text-gray-900 dark:text-white/90">{error}</p>
          <button
            onClick={() => setRetryKey((value) => value + 1)}
            className="neu-primary-shadow mx-auto mt-3 flex h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600"
          >
            <RefreshCw className="h-4 w-4" /> Qayta urinish
          </button>
        </div>
      )}

      {!isLoading && !error && (
        <>
          {/* Top 3 Podium */}
          {top3.length >= 3 && (
            <div className="mx-auto grid max-w-3xl grid-cols-3 items-end gap-3 pt-6 sm:gap-5">
              {podiumCard(top3[1], 2)}
              {podiumCard(top3[0], 1)}
              {podiumCard(top3[2], 3)}
            </div>
          )}

          {/* Ranked list below the podium: rank #4+ normally, or every match while searching (podium is suppressed then) */}
          <div className="space-y-3">
            {filteredUsers.length === 0 ? (
              <p className="neu-inset rounded-[24px] py-8 text-center text-sm text-gray-500 dark:border dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">O‘quvchi topilmadi.</p>
            ) : (
              <ul className="space-y-3">
                {(top3.length >= 3 ? rest : filteredUsers).map((user) => (
                  <li
                    key={user.id}
                    className={`flex items-center justify-between gap-3 rounded-[18px] px-3 py-3 sm:gap-4 sm:px-4 dark:border ${
                      user.isCurrentUser
                        ? 'neu-inset-sm outline-2 outline-brand-500 outline-offset-[-2px] dark:border-transparent dark:bg-brand-500/10'
                        : 'neu-raised-sm dark:border-gray-800 dark:bg-gray-900'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                      <span className="font-display w-10 shrink-0 text-center text-sm font-bold text-gray-500 dark:text-gray-400">
                        {isSearching ? <Search className="mx-auto h-4 w-4" /> : user.rank}
                      </span>

                      <Avatar
                        src={user.avatar}
                        emoji={user.avatarEmoji}
                        name={user.name}
                        className="h-10 w-10 shrink-0 rounded-xl object-cover text-xs"
                      />

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="truncate text-[15px] font-semibold text-gray-900 dark:text-white/90">{user.name}</h4>
                          {user.isCurrentUser && (
                            <span className="shrink-0 rounded-full bg-brand-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                              Siz
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[13px] text-gray-500 dark:text-gray-400">{user.badge}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 text-right">
                      <span className="hidden items-center gap-1 rounded-full bg-warning-50 px-2.5 py-1 text-[13px] font-semibold text-warning-700 sm:flex dark:bg-warning-500/15 dark:text-warning-400">
                        <Flame className="h-3.5 w-3.5" /> {user.streak} kun
                      </span>
                      <span>
                        <span className="font-display text-base font-bold tracking-[-0.02em] text-brand-900 dark:text-white">{user.xp}</span>
                        <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">XP</span>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* "You" row when current user isn’t in the fetched list */}
            {showMeRow && (
              <div className="pt-2 dark:border-t dark:border-dashed dark:border-gray-800">
                <div className="neu-inset-sm flex items-center justify-between gap-4 rounded-[18px] px-3 py-3 outline-2 outline-brand-500 outline-offset-[-2px] sm:px-4 dark:bg-brand-500/10">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <span className="font-display w-10 shrink-0 text-center text-sm font-bold text-brand-500 dark:text-brand-400">
                      {data!.myRank !== null ? data!.myRank : "–"}
                    </span>
                    <div>
                      <h4 className="text-[15px] font-semibold text-gray-900 dark:text-white/90">Siz</h4>
                      <p className="text-[13px] text-gray-500 dark:text-gray-400">
                        {data!.myRank !== null ? "Hozirgi reytingda emassiz" : "Bu davrda hali XP to’planmagan"}
                      </p>
                    </div>
                  </div>
                  <span>
                    <span className="font-display text-base font-bold tracking-[-0.02em] text-brand-900 dark:text-white">{data!.myXp}</span>
                    <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">XP</span>
                  </span>
                </div>
              </div>
            )}

            {/* Load More Button */}
            {hasMore && (
              <div className="pt-2">
                <button
                  onClick={handleLoadMore}
                  disabled={isLoadingMore}
                  className="neu-raised-sm h-11 w-full rounded-[18px] text-sm font-semibold text-brand-500 transition-shadow active:neu-inset-sm disabled:cursor-not-allowed disabled:opacity-60 dark:bg-gray-900 dark:text-brand-400 dark:hover:bg-brand-500/10"
                >
                  {isLoadingMore ? "Yuklanimoqda..." : "Yana ko’rish"}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
