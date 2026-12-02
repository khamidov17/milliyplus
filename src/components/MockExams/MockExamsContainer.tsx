import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/useApp';
import { MockExamDefinition, MockExamResult } from '../../types';
import { MockExamsList } from './MockExamsList';
import { MockExamSession } from './MockExamSession';
import { EnglishMockSession } from './EnglishMockSession';
import { MockExamResultView } from './MockExamResultView';
import type { MockStatusMap } from './mockStatus';

export type { MockCardStatus, MockGrade, MockStatusMap } from './mockStatus';

export const MockExamsContainer: React.FC<{
  fixedSubjectId?: import('../../types').SubjectId;
  onChooseSubjects?: () => void;
  /** Optional per-mock lock/progress state for the list; see mockStatus.ts. */
  mockStatuses?: MockStatusMap;
}> = ({ fixedSubjectId, onChooseSubjects, mockStatuses }) => {
  const { mockResults, pendingMockDef, setPendingMockDef } = useApp();
  const [activeMockDef, setActiveMockDef] = useState<MockExamDefinition | null>(null);
  const [activeResult, setActiveResult] = useState<MockExamResult | null>(null);
  // Set only when the active mock was launched from a homework card — see
  // startHomeworkMock/pendingMockDef in AppContext. Threaded into
  // MockExamSession so the eventual result gets tagged for completion
  // tracking; cleared whenever a mock starts/finishes/cancels so it can
  // never leak onto an unrelated, non-homework mock attempt.
  const [activeHomeworkAssignmentId, setActiveHomeworkAssignmentId] = useState<string | null>(null);

  // Homework "Start" (mock kind) hands off a real MockExamDefinition here
  // once, via context — consume it immediately so a stale pendingMockDef
  // never re-triggers on an unrelated re-render.
  useEffect(() => {
    if (!pendingMockDef) return;
    setActiveMockDef(pendingMockDef.mockDef);
    setActiveHomeworkAssignmentId(pendingMockDef.homeworkAssignmentId ?? null);
    setActiveResult(null);
    setPendingMockDef(null);
  }, [pendingMockDef, setPendingMockDef]);

  const handleStartMock = (mockDef: MockExamDefinition) => {
    setActiveHomeworkAssignmentId(null);
    setActiveResult(null);
    // Dedicated English/math paper solvers are still prototypes with
    // hard-coded content and no persisted result contract. Keep every real
    // exam on the server-backed session until those solvers accept a real
    // MockExamDefinition and submit through the same grading endpoint.
    setActiveMockDef(mockDef);
  };

  const handleFinishMock = (result: MockExamResult) => {
    setActiveMockDef(null);
    setActiveHomeworkAssignmentId(null);
    setActiveResult(result);
  };

  const handleViewResult = (resultId: string) => {
    const found = mockResults.find((r) => r.id === resultId);
    if (found) {
      setActiveResult(found);
      setActiveMockDef(null);
    }
  };

  if (activeMockDef) {
    if (activeMockDef.subjectId === 'english') {
      return (
        <EnglishMockSession
          mockDef={activeMockDef}
          homeworkAssignmentId={activeHomeworkAssignmentId ?? undefined}
          onFinishMock={handleFinishMock}
          onCancelMock={() => {
            setActiveMockDef(null);
            setActiveHomeworkAssignmentId(null);
          }}
        />
      );
    }
    return (
      <MockExamSession
        mockDef={activeMockDef}
        homeworkAssignmentId={activeHomeworkAssignmentId ?? undefined}
        onFinishMock={handleFinishMock}
        onCancelMock={() => {
          setActiveMockDef(null);
          setActiveHomeworkAssignmentId(null);
        }}
      />
    );
  }

  if (activeResult) {
    return (
      <MockExamResultView
        result={activeResult}
        onBackToMocks={() => setActiveResult(null)}
      />
    );
  }

  return (
    <MockExamsList
      fixedSubjectId={fixedSubjectId}
      onChooseSubjects={onChooseSubjects}
      mockStatuses={mockStatuses}
      onStartMock={handleStartMock}
      onViewResult={handleViewResult}
    />
  );
};
