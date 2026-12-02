import React from 'react';
import { Loader2 } from 'lucide-react';
import { useApp } from '../../context/useApp';
import { PRACTICE_RESUME_INTENT_KEY } from '../../context/AppContext';
import { PracticeSetup } from './PracticeSetup';
import { PracticeSessionView, type PracticeSessionViewProps } from './PracticeSessionView';
import { PracticeFinishView, type PracticeFinishViewProps } from './PracticeFinishView';
import { fetchQuestionHint, SKILL_WINDOW_QUESTIONS } from '../../lib/registonApi';
import { useFinishViewMasteryChanges, useTopicMasteryLevels } from '../../hooks/useRegiston';

export interface PracticeContainerProps {
  fixedSubjectId?: import('../../types').SubjectId;
  onHint?: PracticeSessionViewProps['onHint'];
  onSkip?: PracticeSessionViewProps['onSkip'];
  masteryChanges?: PracticeFinishViewProps['masteryChanges'];
}

export const PracticeContainer: React.FC<PracticeContainerProps> = ({ fixedSubjectId, onHint, onSkip, masteryChanges }) => {
  const { activePracticeSession, isStartingPracticeSession, setActiveTab, updateActiveSessionAnswer } = useApp();
  const scopedActiveSession = activePracticeSession && (!fixedSubjectId || activePracticeSession.subjectId === fixedSubjectId)
    ? activePracticeSession
    : null;

  // Real data for the redesigned widgets; explicit props still win.
  const sessionId = scopedActiveSession?.id ?? null;
  const loadedMasteryChanges = useFinishViewMasteryChanges(sessionId, Boolean(scopedActiveSession?.isCompleted) && !masteryChanges);
  const topicMastery = useTopicMasteryLevels(fixedSubjectId);
  const handleHint = onHint ?? (sessionId ? (questionId: string) => fetchQuestionHint(sessionId, questionId) : undefined);
  // Bilmayman: server records it as answered-wrong and returns the key, which
  // updateActiveSessionAnswer merges into the session like any other answer.
  const handleSkip = onSkip ?? ((questionId: string) => updateActiveSessionAnswer(questionId, null, false, 0, undefined, undefined, { dontKnow: true }));

  // Without this, activeTab flips to 'practice' the instant a session start
  // is requested, but activePracticeSession stays null until the request
  // resolves — falling through to Question Bank for that whole gap looked
  // exactly like "starting Course Challenge silently redirected me
  // instead," especially since diverse selection can take a second or two.
  if (isStartingPracticeSession && !scopedActiveSession) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-3">
        <Loader2 className="w-8 h-8 text-brand-500 dark:text-brand-400 animate-spin" />
        <p className="text-sm font-semibold text-gray-500 dark:text-gray-400">Mashq tayyorlanmoqda…</p>
      </div>
    );
  }

  // activePracticeSession is loaded at boot regardless (see loadActiveSession)
  // so a mid-refresh continues without a flash — but landing here isn't
  // always a refresh. A student who solved half a test, wandered off to
  // Dashboard, and came back to Question Bank later was getting dropped
  // straight back into that old session with zero choice, every time. The
  // resume-intent flag (sessionStorage — survives a refresh, not a fresh
  // visit or a deliberate tab switch, see AppContext) is what tells these
  // two cases apart: only auto-continue into PracticeSessionView when this
  // exact session is the one flagged as "was actively mid-solve"; otherwise
  // fall through to PracticeSetup, which offers it as a pickable card
  // alongside any other abandoned sessions instead of forcing it.
  const isFlaggedForAutoResume =
    scopedActiveSession && sessionStorage.getItem(PRACTICE_RESUME_INTENT_KEY) === scopedActiveSession.id;

  if (!scopedActiveSession || !isFlaggedForAutoResume) {
    return <PracticeSetup fixedSubjectId={fixedSubjectId} topicMastery={topicMastery} sessionLength={SKILL_WINDOW_QUESTIONS} />;
  }

  if (scopedActiveSession.isCompleted) {
    return <PracticeFinishView masteryChanges={masteryChanges ?? loadedMasteryChanges} />;
  }

  // X leaves the session unfinished rather than cancelling it — the same as
  // navigating away via the sidebar. Dashboard offers it back ("davom
  // ettirish"), and setActiveTab clears the resume-intent flag.
  const handleExit = () => setActiveTab('dashboard');

  return <PracticeSessionView onExit={handleExit} onHint={handleHint} onSkip={handleSkip} />;
};
