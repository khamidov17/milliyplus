import React, { useEffect, useRef, useState } from 'react';
import { Send, Lock, ExternalLink, Check, RefreshCw } from 'lucide-react';
import { useApp } from '../context/useApp';
import { TermsModal } from './TermsModal';

/**
 * Single-step login: open the Telegram bot to get a 6-digit code, enter it
 * here. No phone number collected at all — the earlier phone-first flow
 * required looking up a stored phone_number to find who to message, which
 * is fragile (inconsistent stored formats, and Telegram refuses to message
 * anyone who hasn't pressed Start on this exact bot yet). This is simpler
 * and can't have that failure mode: the code only ever exists because the
 * student just messaged the bot themselves, so delivery is guaranteed.
 */
export default function AuthPage({ onBack }: { onBack?: () => void }) {
  const { loginWithTelegram } = useApp();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [botUsername, setBotUsername] = useState<string | null>(null);
  // Start token from POST /api/auth/login-session: ties the code the bot sends
  // to THIS browser (httpOnly cookie set by the same response).
  const [startToken, setStartToken] = useState<string | null>(null);
  const [botConfigLoading, setBotConfigLoading] = useState(true);
  const [botConfigError, setBotConfigError] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const codeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setInterval(() => {
      setResendCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCountdown]);

  const loadBotConfig = async () => {
    setBotConfigLoading(true);
    setBotConfigError(false);
    try {
      const res = await fetch('/api/auth/config', { cache: 'no-store' });
      if (!res.ok) throw new Error('Bot configuration request failed');
      const cfg = await res.json();
      const username = typeof cfg?.telegramBotUsername === 'string' ? cfg.telegramBotUsername.trim() : '';
      setBotUsername(username || null);
      setBotConfigError(!username);
      if (username) {
        const session = await fetch('/api/auth/login-session', { method: 'POST', credentials: 'include', cache: 'no-store' });
        if (!session.ok) throw new Error('Login session request failed');
        const body = await session.json();
        setStartToken(typeof body?.startToken === 'string' ? body.startToken : null);
      }
    } catch {
      setBotUsername(null);
      setBotConfigError(true);
    } finally {
      setBotConfigLoading(false);
    }
  };

  useEffect(() => {
    void loadBotConfig();
  }, []);

  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
    setError('');
  };

  const handleLogin = async () => {
    if (code.length !== 6) {
      setError("Kod 6 xonali bo'lishi kerak");
      return;
    }
    setError('');
    setLoading(true);
    try {
      // No manual redirect/reload needed — loginWithTelegram sets the real
      // session cookie server-side and hydrates AppContext directly; App.tsx
      // swaps to the app shell automatically once telegramUser is set.
      await loginWithTelegram(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kod noto'g'ri yoki muddati o'tgan.");
    } finally {
      setLoading(false);
    }
  };

  const botLink = botUsername && startToken ? `https://t.me/${botUsername}?start=${startToken}` : null;

  return (
    <div className="min-h-screen bg-white dark:bg-gray-900 flex items-center justify-center p-4">
      <div className="absolute top-0 left-0 w-96 h-96 bg-gray-100 dark:bg-gray-800 rounded-full mix-blend-multiply filter blur-3xl opacity-10 -z-10" />
      <div className="absolute bottom-0 right-0 w-96 h-96 bg-gray-200 dark:bg-gray-700 rounded-full mix-blend-multiply filter blur-3xl opacity-10 -z-10" />

      <div className="w-full max-w-md">
        {onBack && (
          <button type="button" onClick={onBack} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-gray-500 hover:text-brand-600">
            <span aria-hidden="true">←</span> Bosh sahifaga qaytish
          </button>
        )}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-brand-50 dark:bg-brand-500/15 rounded-full mb-4 shadow-none">
            <Lock className="w-8 h-8 text-brand-500 dark:text-brand-400" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2 dark:text-white/90">Xush kelibsiz!</h1>
          <p className="text-gray-600 dark:text-gray-300">Imtihonlarga tayyorlanishni boshlang</p>
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-md overflow-hidden border border-gray-200 dark:border-gray-800">
          <div className="p-8">
            {/* Step Indicator */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-brand-500 dark:bg-brand-500 text-white text-xs font-bold flex items-center justify-center">1</div>
                  <span className="text-xs font-semibold text-gray-800 dark:text-white/90">Telegram bot</span>
                </div>
              </div>
              <div className="flex-1 h-0.5 bg-gray-100 dark:bg-gray-800 mx-2" />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <div className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${code.length > 0 ? 'bg-brand-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'}`}>2</div>
                  <span className={`text-xs font-semibold ${code.length > 0 ? 'text-gray-800 dark:text-white/90' : 'text-gray-400 dark:text-gray-500'}`}>Kodni kiritish</span>
                </div>
              </div>
              <div className="flex-1 h-0.5 bg-gray-100 dark:bg-gray-800 mx-2" />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <div className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${code.length === 6 ? 'bg-brand-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'}`}>3</div>
                  <span className={`text-xs font-semibold ${code.length === 6 ? 'text-gray-800 dark:text-white/90' : 'text-gray-400 dark:text-gray-500'}`}>Kiring</span>
                </div>
              </div>
            </div>

            <a
              href={botLink ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!botLink}
              className={`w-full bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 text-white font-semibold py-3 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 shadow-lg hover:shadow-xl mb-3 ${
                !botLink ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              <ExternalLink className="w-5 h-5" />
              Telegram orqali kod olish
            </a>
            <div className="min-h-5 mb-6 text-center">
              {botUsername ? (
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  @{botUsername} botini oching va bot yuborgan 6 xonali kodni quyida kiriting.
                </p>
              ) : botConfigLoading ? (
                <p className="text-xs text-gray-500 dark:text-gray-400" aria-live="polite">Telegram bot yuklanmoqda...</p>
              ) : botConfigError ? (
                <div role="alert" className="inline-flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
                  <span>Telegram botga ulanib bo‘lmadi.</span>
                  <button type="button" onClick={() => void loadBotConfig()} className="inline-flex items-center gap-1 font-semibold hover:underline">
                    <RefreshCw className="h-3 w-3" /> Qayta urinish
                  </button>
                </div>
              ) : null}
            </div>

            <div className="mb-6">
              <label htmlFor="telegram-login-code" className="block text-sm font-semibold text-gray-800 dark:text-white/90 mb-3 text-center">
                Tasdiqlash kodi
              </label>
              <input
                ref={codeInputRef}
                id="telegram-login-code"
                type="text"
                inputMode="numeric"
                value={code}
                onChange={handleCodeChange}
                placeholder="000000"
                maxLength={6}
                className="w-full text-center text-4xl font-bold tracking-widest px-4 py-4 border-2 border-gray-200 dark:border-gray-800 rounded-xl focus:border-brand-500 focus:outline-none transition-all bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-white/90 placeholder:text-gray-400 dark:placeholder:text-gray-500"
              />
              <div aria-hidden="true" className="flex justify-center gap-3 mt-4">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className={`w-3 h-3 rounded-full transition-all ${
                      i < code.length ? 'bg-brand-500 dark:bg-brand-500 scale-100' : 'bg-gray-100 dark:bg-gray-800 scale-90'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between mt-4">
                <p className="text-xs text-gray-500 dark:text-gray-400">Kod 2 daqiqa amal qiladi</p>
                {resendCountdown > 0 ? (
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold">{resendCountdown}s yana urinish</span>
                ) : (
                  <button
                    onClick={() => {
                      if (botLink) {
                        window.open(botLink, '_blank');
                        setResendCountdown(5);
                        codeInputRef.current?.focus();
                      }
                    }}
                    className="text-xs font-bold text-brand-500 dark:text-brand-400 hover:underline"
                  >
                    Telegram botni qayta ochish
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div role="alert" aria-live="assertive" className="mb-6 p-3 bg-red-50 border-l-4 border-red-500 rounded">
                <p className="text-sm text-red-700">{error}</p>
              </div>
            )}

            <button
              onClick={handleLogin}
              disabled={loading || code.length !== 6}
              className="w-full bg-brand-500 dark:bg-brand-500 hover:bg-brand-600 disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-gray-800 dark:disabled:text-gray-400 text-white font-semibold py-3 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 shadow-lg hover:shadow-xl"
            >
              {loading ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Tekshirilmoqda...
                </>
              ) : code.length === 6 ? (
                <>
                  <Check className="w-5 h-5" />
                  Kirish
                </>
              ) : (
                <>
                  <Send className="w-5 h-5" />
                  Kodni kiritish
                </>
              )}
            </button>

            <p className="text-xs text-gray-500 dark:text-gray-400 text-center mt-6 leading-relaxed">
              Davom etish orqali siz bizning{' '}
              <button
                type="button"
                onClick={() => setIsTermsOpen(true)}
                className="text-brand-500 dark:text-brand-400 hover:text-brand-600 font-semibold underline-offset-2 hover:underline"
              >
                Shartlar va Maxfiylik siyosatiga
              </button>{' '}
              rozi borasiz.
            </p>
          </div>
        </div>
      </div>

      <TermsModal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} />
    </div>
  );
}
