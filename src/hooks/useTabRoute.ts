import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { useApp } from "../context/useApp";
import { useIsB2C } from "./useProductMode";

/**
 * The app was built around a single `activeTab` string in AppContext, and 52
 * call sites across 13 components still drive navigation through
 * `setActiveTab`. Rewriting all of them to `useNavigate` would touch every
 * view at once for no user-visible gain, so instead this binds the two
 * directions together:
 *
 *   URL  -> activeTab   makes deep links, refresh and browser back/forward work
 *   activeTab -> URL    keeps the address bar honest when existing code calls
 *                       setActiveTab
 *
 * The guard ref stops the two effects from bouncing an update back and forth.
 */
export const TAB_TO_PATH: Record<string, string> = {
  dashboard: "/",
  lessons: "/lessons",
  exams: "/exams",
  leaderboard: "/leaderboard",
  course_challenge: "/course-challenge",
  practice: "/practice",
  mock_exams: "/mock-exams",
  history: "/history",
  mistakes: "/mistakes",
  courses: "/courses",
  student_homework: "/homework",
  profile: "/profile",
  english: "/english",

  teacher_dashboard: "/",
  teacher_groups: "/groups",
  teacher_homework: "/teacher-homework",
  teacher_performance: "/performance",
  teacher_questions: "/question-bank",
  business_settings: "/business-settings",

  b2b_overview: "/",
  b2b_centers: "/centers",
  admin_questions: "/admin/questions",
  admin_access: "/admin/access",
  admin_moderation: "/admin/moderation",
};

/** Reverse lookup. Role-specific tabs share "/" — resolved by role, below. */
const PATH_TO_TAB: Record<string, string[]> = Object.entries(TAB_TO_PATH).reduce(
  (acc, [tab, path]) => {
    (acc[path] ??= []).push(tab);
    return acc;
  },
  {} as Record<string, string[]>
);

/** The only tabs a B2C build may ever resolve — everything else is a B2B screen. */
export const B2C_TABS = new Set([
  "dashboard",
  "lessons",
  "exams",
  "leaderboard",
  "course_challenge",
  "practice",
  "mock_exams",
  "history",
  "mistakes",
  "courses",
  "student_homework",
  "profile",
  "english",
]);

const tabsForPath = (pathname: string, isB2C: boolean): string[] =>
  (PATH_TO_TAB[pathname] ?? []).filter((tab) => !isB2C || B2C_TABS.has(tab));

/** In B2C a typed B2B URL must 404 rather than fall through to the student dashboard. */
export const isKnownTabPath = (pathname: string, isB2C = false): boolean =>
  tabsForPath(pathname, isB2C).length > 0;

/**
 * Student tabs that AppContext's per-role whitelist (VALID_TABS_BY_ROLE) does
 * not list. Its post-sign-in restore would otherwise throw a refreshed deep
 * link to one of these back to the dashboard.
 */
const STUDENT_TABS_MISSING_FROM_CONTEXT = new Set(["mistakes"]);

const DEFAULT_TAB_BY_ROLE: Record<string, string> = {
  student: "dashboard",
  teacher: "teacher_dashboard",
  center_admin: "teacher_dashboard",
  superadmin: "b2b_overview",
};

export function useTabRoute() {
  const { activeTab, setActiveTab, userRole, telegramUser } = useApp();
  const isB2C = useIsB2C();
  const navigate = useNavigate();
  const location = useLocation();
  const lastLocationPath = useRef<string | null>(null);
  const pendingTabFromUrl = useRef<string | null>(null);
  const lastKnownMode = useRef(isB2C);
  const signedInUserId = telegramUser?.id ?? null;
  const lastSignedInUserId = useRef(signedInUserId);

  // URL -> tab. A layout effect, so a fresh load of /lessons, /exams,
  // /history... switches the tab before the first paint: activeTab starts from
  // the tab stored in localStorage, and with a plain effect that stale view
  // (e.g. Home) was painted, and its lazy chunk fetched, under the URL's
  // highlighted nav item until the correction landed.
  useLayoutEffect(() => {
    // The product mode arrives one fetch after the first render, and it changes
    // which tabs a path may resolve to — re-resolve the current URL when it lands.
    if (lastKnownMode.current !== isB2C) {
      lastKnownMode.current = isB2C;
      lastLocationPath.current = null;
    }
    if (lastLocationPath.current === location.pathname) return;
    lastLocationPath.current = location.pathname;
    const candidates = tabsForPath(location.pathname, isB2C);
    if (candidates.length === 0) return;
    // "/" maps to a different tab per role, so prefer the one this role owns.
    const effectiveRole = isB2C ? "student" : userRole;
    const target =
      candidates.length === 1
        ? candidates[0]
        : candidates.find((t) => t === DEFAULT_TAB_BY_ROLE[effectiveRole]) ?? candidates[0];
    if (target !== activeTab) {
      pendingTabFromUrl.current = target;
      setActiveTab(target);
    }
  }, [location.pathname, userRole, isB2C, activeTab, setActiveTab]);

  // tab -> URL
  useEffect(() => {
    // Sign-in just resolved and the context restored its own idea of the
    // tab: the address bar wins, as restoreActiveTabForRole intends.
    if (lastSignedInUserId.current !== signedInUserId) {
      lastSignedInUserId.current = signedInUserId;
      const urlTab = tabsForPath(location.pathname, isB2C).find((tab) => STUDENT_TABS_MISSING_FROM_CONTEXT.has(tab));
      if (signedInUserId && urlTab && urlTab !== activeTab && (isB2C || userRole === "student")) {
        pendingTabFromUrl.current = urlTab;
        setActiveTab(urlTab);
        return;
      }
    }
    // A B2B tab can survive in localStorage from an earlier B2B build.
    if (isB2C && !B2C_TABS.has(activeTab)) {
      setActiveTab("dashboard");
      return;
    }
    // An unrouted path (a removed screen, a typo, a B2B URL in a B2C build) is
    // AppViews' 404 to own. The URL -> tab effect deliberately leaves activeTab
    // alone there, so without this the stale tab would immediately navigate the
    // 404 away and the student would land on the dashboard instead.
    if (!isKnownTabPath(location.pathname, isB2C)) return;
    // A Link/back/forward navigation updates the URL one render before the
    // context state follows it. Do not let the stale tab immediately push the
    // browser back to the previous page while that state update is pending.
    if (pendingTabFromUrl.current) {
      if (activeTab === pendingTabFromUrl.current) {
        pendingTabFromUrl.current = null;
      }
      return;
    }
    const path = TAB_TO_PATH[activeTab];
    if (path && path !== location.pathname) {
      lastLocationPath.current = path;
      navigate(path);
    }
  }, [activeTab, isB2C, setActiveTab, location.pathname, navigate, signedInUserId, userRole]);
}
