import { Suspense, lazy } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, SearchX } from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { useApp } from "../context/useApp";
import { isKnownTabPath, useTabRoute } from "../hooks/useTabRoute";
import { useIsB2C } from "../hooks/useProductMode";
import ViewSkeleton from "../components/common/ViewSkeleton";
import { useDashboardData, useMockStatuses, useSkillRecommendation } from "../hooks/useRegiston";
import {
  SKILL_WINDOW_QUESTIONS,
  toHistoryStats,
  toHomeDashboardData,
  toProfileStats,
  toProfileSubjectGrades,
} from "../lib/registonApi";

// One view is on screen at a time, so a student never downloads the superadmin
// console or the mock-exam engine just to open their dashboard.
const Dashboard = lazy(() => import("../components/Dashboard").then((m) => ({ default: m.Dashboard })));
const CourseChallenge = lazy(() =>
  import("../components/CourseChallenge").then((m) => ({ default: m.CourseChallenge }))
);
const PracticeContainer = lazy(() =>
  import("../components/Practice/PracticeContainer").then((m) => ({ default: m.PracticeContainer }))
);
const MockExamsContainer = lazy(() =>
  import("../components/MockExams/MockExamsContainer").then((m) => ({ default: m.MockExamsContainer }))
);
const History = lazy(() => import("../components/History").then((m) => ({ default: m.History })));
const LessonsPage = lazy(() => import("./Lessons/LessonsPage"));
const ExamsPage = lazy(() => import("./Exams/ExamsPage"));
const RankingPage = lazy(() => import("./Ranking/RankingPage"));
const StudentCourses = lazy(() =>
  import("../components/StudentCourses").then((m) => ({ default: m.StudentCourses }))
);
const StudentHomework = lazy(() =>
  import("../components/StudentHomework").then((m) => ({ default: m.StudentHomework }))
);
const Mistakes = lazy(() => import("../components/Profile/Mistakes").then((m) => ({ default: m.Mistakes })));
const Profile = lazy(() => import("../components/Profile/Profile").then((m) => ({ default: m.Profile })));
const TeacherDashboard = lazy(() =>
  import("../components/TeacherDashboard").then((m) => ({ default: m.TeacherDashboard }))
);
const SuperadminDashboard = lazy(() =>
  import("../components/SuperadminDashboard").then((m) => ({ default: m.SuperadminDashboard }))
);

// Thin data wrappers: each view renders with its own fallbacks until the
// server data lands (every one of these props is optional).
function HomeView() {
  const data = useDashboardData();
  return <Dashboard home={data ? toHomeDashboardData(data) : undefined} />;
}

function LessonsView() {
  const recommendation = useSkillRecommendation();
  return (
    <LessonsPage
      recommendation={recommendation === undefined ? undefined : recommendation ? { topicId: recommendation.topicId } : null}
      skillSessionLength={SKILL_WINDOW_QUESTIONS}
    />
  );
}

function MockExamsView() {
  return <MockExamsContainer mockStatuses={useMockStatuses()} />;
}

function HistoryView() {
  const data = useDashboardData();
  return <History stats={data ? toHistoryStats(data) : undefined} />;
}

function ProfileView() {
  const data = useDashboardData();
  return <Profile stats={data ? toProfileStats(data) : undefined} subjectGrades={data ? toProfileSubjectGrades(data) : undefined} />;
}

function ViewForTab(tab: string, role: string, isB2C: boolean) {
  if (!isB2C) {
    if (role === "teacher" || role === "center_admin") return <TeacherDashboard />;
    if (role === "superadmin") return <SuperadminDashboard />;
  }

  switch (tab) {
    case "lessons":
      return <LessonsView />;
    case "exams":
      return <ExamsPage />;
    case "leaderboard":
      return <RankingPage />;
    case "course_challenge":
      return <CourseChallenge />;
    case "practice":
      return <PracticeContainer />;
    case "mock_exams":
      return <MockExamsView />;
    case "history":
      return <HistoryView />;
    case "courses":
      return <StudentCourses />;
    case "student_homework":
      return <StudentHomework />;
    case "profile":
      return <ProfileView />;
    case "mistakes":
      return <Mistakes />;
    default:
      return <HomeView />;
  }
}

/**
 * A short, slightly-upward cross-fade on view change. Kept at 180ms and a 6px
 * rise: long enough to read as motion, short enough that it never sits between
 * a student and the next question. `prefers-reduced-motion` is honoured by
 * collapsing the movement, not by removing the fade.
 */
const variants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
};

export default function AppViews() {
  const { activeTab, userRole, setActiveTab, myGroups, hasLoadedMyGroups } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const isB2C = useIsB2C();
  useTabRoute();

  const isGroupOnlyStudentView = (isB2C || userRole === 'student') && (activeTab === 'courses' || activeTab === 'student_homework');
  if (isGroupOnlyStudentView && !hasLoadedMyGroups) return <ViewSkeleton />;
  if (isGroupOnlyStudentView && myGroups.length === 0) return <Navigate to="/" replace />;

  if (!isKnownTabPath(location.pathname, isB2C)) {
    return (
      <div className="mx-auto flex min-h-[65vh] max-w-xl flex-col items-center justify-center px-5 text-center">
        <span className="mb-5 rounded-2xl bg-gray-100 p-4 text-gray-500 dark:bg-gray-800 dark:text-gray-300">
          <SearchX className="h-8 w-8" aria-hidden="true" />
        </span>
        <p className="text-sm font-bold uppercase tracking-[0.16em] text-brand-600">404</p>
        <h1 className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">Sahifa topilmadi</h1>
        <p className="mt-3 text-sm leading-6 text-gray-500 dark:text-gray-400">
          Manzil noto‘g‘ri yoki sahifa ko‘chirilgan bo‘lishi mumkin.
        </p>
        <button
          type="button"
          onClick={() => {
            setActiveTab(isB2C || userRole === 'student' ? 'dashboard' : userRole === 'superadmin' ? 'b2b_overview' : 'teacher_dashboard');
            navigate('/');
          }}
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white hover:bg-brand-600"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Bosh sahifaga qaytish
        </button>
      </div>
    );
  }

  // Practice and mock-exam runs manage their own in-view transitions and can
  // hold a running timer — re-mounting them on a wrapper animation would be
  // both jarring and wrong, so they render without the page transition.
  const isTimedRun = activeTab === "practice" || activeTab === "mock_exams" || activeTab === "exams";

  const view = <Suspense fallback={<ViewSkeleton />}>{ViewForTab(activeTab, userRole, isB2C)}</Suspense>;

  if (isTimedRun) return view;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={`${userRole}:${activeTab}`}
        variants={variants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      >
        {view}
      </motion.div>
    </AnimatePresence>
  );
}
