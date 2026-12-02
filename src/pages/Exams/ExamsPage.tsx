import { lazy, Suspense, useState } from "react";
import ViewSkeleton from "../../components/common/ViewSkeleton";
import { useMockStatuses } from "../../hooks/useRegiston";

const MockExamsContainer = lazy(() =>
  import("../../components/MockExams/MockExamsContainer").then((m) => ({ default: m.MockExamsContainer })),
);
const StudentSubjectManagerModal = lazy(() =>
  import("../../components/StudentSubjectManagerModal").then((m) => ({ default: m.StudentSubjectManagerModal })),
);

export default function ExamsPage() {
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const mockStatuses = useMockStatuses();

  return (
    <div className="mx-auto w-full max-w-[1480px] pb-10">
      <Suspense fallback={<ViewSkeleton />}>
        <MockExamsContainer onChooseSubjects={() => setIsSubjectModalOpen(true)} mockStatuses={mockStatuses} />
        <StudentSubjectManagerModal isOpen={isSubjectModalOpen} onClose={() => setIsSubjectModalOpen(false)} />
      </Suspense>
    </div>
  );
}
