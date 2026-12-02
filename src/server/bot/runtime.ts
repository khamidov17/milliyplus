import { Markup, Telegraf, type Context } from 'telegraf';
import { issueLoginCode, findRecentNonceHash, START_TOKEN_RE, CODE_TTL_SECONDS } from '../auth/loginCodes';
import { normalizePhone } from '../lib/phone';
import { supabaseAdmin } from '../lib/supabase';

let bot: Telegraf | null = null;

// Fire-and-forget from route handlers (e.g. a new question report) — never
// throws, since a Telegram delivery failure must not fail the underlying
// request. The in-app notification row is the durable record either way.
export async function notifyTelegram(chatId: number, text: string): Promise<void> {
  await sendTelegramMessage(chatId, text);
}

/**
 * Unlike notifyTelegram, the caller here actually needs to know whether
 * delivery worked — Telegram's Bot API refuses to message any chat_id that
 * has never sent this exact bot a /start (returns "chat not found" or "bot
 * was blocked by the user"), which is exactly what happens for EVERY
 * existing account the moment the bot token changes to a different bot: the
 * chat history is per-bot, not per-Telegram-account, so nobody has "started"
 * the new one yet. Callers use the ok:false case to tell the student to go
 * press Start first instead of claiming a message was delivered when it
 * silently wasn't.
 */
export async function sendTelegramMessage(chatId: number, text: string): Promise<{ ok: boolean; error?: string }> {
  // A notification may be the first Telegram-related work handled by a
  // serverless instance. Initialise lazily here as well as for inbound
  // webhook updates, otherwise legitimate in-app events silently lose their
  // Telegram delivery on a cold start.
  const activeBot = bot ?? ensureBot();
  if (!activeBot) return { ok: false, error: 'bot_not_configured' };
  try {
    await activeBot.telegram.sendMessage(chatId, text);
    return { ok: true };
  } catch (err) {
    console.error('[telegram-bot] failed to send message:', err);
    return { ok: false, error: err instanceof Error ? err.message : 'unknown_error' };
  }
}

const SHARE_PHONE_LABEL = '📱 Telefon raqamni ulashish';
const BTN_CODE = '🔑 Kod olish';
const BTN_PROFILE = '👤 Profilim';
const BTN_RESULTS = '📊 Natijalarim';

// Persistent (not one-time) reply keyboard — the "buttons" requested, always
// visible under the message box instead of only appearing once after /start.
const mainMenuKeyboard = Markup.keyboard([
  [BTN_CODE],
  [BTN_PROFILE, BTN_RESULTS],
  [Markup.button.contactRequest(SHARE_PHONE_LABEL)],
]).resize();

export function loginCodeReplyText(code: string): string {
  const minutes = Math.floor(CODE_TTL_SECONDS / 60);
  return (
    `🔑 Sizning kirish kodingiz: ${code}\n\n` +
    `Ushbu kodni ilova login sahifasiga kiriting. Kod ${minutes} daqiqadan so'ng eskiradi.\n\n` +
    `(Your login code: ${code} — enter it on the app's login screen. Expires in ${minutes} min.)`
  );
}

interface ProfileRow {
  id: string;
  name: string;
  role: string;
  xp: number;
  streak_days: number;
  overall_accuracy: number;
  total_questions_solved: number;
  enrolled_subjects: string[] | null;
  target_exam_date: string | null;
}

async function fetchProfileByTelegramId(telegramId: number): Promise<ProfileRow | null> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, name, role, xp, streak_days, overall_accuracy, total_questions_solved, enrolled_subjects, target_exam_date')
    .eq('telegram_id', telegramId)
    .maybeSingle();
  if (error) {
    console.error('[telegram-bot] failed to fetch profile:', error);
    return null;
  }
  return data as unknown as ProfileRow | null;
}

const NOT_REGISTERED_TEXT =
  "Sizda hali profil yo'q. Avval saytda kirish kodi orqali ro'yxatdan o'ting — pastdagi \"🔑 Kod olish\" tugmasini bosing, kodni saytga kiriting, shundan so'ng profilingiz yaratiladi.";

// The fields these /command + hears handlers read; both telegraf contexts satisfy it.
type CommandCtx = {
  from: { id: number; username?: string; first_name?: string };
  chat: { id: number };
  reply: Context['reply'];
};

async function handleProfileCommand(ctx: CommandCtx): Promise<void> {
  const profile = await fetchProfileByTelegramId(ctx.from.id);
  if (!profile) {
    await ctx.reply(NOT_REGISTERED_TEXT, mainMenuKeyboard);
    return;
  }
  const subjects = profile.enrolled_subjects?.length ? profile.enrolled_subjects.join(', ') : "belgilanmagan";
  const examDate = profile.target_exam_date ?? "belgilanmagan";
  await ctx.reply(
    `👤 *${profile.name}*\n\n` +
      `⚡ XP: ${profile.xp}\n` +
      `🔥 Streak: ${profile.streak_days} kun\n` +
      `🎯 Umumiy aniqlik: ${Math.round(Number(profile.overall_accuracy))}%\n` +
      `📚 Yechilgan savollar: ${profile.total_questions_solved}\n` +
      `📖 Fanlar: ${subjects}\n` +
      `📅 Imtihon sanasi: ${examDate}`,
    { parse_mode: 'Markdown', ...mainMenuKeyboard }
  );
}

async function handleResultsCommand(ctx: CommandCtx): Promise<void> {
  const profile = await fetchProfileByTelegramId(ctx.from.id);
  if (!profile) {
    await ctx.reply(NOT_REGISTERED_TEXT, mainMenuKeyboard);
    return;
  }

  const [{ data: practiceRows }, { data: mockRows }] = await Promise.all([
    supabaseAdmin
      .from('practice_results')
      .select('subject_id, topic_name, accuracy, correct_answers, total_questions, completed_at')
      .eq('user_id', profile.id)
      .order('completed_at', { ascending: false })
      .limit(5),
    supabaseAdmin
      .from('mock_exam_results')
      .select('mock_title, score, max_score, grade, completed_at')
      .eq('user_id', profile.id)
      .order('completed_at', { ascending: false })
      .limit(5),
  ]);

  const practiceLines = (practiceRows ?? []).map(
    (r: { subject_id: string; topic_name: string; accuracy: number; correct_answers: number; total_questions: number }) =>
      `• ${r.subject_id} — ${r.topic_name}: ${r.correct_answers}/${r.total_questions} (${Math.round(Number(r.accuracy))}%)`
  );
  const mockLines = (mockRows ?? []).map(
    (r: { mock_title: string; score: number; max_score: number; grade: string }) =>
      `• ${r.mock_title}: ${r.score}/${r.max_score} (${r.grade})`
  );

  if (practiceLines.length === 0 && mockLines.length === 0) {
    await ctx.reply("Hali hech qanday test yechilmagan. Saytga kirib, mashq qilishni boshlang!", mainMenuKeyboard);
    return;
  }

  const sections = [
    practiceLines.length > 0 ? `📚 *So'nggi savollar banki:*\n${practiceLines.join('\n')}` : null,
    mockLines.length > 0 ? `📝 *So'nggi mock testlar:*\n${mockLines.join('\n')}` : null,
  ].filter(Boolean);

  await ctx.reply(sections.join('\n\n'), { parse_mode: 'Markdown', ...mainMenuKeyboard });
}

// Telegram never exposes a user's phone number to a bot through any API
// call — ctx.from only ever has id/username/first_name/last_name, on every
// bot on the platform, no exceptions. The ONLY way to get one is this
// contactRequest button (or the equivalent Mini App requestContact() — same
// explicit-tap requirement either way), which is why so many existing
// accounts have none: getting a login code never required it.
//
// Note this keeps the FULL menu and merely puts the share-phone button
// first. An earlier version showed only the contact button and refused
// every other action until it was tapped — that locked out real users who
// just wanted to log in. See phoneNudge below.
const PHONE_PROMPT_KEYBOARD = Markup.keyboard([
  [Markup.button.contactRequest(SHARE_PHONE_LABEL)],
  [BTN_CODE],
  [BTN_PROFILE, BTN_RESULTS],
]).resize();

async function hasPhoneOnFile(telegramId: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('phone_number')
    .eq('telegram_id', telegramId)
    .maybeSingle();
  if (error) {
    console.error('[telegram-bot] failed to check phone-on-file:', error);
    return true; // fail open — a transient DB error shouldn't block a returning user's login
  }
  return Boolean(data?.phone_number);
}

/**
 * Nudges for a phone number WITHOUT blocking anything.
 *
 * This used to hard-gate every action until a phone was shared, which locked
 * out every pre-existing account that had none — including real users who
 * could no longer get a login code at all. Login must never depend on an
 * optional profile field: the phone is needed for B2B invite matching, not
 * for authentication, and Telegram identity alone already authenticates.
 *
 * So: always let the action through, and append this ask to the reply when
 * the number is still missing. Returns the keyboard to attach, which puts
 * the share-phone button right under the message box either way.
 */
async function phoneNudge(telegramId: number): Promise<{ note: string; keyboard: typeof mainMenuKeyboard }> {
  if (await hasPhoneOnFile(telegramId)) return { note: '', keyboard: mainMenuKeyboard };
  return {
    note:
      "\n\n📱 Telefon raqamingiz kiritilmagan. O'quv markazi guruhiga qo'shilishingiz uchun pastdagi " +
      `"${SHARE_PHONE_LABEL}" tugmasini bosing.`,
    keyboard: PHONE_PROMPT_KEYBOARD,
  };
}

const NO_WEB_SESSION_TEXT =
  "Kod olish uchun saytdagi \"Telegram orqali kod olish\" tugmasini bosing — kod shu brauzerga bog'lanadi.\n\n" +
  "(To get a login code, press the \"Get code via Telegram\" button on the website; the code is tied to that browser.)";

/**
 * Codes are bound to the browser that started from the website. Menu buttons
 * and plain text reuse the binding from that browser's recent /start link;
 * with none, the user is sent back to the site. Resolves to undefined only
 * before the binding migration is applied (legacy unbound codes).
 */
async function issueBoundCode(
  ctx: { from: { id: number; username?: string; first_name?: string }; chat: { id: number } },
  phoneNumber?: string | null
): Promise<string | null> {
  const nonceHash = await findRecentNonceHash(ctx.from.id);
  if (nonceHash === null) return null;
  return issueLoginCode({
    telegramId: ctx.from.id,
    telegramUsername: ctx.from.username ?? null,
    telegramFirstName: ctx.from.first_name ?? null,
    chatId: ctx.chat.id,
    phoneNumber: phoneNumber ?? null,
    nonceHash,
  });
}

async function handleCodeCommand(ctx: CommandCtx): Promise<void> {
  try {
    const code = await issueBoundCode(ctx);
    if (!code) {
      await ctx.reply(NO_WEB_SESSION_TEXT);
      return;
    }
    const { note, keyboard } = await phoneNudge(ctx.from.id);
    await ctx.reply(loginCodeReplyText(code) + note, keyboard);
  } catch (err) {
    console.error('[telegram-bot] failed to issue login code:', err);
    await ctx.reply("Xatolik yuz berdi, birozdan so'ng qayta urinib ko'ring.");
  }
}

/**
 * Long-polling bot process — no public webhook URL/port needed on the
 * Digital Ocean droplet. Started from server.ts at boot if a bot token is
 * configured; if not, the app still runs (GET /api/auth/config reports
 * telegramConfigured: false so the frontend hides the login-code form
 * instead of sending users into a dead end).
 */
/**
 * Creates the bot and registers every handler — WITHOUT choosing a delivery
 * mode. Long-polling (a persistent process) and webhooks (serverless) both
 * need the exact same handlers, so this is shared by both entry points and
 * is safe to call more than once.
 */
function ensureBot(): Telegraf | null {
  if (bot) return bot;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.warn('[telegram-bot] TELEGRAM_BOT_TOKEN not set — bot login disabled.');
    return null;
  }

  bot = new Telegraf(token);

  // The "/" slash-command menu Telegram shows next to the message box —
  // separate from the persistent reply-keyboard buttons above (both work,
  // covers "show it as a command AND as a button").
  bot.telegram.setMyCommands([
    { command: 'kod', description: 'Kirish kodini olish' },
    { command: 'profil', description: 'Profilim va statistikam' },
    { command: 'natijalar', description: "So'nggi natijalarim" },
  ]).catch((err) => console.error('[telegram-bot] failed to register commands:', err));

  bot.start(async (ctx) => {
    const { note, keyboard } = await phoneNudge(ctx.from.id);
    // Deep link from the website: /start <startToken>. Issue the code right
    // away, bound to the browser that generated the token.
    const startToken = (ctx.payload ?? '').trim();
    if (START_TOKEN_RE.test(startToken)) {
      try {
        const bound = await issueLoginCode({
          telegramId: ctx.from.id,
          telegramUsername: ctx.from.username ?? null,
          telegramFirstName: ctx.from.first_name ?? null,
          chatId: ctx.chat.id,
          nonceHash: startToken,
        });
        await ctx.reply(loginCodeReplyText(bound) + note, keyboard);
      } catch (err) {
        console.error('[telegram-bot] failed to issue login code (start):', err);
        await ctx.reply("Xatolik yuz berdi, birozdan so'ng qayta urinib ko'ring.");
      }
      return;
    }
    await ctx.reply(
      "Xush kelibsiz! Milliy Sertifikat platformasiga xush kelibsiz.\n\n" +
        "🔑 Kod olish — saytga kirish uchun\n" +
        "👤 Profilim — statistikangizni ko'rish\n" +
        "📊 Natijalarim — so'nggi test natijalaringiz\n\n" +
        "(Welcome! Use the buttons below to get a login code, check your profile, or see your recent results.)" +
        note,
      keyboard
    );
  });

  bot.command('kod', handleCodeCommand);
  bot.hears(BTN_CODE, handleCodeCommand);

  bot.command('profil', handleProfileCommand);
  bot.hears(BTN_PROFILE, handleProfileCommand);

  bot.command('natijalar', handleResultsCommand);
  bot.hears(BTN_RESULTS, handleResultsCommand);

  bot.on('contact', async (ctx) => {
    try {
      const contact = ctx.message.contact;
      // SECURITY: a contact message can carry anyone's number — forwarding a
      // saved contact, or an entry typed by hand. Telegram only sets
      // `user_id` when the contact IS a Telegram user, and it equals
      // `ctx.from.id` only when the sender shared their own number via the
      // request-contact button. That equality is the sole proof of phone
      // ownership here, and this number is load-bearing:
      // findInvitedProfileByPhone in routes/auth.ts hands the caller a
      // teacher/center_admin placeholder profile that matches it. An absent
      // user_id fails this check too.
      if (contact.user_id !== ctx.from.id) {
        await ctx.reply(
          `Faqat o'zingizning telefon raqamingizni ulashishingiz mumkin. Iltimos, pastdagi "${SHARE_PHONE_LABEL}" tugmasini bosing.\n\n` +
            '(Only your own phone number can be shared — please use the button below.)',
          PHONE_PROMPT_KEYBOARD
        );
        return;
      }

      // Canonical form — Telegram returns "998900000000" with no "+", which
      // must be stored identically to a teacher-typed "+998 90 000 00 00"
      // for the two to ever reconcile to the same person.
      const sharedPhone = normalizePhone(contact.phone_number);

      // Write the number to the profile RIGHT NOW, not just into the
      // short-lived login code. Relying on redemption to persist it meant
      // anyone who shared their phone but didn't immediately finish logging
      // in stayed phone-less — and hasPhoneOnFile (the gate above) reads
      // profiles, so they'd be asked to share it again on every single
      // interaction, forever. No-op for a brand-new user with no profile
      // yet; their number still travels via the login code and gets set at
      // profile-creation time.
      const { error: phoneError } = await supabaseAdmin
        .from('profiles')
        .update({ phone_number: sharedPhone })
        .eq('telegram_id', ctx.from.id)
        .is('phone_number', null);
      if (phoneError) console.error('[telegram-bot] failed to persist shared phone:', phoneError);

      const code = await issueBoundCode(ctx, sharedPhone);
      if (!code) {
        await ctx.reply(NO_WEB_SESSION_TEXT, mainMenuKeyboard);
        return;
      }
      await ctx.reply(loginCodeReplyText(code), mainMenuKeyboard);
    } catch (err) {
      console.error('[telegram-bot] failed to issue login code (contact):', err);
      await ctx.reply("Xatolik yuz berdi, birozdan so'ng qayta urinib ko'ring.");
    }
  });

  // Any other text not matching a menu button/command still gets a code, so
  // an old client without the button UI (or someone who just types) isn't
  // stuck — same fallback as before, now also showing the menu. Still
  // Also nudges for a phone when one is missing, but never withholds the
  // code over it — see phoneNudge.
  bot.on('text', async (ctx) => {
    try {
      const code = await issueBoundCode(ctx);
      if (!code) {
        await ctx.reply(NO_WEB_SESSION_TEXT);
        return;
      }
      const { note, keyboard } = await phoneNudge(ctx.from.id);
      await ctx.reply(loginCodeReplyText(code) + note, keyboard);
    } catch (err) {
      console.error('[telegram-bot] failed to issue login code (text):', err);
    }
  });

  return bot;
}

/**
 * Long-polling mode — for a persistent process only (local dev, a VPS).
 * MUST NOT be called from a serverless function: Vercel tears the process
 * down between requests, so a long-poll loop never survives, and two
 * pollers on one token make Telegram 409 one of them. Serverless uses
 * handleWebhookUpdate below instead.
 */
export function startTelegramBot(): void {
  const b = ensureBot();
  if (!b) return;

  // launch() only resolves once the bot STOPS (it's a standing long-poll
  // loop, not a one-shot connect) — log immediately instead of chaining off
  // a .then() that would never fire during normal operation. A startup
  // failure (bad token, network) still surfaces via .catch().
  b.launch().catch((err) => console.error('[telegram-bot] failed to start:', err));
  console.log(`[telegram-bot] long-polling started for @${process.env.TELEGRAM_BOT_USERNAME ?? '?'}`);

  process.once('SIGINT', () => bot?.stop('SIGINT'));
  process.once('SIGTERM', () => bot?.stop('SIGTERM'));
}

/**
 * Webhook mode — how the bot runs on Vercel. Telegram POSTs each update to
 * our endpoint, so there is no standing connection to keep alive and the
 * handler works fine in a serverless function that only lives for the
 * duration of one request.
 */
export async function handleWebhookUpdate(update: unknown): Promise<boolean> {
  const b = ensureBot();
  if (!b) return false;
  await b.handleUpdate(update as Parameters<Telegraf['handleUpdate']>[0]);
  return true;
}
