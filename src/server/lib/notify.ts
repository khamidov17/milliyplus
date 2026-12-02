import { supabaseAdmin } from './supabase';
import { notifyTelegram } from '../bot/runtime';

type NotificationType = 'exam' | 'goal' | 'streak' | 'mock' | 'achievement' | 'b2b' | 'report';
type NotificationLink = 'dashboard' | 'practice' | 'mock_exams' | 'leaderboard' | 'profile';

/**
 * Delivers one notification to a set of users on BOTH channels: the in-app
 * feed (notifications table, what the bell icon reads) and Telegram DM.
 *
 * Deliberately never throws. A notification is a side effect of the action
 * that triggered it — a student must still end up in the group even if
 * Telegram is unreachable or their chat was never started, so every failure
 * is logged and swallowed rather than rolling back the real work. The in-app
 * row is the durable record; Telegram is best-effort on top.
 *
 * `telegramText` is separate from `message` because the in-app card is a
 * short one-liner next to a title, while the DM has no surrounding UI and
 * needs to carry its own context.
 */
export async function notifyUsers(params: {
  userIds: string[];
  title: string;
  message: string;
  type: NotificationType;
  linkTo?: NotificationLink;
  telegramText?: string;
}): Promise<void> {
  const { userIds, title, message, type, linkTo = 'dashboard', telegramText } = params;
  if (userIds.length === 0) return;

  try {
    const { error } = await supabaseAdmin.from('notifications').insert(
      userIds.map((userId) => ({
        user_id: userId,
        title,
        message: message.slice(0, 500),
        type,
        link_to: linkTo,
      }))
    );
    if (error) console.error('[notify] failed to insert in-app notifications:', error);
  } catch (err) {
    console.error('[notify] unexpected error inserting notifications:', err);
  }

  if (!telegramText) return;

  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, telegram_id')
      .in('id', userIds)
      .gt('telegram_id', 0); // negative sentinel = invited placeholder, no real Telegram chat yet
    if (error) {
      console.error('[notify] failed to load telegram ids:', error);
      return;
    }
    await Promise.all(
      ((data ?? []) as { telegram_id: number }[]).map((p) =>
        notifyTelegram(p.telegram_id, telegramText).catch((err) =>
          console.error('[notify] telegram delivery failed:', err)
        )
      )
    );
  } catch (err) {
    console.error('[notify] unexpected error sending telegram messages:', err);
  }
}
