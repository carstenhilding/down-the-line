// components/SupportModeBanner.tsx
'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Eye, EyeOff, ArrowLeft } from 'lucide-react';
import { useUser } from './UserContext';

interface SupportModeBannerProps {
  lang: 'da' | 'en';
}

export default function SupportModeBanner({ lang }: SupportModeBannerProps) {
  const router = useRouter();
  const {
    supportSession,
    isSupportMode,
    togglePrivacyShield,
    exitSupportSession,
  } = useUser();

  if (!isSupportMode || !supportSession) return null;

  const isEn = lang === 'en';
  const isShieldOn = supportSession.privacyShieldEnabled;

  const handleExit = () => {
    exitSupportSession();
    router.push(`/${lang}/super-admin`);
  };

  return (
    <div className="w-full bg-neutral-950 text-white border-b-2 border-orange-500 px-3 py-2 lg:px-4 2xl:px-5 shrink-0 z-30">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        {/* Venstre: Status & Klubnavn */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-6 h-6 rounded bg-orange-500 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[9px] font-black uppercase tracking-wider text-orange-500">
                {isEn ? 'Zero-Trust Support View' : 'Zero-Trust Support-visning'}
              </span>
              <span className="text-neutral-600">·</span>
              <span className="text-xs font-black uppercase tracking-wider text-white truncate">
                {supportSession.clubName}
              </span>
              <span className="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                {supportSession.subscriptionLevel}
              </span>
            </div>
            <p className="text-[10px] text-neutral-400 truncate">
              {isShieldOn
                ? isEn
                  ? 'Privacy Shield active: personal contact details are masked.'
                  : 'Privacy Shield aktiv: personlige kontaktoplysninger er sløret.'
                : isEn
                ? 'Privacy Shield disabled: personal details are visible for troubleshooting.'
                : 'Privacy Shield slået fra: persondata er synlige til fejlsøgning.'}
            </p>
          </div>
        </div>

        {/* Højre: Privacy Shield toggle + Afslut */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={togglePrivacyShield}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
              isShieldOn
                ? 'bg-neutral-900 border-orange-500/60 text-orange-400 hover:border-orange-500'
                : 'bg-white border-white text-neutral-900 hover:bg-neutral-200'
            }`}
          >
            {isShieldOn ? (
              <EyeOff className="w-3 h-3 shrink-0" />
            ) : (
              <Eye className="w-3 h-3 shrink-0" />
            )}
            <span>
              {isShieldOn
                ? isEn
                  ? 'Privacy Shield: On'
                  : 'Privacy Shield: Til'
                : isEn
                ? 'Privacy Shield: Off'
                : 'Privacy Shield: Fra'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExit}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3 shrink-0" />
            <span>
              {isEn ? 'Exit to Super Admin' : 'Afslut & tilbage til Super Admin'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}