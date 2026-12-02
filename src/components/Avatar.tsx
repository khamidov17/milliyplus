import React from 'react';

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? '?';
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

interface AvatarProps {
  src?: string | null;
  emoji?: string | null;
  name: string;
  className?: string;
}

/**
 * Real Telegram profile photos are fetched server-side (see
 * fetchAndStoreTelegramAvatar) and stored on profiles.avatar — but most
 * Telegram accounts don't have a public photo, so `src` is null far more
 * often than not. That used to fall back to one hardcoded stock photo for
 * every such user (looked like everyone shared one account); this shows
 * their initials instead, same as every other app handles a missing photo.
 * `emoji` (a cartoon-avatar chosen at onboarding, see AvatarGenderStep)
 * takes precedence over a photo when both are set — it's a deliberate
 * identity choice, not a fallback.
 */
export const Avatar: React.FC<AvatarProps> = ({ src, emoji, name, className = '' }) => {
  if (emoji) {
    return (
      <div
        className={`flex items-center justify-center bg-gray-50 dark:bg-gray-800 ${className}`}
        style={{ fontSize: '1.6em', lineHeight: 1 }}
        title={name}
      >
        {emoji}
      </div>
    );
  }
  if (src) {
    return <img src={src} alt={name} className={className} />;
  }
  return (
    <div
      className={`flex items-center justify-center bg-brand-500 dark:bg-brand-500 text-white font-bold ${className}`}
      title={name}
    >
      {initialsFor(name)}
    </div>
  );
};
