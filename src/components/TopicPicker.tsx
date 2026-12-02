import React from 'react';
import { SubjectInfo, Topic } from '../types';

interface TopicPickerProps {
  subject: SubjectInfo | null;
  selectedTopicId: string | null;
  onTopicSelect: (topicId: string) => void;
  disabled?: boolean;
}

/**
 * Dropdown to select a topic from a subject. Topics are server-provided
 * from GET /api/subjects, so they reflect the real curriculum structure
 * rather than hardcoded slugs.
 */
export const TopicPicker: React.FC<TopicPickerProps> = ({
  subject,
  selectedTopicId,
  onTopicSelect,
  disabled = false
}) => {
  if (!subject || !subject.topics || subject.topics.length === 0) {
    return (
      <div className="rounded-xl neu-inset-sm px-3 py-2.5 text-sm text-gray-500 dark:bg-white/[0.03] dark:text-gray-400">
        No topics available for this subject
      </div>
    );
  }

  return (
    <select
      value={selectedTopicId || ''}
      onChange={(e) => onTopicSelect(e.target.value)}
      disabled={disabled}
      className="h-11 w-full rounded-xl neu-inset-sm px-3 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-brand-500 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:text-gray-500 dark:border-[1.5px] dark:border-gray-700 dark:bg-gray-900 dark:text-white"
    >
      <option value="">Select a topic...</option>
      {subject.topics.map((topic: Topic) => (
        <option key={topic.id} value={topic.id}>
          {topic.name}
        </option>
      ))}
    </select>
  );
};
