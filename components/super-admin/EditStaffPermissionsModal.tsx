// components/super-admin/EditStaffPermissionsModal.tsx
'use client';

import React from 'react';
import { X } from 'lucide-react';
import { UserRole } from '@/lib/server/data';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  dtlStaffRoles,
  dtlRolePresets,
  permissionLabels,
  tx,
  getRoleLabel,
} from './superAdminConfig';

interface EditStaffPermissionsModalProps {
  editingStaff: any | null;
  lang: string;
  isLoading: boolean;
  onChange: (updatedStaff: any) => void;
  onClose: () => void;
  onSave: () => void;
}

export default function EditStaffPermissionsModal({
  editingStaff,
  lang,
  isLoading,
  onChange,
  onClose,
  onSave,
}: EditStaffPermissionsModalProps) {
  if (!editingStaff) return null;

  const isEn = lang === 'en';

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-[80] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl max-w-2xl w-full shadow-2xl border border-neutral-200 max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div
          className={`flex justify-between items-start border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Rettighedsstyring (IAM)', 'Access Management (IAM)')}
            </span>
            <h3 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {editingStaff.name}
            </h3>
            <p className="text-[11px] text-neutral-500">{editingStaff.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${GLOBAL_SPACING.grid}`}>
            <div>
              <label className={UI_CLASSES.label}>{tx(lang, 'DTL Rolle', 'DTL Role')}</label>
              <select
                disabled={editingStaff.isOwner}
                className={UI_CLASSES.select}
                value={editingStaff.role}
                onChange={(e) => {
                  const newR = e.target.value as UserRole;
                  onChange({
                    ...editingStaff,
                    role: newR,
                    customPermissions: dtlRolePresets[newR]
                      ? { ...dtlRolePresets[newR].permissions }
                      : editingStaff.customPermissions,
                  });
                }}
              >
                {dtlStaffRoles.map((r) => (
                  <option key={r} value={r}>
                    {getRoleLabel(r, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_CLASSES.label}>
                {tx(lang, 'Stilling / Titel', 'Job Title')}
              </label>
              <input
                type="text"
                className={UI_CLASSES.input}
                value={editingStaff.title || ''}
                onChange={(e) => onChange({ ...editingStaff, title: e.target.value })}
                placeholder="Head of Sales Europe"
              />
            </div>
          </div>

          <div
            className={`bg-neutral-950 rounded-lg border border-neutral-800 ${GLOBAL_SPACING.card}`}
          >
            <div className="text-[9px] font-bold text-orange-500 uppercase tracking-wider mb-3">
              {tx(lang, 'Granulære Systemrettigheder', 'Granular System Permissions')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {permissionLabels.map((perm) => {
                const isChecked =
                  editingStaff.role === UserRole.DTLOwner
                    ? true
                    : !!editingStaff.customPermissions?.[perm.key];
                return (
                  <label
                    key={perm.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-md border transition-colors cursor-pointer ${
                      isChecked
                        ? 'bg-neutral-900 border-orange-500/60'
                        : 'bg-neutral-900/40 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={editingStaff.role === UserRole.DTLOwner}
                      checked={isChecked}
                      onChange={() => {
                        onChange({
                          ...editingStaff,
                          customPermissions: {
                            ...editingStaff.customPermissions,
                            [perm.key]: !isChecked,
                          },
                        });
                      }}
                      className="mt-0.5 w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer"
                    />
                    <div>
                      <div className="text-[11px] font-bold text-white leading-tight">
                        {isEn ? perm.labelEn : perm.labelDa}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5 leading-snug">
                        {isEn ? perm.subEn : perm.subDa}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              {tx(lang, 'Annuller', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={isLoading}
              className="px-4 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
            >
              {isLoading
                ? tx(lang, 'Gemmer...', 'Saving...')
                : tx(lang, 'Gem Rettigheder', 'Save Permissions')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}