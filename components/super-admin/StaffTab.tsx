// components/super-admin/StaffTab.tsx
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Lock,
  RefreshCw,
  RotateCcw,
  Sliders,
  Camera,
  User as UserIcon,
  Trash2,
  KeyRound,
  Eye,
  EyeOff,
  Mail,
  Sparkles,
  Check,
  Clock,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Shield,
  History,
} from 'lucide-react';
import {
  UserRole,
  SubscriptionLevel,
  DTLUser,
  DTLStaffPermissions,
  FULL_OWNER_PERMISSIONS,
} from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import { db } from '@/firebase/config';
import {
  createAuthUserAsAdmin,
  inviteAuthUserAsAdmin,
  sendUserPasswordReset,
  generateStrongPassword,
  validateStrongPassword,
  PASSWORD_MIN_LENGTH,
} from '@/firebase/auth';
import { setDoc, updateDoc, serverTimestamp, doc } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_STAFF_FORM,
  dtlStaffRoles,
  dtlRolePresets,
  permissionLabels,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getRoleLabel,
  getStatusBadge,
  uploadUserPhoto,
  getEffectiveDtlPermissions,
} from './superAdminConfig';
import SecurityAuditLogPanel from './SecurityAuditLogPanel';

interface StaffTabProps {
  lang: string;
  ownerRecord: DTLUser;
  dtlStaffMembers: DTLUser[];
  isCreatePanelOpen: boolean;
  onCloseCreatePanel: () => void;
  onSelectProfileUser: (user: DTLUser) => void;
  onEditStaffPermissions: (staffWithPerms: any) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreUser: (id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

type StaffSortKey = 'name' | 'role' | 'permissions' | 'lastLogin' | 'status';
type RoleFilterGroup = 'all' | 'leadership' | 'commercial' | 'product';

const LEADERSHIP_ROLES: UserRole[] = [
  UserRole.DTLOwner,
  UserRole.DTLCEO,
  UserRole.DTLCFO,
  UserRole.DTLAdmin,
];

const COMMERCIAL_ROLES: UserRole[] = [UserRole.DTLSales, UserRole.DTLSupport];

const PRODUCT_ROLES: UserRole[] = [
  UserRole.Developer,
  UserRole.Tester,
  UserRole.DTLContent,
  UserRole.CustomRole,
];

const PERMISSION_SHORT_LABELS: Record<
  keyof DTLStaffPermissions,
  { da: string; en: string }
> = {
  canManageClubs: { da: 'Klubber', en: 'Clubs' },
  canManageUsers: { da: 'Brugere', en: 'Users' },
  canViewFinances: { da: 'Økonomi', en: 'Finance' },
  canManageGlobalLibrary: { da: 'Bibliotek', en: 'Library' },
  canManageAICenter: { da: 'AI', en: 'AI' },
  canManageAPIGateway: { da: 'API', en: 'API' },
  canImpersonateUsers: { da: 'Support', en: 'Support' },
  canManageDTLStaff: { da: 'Stab', en: 'Staff' },
  canDeleteDataPermanently: { da: 'Slet data', en: 'Delete data' },
};

const isPrimaryFounderRecord = (staff: DTLUser) =>
  staff.id === 'owner-carsten-hilding' ||
  (staff.email || '').trim().toLowerCase() === 'carstenhilding@gmail.com';

const isOwnerRecord = (staff: DTLUser) =>
  isPrimaryFounderRecord(staff) ||
  staff.role === UserRole.DTLOwner ||
  staff.isOwner === true;

const getStaffActivePermCount = (staff: DTLUser) => {
  if (isOwnerRecord(staff)) return permissionLabels.length;
  const perms = staff.customPermissions || {};
  return permissionLabels.filter((p) => !!perms[p.key]).length;
};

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
  const now = new Date();
  const diffMin = Math.floor((now.getTime() - ms) / 60000);

  if (diffMin < 2) {
    return tx(lang, 'Lige nu', 'Just now');
  }
  if (diffMin < 60) {
    return tx(lang, `For ${diffMin} min. siden`, `${diffMin}m ago`);
  }

  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  const timeStr = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isSameDay) {
    return tx(lang, `I dag kl. ${timeStr}`, `Today at ${timeStr}`);
  }

  const dateStr = date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });

  return `${dateStr} · ${timeStr}`;
};

export default function StaffTab({
  lang,
  dtlStaffMembers,
  isCreatePanelOpen,
  onCloseCreatePanel,
  onSelectProfileUser,
  onEditStaffPermissions,
  onDeleteConfirm,
  onRestoreUser,
  onFeedback,
  onRefreshData,
}: StaffTabProps) {
  const isEn = lang === 'en';
  const { user: currentUser } = useUser();
  const isCurrentUserOwner =
    currentUser?.role === UserRole.DTLOwner || currentUser?.isOwner === true;
  const canDeletePermanently =
    getEffectiveDtlPermissions(currentUser).canDeleteDataPermanently;

  const [newStaff, setNewStaff] = useState(EMPTY_STAFF_FORM);
  const [authMode, setAuthMode] = useState<'invite' | 'manual'>('invite');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [dtlPermissions, setDtlPermissions] = useState<DTLStaffPermissions>(
    dtlRolePresets[UserRole.DTLSales].permissions
  );
  const [staffPhotoFile, setStaffPhotoFile] = useState<File | null>(null);
  const [staffPhotoPreview, setStaffPhotoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [sendingResetId, setSendingResetId] = useState<string | null>(null);

  // Sortering & Rolle-filter
  const [sortKey, setSortKey] = useState<StaffSortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [roleFilter, setRoleFilter] = useState<RoleFilterGroup>('all');
  // Underfaner (DTL Stab / Sikkerhedslog)
  const [activeSubTab, setActiveSubTab] = useState<'staff' | 'security_log'>('staff');
  const [securityLogCount, setSecurityLogCount] = useState<number | null>(null);

  useEffect(() => {
    if (isCreatePanelOpen) {
      setActiveSubTab('staff');
    }
  }, [isCreatePanelOpen]);

  const passwordCheck = validateStrongPassword(staffPassword);

  const handleSort = (key: StaffSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'permissions' || key === 'lastLogin' ? 'desc' : 'asc');
    }
  };

  const roleGroupCounts = useMemo(() => {
    let leadership = 0;
    let commercial = 0;
    let product = 0;

    dtlStaffMembers.forEach((s) => {
      if (LEADERSHIP_ROLES.includes(s.role)) leadership += 1;
      else if (COMMERCIAL_ROLES.includes(s.role)) commercial += 1;
      else if (PRODUCT_ROLES.includes(s.role)) product += 1;
    });

    return {
      all: dtlStaffMembers.length,
      leadership,
      commercial,
      product,
    };
  }, [dtlStaffMembers]);

  const displayedStaff = useMemo(() => {
    const filtered = dtlStaffMembers.filter((s) => {
      if (roleFilter === 'leadership') return LEADERSHIP_ROLES.includes(s.role);
      if (roleFilter === 'commercial') return COMMERCIAL_ROLES.includes(s.role);
      if (roleFilter === 'product') return PRODUCT_ROLES.includes(s.role);
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      if (sortKey === 'name') {
        return (a.name || '').localeCompare(b.name || '', lang) * dir;
      }
      if (sortKey === 'role') {
        const cmp = getRoleLabel(a.role, lang).localeCompare(
          getRoleLabel(b.role, lang),
          lang
        );
        return cmp !== 0
          ? cmp * dir
          : (a.name || '').localeCompare(b.name || '', lang);
      }
      if (sortKey === 'permissions') {
        const countA = getStaffActivePermCount(a);
        const countB = getStaffActivePermCount(b);
        if (countA !== countB) return (countA - countB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      if (sortKey === 'lastLogin') {
        const msA = parseTimestampMs(a.lastLoginAt);
        const msB = parseTimestampMs(b.lastLoginAt);
        if (msA === null && msB === null) {
          return (a.name || '').localeCompare(b.name || '', lang);
        }
        if (msA === null) return 1;
        if (msB === null) return -1;
        if (msA !== msB) return (msA - msB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      if (sortKey === 'status') {
        const activeA = a.isActive !== false ? 0 : 1;
        const activeB = b.isActive !== false ? 0 : 1;
        if (activeA !== activeB) return (activeA - activeB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      return 0;
    });
  }, [dtlStaffMembers, roleFilter, sortKey, sortDir, lang]);

  const handleStaffRoleChange = (selectedRole: UserRole) => {
    setNewStaff({ ...newStaff, role: selectedRole });
    if (dtlRolePresets[selectedRole]) {
      setDtlPermissions({ ...dtlRolePresets[selectedRole].permissions });
    }
  };

  const handleInlineRoleChange = async (staff: DTLUser, nextRole: UserRole) => {
    if (nextRole === staff.role || updatingRoleId) return;
    if (nextRole === UserRole.DTLOwner && !isCurrentUserOwner) return;

    setUpdatingRoleId(staff.id);
    onFeedback(null);

    try {
      const nextPermissions =
        nextRole === UserRole.DTLOwner
          ? FULL_OWNER_PERMISSIONS
          : dtlRolePresets[nextRole]?.permissions
          ? { ...dtlRolePresets[nextRole].permissions }
          : staff.customPermissions || {};

      await updateDoc(doc(db, 'users', staff.id), {
        role: nextRole,
        isOwner: nextRole === UserRole.DTLOwner,
        customPermissions: nextPermissions,
        updatedAt: serverTimestamp(),
      });

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Rollen for "${staff.name}" blev ændret til ${getRoleLabel(nextRole, lang)}.`,
          `Role for "${staff.name}" was updated to ${getRoleLabel(nextRole, lang)}.`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating staff role:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke ændre medarbejderens rolle.',
          'Could not update staff role.'
        ),
      });
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const handleSendPasswordReset = async (staff: DTLUser) => {
    const cleanEmail = (staff.email || '').trim().toLowerCase();
    if (!cleanEmail || sendingResetId) return;

    setSendingResetId(staff.id);
    onFeedback(null);

    try {
      await sendUserPasswordReset(cleanEmail);
      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Mail til valg/nulstilling af adgangskode er sendt til ${cleanEmail}.`,
          `Password setup/reset email has been sent to ${cleanEmail}.`
        ),
      });
    } catch (error: any) {
      console.error('Error sending staff password reset:', error);
      let errorText = tx(
        lang,
        'Kunne ikke sende mail til nulstilling af adgangskode.',
        'Could not send password reset email.'
      );
      if (error?.code === 'auth/user-not-found') {
        errorText = tx(
          lang,
          `Emailen ${cleanEmail} findes ikke i Firebase Login endnu.`,
          `Email ${cleanEmail} is not registered in Firebase Auth yet.`
        );
      } else if (error?.code === 'auth/invalid-email') {
        errorText = tx(lang, 'Email-adressen er ugyldig.', 'The email address is invalid.');
      }
      onFeedback({ type: 'error', text: errorText });
    } finally {
      setSendingResetId(null);
    }
  };

  const handleStaffPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setStaffPhotoFile(file);
      setStaffPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleGenerateStaffPassword = () => {
    setStaffPassword(generateStrongPassword(16));
    setShowStaffPassword(true);
  };

  const toggleDtlPermission = (permission: keyof DTLStaffPermissions) => {
    if (newStaff.role === UserRole.DTLOwner) return;
    setDtlPermissions((prev) => ({
      ...prev,
      [permission]: !prev[permission],
    }));
  };

  const handleEnsureOwnerProfile = async () => {
    setIsSubmitting(true);
    onFeedback(null);
    try {
      const ownerRef = doc(db, 'users', 'owner-carsten-hilding');
      await setDoc(
        ownerRef,
        {
          name: 'Carsten Hilding Larsen',
          fullName: 'Carsten Hilding Larsen',
          email: 'carstenhilding@gmail.com',
          title: 'Founder & Owner',
          role: UserRole.DTLOwner,
          subscriptionLevel: 'Enterprise',
          isDTLStaff: true,
          isOwner: true,
          isActive: true,
          customPermissions: FULL_OWNER_PERMISSIONS,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          'Ejer-profil (Carsten Hilding Larsen) er synkroniseret og låst med fulde rettigheder i databasen.',
          'Owner profile (Carsten Hilding Larsen) is synced and locked with full permissions in Firestore.'
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error syncing owner profile:', error);
      onFeedback({
        type: 'error',
        text: tx(lang, 'Kunne ikke synkronisere ejer-profil.', 'Could not sync owner profile.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateDTLStaff = async () => {
    if (!newStaff.name.trim() || !newStaff.email.trim()) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Navn og email er påkrævet for en DTL-medarbejder.',
          'Name and email are required for a DTL staff member.'
        ),
      });
      return;
    }

    if (authMode === 'manual' && !passwordCheck.isValid) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          `Adgangskoden skal være mindst ${PASSWORD_MIN_LENGTH} tegn og indeholde både store bogstaver, små bogstaver og tal.`,
          `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include uppercase, lowercase, and numbers.`
        ),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const cleanEmail = newStaff.email.trim().toLowerCase();

      let createdUid = '';
      let inviteSent = false;

      if (authMode === 'invite') {
        const inviteResult = await inviteAuthUserAsAdmin(cleanEmail);
        createdUid = inviteResult.uid;
        inviteSent = inviteResult.inviteSent;
      } else {
        const manualResult = await createAuthUserAsAdmin(cleanEmail, staffPassword.trim());
        createdUid = manualResult.uid;
      }

      let uploadedPhotoUrl = '';
      if (staffPhotoFile) {
        uploadedPhotoUrl = await uploadUserPhoto(staffPhotoFile);
      }

      const staffData = {
        authUid: createdUid,
        name: newStaff.name.trim(),
        fullName: newStaff.name.trim(),
        email: cleanEmail,
        title: newStaff.title.trim() || getRoleLabel(newStaff.role, lang),
        role: newStaff.role,
        subscriptionLevel: 'Enterprise' as SubscriptionLevel,
        clubId: null,
        isActive: true,
        isDTLStaff: true,
        isOwner: newStaff.role === UserRole.DTLOwner,
        photoUrl: uploadedPhotoUrl,
        phone: newStaff.phone.trim(),
        birthDate: newStaff.birthDate,
        address: newStaff.address.trim(),
        postalCode: newStaff.postalCode.trim(),
        city: newStaff.city.trim(),
        country: newStaff.country,
        customPermissions:
          newStaff.role === UserRole.DTLOwner ? FULL_OWNER_PERMISSIONS : dtlPermissions,
        lastLoginAt: null,
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'users', createdUid), staffData);

      const roleText = getRoleLabel(newStaff.role, lang);
      const successText =
        authMode === 'invite'
          ? inviteSent
            ? tx(
                lang,
                `DTL-medarbejder "${newStaff.name}" (${roleText}) blev oprettet, og mail til valg af adgangskode er sendt til ${cleanEmail}.`,
                `DTL staff member "${newStaff.name}" (${roleText}) was created, and a password setup email was sent to ${cleanEmail}.`
              )
            : tx(
                lang,
                `DTL-medarbejder "${newStaff.name}" (${roleText}) blev oprettet (${cleanEmail}), men invitationsmailen kunne ikke sendes automatisk.`,
                `DTL staff member "${newStaff.name}" (${roleText}) was created (${cleanEmail}), but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `DTL-medarbejder "${newStaff.name}" (${roleText}) blev oprettet med login (${cleanEmail}).`,
              `DTL staff member "${newStaff.name}" (${roleText}) was created with login (${cleanEmail}).`
            );

      onFeedback({
        type: 'success',
        text: successText,
      });

      setNewStaff(EMPTY_STAFF_FORM);
      setAuthMode('invite');
      setStaffPassword('');
      setShowStaffPassword(false);
      setStaffPhotoFile(null);
      setStaffPhotoPreview(null);
      setDtlPermissions(dtlRolePresets[UserRole.DTLSales].permissions);
      onCloseCreatePanel();
      await onRefreshData();
    } catch (error: any) {
      console.error('Error creating DTL staff:', error);
      let errorText = tx(
        lang,
        'Kunne ikke oprette medarbejderen.',
        'Could not create staff member.'
      );

      if (error?.code === 'auth/email-already-in-use') {
        errorText = tx(
          lang,
          'Denne email findes allerede i Firebase Login. Brug en anden email.',
          'This email is already registered in Firebase Auth. Please use another email.'
        );
      } else if (error?.code === 'auth/invalid-email') {
        errorText = tx(
          lang,
          'Email-adressen er ugyldig.',
          'The email address is invalid.'
        );
      } else if (error?.code === 'auth/weak-password') {
        errorText = tx(
          lang,
          `Adgangskoden er for svag. Brug mindst ${PASSWORD_MIN_LENGTH} tegn.`,
          `The password is too weak. Use at least ${PASSWORD_MIN_LENGTH} characters.`
        );
      }

      onFeedback({
        type: 'error',
        text: errorText,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderAvatar = (name?: string, photoUrl?: string, highlightOrange = false) => {
    const initials = (name || 'D').trim().substring(0, 2).toUpperCase();
    return (
      <div
        className={`w-8 h-8 rounded-md flex items-center justify-center font-black text-[10px] shrink-0 overflow-hidden ${
          photoUrl
            ? 'bg-neutral-100 border border-neutral-200'
            : highlightOrange
            ? 'bg-orange-500 text-white'
            : 'bg-neutral-100 text-neutral-900 border border-neutral-200'
        }`}
      >
        {photoUrl ? (
          <img src={photoUrl} alt={name || 'User'} className="w-full h-full object-cover" />
        ) : (
          initials
        )}
      </div>
    );
  };

  const renderSortHeader = (key: StaffSortKey, label: string) => {
    const isActive = sortKey === key;
    return (
      <button
        type="button"
        onClick={() => handleSort(key)}
        className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors cursor-pointer ${
          isActive ? 'text-orange-600' : 'text-neutral-500 hover:text-neutral-900'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          sortDir === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-orange-500" />
          ) : (
            <ArrowDown className="w-3 h-3 text-orange-500" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-neutral-400" />
        )}
      </button>
    );
  };

  const selectableInlineRoles = isCurrentUserOwner
    ? dtlStaffRoles
    : dtlStaffRoles.filter((r) => r !== UserRole.DTLOwner);

  const roleFilterOptions: { id: RoleFilterGroup; label: string; count: number }[] = [
    { id: 'all', label: tx(lang, 'Alle', 'All'), count: roleGroupCounts.all },
    { id: 'leadership', label: tx(lang, 'Ledelse', 'Leadership'), count: roleGroupCounts.leadership },
    {
      id: 'commercial',
      label: tx(lang, 'Salg & Support', 'Sales & Support'),
      count: roleGroupCounts.commercial,
    },
    {
      id: 'product',
      label: tx(lang, 'Tech & Indhold', 'Tech & Content'),
      count: roleGroupCounts.product,
    },
  ];

  return (
    <div className={GLOBAL_SPACING.stack}>
      {/* UNDERFANER (DTL STAB / SIKKERHEDSLOG) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('staff')}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] 2xl:text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
            activeSubTab === 'staff'
              ? 'bg-white border-neutral-900 text-neutral-900 shadow-sm'
              : 'bg-white/70 border-neutral-200 text-neutral-500 hover:border-neutral-400 hover:text-neutral-900'
          }`}
        >
          <Shield
            className={`w-3.5 h-3.5 ${
              activeSubTab === 'staff' ? 'text-orange-500' : 'text-neutral-400'
            }`}
          />
          <span>{tx(lang, 'DTL Stab', 'DTL Staff')}</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
              activeSubTab === 'staff'
                ? 'bg-orange-500 text-white'
                : 'bg-neutral-100 text-neutral-500'
            }`}
          >
            {dtlStaffMembers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('security_log')}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[10px] 2xl:text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
            activeSubTab === 'security_log'
              ? 'bg-white border-neutral-900 text-neutral-900 shadow-sm'
              : 'bg-white/70 border-neutral-200 text-neutral-500 hover:border-neutral-400 hover:text-neutral-900'
          }`}
        >
          <History
            className={`w-3.5 h-3.5 ${
              activeSubTab === 'security_log' ? 'text-orange-500' : 'text-neutral-400'
            }`}
          />
          <span>{tx(lang, 'Sikkerhedslog', 'Security Log')}</span>
          {securityLogCount !== null && (
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                activeSubTab === 'security_log'
                  ? 'bg-orange-500 text-white'
                  : 'bg-neutral-100 text-neutral-500'
              }`}
            >
              {securityLogCount}
            </span>
          )}
        </button>
      </div>

      {activeSubTab === 'security_log' ? (
        <SecurityAuditLogPanel lang={lang} onCountLoaded={setSecurityLogCount} />
      ) : (
        <>
          {/* OPRET DTL MEDARBEJDER */}
      {isCreatePanelOpen && (
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex items-center justify-between ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>
                {tx(lang, 'DTL Intern Adgang', 'DTL Internal Access')}
              </span>
              <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
                {tx(
                  lang,
                  'Opret DTL Medarbejder & Rettigheder',
                  'Create DTL Staff & Permissions'
                )}
              </h2>
            </div>
            <button
              type="button"
              onClick={onCloseCreatePanel}
              className="text-neutral-400 hover:text-neutral-900 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
            <div className={`grid grid-cols-1 lg:grid-cols-12 ${GLOBAL_SPACING.grid}`}>
              {/* Venstre: Foto, Stamdata & Adresse */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center gap-3 pb-1">
                  <div className="w-14 h-14 rounded-lg bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center shrink-0">
                    {staffPhotoPreview ? (
                      <img
                        src={staffPhotoPreview}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-5 h-5 text-neutral-400" />
                    )}
                  </div>
                  <div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-orange-500" />
                      {tx(lang, 'Upload billede', 'Upload photo')}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleStaffPhotoChange}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[10px] text-neutral-400 mt-1">
                      {tx(lang, 'Valgfrit profilbillede', 'Optional profile photo')}
                    </p>
                  </div>
                </div>

                <div className={`grid grid-cols-1 sm:grid-cols-2 ${GLOBAL_SPACING.grid}`}>
                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Fulde Navn *', 'Full Name *')}
                    </label>
                    <input
                      type="text"
                      name="dtl-new-staff-name"
                      autoComplete="off"
                      className={UI_CLASSES.input}
                      placeholder={tx(lang, 'F.eks. Anders Jensen', 'e.g. Alex Taylor')}
                      value={newStaff.name}
                      onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'DTL Arbejds-email *', 'DTL Work Email *')}
                    </label>
                    <input
                      type="email"
                      name="dtl-new-staff-email"
                      autoComplete="off"
                      className={UI_CLASSES.input}
                      placeholder="name@downtheline.com"
                      value={newStaff.email}
                      onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                    />
                  </div>

                  {/* SIKKER LOGIN-OPSÆTNING */}
                  <div className="sm:col-span-2 bg-neutral-50 border border-neutral-200 rounded-md p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={UI_CLASSES.label}>
                        {tx(lang, 'Login & Adgangskode', 'Login & Password')}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-orange-600">
                        {authMode === 'invite'
                          ? tx(lang, 'Online-standard', 'Online standard')
                          : tx(lang, `Min. ${PASSWORD_MIN_LENGTH} tegn`, `Min. ${PASSWORD_MIN_LENGTH} chars`)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-200/70 p-0.5 rounded-md">
                      <button
                        type="button"
                        onClick={() => setAuthMode('invite')}
                        className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          authMode === 'invite'
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        <Mail className="w-3 h-3 shrink-0" />
                        <span>{tx(lang, 'Send invitationsmail', 'Send invite email')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthMode('manual')}
                        className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          authMode === 'manual'
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        <KeyRound className="w-3 h-3 shrink-0" />
                        <span>{tx(lang, 'Sæt kode manuelt (Test)', 'Manual password (Test)')}</span>
                      </button>
                    </div>

                    {authMode === 'invite' ? (
                      <p className="text-[11px] text-neutral-600 leading-relaxed">
                        {tx(
                          lang,
                          'Anbefalet til rigtige medarbejdere: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og medarbejderen modtager en mail til selv at vælge sin adgangskode.',
                          'Recommended for real staff: The account is created with a random background secret, and the employee receives an email to set their own password.'
                        )}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[9px] font-bold uppercase tracking-tight text-neutral-500">
                            {tx(lang, 'Stærk Adgangskode *', 'Strong Password *')}
                          </label>
                          <button
                            type="button"
                            onClick={handleGenerateStaffPassword}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black hover:bg-neutral-800 text-white text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-orange-500" />
                            {tx(lang, 'Generer stærk kode', 'Generate strong')}
                          </button>
                        </div>

                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type={showStaffPassword ? 'text' : 'password'}
                            name="dtl-new-staff-password"
                            autoComplete="new-password"
                            className={`${UI_CLASSES.input} pl-8 pr-8 font-mono`}
                            placeholder={tx(lang, 'Min. 12 tegn (A-z + 0-9)', 'Min. 12 chars (A-z + 0-9)')}
                            value={staffPassword}
                            onChange={(e) => setStaffPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            onClick={() => setShowStaffPassword((prev) => !prev)}
                            aria-label={tx(lang, 'Vis/skjul adgangskode', 'Show/hide password')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                          >
                            {showStaffPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {[
                            {
                              ok: passwordCheck.hasMinLength,
                              label: tx(lang, `${PASSWORD_MIN_LENGTH}+ tegn`, `${PASSWORD_MIN_LENGTH}+ chars`),
                            },
                            {
                              ok: passwordCheck.hasUppercase,
                              label: tx(lang, 'Stort bogstav', 'Uppercase'),
                            },
                            {
                              ok: passwordCheck.hasLowercase,
                              label: tx(lang, 'Lille bogstav', 'Lowercase'),
                            },
                            {
                              ok: passwordCheck.hasNumber,
                              label: tx(lang, 'Tal', 'Number'),
                            },
                          ].map((req) => (
                            <span
                              key={req.label}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-tight border ${
                                req.ok
                                  ? 'bg-neutral-900 border-neutral-900 text-orange-400'
                                  : 'bg-white border-neutral-200 text-neutral-400'
                              }`}
                            >
                              {req.ok && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                              {req.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className={UI_CLASSES.label}>{tx(lang, 'Telefon', 'Phone')}</label>
                    <input
                      type="tel"
                      className={UI_CLASSES.input}
                      placeholder="+45 12 34 56 78"
                      value={newStaff.phone}
                      onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Stilling / Titel', 'Job Title')}
                    </label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder="Head of Sales"
                      value={newStaff.title}
                      onChange={(e) => setNewStaff({ ...newStaff, title: e.target.value })}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Adresse', 'Street Address')}
                    </label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder={tx(lang, 'Vejnavn og nummer', 'Street and number')}
                      value={newStaff.address}
                      onChange={(e) => setNewStaff({ ...newStaff, address: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Postnr.', 'Postal Code')}
                    </label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder="6700"
                      value={newStaff.postalCode}
                      onChange={(e) =>
                        setNewStaff({ ...newStaff, postalCode: e.target.value })
                      }
                    />
                  </div>

                  <div>
                    <label className={UI_CLASSES.label}>{tx(lang, 'By', 'City')}</label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder="Esbjerg"
                      value={newStaff.city}
                      onChange={(e) => setNewStaff({ ...newStaff, city: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'DTL Rolle & Adgangsniveau *', 'DTL Role & Access Level *')}
                  </label>
                  <select
                    className={UI_CLASSES.select}
                    value={newStaff.role}
                    onChange={(e) => handleStaffRoleChange(e.target.value as UserRole)}
                  >
                    {selectableInlineRoles.map((role) => (
                      <option key={role} value={role}>
                        {getRoleLabel(role, lang)}
                      </option>
                    ))}
                  </select>

                  {dtlRolePresets[newStaff.role] && (
                    <div className="mt-2 p-2.5 bg-neutral-50 border border-neutral-200 rounded-md">
                      <div className="text-[9px] font-bold text-orange-600 uppercase tracking-wider mb-0.5">
                        {tx(lang, 'Rolle-beskrivelse', 'Role Description')}
                      </div>
                      <p className="text-[11px] text-neutral-600 leading-relaxed">
                        {isEn
                          ? dtlRolePresets[newStaff.role].descriptionEn
                          : dtlRolePresets[newStaff.role].descriptionDa}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Højre: Granulære Toggles */}
              <div
                className={`lg:col-span-7 bg-neutral-950 rounded-lg border border-neutral-800 text-white flex flex-col justify-between ${GLOBAL_SPACING.card}`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-neutral-800">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-white">
                        {tx(
                          lang,
                          'Granulær Rettigheds-Matrix (IAM)',
                          'Granular Permission Matrix (IAM)'
                        )}
                      </h3>
                      <p className="text-[10px] text-neutral-400">
                        {tx(
                          lang,
                          'Slå individuelle beføjelser til eller fra',
                          'Toggle individual capabilities on or off'
                        )}
                      </p>
                    </div>
                    <span className="text-[9px] bg-neutral-900 text-orange-500 px-2 py-0.5 rounded font-black uppercase border border-orange-500/30">
                      {
                        permissionLabels.filter((p) =>
                          newStaff.role === UserRole.DTLOwner
                            ? true
                            : !!dtlPermissions[p.key]
                        ).length
                      }{' '}
                      / {permissionLabels.length} {tx(lang, 'Aktive', 'Active')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {permissionLabels.map((perm) => {
                      const isChecked =
                        newStaff.role === UserRole.DTLOwner ? true : dtlPermissions[perm.key];
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-start gap-2.5 p-2.5 rounded-md border transition-colors cursor-pointer ${
                            isChecked
                              ? 'bg-neutral-900 border-orange-500/60'
                              : 'bg-neutral-900/40 border-neutral-800 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={newStaff.role === UserRole.DTLOwner}
                            checked={isChecked}
                            onChange={() => toggleDtlPermission(perm.key)}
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

                <div className="mt-3 pt-2.5 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-orange-500" />
                    DTL Zero-Trust Security
                  </span>
                  <button
                    type="button"
                    onClick={() => setDtlPermissions(dtlRolePresets[newStaff.role].permissions)}
                    className="text-orange-500 hover:underline font-bold uppercase tracking-wider text-[9px] cursor-pointer"
                  >
                    {tx(lang, 'Nulstil til standard', 'Reset to default')}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
              <button
                type="button"
                onClick={onCloseCreatePanel}
                className="px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                {tx(lang, 'Annuller', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleCreateDTLStaff}
                disabled={isSubmitting}
                className="px-4 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                {isSubmitting
                  ? tx(lang, 'Opretter...', 'Creating...')
                  : authMode === 'invite'
                  ? tx(lang, 'Opret & Send Invitation', 'Create & Send Invite')
                  : tx(lang, 'Opret DTL Medarbejder', 'Create DTL Staff')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TABEL OVER DTL ANSATTE */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col xl:flex-row xl:items-center justify-between gap-3 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>Down The Line Backoffice</span>
            <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'DTL Stab & Medarbejdere', 'DTL Staff & Employees')} (
              {displayedStaff.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* ROLLE-FILTER CHIPS */}
            <div className="flex flex-wrap items-center gap-1.5">
              {roleFilterOptions.map((opt) => {
                const isSelected = roleFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRoleFilter(opt.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-black border-black text-white'
                        : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`px-1 rounded text-[8px] font-black ${
                        isSelected
                          ? 'bg-orange-500 text-white'
                          : 'bg-neutral-100 text-neutral-500'
                      }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Diskret ejer-synkronisering (kun synlig for Ejer) */}
            {isCurrentUserOwner && (
              <button
                type="button"
                onClick={handleEnsureOwnerProfile}
                disabled={isSubmitting}
                title={tx(lang, 'Synkroniser ejer-profil i Firestore', 'Sync owner profile in Firestore')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-neutral-200 bg-white hover:border-orange-500 hover:text-orange-600 text-neutral-700 text-[9px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 text-orange-500 ${isSubmitting ? 'animate-spin' : ''}`}
                />
                <span>{tx(lang, 'Synkroniser Ejer-Profil', 'Sync Owner')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200">
            <thead className="bg-neutral-50">
              <tr>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('name', tx(lang, 'Medarbejder', 'Employee'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('role', tx(lang, 'DTL Rolle', 'DTL Role'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('permissions', tx(lang, 'Aktive Beføjelser', 'Active Permissions'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('lastLogin', tx(lang, 'Sidst aktiv', 'Last Active'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('status', 'Status')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Handling', 'Action')}
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-neutral-100">
              {displayedStaff.map((staff: DTLUser) => {
                const isPrimaryFounder = isPrimaryFounderRecord(staff);
                const isOwnerRow = isOwnerRecord(staff);
                const isSelf = staff.id === currentUser?.id;

                const canChangeRoleInTable =
                  !isPrimaryFounder && !isSelf && (isCurrentUserOwner || !isOwnerRow);

                const canDeactivateOrDelete =
                  !isPrimaryFounder && !isOwnerRow && !isSelf;

                const perms = isOwnerRow
                  ? FULL_OWNER_PERMISSIONS
                  : staff.customPermissions || {};
                const activePermCount = getStaffActivePermCount(staff);
                const badgeStyle =
                  dtlRolePresets[staff.role]?.badgeColor || 'bg-neutral-900 text-white';

                const lastLoginLabel = formatLastLogin(staff.lastLoginAt, lang);

                return (
                  <tr
                    key={staff.id}
                    onClick={() => onSelectProfileUser(staff)}
                    className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                  >
                    <td className={GLOBAL_SPACING.cell}>
                      <div className="flex items-center gap-2.5">
                        {renderAvatar(staff.name, staff.photoUrl, isOwnerRow)}
                        <div>
                          <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors flex flex-wrap items-center gap-1.5">
                            {staff.name || tx(lang, 'Unavngivet', 'Unnamed')}
                            {isOwnerRow && (
                              <span className="text-[8px] bg-black text-orange-500 px-1.5 py-0.5 rounded font-black uppercase tracking-wider">
                                {tx(lang, 'Ejer', 'Owner')}
                              </span>
                            )}
                            {isSelf && (
                              <span className="text-[8px] bg-neutral-100 border border-neutral-200 text-neutral-600 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">
                                {tx(lang, 'Dig', 'You')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {[staff.title, staff.email, staff.phone].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* DTL ROLLE (Redigerbar direkte i tabellen) */}
                    <td
                      className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canChangeRoleInTable ? (
                        <select
                          value={staff.role}
                          disabled={updatingRoleId === staff.id}
                          onChange={(e) =>
                            handleInlineRoleChange(staff, e.target.value as UserRole)
                          }
                          aria-label={tx(lang, 'Skift DTL rolle', 'Change DTL role')}
                          className="bg-neutral-900 text-white text-[9px] font-black uppercase tracking-wider rounded px-2.5 py-1 border border-neutral-800 hover:border-orange-500 focus:outline-none focus:border-orange-500 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          {selectableInlineRoles.map((role) => (
                            <option
                              key={role}
                              value={role}
                              className="bg-white text-neutral-900 font-bold"
                            >
                              {getRoleLabel(role, lang)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`px-2 py-0.5 inline-flex text-[9px] font-black uppercase tracking-wider rounded ${badgeStyle}`}
                        >
                          {getRoleLabel(staff.role, lang)}
                        </span>
                      )}
                    </td>

                    {/* PRÆCISE RETTIGHEDS-BADGES */}
                    <td className={GLOBAL_SPACING.cell}>
                      <div className="flex flex-wrap items-center gap-1 max-w-md">
                        {isOwnerRow ? (
                          <span className="text-[10px] font-black uppercase tracking-wider text-orange-600">
                            {tx(
                              lang,
                              `Fuld Systemadgang (${permissionLabels.length}/${permissionLabels.length})`,
                              `Full System Access (${permissionLabels.length}/${permissionLabels.length})`
                            )}
                          </span>
                        ) : (
                          <>
                            <span className="text-[10px] font-bold text-neutral-900 mr-1">
                              {activePermCount}/{permissionLabels.length}
                            </span>
                            {permissionLabels
                              .filter((p) => !!perms[p.key])
                              .map((p) => {
                                const shortLabel = PERMISSION_SHORT_LABELS[p.key];
                                return (
                                  <span
                                    key={p.key}
                                    title={isEn ? p.labelEn : p.labelDa}
                                    className="text-[9px] font-bold uppercase tracking-tight bg-neutral-100 text-neutral-700 px-1.5 py-0.5 rounded border border-neutral-200"
                                  >
                                    {shortLabel
                                      ? isEn
                                        ? shortLabel.en
                                        : shortLabel.da
                                      : isEn
                                      ? p.labelEn
                                      : p.labelDa}
                                  </span>
                                );
                              })}
                          </>
                        )}
                      </div>
                    </td>

                    {/* LOGIN-STATUS / SIDST AKTIV */}
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      {lastLoginLabel ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-600">
                          <Clock className="w-3 h-3 text-neutral-400 shrink-0" />
                          {lastLoginLabel}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-orange-500/40 bg-orange-50 text-[9px] font-bold uppercase tracking-wider text-orange-600">
                          {tx(lang, 'Afventer login', 'Pending login')}
                        </span>
                      )}
                    </td>

                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <span
                        className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                          staff.isActive
                        )}`}
                      >
                        {staff.isActive !== false
                          ? tx(lang, 'Aktiv', 'Active')
                          : tx(lang, 'Inaktiv', 'Inactive')}
                      </span>
                    </td>

                    <td
                      className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-right`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-2">
                        {staff.email && (
                          <button
                            type="button"
                            onClick={() => handleSendPasswordReset(staff)}
                            disabled={sendingResetId === staff.id}
                            title={tx(
                              lang,
                              'Gensend invitation / nulstil adgangskode',
                              'Resend invite / reset password'
                            )}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-700 hover:border-orange-500 hover:text-orange-600 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3 text-orange-500" />
                            {sendingResetId === staff.id
                              ? tx(lang, 'Sender...', 'Sending...')
                              : tx(lang, 'Send kode', 'Send link')}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onEditStaffPermissions({ ...staff, customPermissions: perms })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          <Sliders className="w-3 h-3" />
                          {tx(lang, 'Adgang', 'Access')}
                        </button>

                        {canDeactivateOrDelete && (
                          <>
                            {staff.isActive !== false ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteConfirm({
                                    type: 'user',
                                    id: staff.id,
                                    name: staff.name || staff.email || staff.id,
                                    mode: 'soft',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                              >
                                {tx(lang, 'Deaktiver', 'Deactivate')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onRestoreUser(staff.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-900 text-white text-[9px] font-bold uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                {tx(lang, 'Gendan', 'Restore')}
                              </button>
                            )}
                            {canDeletePermanently && (
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteConfirm({
                                    type: 'user',
                                    id: staff.id,
                                    name: staff.name || staff.email || staff.id,
                                    mode: 'permanent',
                                  })
                                }
                                title={tx(lang, 'Slet permanent', 'Delete permanently')}
                                aria-label={tx(lang, 'Slet permanent', 'Delete permanently')}
                                className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {displayedStaff.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                  >
                    {tx(lang, 'Ingen DTL-medarbejdere fundet.', 'No DTL staff members found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
}