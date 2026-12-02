import { supabaseAdmin } from './supabase';

/**
 * Bot API file URLs are of the form
 * https://api.telegram.org/file/bot<TOKEN>/<path> — the token would leak to
 * every client that ever rendered a profile pic if we stored that URL
 * directly on profiles.avatar. Instead we download the photo server-side
 * once and re-host it in Supabase Storage, so the token never reaches the
 * browser.
 */
export async function fetchAndStoreTelegramAvatar(telegramId: number): Promise<string | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;

  try {
    const photosRes = await fetch(
      `https://api.telegram.org/bot${token}/getUserProfilePhotos?user_id=${telegramId}&limit=1`
    );
    const photosJson = await photosRes.json();
    const sizes = photosJson?.result?.photos?.[0];
    if (!sizes || sizes.length === 0) return null;

    // Sizes are ordered smallest-to-largest; take the largest available.
    const fileId = sizes[sizes.length - 1].file_id;

    const fileRes = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${fileId}`);
    const fileJson = await fileRes.json();
    const filePath = fileJson?.result?.file_path;
    if (!filePath) return null;

    const imageRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
    if (!imageRes.ok) return null;
    const buffer = Buffer.from(await imageRes.arrayBuffer());

    const ext = filePath.split('.').pop() || 'jpg';
    const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    const storagePath = `${telegramId}.${ext}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from('avatars')
      .upload(storagePath, buffer, { contentType, upsert: true });
    if (uploadError) {
      console.error('[telegram-avatar] upload failed:', uploadError.message);
      return null;
    }

    const { data } = supabaseAdmin.storage.from('avatars').getPublicUrl(storagePath);
    // Cache-bust so a later re-fetch (e.g. the user changed their Telegram
    // photo) isn't served a stale cached image at the same path.
    return `${data.publicUrl}?v=${Date.now()}`;
  } catch (err) {
    console.error('[telegram-avatar] fetch failed:', err);
    return null;
  }
}
