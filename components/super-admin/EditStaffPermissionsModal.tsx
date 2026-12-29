// components/super-admin/EditStaffPermissionsModal.tsx
'use client';

import React from 'react';
import { X, Lock, RotateCcw } from 'lucide-react';
import { UserRole, FULL_OWNER_PERMISSIONS } from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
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
  const { user: currentUser } = useUser();

  if (!editingStaff) return null;

  const isEn = lang === 'en';
  const isCurrentUserOwner =
    currentUser?.role === UserRole.DTLOwner || currentUser?.isOwner === true;

  const isPrimaryFounder =
    editingStaff.id === 'owner-carsten-hilding' ||
    (editingStaff.email || '').trim().toLowerCase() === 'carstenhilding@gmail.com';

  const isTargetOwnerRole = editingStaff.role === UserRole.DTLOwner;
  const isSelf = editingStaff.id === currentUser?.id;

  // En ikke-ejer må ikke redigere en ejer-konto
  const isReadOnlyTarget =
    (isPrimaryFounder || isTargetOwnerRole) && !isCurrentUserOwner;

  // Rollen er låst for hovedejer, ved redigering af sig selv, eller for ikke-ejer på ejer-konto
  const isRoleLocked = isPrimaryFounder || isSelf || isReadOnlyTarget;

  // Beføjelser er altid låst på 8/8 for Ejer-rollen
  const arePermissionsLocked = isPrimaryFounder || isTargetOwnerRole || isReadOnlyTarget;

  const selectableRoles = isCurrentUserOwner
    ? dtlStaffRoles
    : dtlStaffRoles.filter((r) => r !== UserRole.DTLOwner);

  const activePermissions = isTargetOwnerRole
    ? FULL_OWNER_PERMISSIONS
    : editingStaff.customPermissions || {};

  const activeCount = permissionLabels.filter((p) => !!activePermissions[p.key]).length;
  const rolePreset = dtlRolePresets[editingStaff.role as UserRole];

  const handleToggleAll = (enable: boolean) => {
    if (arePermissionsLocked) return;
    const nextPerms: Record<string, boolean> = {};
    permissionLabels.forEach((p) => {
      // Beskyt mod at fjerne sin egen adgang til at styre DTL-stab
      if (isSelf && p.key === 'canManageDTLStaff') {
        nextPerms[p.key] = true;
      } else {
        nextPerms[p.key] = enable;
      }
    });
    onChange({
      ...editingStaff,
      customPermissions: nextPerms,
    });
  };

  const handleResetToRoleDefault = () => {
    if (arePermissionsLocked || !rolePreset) return;
    const presetPerms = { ...rolePreset.permissions };
    if (isSelf) {
      presetPerms.canManageDTLStaff = true;
    }
    onChange({
      ...editingStaff,
      customPermissions: presetPerms,
    });
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-[80] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl max-w-2xl w-full shadow-2xl border border-neutral-200 max-h-[90vh] overflow-y-auto custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex justify-between items-start border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}
        >
          <div className="min-w-0">
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Rettighedsstyring (IAM)', 'Access Management (IAM)')}
            </span>
            <h3 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900 truncate">
              {editingStaff.name}
            </h3>
            <p className="text-[11px] text-neutral-500 truncate">{editingStaff.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx(lang, 'Luk', 'Close')}
            className="p-1 rounded-md text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
          {isReadOnlyTarget && (
            <div className="rounded-md border border-orange-500/40 bg-orange-50 px-3 py-2 flex items-center gap-2 text-[11px] font-bold text-neutral-800">
              <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span>
                {tx(
                  lang,
                  'Ejer-kontoen er beskyttet og kan kun redigeres af ejeren.',
                  'The Owner account is protected and can only be edited by the Owner.'
                )}
              </span>
            </div>
          )}

          <div className={`grid grid-cols-1 sm:grid-cols-2 ${GLOBAL_SPACING.grid}`}>
            <div>
              <label className={UI_CLASSES.label}>{tx(lang, 'DTL Rolle', 'DTL Role')}</label>
              <select
                disabled={isRoleLocked}
                className={`${UI_CLASSES.select} disabled:opacity-60 disabled:cursor-not-allowed`}
                value={editingStaff.role}
                onChange={(e) => {
                  const newR = e.target.value as UserRole;
                  const nextPerms =
                    newR === UserRole.DTLOwner
                      ? { ...FULL_OWNER_PERMISSIONS }
                      : dtlRolePresets[newR]
                      ? { ...dtlRolePresets[newR].permissions }
                      : editingStaff.customPermissions;
                  onChange({
                    ...editingStaff,
                    role: newR,
                    isOwner: newR === UserRole.DTLOwner,
                    customPermissions: nextPerms,
                  });
                }}
              >
                {/* Hvis målet er DTLOwner, vises rollen stadig korrekt selvom dropdown er låst */}
                {!selectableRoles.includes(editingStaff.role) && (
                  <option value={editingStaff.role}>
                    {getRoleLabel(editingStaff.role, lang)}
                  </option>
                )}
                {selectableRoles.map((r) => (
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
                disabled={isReadOnlyTarget}
                className={`${UI_CLASSES.input} disabled:opacity-60 disabled:cursor-not-allowed`}
                value={editingStaff.title || ''}
                onChange={(e) => onChange({ ...editingStaff, title: e.target.value })}
                placeholder="Head of Sales Europe"
              />
            </div>
          </div>

          {/* Rolle-beskrivelse (matcher opret-panelet) */}
          {rolePreset && (
            <div className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-md">
              <div className="text-[9px] font-bold text-orange-600 uppercase tracking-wider mb-0.5">
                {tx(lang, 'Rolle-beskrivelse', 'Role Description')}
              </div>
              <p className="text-[11px] text-neutral-600 leading-relaxed">
                {isEn ? rolePreset.descriptionEn : rolePreset.descriptionDa}
              </p>
            </div>
          )}

          {/* MØRK IAM-MATRIX */}
          <div
            className={`bg-neutral-950 rounded-lg border border-neutral-800 text-white ${GLOBAL_SPACING.card}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2.5 border-b border-neutral-800">
              <div>
                <div className="text-[9px] font-bold text-orange-500 uppercase tracking-wider">
                  {tx(lang, 'Granulære Systemrettigheder', 'Granular System Permissions')}
                </div>
                <p className="text-[10px] text-neutral-400 mt-0.5">
                  {isTargetOwnerRole
                    ? tx(
                        lang,
                        `Ejer-rollen har automatisk fuld systemadgang (${permissionLabels.length}/${permissionLabels.length}).`,
                        `The Owner role automatically has full system access (${permissionLabels.length}/${permissionLabels.length}).`
                      )
                    : tx(
                        lang,
                        'Slå individuelle beføjelser til eller fra',
                        'Toggle individual capabilities on or off'
                      )}
                </p>
              </div>
              <span className="text-[9px] bg-neutral-900 text-orange-500 px-2 py-0.5 rounded font-black uppercase border border-orange-500/30">
                {activeCount} / {permissionLabels.length} {tx(lang, 'Aktive', 'Active')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {permissionLabels.map((perm) => {
                const isChecked = isTargetOwnerRole
                  ? true
                  : !!editingStaff.customPermissions?.[perm.key];
                const isSelfLockPerm = isSelf && perm.key === 'canManageDTLStaff';
                const isDisabled = arePermissionsLocked || isSelfLockPerm;

                return (
                  <label
                    key={perm.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-md border transition-colors ${
                      isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      isChecked
                        ? 'bg-neutral-900 border-orange-500/60'
                        : 'bg-neutral-900/40 border-neutral-800 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={isDisabled}
                      checked={isChecked}
                      onChange={() => {
                        if (isDisabled) return;
                        onChange({
                          ...editingStaff,
                          customPermissions: {
                            ...editingStaff.customPermissions,
                            [perm.key]: !isChecked,
                          },
                        });
                      }}
                      className="mt-0.5 w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer disabled:cursor-not-allowed"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-white leading-tight flex items-center gap-1.5">
                        <span>{isEn ? perm.labelEn : perm.labelDa}</span>
                        {isSelfLockPerm && (
                          <Lock className="w-2.5 h-2.5 text-orange-500 shrink-0" />
                        )}
                      </div>
                      <div className="text-[10px] text-neutral-400 mt-0.5 leading-snug">
                        {isSelfLockPerm
                          ? tx(
                              lang,
                              'Låst på din egen konto, så du ikke låser dig selv ude.',
                              'Locked on your own account so you cannot lock yourself out.'
                            )
                          : isEn
                          ? perm.subEn
                          : perm.subDa}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="mt-3 pt-2.5 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-400">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-orange-500" />
                DTL Zero-Trust Security
              </span>
              {!arePermissionsLocked && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleToggleAll(true)}
                    className="text-neutral-300 hover:text-white font-bold uppercase tracking-wider text-[9px] cursor-pointer"
                  >
                    {tx(lang, 'Vælg alle', 'Select all')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAll(false)}
                    className="text-neutral-400 hover:text-white font-bold uppercase tracking-wider text-[9px] cursor-pointer"
                  >
                    {tx(lang, 'Fjern alle', 'Clear all')}
                  </button>
                  {rolePreset && (
                    <button
                      type="button"
                      onClick={handleResetToRoleDefault}
                      className="inline-flex items-center gap-1 text-orange-500 hover:underline font-bold uppercase tracking-wider text-[9px] cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      {tx(lang, 'Nulstil til standard', 'Reset to default')}
                    </button>
                  )}
                </div>
              )}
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
            {!isReadOnlyTarget && (
              <button
                type="button"
                onClick={onSave}
                disabled={isLoading}
                className="px-4 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isLoading
                  ? tx(lang, 'Gemmer...', 'Saving...')
                  : tx(lang, 'Gem Rettigheder', 'Save Permissions')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}