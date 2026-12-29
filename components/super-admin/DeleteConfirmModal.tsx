// components/super-admin/DeleteConfirmModal.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { Trash2, AlertTriangle } from 'lucide-react';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  DeleteConfirmState,
  tx,
} from './superAdminConfig';

interface DeleteConfirmModalProps {
  deleteConfirm: DeleteConfirmState;
  lang: string;
  isLoading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeleteConfirmModal({
  deleteConfirm,
  lang,
  isLoading = false,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    setConfirmText('');
  }, [deleteConfirm]);

  if (!deleteConfirm) return null;

  const isPermanent = deleteConfirm.mode === 'permanent';
  const isPermanentClub = isPermanent && deleteConfirm.type === 'club';

  const fallbackWord = tx(lang, 'SLET', 'DELETE');
  const clubNameTarget = (deleteConfirm.name || '').trim();
  const requiredValue =
    isPermanentClub && clubNameTarget.length > 0 ? clubNameTarget : fallbackWord;

  const isConfirmed =
    !isPermanent ||
    (isPermanentClub && clubNameTarget.length > 0
      ? confirmText.trim().toLowerCase() === requiredValue.toLowerCase()
      : confirmText.trim().toUpperCase() === requiredValue);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-[80] flex items-center justify-center p-3 sm:p-4">
      <div
        className={`bg-white rounded-xl max-w-md w-full shadow-2xl border border-neutral-200 ${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              isPermanent ? 'bg-black text-orange-500' : 'bg-orange-500 text-white'
            }`}
          >
            {isPermanent ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <Trash2 className="w-4 h-4" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {isPermanent
                ? tx(lang, 'Permanent Sletning', 'Permanent Deletion')
                : tx(lang, 'Bekræft Deaktivering', 'Confirm Deactivation')}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
              {isPermanentClub ? (
                <>
                  {tx(
                    lang,
                    'Du er ved at slette klubben ',
                    'You are about to permanently delete club '
                  )}
                  <span className="font-bold text-neutral-900">
                    &quot;{deleteConfirm.name}&quot;
                  </span>
                  {tx(
                    lang,
                    ' og tilknyttede hold og klub-brugere fra databasen. En anonymiseret sletningslog gemmes til sporbarhed. Denne handling kan ikke fortrydes.',
                    ' and its linked teams and club users from the database. An anonymized deletion log is saved for traceability. This action cannot be undone.'
                  )}
                </>
              ) : isPermanent ? (
                <>
                  {tx(lang, 'Du er ved at slette ', 'You are about to permanently delete ')}
                  <span className="font-bold text-neutral-900">
                    &quot;{deleteConfirm.name}&quot;
                  </span>
                  {tx(
                    lang,
                    ' helt fra databasen. Denne handling kan ikke fortrydes.',
                    ' from the database. This action cannot be undone.'
                  )}
                </>
              ) : (
                <>
                  {tx(lang, 'Vil du flytte ', 'Move ')}
                  <span className="font-bold text-neutral-900">
                    &quot;{deleteConfirm.name}&quot;
                  </span>
                  {tx(
                    lang,
                    ' til inaktiv? Elementet deaktiveres og kan gendannes senere.',
                    ' to inactive? The item will be deactivated and can be restored later.'
                  )}
                </>
              )}
            </p>
          </div>
        </div>

        {/* OPTÆLLING AF DATA DER SLETTES (KUN FOR KLUB) */}
        {isPermanentClub && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-md border border-neutral-200 bg-neutral-50 p-2 text-center">
              <div className="text-sm font-black text-neutral-900">1</div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                {tx(lang, 'Klub', 'Club')}
              </div>
            </div>
            <div className="rounded-md border border-neutral-200 bg-neutral-50 p-2 text-center">
              <div className="text-sm font-black text-neutral-900">
                {deleteConfirm.clubTeamsCount ?? 0}
              </div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                {tx(lang, 'Hold', 'Teams')}
              </div>
            </div>
            <div className="rounded-md border border-neutral-200 bg-neutral-50 p-2 text-center">
              <div className="text-sm font-black text-neutral-900">
                {deleteConfirm.clubUsersCount ?? 0}
              </div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                {tx(lang, 'Brugere', 'Users')}
              </div>
            </div>
          </div>
        )}

        {isPermanent && (
          <div
            className={`bg-neutral-950 text-white rounded-lg border border-neutral-800 space-y-2 ${GLOBAL_SPACING.card}`}
          >
            <label className="text-[9px] font-bold text-orange-500 uppercase tracking-wider block leading-snug">
              {isPermanentClub && clubNameTarget.length > 0
                ? tx(
                    lang,
                    `Skriv klubnavnet "${requiredValue}" for at bekræfte`,
                    `Type club name "${requiredValue}" to confirm`
                  )
                : tx(
                    lang,
                    `Skriv "${requiredValue}" for at bekræfte`,
                    `Type "${requiredValue}" to confirm`
                  )}
            </label>
            <input
              type="text"
              autoComplete="off"
              value={confirmText}
              disabled={isLoading}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={requiredValue}
              autoFocus
              className={`${UI_CLASSES.input} bg-neutral-900 border-neutral-700 text-white placeholder:text-neutral-500 disabled:opacity-50`}
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
          >
            {tx(lang, 'Annuller', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!isConfirmed || isLoading}
            className="px-3.5 py-1.5 rounded-md bg-orange-500 hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
          >
            {isLoading
              ? tx(lang, 'Sletter...', 'Deleting...')
              : isPermanent
              ? tx(lang, 'Slet Permanent', 'Delete Permanently')
              : tx(lang, 'Bekræft Deaktivering', 'Confirm Deactivate')}
          </button>
        </div>
      </div>
    </div>
  );
}