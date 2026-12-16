// components/super-admin/DeleteConfirmModal.tsx
'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';
import {
  GLOBAL_SPACING,
  DeleteConfirmState,
  tx,
} from './superAdminConfig';

interface DeleteConfirmModalProps {
  deleteConfirm: DeleteConfirmState;
  lang: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeleteConfirmModal({
  deleteConfirm,
  lang,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  if (!deleteConfirm) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-[80] flex items-center justify-center p-4">
      <div
        className={`bg-white rounded-xl max-w-md w-full shadow-2xl border border-neutral-200 ${GLOBAL_SPACING.card}`}
      >
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 bg-orange-500 text-white rounded-lg flex items-center justify-center shrink-0">
            <Trash2 className="w-4 h-4" />
          </div>
          <div className="flex-1">
            <h3 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'Bekræft Deaktivering', 'Confirm Deactivation')}
            </h3>
            <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
              {tx(lang, 'Vil du flytte ', 'Move ')}
              <span className="font-bold text-neutral-900">&quot;{deleteConfirm.name}&quot;</span>
              {tx(
                lang,
                ' til inaktiv? Elementet deaktiveres og kan gendannes senere.',
                ' to inactive? The item will be deactivated and can be restored later.'
              )}
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4 pt-3 border-t border-neutral-100">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            {tx(lang, 'Annuller', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3.5 py-1.5 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
          >
            {tx(lang, 'Bekræft Sletning', 'Confirm Deactivate')}
          </button>
        </div>
      </div>
    </div>
  );
}