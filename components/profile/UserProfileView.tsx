// components/profile/UserProfileView.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Camera,
  User as UserIcon,
  Shield,
  CreditCard,
  Save,
  KeyRound,
  Trash2,
  RotateCcw,
  Check,
  Clock,
  Phone,
  Mail,
  MapPin,
  HeartPulse,
  Award,
  Users,
  Pencil,
  X,
} from 'lucide-react';
import {
  DTLUser,
  DTLTeam,
  UserRole,
  SubscriptionLevel,
} from '@/lib/server/data';
import { db } from '@/firebase/config';
import { sendUserPasswordReset } from '@/firebase/auth';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  clubUserRoles,
  countriesList,
  individualSubscriptionLevels,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getRoleLabel,
  getStatusBadge,
  uploadUserPhoto,
} from '../super-admin/superAdminConfig';
import { getUserTeamIds } from '../super-admin/TeamRosterPanel';
import BillingAndModulesPanel from '../super-admin/BillingAndModulesPanel';

export type ProfileViewerMode = 'super_admin' | 'club_admin' | 'self';
export type ProfileSubTab = 'account' | 'football' | 'billing';

interface UserProfileViewProps {
  targetUser: DTLUser;
  lang: string;
  viewerMode: ProfileViewerMode;
  backLabel: string;
  initialSubTab?: ProfileSubTab;
  clubName?: string;
  availableTeams?: DTLTeam[];
  canEdit?: boolean;
  canManageSubscription?: boolean;
  canDeletePermanently?: boolean;
  onBack: () => void;
  onSaved?: (updatedFields: Partial<DTLUser>) => void;
  onDeleteConfirm?: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreUser?: (id: string) => void;
  onFeedback?: (msg: FeedbackMessage | null) => void;
}

const PLAYER_ROLES: UserRole[] = [UserRole.Player, UserRole.ExternalPlayer];
const CLUB_STAFF_ROLES: UserRole[] = clubUserRoles.filter(
  (role) => !PLAYER_ROLES.includes(role)
);

const POSITIONS_LIST = [
  'Målmand (GK)',
  'Højre back (RB)',
  'Midterforsvar (CB)',
  'Venstre back (LB)',
  'Defensiv midtbane (CDM)',
  'Central midtbane (CM)',
  'Offensiv midtbane (CAM)',
  'Højre kant (RW)',
  'Venstre kant (LW)',
  'Angriber (ST)',
];

const LICENSES_LIST = [
  'UEFA Pro',
  'UEFA A',
  'UEFA B',
  'UEFA C',
  'UEFA Youth Elite A',
  'UEFA Goalkeeper A',
  'UEFA Goalkeeper B',
  'DBU Børnetræner',
  'Ingen / Anden',
];

const parseTimestampMs = (value: any): number | null => {
  if (!value) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value?.toDate === 'function') {
    return value.toDate().getTime();
  }
  if (typeof value?.seconds === 'number') {
    return value.seconds * 1000;
  }
  return null;
};

const formatLastLogin = (value: any, lang: string): string | null => {
  const ms = parseTimestampMs(value);
  if (!ms) return null;
  const date = new Date(ms);
  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  return `${date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })} · ${date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
};

const buildFormState = (u: DTLUser) => ({
  name: u.name || '',
  email: u.email || '',
  phone: u.phone || '',
  birthDate: u.birthDate || '',
  address: u.address || '',
  postalCode: u.postalCode || '',
  city: u.city || '',
  country: u.country || 'DK',
  emergencyContactName: u.emergencyContactName || '',
  emergencyContactPhone: u.emergencyContactPhone || '',
  adminNotes: u.adminNotes || '',
  role: u.role,
  title: u.title || '',
  subscriptionLevel: u.subscriptionLevel || ('Starter' as SubscriptionLevel),
  position: u.position || '',
  secondaryPosition: u.secondaryPosition || '',
  preferredFoot: (u.preferredFoot || '') as '' | 'Right' | 'Left' | 'Both',
  shirtNumber: u.shirtNumber || '',
  heightCm: u.heightCm ? String(u.heightCm) : '',
  weightKg: u.weightKg ? String(u.weightKg) : '',
  coachingLicense: u.coachingLicense || '',
  specialties: u.specialties || '',
  availabilityStatus: (u.availabilityStatus || 'ready') as
    | 'ready'
    | 'limited'
    | 'injured'
    | 'ill',
});

export default function UserProfileView({
  targetUser,
  lang,
  viewerMode,
  backLabel,
  initialSubTab = 'account',
  clubName,
  availableTeams = [],
  canEdit = true,
  canManageSubscription = false,
  canDeletePermanently = false,
  onBack,
  onSaved,
  onDeleteConfirm,
  onRestoreUser,
  onFeedback,
}: UserProfileViewProps) {
  const isEn = lang === 'en';
  const isPlayer = PLAYER_ROLES.includes(targetUser.role);
  const isStandalone = !targetUser.clubId;
  const canEditAdminFields = viewerMode === 'super_admin' || viewerMode === 'club_admin';
  const showBillingTab =
    isStandalone && viewerMode === 'super_admin' && canManageSubscription;

  const [activeTab, setActiveTab] = useState<ProfileSubTab>(initialSubTab);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>(targetUser.photoUrl || '');
  const [form, setForm] = useState(() => buildFormState(targetUser));
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>(() =>
    getUserTeamIds(targetUser)
  );

  useEffect(() => {
    setIsEditing(false);
    setPhotoFile(null);
    setPhotoPreview(targetUser.photoUrl || '');
    setForm(buildFormState(targetUser));
    setSelectedTeamIds(getUserTeamIds(targetUser));
  }, [targetUser]);

  useEffect(() => {
    setActiveTab(initialSubTab);
  }, [targetUser.id, initialSubTab]);

  useEffect(() => {
    if (!canEdit && isEditing) {
      setIsEditing(false);
    }
  }, [canEdit, isEditing]);

  useEffect(() => {
    if (!showBillingTab && activeTab === 'billing') {
      setActiveTab('account');
    }
  }, [showBillingTab, activeTab]);

  const activeTeams = useMemo(
    () => availableTeams.filter((t) => t.isActive !== false),
    [availableTeams]
  );

  const teamNameById = useMemo(
    () => new Map(availableTeams.map((t) => [t.id, t.name])),
    [availableTeams]
  );

  const handleCancelEdit = () => {
    setIsEditing(false);
    setPhotoFile(null);
    setPhotoPreview(targetUser.photoUrl || '');
    setForm(buildFormState(targetUser));
    setSelectedTeamIds(getUserTeamIds(targetUser));
  };

  const handleSubTabChange = (nextTab: ProfileSubTab) => {
    if (nextTab === 'billing' && isEditing) {
      handleCancelEdit();
    }
    setActiveTab(nextTab);
  };

  const toggleTeam = (teamId: string) => {
    if (!isEditing || !canEditAdminFields) return;
    setSelectedTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isEditing) return;
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleSendPasswordReset = async () => {
    const cleanEmail = (targetUser.email || '').trim().toLowerCase();
    if (!cleanEmail || isSendingReset) return;

    setIsSendingReset(true);
    onFeedback?.(null);

    try {
      await sendUserPasswordReset(cleanEmail);
      onFeedback?.({
        type: 'success',
        text: tx(
          lang,
          `Mail til valg/nulstilling af adgangskode er sendt til ${cleanEmail}.`,
          `Password setup/reset email has been sent to ${cleanEmail}.`
        ),
      });
    } catch (error) {
      console.error('Error sending password reset:', error);
      onFeedback?.({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke sende mail til nulstilling af adgangskode.',
          'Could not send password reset email.'
        ),
      });
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !isEditing || isSaving) return;

    const trimmedName = form.name.trim();
    if (!trimmedName) {
      onFeedback?.({
        type: 'error',
        text: tx(lang, 'Navn er påkrævet.', 'Name is required.'),
      });
      return;
    }

    setIsSaving(true);
    onFeedback?.(null);

    try {
      let finalPhotoUrl = targetUser.photoUrl || '';
      if (photoFile) {
        finalPhotoUrl = await uploadUserPhoto(photoFile);
      }

      const validTeams = availableTeams.filter((t) => selectedTeamIds.includes(t.id));
      const nextTeamIds = validTeams.map((t) => t.id);
      const nextTeamNames = validTeams.map((t) => t.name);

      const heightNum = form.heightCm.trim() ? Number(form.heightCm.trim()) : null;
      const weightNum = form.weightKg.trim() ? Number(form.weightKg.trim()) : null;

      const updatedFields: Partial<DTLUser> & Record<string, any> = {
        name: trimmedName,
        fullName: trimmedName,
        photoUrl: finalPhotoUrl,
        phone: form.phone.trim(),
        birthDate: form.birthDate,
        address: form.address.trim(),
        postalCode: form.postalCode.trim(),
        city: form.city.trim(),
        country: form.country,
        emergencyContactName: form.emergencyContactName.trim(),
        emergencyContactPhone: form.emergencyContactPhone.trim(),
        title: form.title.trim(),
        position: form.position,
        secondaryPosition: form.secondaryPosition,
        preferredFoot: form.preferredFoot || undefined,
        shirtNumber: form.shirtNumber.trim(),
        heightCm: heightNum && !Number.isNaN(heightNum) ? heightNum : undefined,
        weightKg: weightNum && !Number.isNaN(weightNum) ? weightNum : undefined,
        coachingLicense: form.coachingLicense,
        specialties: form.specialties.trim(),
        availabilityStatus: form.availabilityStatus,
        updatedAt: serverTimestamp(),
      };

      if (canEditAdminFields) {
        updatedFields.role = form.role;
        if (availableTeams.length > 0) {
          updatedFields.teamIds = nextTeamIds;
          updatedFields.teamNames = nextTeamNames;
          updatedFields.teamId = nextTeamIds[0] || '';
          updatedFields.teamName = nextTeamNames[0] || '';
        }
      }

      if (viewerMode === 'super_admin') {
        updatedFields.adminNotes = form.adminNotes.trim();
        if (isStandalone && canManageSubscription) {
          updatedFields.subscriptionLevel = form.subscriptionLevel;
        }
      }

      const firestorePayload: Record<string, any> = {};
      Object.entries(updatedFields).forEach(([k, v]) => {
        firestorePayload[k] = v === undefined ? null : v;
      });

      await updateDoc(doc(db, 'users', targetUser.id), firestorePayload);

      setPhotoFile(null);
      setIsEditing(false);
      onSaved?.(updatedFields);
      onFeedback?.({
        type: 'success',
        text: tx(
          lang,
          `Profilen for "${trimmedName}" blev gemt.`,
          `Profile for "${trimmedName}" was saved.`
        ),
      });
    } catch (error) {
      console.error('Error saving user profile:', error);
      onFeedback?.({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme profilændringerne. Prøv igen.',
          'Could not save profile changes. Please try again.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const renderField = (
    label: React.ReactNode,
    value: string | undefined | null,
    control: React.ReactNode,
    colSpanClass = ''
  ) => (
    <div className={colSpanClass}>
      <label className={UI_CLASSES.label}>{label}</label>
      {isEditing ? (
        control
      ) : (
        <div className="min-h-[34px] px-3 py-1.5 rounded-md bg-neutral-50 border border-neutral-200/80 text-xs font-semibold text-neutral-900 flex items-center">
          {value && value.trim() ? (
            value
          ) : (
            <span className="text-neutral-400 font-normal">—</span>
          )}
        </div>
      )}
    </div>
  );

  const initials = (form.name || targetUser.email || 'DT')
    .trim()
    .substring(0, 2)
    .toUpperCase();
  const lastLoginLabel = formatLastLogin(targetUser.lastLoginAt, lang);
  const resolvedClubName = clubName || targetUser.clubName;

  const assignedTeamNames = selectedTeamIds
    .map((id) => teamNameById.get(id))
    .filter((name): name is string => Boolean(name));

  const footLabel =
    form.preferredFoot === 'Right'
      ? tx(lang, 'Højre', 'Right')
      : form.preferredFoot === 'Left'
      ? tx(lang, 'Venstre', 'Left')
      : form.preferredFoot === 'Both'
      ? tx(lang, 'Begge ben', 'Both feet')
      : '';

  return (
    <div className={GLOBAL_SPACING.stack}>
      {/* TILBAGE-KNAP */}
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[10px] 2xl:text-xs font-bold uppercase tracking-wider text-neutral-500 hover:text-orange-600 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {backLabel}
        </button>
      </div>

      {/* PROFIL-HEADER (ÉT STØRRE BILLEDE + REDIGER/GEM/ANNULLER) */}
      <div
        className={`bg-white rounded-lg border border-neutral-200 flex flex-col lg:flex-row items-start lg:items-center justify-between ${GLOBAL_SPACING.grid} ${GLOBAL_SPACING.card}`}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative h-20 w-20 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center overflow-hidden shrink-0">
            {photoPreview ? (
              <img
                src={photoPreview}
                alt={form.name || 'User'}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-lg font-black text-neutral-600">{initials}</span>
            )}

            {isEditing && canEdit && activeTab !== 'billing' && (
              <label
                title={tx(lang, 'Skift profilbillede', 'Change profile photo')}
                className="absolute inset-x-0 bottom-0 bg-black/75 hover:bg-orange-500 text-white py-1 flex items-center justify-center gap-1 text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                <Camera className="w-3 h-3" />
                <span>{tx(lang, 'Foto', 'Photo')}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base 2xl:text-lg font-black uppercase tracking-wider text-neutral-900 truncate">
                {form.name || tx(lang, 'Unavngivet bruger', 'Unnamed user')}
              </h2>
              <span
                className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                  targetUser.isActive
                )}`}
              >
                {targetUser.isActive !== false
                  ? tx(lang, 'Aktiv', 'Active')
                  : tx(lang, 'Inaktiv', 'Inactive')}
              </span>
              <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                {getRoleLabel(form.role, lang)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 mt-1.5">
              {resolvedClubName ? (
                <span className="font-medium text-neutral-700">
                  {resolvedClubName}
                </span>
              ) : (
                <span className="font-medium text-neutral-700">
                  {tx(lang, 'Individuel licens', 'Individual license')} ·{' '}
                  {form.subscriptionLevel}
                </span>
              )}

              {lastLoginLabel ? (
                <span className="inline-flex items-center gap-1 text-[11px]">
                  <Clock className="w-3 h-3 text-neutral-400" />
                  {tx(lang, 'Sidst aktiv:', 'Last active:')} {lastLoginLabel}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-orange-600 font-bold text-[10px] uppercase tracking-wider">
                  {tx(lang, 'Afventer første login', 'Pending first login')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* HANDLINGER */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-start lg:justify-end">
          {canEdit && activeTab !== 'billing' && !isEditing && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-orange-500" />
              <span>{tx(lang, 'Rediger', 'Edit')}</span>
            </button>
          )}

          {canEdit && activeTab !== 'billing' && isEditing && (
            <>
              <button
                type="button"
                onClick={handleCancelEdit}
                disabled={isSaving}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-700 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>{tx(lang, 'Annuller', 'Cancel')}</span>
              </button>
              <button
                type="submit"
                form="user-profile-form"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSaving ? tx(lang, 'Gemmer...', 'Saving...') : tx(lang, 'Gem', 'Save')}
                </span>
              </button>
            </>
          )}

          {canEdit && canEditAdminFields && !isEditing && (
            <>
              {targetUser.email && (
                <button
                  type="button"
                  onClick={handleSendPasswordReset}
                  disabled={isSendingReset}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-orange-500 hover:text-orange-600 text-[10px] font-bold uppercase tracking-wider text-neutral-800 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 text-orange-500" />
                  {isSendingReset
                    ? tx(lang, 'Sender...', 'Sending...')
                    : tx(lang, 'Send kode', 'Send link')}
                </button>
              )}

              {targetUser.isActive !== false ? (
                onDeleteConfirm && (
                  <button
                    type="button"
                    onClick={() =>
                      onDeleteConfirm({
                        type: 'user',
                        id: targetUser.id,
                        name: targetUser.name || targetUser.email || targetUser.id,
                        mode: 'soft',
                      })
                    }
                    className="px-2.5 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-orange-500 hover:text-orange-600 text-[10px] font-bold uppercase tracking-wider text-neutral-600 transition-colors cursor-pointer"
                  >
                    {tx(lang, 'Deaktiver', 'Deactivate')}
                  </button>
                )
              ) : (
                onRestoreUser && (
                  <button
                    type="button"
                    onClick={() => onRestoreUser(targetUser.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-neutral-900 hover:bg-orange-500 text-white text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {tx(lang, 'Gendan', 'Restore')}
                  </button>
                )
              )}

              {canDeletePermanently && onDeleteConfirm && (
                <button
                  type="button"
                  onClick={() =>
                    onDeleteConfirm({
                      type: 'user',
                      id: targetUser.id,
                      name: targetUser.name || targetUser.email || targetUser.id,
                      mode: 'permanent',
                    })
                  }
                  title={tx(lang, 'Slet permanent', 'Delete permanently')}
                  className="inline-flex items-center justify-center p-1.5 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* UNDERFANE-NAVIGATION */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleSubTabChange('account')}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] 2xl:text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'account'
              ? 'bg-white border-neutral-900 text-neutral-900 shadow-sm'
              : 'bg-white/70 border-neutral-200 text-neutral-500 hover:border-neutral-400 hover:text-neutral-900'
          }`}
        >
          <UserIcon
            className={`w-3.5 h-3.5 shrink-0 ${
              activeTab === 'account' ? 'text-orange-500' : 'text-neutral-400'
            }`}
          />
          <span>{tx(lang, 'Stamdata & Konto', 'Profile & Account')}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSubTabChange('football')}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] 2xl:text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
            activeTab === 'football'
              ? 'bg-white border-neutral-900 text-neutral-900 shadow-sm'
              : 'bg-white/70 border-neutral-200 text-neutral-500 hover:border-neutral-400 hover:text-neutral-900'
          }`}
        >
          <Shield
            className={`w-3.5 h-3.5 shrink-0 ${
              activeTab === 'football' ? 'text-orange-500' : 'text-neutral-400'
            }`}
          />
          <span>
            {isPlayer
              ? tx(lang, 'Spillerprofil & Hold', 'Player Profile & Teams')
              : tx(lang, 'Fodboldprofil & Hold', 'Football Profile & Teams')}
          </span>
        </button>

        {showBillingTab && (
          <button
            type="button"
            onClick={() => handleSubTabChange('billing')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] 2xl:text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'billing'
                ? 'bg-white border-neutral-900 text-neutral-900 shadow-sm'
                : 'bg-white/70 border-neutral-200 text-neutral-500 hover:border-neutral-400 hover:text-neutral-900'
            }`}
          >
            <CreditCard
              className={`w-3.5 h-3.5 shrink-0 ${
                activeTab === 'billing' ? 'text-orange-500' : 'text-neutral-400'
              }`}
            />
            <span>{tx(lang, 'Økonomi & Moduler', 'Billing & Modules')}</span>
          </button>
        )}
      </div>

      {/* FANE 1 & 2: STAMDATA & FODBOLDPROFIL */}
      {activeTab !== 'billing' && (
        <form
          id="user-profile-form"
          onSubmit={handleSave}
          className={GLOBAL_SPACING.stack}
        >
          {/* FANE 1: STAMDATA & KONTO */}
          {activeTab === 'account' && (
            <div className={GLOBAL_SPACING.stack}>
              <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
                <div
                  className={`border-b border-neutral-200 bg-neutral-50 flex items-center justify-between ${GLOBAL_SPACING.card}`}
                >
                  <div>
                    <span className={UI_CLASSES.label}>
                      {tx(lang, 'Personlige Oplysninger', 'Personal Details')}
                    </span>
                    <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                      {tx(lang, 'Kontakt & Adresse', 'Contact & Address')}
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-neutral-400">
                    ID: {targetUser.id}
                  </span>
                </div>

                <div
                  className={`${GLOBAL_SPACING.card} grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${GLOBAL_SPACING.grid}`}
                >
                  {renderField(
                    tx(lang, 'Fulde Navn *', 'Full Name *'),
                    form.name,
                    <input
                      type="text"
                      required
                      className={UI_CLASSES.input}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  )}

                  {renderField(
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3 text-orange-500" />
                      {tx(lang, 'Email (Login)', 'Email (Login)')}
                    </span>,
                    form.email,
                    <input
                      type="email"
                      disabled
                      className={`${UI_CLASSES.input} opacity-60 cursor-not-allowed`}
                      value={form.email}
                    />
                  )}

                  {renderField(
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-orange-500" />
                      {tx(lang, 'Telefon', 'Phone')}
                    </span>,
                    form.phone,
                    <input
                      type="tel"
                      placeholder="+45 12 34 56 78"
                      className={UI_CLASSES.input}
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  )}

                  {renderField(
                    tx(lang, 'Fødselsdato', 'Date of Birth'),
                    form.birthDate,
                    <input
                      type="date"
                      className={UI_CLASSES.input}
                      value={form.birthDate}
                      onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                    />
                  )}

                  {renderField(
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-orange-500" />
                      {tx(lang, 'Adresse', 'Street Address')}
                    </span>,
                    form.address,
                    <input
                      type="text"
                      placeholder={tx(lang, 'Vejnavn og nummer', 'Street and number')}
                      className={UI_CLASSES.input}
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                    />,
                    'sm:col-span-2'
                  )}

                  {renderField(
                    tx(lang, 'Postnr.', 'Postal Code'),
                    form.postalCode,
                    <input
                      type="text"
                      placeholder="6700"
                      className={UI_CLASSES.input}
                      value={form.postalCode}
                      onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                    />
                  )}

                  {renderField(
                    tx(lang, 'By', 'City'),
                    form.city,
                    <input
                      type="text"
                      placeholder="Esbjerg"
                      className={UI_CLASSES.input}
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                    />
                  )}

                  {renderField(
                    tx(lang, 'Land', 'Country'),
                    countriesList.find((c) => c.code === form.country)
                      ? `${
                          isEn
                            ? countriesList.find((c) => c.code === form.country)?.en
                            : countriesList.find((c) => c.code === form.country)?.da
                        } (${form.country})`
                      : form.country,
                    <select
                      className={UI_CLASSES.select}
                      value={form.country}
                      onChange={(e) => setForm({ ...form, country: e.target.value })}
                    >
                      {countriesList.map((c) => (
                        <option key={c.code} value={c.code}>
                          {isEn ? c.en : c.da} ({c.code})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className={`grid grid-cols-1 lg:grid-cols-2 ${GLOBAL_SPACING.grid}`}>
                <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
                  <div className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}>
                    <span className={UI_CLASSES.label}>{tx(lang, 'Sikkerhed', 'Safety')}</span>
                    <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                      <HeartPulse className="w-3.5 h-3.5 text-orange-500" />
                      {tx(lang, 'Nødkontakt / Pårørende', 'Emergency Contact')}
                    </h3>
                  </div>
                  <div
                    className={`${GLOBAL_SPACING.card} grid grid-cols-1 sm:grid-cols-2 ${GLOBAL_SPACING.grid}`}
                  >
                    {renderField(
                      tx(lang, 'Navn', 'Name'),
                      form.emergencyContactName,
                      <input
                        type="text"
                        placeholder={tx(lang, 'F.eks. Mor / Partner', 'e.g. Parent / Partner')}
                        className={UI_CLASSES.input}
                        value={form.emergencyContactName}
                        onChange={(e) =>
                          setForm({ ...form, emergencyContactName: e.target.value })
                        }
                      />
                    )}
                    {renderField(
                      tx(lang, 'Telefon', 'Phone'),
                      form.emergencyContactPhone,
                      <input
                        type="tel"
                        placeholder="+45 12 34 56 78"
                        className={UI_CLASSES.input}
                        value={form.emergencyContactPhone}
                        onChange={(e) =>
                          setForm({ ...form, emergencyContactPhone: e.target.value })
                        }
                      />
                    )}
                  </div>
                </div>

                {viewerMode === 'super_admin' && (
                  <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
                    <div className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}>
                      <span className={UI_CLASSES.label}>DTL Backoffice</span>
                      <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                        {tx(lang, 'Interne DTL-noter (kun Super Admin)', 'Internal DTL Notes')}
                      </h3>
                    </div>
                    <div className={GLOBAL_SPACING.card}>
                      {isEditing ? (
                        <textarea
                          rows={3}
                          placeholder={tx(
                            lang,
                            'Noter om aftaler, support-sager eller særlige forhold...',
                            'Notes on agreements, support cases, or special remarks...'
                          )}
                          className={`${UI_CLASSES.input} resize-none`}
                          value={form.adminNotes}
                          onChange={(e) => setForm({ ...form, adminNotes: e.target.value })}
                        />
                      ) : (
                        <div className="min-h-[70px] px-3 py-2 rounded-md bg-neutral-50 border border-neutral-200/80 text-xs text-neutral-800 whitespace-pre-wrap">
                          {form.adminNotes?.trim() ? (
                            form.adminNotes
                          ) : (
                            <span className="text-neutral-400">—</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* FANE 2: FODBOLDPROFIL & HOLD */}
          {activeTab === 'football' && (
            <div className={GLOBAL_SPACING.stack}>
              <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
                <div className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}>
                  <span className={UI_CLASSES.label}>
                    {tx(lang, 'Rolle & Sportslige Data', 'Role & Football Details')}
                  </span>
                  <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-orange-500" />
                    {isPlayer
                      ? tx(lang, 'Spillerprofil', 'Player Profile')
                      : tx(lang, 'Træner- & Stabsprofil', 'Coach & Staff Profile')}
                  </h3>
                </div>

                <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${GLOBAL_SPACING.grid}`}
                  >
                    {renderField(
                      tx(lang, 'Primær Rolle', 'Primary Role'),
                      getRoleLabel(form.role, lang),
                      <select
                        disabled={!canEditAdminFields}
                        className={`${UI_CLASSES.select} disabled:opacity-60`}
                        value={form.role}
                        onChange={(e) =>
                          setForm({ ...form, role: e.target.value as UserRole })
                        }
                      >
                        <optgroup label={tx(lang, 'Trænere & Ledere', 'Coaches & Staff')}>
                          {CLUB_STAFF_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {getRoleLabel(r, lang)}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={tx(lang, 'Spillere', 'Players')}>
                          {PLAYER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {getRoleLabel(r, lang)}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    )}

                    {renderField(
                      tx(lang, 'Titel / Funktion', 'Title / Function'),
                      form.title,
                      <input
                        type="text"
                        placeholder={
                          isPlayer
                            ? tx(lang, 'F.eks. Anfører', 'e.g. Captain')
                            : tx(lang, 'F.eks. U19 Cheftræner', 'e.g. U19 Head Coach')
                        }
                        className={UI_CLASSES.input}
                        value={form.title}
                        onChange={(e) => setForm({ ...form, title: e.target.value })}
                      />
                    )}

                    {isStandalone && viewerMode === 'super_admin' &&
                      renderField(
                        tx(lang, 'Individuelt Abonnement', 'Individual Subscription'),
                        form.subscriptionLevel,
                        <select
                          disabled={!canManageSubscription}
                          className={`${UI_CLASSES.select} disabled:opacity-60`}
                          value={form.subscriptionLevel}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              subscriptionLevel: e.target.value as SubscriptionLevel,
                            })
                          }
                        >
                          {individualSubscriptionLevels.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>
                      )}
                  </div>

                  {PLAYER_ROLES.includes(form.role) ? (
                    <div
                      className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 pt-2 border-t border-neutral-100 ${GLOBAL_SPACING.grid}`}
                    >
                      {renderField(
                        tx(lang, 'Primær Position', 'Primary Position'),
                        form.position,
                        <select
                          className={UI_CLASSES.select}
                          value={form.position}
                          onChange={(e) => setForm({ ...form, position: e.target.value })}
                        >
                          <option value="">{tx(lang, '-- Vælg position --', '-- Select --')}</option>
                          {POSITIONS_LIST.map((pos) => (
                            <option key={pos} value={pos}>
                              {pos}
                            </option>
                          ))}
                        </select>
                      )}

                      {renderField(
                        tx(lang, 'Sekundær Position', 'Secondary Position'),
                        form.secondaryPosition,
                        <select
                          className={UI_CLASSES.select}
                          value={form.secondaryPosition}
                          onChange={(e) =>
                            setForm({ ...form, secondaryPosition: e.target.value })
                          }
                        >
                          <option value="">{tx(lang, '-- Ingen --', '-- None --')}</option>
                          {POSITIONS_LIST.map((pos) => (
                            <option key={pos} value={pos}>
                              {pos}
                            </option>
                          ))}
                        </select>
                      )}

                      {renderField(
                        tx(lang, 'Foretrukket Ben', 'Preferred Foot'),
                        footLabel,
                        <select
                          className={UI_CLASSES.select}
                          value={form.preferredFoot}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              preferredFoot: e.target.value as '' | 'Right' | 'Left' | 'Both',
                            })
                          }
                        >
                          <option value="">{tx(lang, '-- Ikke angivet --', '-- Not set --')}</option>
                          <option value="Right">{tx(lang, 'Højre', 'Right')}</option>
                          <option value="Left">{tx(lang, 'Venstre', 'Left')}</option>
                          <option value="Both">{tx(lang, 'Begge ben', 'Both feet')}</option>
                        </select>
                      )}

                      {renderField(
                        tx(lang, 'Trøjenummer', 'Shirt Number'),
                        form.shirtNumber,
                        <input
                          type="text"
                          placeholder="10"
                          className={UI_CLASSES.input}
                          value={form.shirtNumber}
                          onChange={(e) => setForm({ ...form, shirtNumber: e.target.value })}
                        />
                      )}

                      {renderField(
                        tx(lang, 'Højde (cm)', 'Height (cm)'),
                        form.heightCm ? `${form.heightCm} cm` : '',
                        <input
                          type="number"
                          min={100}
                          max={230}
                          placeholder="178"
                          className={UI_CLASSES.input}
                          value={form.heightCm}
                          onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
                        />
                      )}

                      {renderField(
                        tx(lang, 'Vægt (kg)', 'Weight (kg)'),
                        form.weightKg ? `${form.weightKg} kg` : '',
                        <input
                          type="number"
                          min={25}
                          max={140}
                          placeholder="72"
                          className={UI_CLASSES.input}
                          value={form.weightKg}
                          onChange={(e) => setForm({ ...form, weightKg: e.target.value })}
                        />
                      )}
                    </div>
                  ) : (
                    <div
                      className={`grid grid-cols-1 sm:grid-cols-2 pt-2 border-t border-neutral-100 ${GLOBAL_SPACING.grid}`}
                    >
                      {renderField(
                        tx(lang, 'Trænerlicens / Uddannelse', 'Coaching License'),
                        form.coachingLicense,
                        <select
                          className={UI_CLASSES.select}
                          value={form.coachingLicense}
                          onChange={(e) =>
                            setForm({ ...form, coachingLicense: e.target.value })
                          }
                        >
                          <option value="">{tx(lang, '-- Vælg licens --', '-- Select --')}</option>
                          {LICENSES_LIST.map((lic) => (
                            <option key={lic} value={lic}>
                              {lic}
                            </option>
                          ))}
                        </select>
                      )}

                      {renderField(
                        tx(lang, 'Speciale / Ansvarsområde', 'Specialty / Focus Area'),
                        form.specialties,
                        <input
                          type="text"
                          placeholder={tx(
                            lang,
                            'F.eks. Dødbold, Analyse, Fysisk træning',
                            'e.g. Set-pieces, Analysis, Conditioning'
                          )}
                          className={UI_CLASSES.input}
                          value={form.specialties}
                          onChange={(e) => setForm({ ...form, specialties: e.target.value })}
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>

              {!isStandalone && activeTeams.length > 0 && (
                <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
                  <div className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}>
                    <span className={UI_CLASSES.label}>
                      {tx(lang, 'Klubstruktur', 'Club Structure')}
                    </span>
                    <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-orange-500" />
                      {tx(lang, 'Tilknyttede Hold / Grupper', 'Assigned Teams / Groups')} (
                      {selectedTeamIds.length})
                    </h3>
                  </div>
                  <div className={GLOBAL_SPACING.card}>
                    {isEditing && canEditAdminFields ? (
                      <div className="flex flex-wrap gap-1.5">
                        {activeTeams.map((team) => {
                          const isSelected = selectedTeamIds.includes(team.id);
                          return (
                            <button
                              key={team.id}
                              type="button"
                              onClick={() => toggleTeam(team.id)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-orange-500 border-orange-500 text-white'
                                  : 'bg-white border-neutral-200 text-neutral-700 hover:border-orange-500 hover:text-orange-600'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                              {team.name}
                            </button>
                          );
                        })}
                      </div>
                    ) : assignedTeamNames.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {assignedTeamNames.map((name) => (
                          <span
                            key={name}
                            className="px-2.5 py-1 rounded-md bg-neutral-100 border border-neutral-200 text-[10px] font-bold uppercase tracking-wider text-neutral-800"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-400">
                        {tx(lang, 'Ikke tildelt noget hold.', 'Not assigned to any team.')}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      )}

      {/* FANE 3: ØKONOMI & MODULER (KUN FOR INDIVIDUELLE BRUGERE I SUPER ADMIN) */}
      {activeTab === 'billing' && showBillingTab && (
        <BillingAndModulesPanel
          entityType="user"
          entityId={targetUser.id}
          entityName={targetUser.name || targetUser.email || targetUser.id}
          subscriptionLevel={targetUser.subscriptionLevel}
          billing={targetUser.billing}
          moduleAccess={targetUser.moduleAccess}
          createdAt={targetUser.createdAt}
          lang={lang}
          canEdit={canManageSubscription}
          onFeedback={onFeedback}
          onSaved={(data) => onSaved?.(data)}
        />
      )}
    </div>
  );
}