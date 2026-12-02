import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface TermsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Plain-language terms + privacy note — the login screen's link used to go
 * nowhere (href="#"). Deliberately short and casual, not a formal legal
 * document (per explicit request: "shouldn't be anything serious").
 */
export const TermsModal: React.FC<TermsModalProps> = ({ isOpen, onClose }) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="terms-title" className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] dark:bg-gray-900">
        <div className="p-5 border-b border-gray-100 flex items-center justify-between dark:border-gray-800">
          <h2 id="terms-title" className="font-bold text-lg text-gray-900 dark:text-white/90">Shartlar va Maxfiylik siyosati</h2>
          <button ref={closeButtonRef} onClick={onClose} aria-label="Yopish" className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500 dark:text-gray-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-sm text-gray-700 leading-relaxed dark:text-gray-200">
          <section>
            <h3 className="font-bold text-gray-900 mb-1.5 dark:text-white/90">Platforma haqida</h3>
            <p>
              Milliy Sertifikat — Milliy sertifikat imtihoniga tayyorlanish uchun savollar banki, mock testlar va
              statistikani taqdim etuvchi ta'lim platformasi. Platformadagi savollar mashq qilish uchun mo'ljallangan
              va haqiqiy imtihon natijasini kafolatlamaydi.
            </p>
          </section>

          <section>
            <h3 className="font-bold text-gray-900 mb-1.5 dark:text-white/90">Kirish (Telegram orqali)</h3>
            <p>
              Hisobingizga faqat Telegram bot orqali yuborilgan kod bilan kirasiz. Ismingiz, Telegram foydalanuvchi
              nomingiz va (agar ulashsangiz) telefon raqamingiz hisobingizni yaratish va sizni tanish uchun
              saqlanadi. Parolni biz saqlamaymiz — buni Telegram o'zi boshqaradi.
            </p>
          </section>

          <section>
            <h3 className="font-bold text-gray-900 mb-1.5 dark:text-white/90">Qanday ma'lumot yig'amiz</h3>
            <p>
              Yechgan savollaringiz, test natijalaringiz, XP va streak kabi o'quv statistikangizni saqlaymiz — bu
              faqat sizga shaxsiy taraqqiyotingizni ko'rsatish va tavsiyalar berish uchun ishlatiladi. Bu
              ma'lumotlarni uchinchi tomonlarga sotmaymiz.
            </p>
          </section>

          <section>
            <h3 className="font-bold text-gray-900 mb-1.5 dark:text-white/90">Sizning huquqlaringiz</h3>
            <p>
              Istalgan vaqtda hisobingizni o'chirishni yoki ma'lumotlaringizni tozalashni so'rashingiz mumkin —
              buning uchun Profil sahifasidagi “Yordam va hisob ma’lumotlari” bo‘limida so‘rov yuboring. So‘rovning holati shu yerda ko‘rsatiladi.
            </p>
          </section>

          <section>
            <h3 className="font-bold text-gray-900 mb-1.5 dark:text-white/90">Oddiy qoidalar</h3>
            <p>
              Hisobingizni boshqa birov bilan bo'lishmang, platformani suiiste'mol qilmang (masalan, savollar
              bazasini avtomatik yuklab olish), va boshqa foydalanuvchilarga hurmat bilan munosabatda bo'ling.
            </p>
          </section>

          <p className="text-xs text-gray-400 pt-2 border-t border-gray-100 dark:text-gray-500 dark:border-gray-800">
            Bu sahifa oddiy tushuntirish uchun, rasmiy yuridik hujjat emas.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
};
