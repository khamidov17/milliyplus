import { lazy, Suspense } from "react";
import ViewSkeleton from "../../components/common/ViewSkeleton";
import { useDashboardData } from "../../hooks/useRegiston";

const Leaderboard = lazy(() =>
  import("../../components/Leaderboard").then((m) => ({ default: m.Leaderboard })),
);

export default function RankingPage() {
  const rankChange = useDashboardData()?.stats.leaderboardRankChange;
  return (
    <div className="mx-auto w-full max-w-[1480px] animate-fade-in space-y-6 pb-10">
      <Suspense fallback={<ViewSkeleton />}>
        <Leaderboard rankChange={rankChange} />
      </Suspense>
    </div>
  );
}
