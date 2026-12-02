-- Cartoon-avatar picker on first login: gender (used only to curate which
-- avatar options are offered, not shown anywhere else), an optional emoji
-- avatar choice, and a real upload as an alternative to the emoji set.
-- avatar_setup_completed_at is the authoritative "have we asked" gate —
-- deliberately separate from whether `avatar`/`avatar_emoji` happen to be
-- set, since a Telegram photo can already be populated automatically at
-- signup (see fetchAndStoreTelegramAvatar) before the student has ever
-- actually been asked to pick anything.
alter table profiles add column if not exists gender text check (gender in ('male', 'female'));
alter table profiles add column if not exists avatar_emoji text;
alter table profiles add column if not exists avatar_setup_completed_at timestamptz;
