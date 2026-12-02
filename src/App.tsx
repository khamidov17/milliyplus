import { BrowserRouter as Router, Routes, Route, useNavigate, useSearchParams } from "react-router";
import { lazy, Suspense, useEffect, useReducer, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ScrollToTop } from "./components/common/ScrollToTop";
import ViewSkeleton from "./components/common/ViewSkeleton";
import AuthPage from "./components/AuthPage";
import PublicLandingPage from "./components/public/PublicLandingPage";
import { EnglishFiveMinuteTrialRecovery } from "./features/subjects/english/EnglishFiveMinuteTrial";
import EnglishLandingPage from "./components/public/EnglishLandingPage";
import EnglishPortal from "./components/english/EnglishPortal";
import { AchievementUnlockedModal } from "./components/AchievementUnlockedModal";
import { StreakCelebrationModal } from "./components/StreakCelebrationModal";
import { useApp } from "./context/useApp";
import { useIsB2C } from "./hooks/useProductMode";
import { TAB_TO_PATH } from "./hooks/useTabRoute";
import type { SubjectId } from "./types";

const AppLayout = lazy(() => import("./layout/AppLayout"));
const AppViews = lazy(() => import("./pages/AppViews"));
const AvatarOnboardingModal = lazy(() => import("./components/AvatarOnboardingModal").then((module) => ({ default: module.AvatarOnboardingModal })));
const StudentSubjectManagerModal = lazy(() => import("./components/StudentSubjectManagerModal").then((module) => ({ default: module.StudentSubjectManagerModal })));
const GroupComparison = lazy(() => import("./pages/Analytics/GroupComparison"));
const StudentPerformance = lazy(() => import("./pages/Analytics/StudentPerformance"));
const SuperadminAnalytics = lazy(() => import("./pages/Analytics/SuperadminAnalytics"));
const CurriculumAdminPage = lazy(() => import("./pages/Admin/CurriculumAdminPage"));
const QuestionsReviewPage = lazy(() => import("./pages/Admin/QuestionsReviewPage"));

const avatarSkipKey = (userId: string) => `ms_avatar_onboarding_skipped:${userId}`;

/**
 * The streak and achievement celebrations are global: a finish can happen on
 * any surface, so they are mounted once per surface root rather than inside a
 * view. AchievementUnlockedModal already waits for the streak modal to clear,
 * and drains achievementQueue one at a time.
 */
function CelebrationHost() {
  return (
    <>
      <StreakCelebrationModal />
      <AchievementUnlockedModal />
    </>
  );
}

/** EnglishPortal routes on `?view=`, so `setActiveTab` calls inside it (Profile's
 *  "Tarix"/"Reyting", the bookmark/mistake launchers) would otherwise do nothing. */
const ENGLISH_VIEW_BY_TAB: Record<string, string> = {
  dashboard: "home",
  english: "home",
  practice: "practice",
  mock_exams: "mocks",
  history: "results",
  profile: "profile",
};

function EnglishTabBridge() {
  const { activeTab } = useApp();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // Only a *change* of activeTab is a navigation intent. The portal's own tabs
  // set `?view=` without touching activeTab, so acting on a stale value here
  // would drag the student back to the previous view.
  const lastTab = useRef(activeTab);

  useEffect(() => {
    if (activeTab === lastTab.current) return;
    lastTab.current = activeTab;
    const view = ENGLISH_VIEW_BY_TAB[activeTab];
    if (view) {
      if (params.get("view") !== view) setParams({ view });
      return;
    }
    const path = TAB_TO_PATH[activeTab];
    if (path) navigate(path);
  }, [activeTab, params, setParams, navigate]);

  return null;
}

function EnglishSurface({ showBackToApp }: { showBackToApp: boolean }) {
  const navigate = useNavigate();

  return (
    <>
      {showBackToApp && (
        <div className="border-b border-[#e7ded3] bg-[#fffdf9]">
          <div className="mx-auto flex max-w-6xl px-5 py-2 sm:px-8">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#58636e] hover:text-[#193b6e]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Milliy Sertifikat
            </button>
          </div>
        </div>
      )}
      <EnglishPortal />
      <EnglishTabBridge />
    </>
  );
}

export default function App() {
  const {
    telegramUser,
    isAuthLoading,
    userRole,
    realUserRole,
    userProfile,
    hasCompletedAvatarOnboarding,
    hasCompletedSubjectOnboarding,
    completeSubjectOnboarding,
    isDashboardPreview
  } = useApp();
  const isB2C = useIsB2C();
  const [isLoginOpen, setIsLoginOpen] = useState(() => new URLSearchParams(window.location.search).has('login'));
  // Persisted per account: dismissing the avatar step must not re-nag on the
  // next reload (it is read every render so the restored session picks it up
  // without a frame of the modal).
  const [, rereadAvatarSkip] = useReducer((n: number) => n + 1, 0);
  const skipKey = telegramUser ? avatarSkipKey(telegramUser.id) : null;
  const avatarSkipped = Boolean(skipKey && localStorage.getItem(skipKey) === '1');
  const skipAvatarOnboarding = () => {
    if (skipKey) localStorage.setItem(skipKey, '1');
    rereadAvatarSkip();
  };
  const isEnglishHost = window.location.hostname.startsWith('milliy-english');
  const isEnglishPath = window.location.pathname === '/english' || window.location.pathname === '/english/tryout';

  // The Registon palette (styles/registon.css) belongs to the signed-in app
  // only. It sits on <html> rather than a wrapper div so modals portalled to
  // <body> pick it up too; the landing and login pages never get it.
  useEffect(() => {
    document.documentElement.classList.toggle('registon', Boolean(telegramUser));
  }, [telegramUser]);

  // isAuthLoading covers the initial refresh-cookie restore. Rendering the
  // login gate during it would flash a login screen at an already-signed-in
  // visitor on every reload.
  if (isAuthLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white dark:bg-gray-900">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-gray-200 border-t-brand-500 dark:border-gray-700 dark:border-t-brand-400" />
      </div>
    );
  }

  // Telegram code login is the only way in — there is no email/password path,
  // so TailAdmin's SignIn/SignUp pages were removed rather than restyled.
  if (!telegramUser) {
    return isLoginOpen
      ? <AuthPage onBack={() => setIsLoginOpen(false)} />
      : isEnglishHost || isEnglishPath
        ? <EnglishLandingPage onLogin={() => setIsLoginOpen(true)} />
        : <PublicLandingPage onLogin={() => setIsLoginOpen(true)} />;
  }

  const isStaff = !isB2C && (userRole === "teacher" || userRole === "center_admin" || userRole === "superadmin");
  const isStudentOnboarding = (isB2C || userRole === "student") && !isDashboardPreview;
  const showAvatarOnboarding = isStudentOnboarding && hasCompletedAvatarOnboarding === false && !avatarSkipped;
  const showSubjectOnboarding =
    isStudentOnboarding &&
    (hasCompletedAvatarOnboarding === true || avatarSkipped) &&
    hasCompletedSubjectOnboarding === false;

  // `saved` is the set the modal has just persisted. Without it this handler
  // re-posts `userProfile.enrolledSubjects` from the render that created the
  // closure — i.e. the pre-save value — which silently overwrote the student's
  // first-run pick with whatever they started with.
  const finishSubjectOnboarding = async (saved?: SubjectId[]) => {
    const current = saved ?? userProfile.enrolledSubjects;
    // On the English surface the subject being onboarded is English itself.
    if (isEnglishHost || window.location.pathname.startsWith('/english')) {
      if (current.includes('english')) return;
      await completeSubjectOnboarding([...current, 'english' as const]);
      return;
    }
    if (saved) return;
    const selected = current.length > 0 ? current : [userProfile.targetSubject];
    await completeSubjectOnboarding(selected);
  };

  const onboardingModals = (
    <>
      <AvatarOnboardingModal isOpen={showAvatarOnboarding} onDone={skipAvatarOnboarding} />
      <StudentSubjectManagerModal isOpen={showSubjectOnboarding} onClose={finishSubjectOnboarding} requiredSelection />
    </>
  );

  return (
    <Router>
      <ScrollToTop />
      <Suspense fallback={<ViewSkeleton />}>
        <Routes>
          {/* The English portal is a full-page surface of its own (own header,
              own ?view= tabs), so it sits outside AppLayout. It is a real route
              now rather than a window.location read, which is what made it
              unreachable from inside the signed-in app. */}
          <Route
            path={isEnglishHost ? "/" : "/english/*"}
            element={<EnglishSurface showBackToApp={!isEnglishHost} />}
          />
          <Route element={<AppLayout />}>
          {/* The new analytics pages are true routes. */}
          {isStaff && (
            <>
              <Route
                path="/analytics/groups"
                element={
                  <Suspense fallback={<ViewSkeleton />}>
                    <GroupComparison />
                  </Suspense>
                }
              />
              <Route
                path="/analytics/students/:studentId"
                element={
                  <Suspense fallback={<ViewSkeleton />}>
                    <StudentPerformance />
                  </Suspense>
                }
              />
            </>
          )}
          {/* Curriculum authoring is the one superadmin surface that exists in
              b2c too — the lessons it writes are what students read in Darslar
              (the matching server-side carve-out is in src/server/app.ts).
              Gated on realUserRole, so a superadmin previewing the student
              dashboard loses it along with every other admin power; for anyone
              else the route is never registered and the path falls through to
              the 404 view in AppViews. */}
          {realUserRole === "superadmin" && !isDashboardPreview && (
            <>
              <Route
                path="/admin/curriculum"
                element={
                  <Suspense fallback={<ViewSkeleton />}>
                    <CurriculumAdminPage />
                  </Suspense>
                }
              />
              {/* Same carve-out, same reason: the imported-question review
                  screen writes the content students will eventually read, and
                  its routes live under the exempt /superadmin/curriculum/
                  prefix. */}
              <Route
                path="/admin/questions-review"
                element={
                  <Suspense fallback={<ViewSkeleton />}>
                    <QuestionsReviewPage />
                  </Suspense>
                }
              />
            </>
          )}
          {!isB2C && userRole === "superadmin" && (
            <Route
              path="/analytics/platform"
              element={
                <Suspense fallback={<ViewSkeleton />}>
                  <SuperadminAnalytics />
                </Suspense>
              }
            />
          )}

          {/* Everything else is the existing activeTab-driven app, with the
              tab kept in sync with the URL by useTabRoute. A catch-all rather
              than one Route per tab, because the tab is still the source of
              truth for which view renders. */}
            <Route path="*" element={<AppViews />} />
          </Route>
        </Routes>
        {onboardingModals}
      </Suspense>
      <CelebrationHost />
      <EnglishFiveMinuteTrialRecovery />
    </Router>
  );
}
