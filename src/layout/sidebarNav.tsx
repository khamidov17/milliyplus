import { useMemo } from "react";
import { useLocation } from "react-router";
import { BookOpen, History, House, RotateCcw, Timer, Trophy, UserRound } from "lucide-react";

import {
  BoxCubeIcon,
  GridIcon,
  GroupIcon,
  ListIcon,
  PieChartIcon,
  TableIcon,
  TaskIcon,
  UserCircleIcon,
} from "../icons";
import { useApp } from "../context/useApp";
import { useIsB2C } from "../hooks/useProductMode";

export type NavItem = {
  name: string;
  icon: React.ReactNode;
  path?: string;
  /** Small count pill on the right, e.g. saved mistakes. */
  badge?: number;
  subItems?: { name: string; path: string; pro?: boolean; new?: boolean }[];
};

/**
 * The sidebar mirrors what App.tsx will actually route for this role — an item
 * that renders but 404s is worse than no item. TailAdmin's demo entries
 * (UI elements, forms, sign-in/sign-up) are gone: auth is Telegram-only, and
 * the demo pages are not part of the product.
 */
export function buildNav(
  role: string | null,
  isB2C: boolean,
  /** Pending saved mistakes, shown as the "Xatolarim" badge. */
  wrongQuestionCount?: number,
): { main: NavItem[]; others: NavItem[]; bottom: NavItem[]; showAddSubjects: boolean } {
  const isSuperadmin = !isB2C && role === "superadmin";
  const isTeacher = !isB2C && (role === "teacher" || role === "center_admin");

  if (isSuperadmin) {
    return {
      main: [
        { icon: <GridIcon />, name: "Umumiy ko'rinish", path: "/" },
        { icon: <PieChartIcon />, name: "Platforma tahlili", path: "/analytics/platform" },
        { icon: <TableIcon />, name: "Guruhlarni solishtirish", path: "/analytics/groups" },
        { icon: <BoxCubeIcon />, name: "Markazlar", path: "/centers" },
        { icon: <ListIcon />, name: "Savollar banki", path: "/admin/questions" },
        { icon: <UserCircleIcon />, name: "Profil", path: "/profile" },
      ],
      others: [],
      bottom: [],
      showAddSubjects: false,
    };
  }

  if (isTeacher) {
    return {
      main: [
        { icon: <GridIcon />, name: "Bosh sahifa", path: "/" },
        { icon: <GroupIcon />, name: "Guruhlar", path: "/groups" },
        { icon: <TaskIcon />, name: "Uy vazifalari", path: "/teacher-homework" },
        { icon: <PieChartIcon />, name: "Natijalar", path: "/performance" },
        { icon: <TableIcon />, name: "Guruhlarni solishtirish", path: "/analytics/groups" },
        { icon: <ListIcon />, name: "Savollar banki", path: "/question-bank" },
        ...(role === "center_admin"
          ? [{ icon: <UserCircleIcon />, name: "Markaz jamoasi", path: "/business-settings" }]
          : []),
        { icon: <UserCircleIcon />, name: "Profil", path: "/profile" },
      ],
      others: [],
      bottom: [],
      showAddSubjects: false,
    };
  }

  // Student. Six destinations in the menu, nothing else: what to do next, the
  // material, the tests, the mistakes to redo, what they already solved, where
  // they stand. Homework
  // and courses are reached from Bosh sahifa. The account sits in the bottom
  // block instead, where people look for it.
  return {
    main: [
      { icon: <House />, name: "Bosh sahifa", path: "/" },
      { icon: <BookOpen />, name: "Darslar", path: "/lessons" },
      { icon: <Timer />, name: "Sinovlar", path: "/exams" },
      { icon: <RotateCcw />, name: "Xatolarim", path: "/mistakes", badge: wrongQuestionCount },
      { icon: <History />, name: "Tarix", path: "/history" },
      { icon: <Trophy />, name: "Reyting", path: "/leaderboard" },
    ],
    others: [],
    bottom: [{ icon: <UserRound />, name: "Profil", path: "/profile" }],
    showAddSubjects: true,
  };
}

export const TAB_BAR_LABELS: Record<string, string> = {
  "/": "Bosh sahifa",
  "/lessons": "Darslar",
  "/exams": "Sinovlar",
  "/leaderboard": "Reyting",
  "/profile": "Profil",
};

/**
 * Phone-only bottom tab bar for students (design: "Telefon" screens). It
 * shows only on the pages it links to plus Tarix, so it never sits on top of
 * a focused practice or mock session's own bottom action bar.
 */
export function useMobileTabBar(): NavItem[] | null {
  const { userRole } = useApp();
  const isB2C = useIsB2C();
  const { pathname } = useLocation();
  return useMemo(() => {
    const nav = buildNav(userRole, isB2C);
    if (!nav.showAddSubjects) return null;
    const items = [...nav.main, ...nav.bottom].filter((item) => item.path && item.path in TAB_BAR_LABELS);
    const visibleOn = new Set([...items.map((item) => item.path), "/history"]);
    return visibleOn.has(pathname) ? items : null;
  }, [userRole, isB2C, pathname]);
}
