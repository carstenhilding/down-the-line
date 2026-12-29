// components/super-admin/club-detail/ClubUsersTab.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Camera,
  User as UserIcon,
  X,
  Mail,
  Trash2,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
  Check,
  Users,
  Clock,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { UserRole, DTLClub, DTLTeam, DTLUser } from '@/lib/server/data';
import { db } from '@/firebase/config';
import {
  createAuthUserAsAdmin,
  inviteAuthUserAsAdmin,
  sendUserPasswordReset,
  generateStrongPassword,
  validateStrongPassword,
  PASSWORD_MIN_LENGTH,
} from '@/firebase/auth';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_USER_FORM,
  clubUserRoles,
  countriesList,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getRoleLabel,
  getStatusBadge,
  uploadUserPhoto,
} from '../superAdminConfig';
import { getUserTeamIds } from '../TeamRosterPanel';

interface ClubUsersTabProps {
  kind: 'players' | 'staff';
  club: DTLClub;
  teams: DTLTeam[];
  users: DTLUser[];
  lang: string;
  canManageUsers: boolean;
  canDeletePermanently: boolean;
  onSelectProfileUser: (user: DTLUser) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreItem: (type: 'team' | 'user', id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

type ClubUserSortKey = 'name' | 'role' | 'lastLogin' | 'status';

const PLAYER_ROLES: UserRole[] = [UserRole.Player, UserRole.ExternalPlayer];
const CLUB_STAFF_ROLES: UserRole[] = clubUserRoles.filter(
  (role) => !PLAYER_ROLES.includes(role)
);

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

export default function ClubUsersTab({
  kind,
  club,
  teams,
  users,
  lang,
  canManageUsers,
  canDeletePermanently,
  onSelectProfileUser,
  onDeleteConfirm,
  onRestoreItem,
  onFeedback,
  onRefreshData,
}: ClubUsersTabProps) {
  const isEn = lang === 'en';
  const roleOptions = kind === 'players' ? PLAYER_ROLES : CLUB_STAFF_ROLES;

  // Opret bruger states
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    ...EMPTY_USER_FORM,
    primaryRole: kind === 'players' ? UserRole.Player : UserRole.Coach,
  });
  const [newUserTeamIds, setNewUserTeamIds] = useState<string[]>([]);
  const [userAuthMode, setUserAuthMode] = useState<'invite' | 'manual'>('invite');
  const [userPassword, setUserPassword] = useState('');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [userPhotoFile, setUserPhotoFile] = useState<File | null>(null);
  const [userPhotoPreview, setUserPhotoPreview] = useState<string | null>(null);
  const [showAddressFields, setShowAddressFields] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sortering, hold-filter, inline rolle-skift & 1-kliks send kode
  const [userSortKey, setUserSortKey] = useState<ClubUserSortKey>('name');
  const [userSortDir, setUserSortDir] = useState<'asc' | 'desc'>('asc');
  const [userTeamFilter, setUserTeamFilter] = useState<string>('all');
  const [updatingUserRoleId, setUpdatingUserRoleId] = useState<string | null>(null);
  const [sendingResetUserId, setSendingResetUserId] = useState<string | null>(null);

  // Redigering af hold-tilknytning på eksisterende bruger
  const [editingUserTeamsId, setEditingUserTeamsId] = useState<string | null>(null);
  const [editUserTeamIds, setEditUserTeamIds] = useState<string[]>([]);
  const [isSavingUserTeams, setIsSavingUserTeams] = useState(false);

  // Nulstil ved skift mellem Spillere / Trænere eller anden klub
  useEffect(() => {
    setIsCreateUserOpen(false);
    setEditingUserTeamsId(null);
    setUserTeamFilter('all');
    setNewUser({
      ...EMPTY_USER_FORM,
      primaryRole: kind === 'players' ? UserRole.Player : UserRole.Coach,
    });
    setNewUserTeamIds([]);
    setUserAuthMode('invite');
    setUserPassword('');
    setShowUserPassword(false);
    setUserPhotoFile(null);
    setUserPhotoPreview(null);
    setShowAddressFields(false);
  }, [club.id, kind]);

  useEffect(() => {
    if (!canManageUsers) {
      if (isCreateUserOpen) setIsCreateUserOpen(false);
      if (editingUserTeamsId) setEditingUserTeamsId(null);
    }
  }, [canManageUsers, isCreateUserOpen, editingUserTeamsId]);

  const activeTeams = useMemo(
    () => teams.filter((t) => t.isActive !== false),
    [teams]
  );

  const teamNameById = useMemo(
    () => new Map(teams.map((t) => [t.id, t.name])),
    [teams]
  );

  const userPasswordCheck = validateStrongPassword(userPassword);

  const handleUserSort = (key: ClubUserSortKey) => {
    if (userSortKey === key) {
      setUserSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setUserSortKey(key);
      setUserSortDir(key === 'lastLogin' ? 'desc' : 'asc');
    }
  };

  const handleGenerateUserPassword = () => {
    setUserPassword(generateStrongPassword(16));
    setShowUserPassword(true);
  };

  const handleUserPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUserPhotoFile(file);
      setUserPhotoPreview(URL.createObjectURL(file));
    }
  };

  const getAuthErrorText = (error: any, fallbackDa: string, fallbackEn: string) => {
    if (error?.code === 'auth/email-already-in-use') {
      return tx(
        lang,
        'Denne email findes allerede i Firebase Login. Brug en anden email.',
        'This email is already registered in Firebase Auth. Please use another email.'
      );
    }
    if (error?.code === 'auth/invalid-email') {
      return tx(lang, 'Email-adressen er ugyldig.', 'The email address is invalid.');
    }
    if (error?.code === 'auth/weak-password') {
      return tx(
        lang,
        `Adgangskoden er for svag. Brug mindst ${PASSWORD_MIN_LENGTH} tegn.`,
        `The password is too weak. Use at least ${PASSWORD_MIN_LENGTH} characters.`
      );
    }
    return tx(lang, fallbackDa, fallbackEn);
  };

  // --- INLINE ROLLE-SKIFT & 1-KLIKS SEND KODE ---
  const handleInlineUserRoleChange = async (targetUser: DTLUser, nextRole: UserRole) => {
    if (!canManageUsers || nextRole === targetUser.role || updatingUserRoleId) return;

    setUpdatingUserRoleId(targetUser.id);
    onFeedback(null);

    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Rollen for "${targetUser.name}" blev ændret til ${getRoleLabel(nextRole, lang)}.`,
          `Role for "${targetUser.name}" was updated to ${getRoleLabel(nextRole, lang)}.`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating club user role:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke ændre brugerens rolle.',
          'Could not update user role.'
        ),
      });
    } finally {
      setUpdatingUserRoleId(null);
    }
  };

  const handleSendUserPasswordReset = async (targetUser: DTLUser) => {
    const cleanEmail = (targetUser.email || '').trim().toLowerCase();
    if (!canManageUsers || !cleanEmail || sendingResetUserId) return;

    setSendingResetUserId(targetUser.id);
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
      console.error('Error sending password reset:', error);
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
      setSendingResetUserId(null);
    }
  };

  // --- HOLD-TILKNYTNING ---
  const toggleNewUserTeam = (teamId: string) => {
    setNewUserTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handleStartEditUserTeams = (u: DTLUser) => {
    if (!canManageUsers) return;
    setEditingUserTeamsId(u.id);
    setEditUserTeamIds(getUserTeamIds(u));
  };

  const toggleEditUserTeam = (teamId: string) => {
    setEditUserTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handleSaveUserTeams = async (targetUser: DTLUser) => {
    if (!canManageUsers || isSavingUserTeams) return;

    setIsSavingUserTeams(true);
    onFeedback(null);

    try {
      const validIds = teams
        .filter((t) => editUserTeamIds.includes(t.id))
        .map((t) => t.id);
      const teamNames = teams
        .filter((t) => validIds.includes(t.id))
        .map((t) => t.name);

      await updateDoc(doc(db, 'users', targetUser.id), {
        teamIds: validIds,
        teamNames,
        teamId: validIds[0] || '',
        teamName: teamNames[0] || '',
        updatedAt: serverTimestamp(),
      });

      setEditingUserTeamsId(null);
      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Hold-tilknytning for "${targetUser.name}" blev opdateret.`,
          `Team assignment for "${targetUser.name}" was updated.`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating user teams:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme hold-tilknytningen.',
          'Could not save team assignment.'
        ),
      });
    } finally {
      setIsSavingUserTeams(false);
    }
  };

  // --- OPRET KLUB-BRUGER ---
  const handleCreateClubUser = async () => {
    if (!canManageUsers) return;

    if (!newUser.name.trim() || !newUser.email.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Navn og email er påkrævet.', 'Name and email are required.'),
      });
      return;
    }

    if (userAuthMode === 'manual' && !userPasswordCheck.isValid) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          `Adgangskoden skal være mindst ${PASSWORD_MIN_LENGTH} tegn og indeholde store bogstaver, små bogstaver og tal.`,
          `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include uppercase, lowercase, and numbers.`
        ),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const cleanEmail = newUser.email.trim().toLowerCase();
      let createdUid = '';
      let inviteSent = false;

      if (userAuthMode === 'invite') {
        const inviteResult = await inviteAuthUserAsAdmin(cleanEmail);
        createdUid = inviteResult.uid;
        inviteSent = inviteResult.inviteSent;
      } else {
        const manualResult = await createAuthUserAsAdmin(cleanEmail, userPassword.trim());
        createdUid = manualResult.uid;
      }

      let uploadedPhotoUrl = '';
      if (userPhotoFile) {
        uploadedPhotoUrl = await uploadUserPhoto(userPhotoFile);
      }

      const selectedTeams = teams.filter((t) => newUserTeamIds.includes(t.id));
      const selectedTeamIds = selectedTeams.map((t) => t.id);
      const selectedTeamNames = selectedTeams.map((t) => t.name);

      const resolvedRole =
        kind === 'players'
          ? PLAYER_ROLES.includes(newUser.primaryRole)
            ? newUser.primaryRole
            : UserRole.Player
          : PLAYER_ROLES.includes(newUser.primaryRole)
          ? UserRole.Coach
          : newUser.primaryRole;

      await setDoc(doc(db, 'users', createdUid), {
        authUid: createdUid,
        name: newUser.name.trim(),
        fullName: newUser.name.trim(),
        email: cleanEmail,
        title: newUser.title.trim(),
        role: resolvedRole,
        secondaryRoles: newUser.secondaryRoles,
        subscriptionLevel: club.subscriptionLevel,
        clubId: club.id,
        clubName: club.name,
        teamIds: selectedTeamIds,
        teamNames: selectedTeamNames,
        teamId: selectedTeamIds[0] || '',
        teamName: selectedTeamNames[0] || '',
        isActive: true,
        isDTLStaff: false,
        lastLoginAt: null,
        photoUrl: uploadedPhotoUrl,
        phone: newUser.phone.trim(),
        birthDate: newUser.birthDate,
        address: newUser.address.trim(),
        postalCode: newUser.postalCode.trim(),
        city: newUser.city.trim(),
        country: newUser.country,
        customPermissions: {},
        createdAt: serverTimestamp(),
      });

      const successText =
        userAuthMode === 'invite'
          ? inviteSent
            ? tx(
                lang,
                `Brugeren "${newUser.name}" blev oprettet, og mail til valg af adgangskode er sendt til ${cleanEmail}.`,
                `User "${newUser.name}" was created, and a password setup email was sent to ${cleanEmail}.`
              )
            : tx(
                lang,
                `Brugeren "${newUser.name}" blev oprettet (${cleanEmail}), men invitationsmailen kunne ikke sendes automatisk.`,
                `User "${newUser.name}" was created (${cleanEmail}), but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `Brugeren "${newUser.name}" blev oprettet med login (${cleanEmail}).`,
              `User "${newUser.name}" was created with login (${cleanEmail}).`
            );

      onFeedback({ type: 'success', text: successText });
      setNewUser({
        ...EMPTY_USER_FORM,
        primaryRole: kind === 'players' ? UserRole.Player : UserRole.Coach,
      });
      setNewUserTeamIds([]);
      setUserAuthMode('invite');
      setUserPassword('');
      setShowUserPassword(false);
      setUserPhotoFile(null);
      setUserPhotoPreview(null);
      setShowAddressFields(false);
      setIsCreateUserOpen(false);
      await onRefreshData();
    } catch (error: any) {
      console.error('Error creating club user:', error);
      onFeedback({
        type: 'error',
        text: getAuthErrorText(
          error,
          'Der skete en fejl. Kunne ikke oprette brugeren.',
          'Error. Could not create user.'
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- FILTRERING & SORTERING ---
  const unassignedCount = useMemo(
    () =>
      users.filter((u) => {
        const ids = getUserTeamIds(u).filter((id) => teamNameById.has(id));
        return ids.length === 0;
      }).length,
    [users, teamNameById]
  );

  const displayedList = useMemo(() => {
    const filtered = users.filter((u) => {
      if (userTeamFilter === 'all') return true;
      const ids = getUserTeamIds(u).filter((id) => teamNameById.has(id));
      if (userTeamFilter === 'unassigned') return ids.length === 0;
      return ids.includes(userTeamFilter);
    });

    const dir = userSortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (userSortKey === 'name') {
        return (a.name || '').localeCompare(b.name || '', lang) * dir;
      }
      if (userSortKey === 'role') {
        const cmp = getRoleLabel(a.role, lang).localeCompare(
          getRoleLabel(b.role, lang),
          lang
        );
        return cmp !== 0
          ? cmp * dir
          : (a.name || '').localeCompare(b.name || '', lang);
      }
      if (userSortKey === 'lastLogin') {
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
      if (userSortKey === 'status') {
        const activeA = a.isActive !== false ? 0 : 1;
        const activeB = b.isActive !== false ? 0 : 1;
        if (activeA !== activeB) return (activeA - activeB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      return 0;
    });
  }, [users, userTeamFilter, userSortKey, userSortDir, teamNameById, lang]);

  const renderAvatar = (name?: string, photoUrl?: string) => {
    const initials = (name || 'D').trim().substring(0, 2).toUpperCase();
    return (
      <div className="w-8 h-8 rounded-md flex items-center justify-center font-black text-[10px] shrink-0 overflow-hidden bg-neutral-100 text-neutral-900 border border-neutral-200">
        {photoUrl ? (
          <img src={photoUrl} alt={name || 'User'} className="w-full h-full object-cover" />
        ) : (
          initials
        )}
      </div>
    );
  };

  const renderSortHeader = (key: ClubUserSortKey, label: string) => {
    const isActive = userSortKey === key;
    return (
      <button
        type="button"
        onClick={() => handleUserSort(key)}
        className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors cursor-pointer ${
          isActive ? 'text-orange-600' : 'text-neutral-500 hover:text-neutral-900'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          userSortDir === 'asc' ? (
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

  const renderPasswordRequirements = (check: ReturnType<typeof validateStrongPassword>) => (
    <div className="flex flex-wrap gap-1.5">
      {[
        {
          ok: check.hasMinLength,
          label: tx(lang, `${PASSWORD_MIN_LENGTH}+ tegn`, `${PASSWORD_MIN_LENGTH}+ chars`),
        },
        { ok: check.hasUppercase, label: tx(lang, 'Stort bogstav', 'Uppercase') },
        { ok: check.hasLowercase, label: tx(lang, 'Lille bogstav', 'Lowercase') },
        { ok: check.hasNumber, label: tx(lang, 'Tal', 'Number') },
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
  );

  const selectedRole = roleOptions.includes(newUser.primaryRole)
    ? newUser.primaryRole
    : roleOptions[0];

  const sectionEyebrow =
    kind === 'players'
      ? tx(lang, 'Spillertrup', 'Player Roster')
      : tx(lang, 'Klub-personale & Ledelse', 'Club Staff & Leadership');
  const sectionTitle =
    kind === 'players'
      ? tx(lang, `Spillere i ${club.name}`, `Players in ${club.name}`)
      : tx(lang, `Trænere & Ledere i ${club.name}`, `Coaches & Staff in ${club.name}`);
  const createBtnLabel =
    kind === 'players'
      ? tx(lang, 'Ny Spiller', 'New Player')
      : tx(lang, 'Ny Træner / Leder', 'New Coach / Staff');
  const emptyText =
    userTeamFilter !== 'all'
      ? tx(
          lang,
          'Ingen personer matcher det valgte hold-filter.',
          'No members match the selected team filter.'
        )
      : kind === 'players'
      ? tx(
          lang,
          'Ingen spillere tilknyttet denne klub endnu.',
          'No players linked to this club yet.'
        )
      : tx(
          lang,
          'Ingen trænere eller ledere tilknyttet denne klub endnu.',
          'No coaches or staff linked to this club yet.'
        );

  return (
    <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
      <div
        className={`border-b border-neutral-200 bg-neutral-50 flex flex-col gap-2.5 ${GLOBAL_SPACING.card}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className={UI_CLASSES.label}>{sectionEyebrow}</span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {sectionTitle} ({displayedList.length}
              {userTeamFilter !== 'all' ? ` / ${users.length}` : ''})
            </h3>
          </div>
          {canManageUsers && (
            <button
              type="button"
              onClick={() => {
                setNewUser((prev) => ({ ...prev, primaryRole: roleOptions[0] }));
                setIsCreateUserOpen((prev) => !prev);
              }}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
            >
              {isCreateUserOpen ? (
                <X className="w-3.5 h-3.5 text-orange-500" />
              ) : (
                <Plus className="w-3.5 h-3.5 text-orange-500" strokeWidth={3} />
              )}
              <span>{isCreateUserOpen ? tx(lang, 'Luk', 'Close') : createBtnLabel}</span>
            </button>
          )}
        </div>

        {/* HOLD-FILTER CHIPS */}
        {activeTeams.length > 0 && users.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setUserTeamFilter('all')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                userTeamFilter === 'all'
                  ? 'bg-black border-black text-white'
                  : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
              }`}
            >
              <span>{tx(lang, 'Alle hold', 'All teams')}</span>
              <span
                className={`px-1 rounded text-[8px] font-black ${
                  userTeamFilter === 'all'
                    ? 'bg-orange-500 text-white'
                    : 'bg-neutral-100 text-neutral-500'
                }`}
              >
                {users.length}
              </span>
            </button>

            {activeTeams.map((team) => {
              const count = users.filter((u) =>
                getUserTeamIds(u).includes(team.id)
              ).length;
              const isSelected = userTeamFilter === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => setUserTeamFilter(team.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-black border-black text-white'
                      : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
                  }`}
                >
                  <span>{team.name}</span>
                  <span
                    className={`px-1 rounded text-[8px] font-black ${
                      isSelected
                        ? 'bg-orange-500 text-white'
                        : 'bg-neutral-100 text-neutral-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}

            {unassignedCount > 0 && (
              <button
                type="button"
                onClick={() => setUserTeamFilter('unassigned')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                  userTeamFilter === 'unassigned'
                    ? 'bg-black border-black text-white'
                    : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
                }`}
              >
                <span>{tx(lang, 'Uden hold', 'Unassigned')}</span>
                <span
                  className={`px-1 rounded text-[8px] font-black ${
                    userTeamFilter === 'unassigned'
                      ? 'bg-orange-500 text-white'
                      : 'bg-neutral-100 text-neutral-500'
                  }`}
                >
                  {unassignedCount}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* OPRET-FORMULAR */}
      {isCreateUserOpen && canManageUsers && (
        <div className={`border-b border-neutral-200 bg-white space-y-3 ${GLOBAL_SPACING.card}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={UI_CLASSES.label}>
              {kind === 'players'
                ? tx(lang, 'Opret Ny Spiller', 'Create New Player')
                : tx(lang, 'Opret Ny Træner / Leder', 'Create New Coach / Staff')}
            </span>
            <button
              type="button"
              onClick={() => setShowAddressFields((prev) => !prev)}
              className="px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-700 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
            >
              {showAddressFields
                ? tx(lang, 'Skjul adresse & foto', 'Hide address & photo')
                : tx(lang, '+ Foto & adresse', '+ Photo & address')}
            </button>
          </div>

          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-end ${GLOBAL_SPACING.grid}`}
          >
            <div>
              <label className={UI_CLASSES.label}>{tx(lang, 'Navn *', 'Name *')}</label>
              <input
                type="text"
                name="dtl-club-user-name"
                autoComplete="off"
                className={UI_CLASSES.input}
                placeholder={tx(lang, 'Fulde navn', 'Full name')}
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              />
            </div>
            <div>
              <label className={UI_CLASSES.label}>{tx(lang, 'Email *', 'Email *')}</label>
              <input
                type="email"
                name="dtl-club-user-email"
                autoComplete="off"
                className={UI_CLASSES.input}
                placeholder="email@club.com"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              />
            </div>
            <div>
              <label className={UI_CLASSES.label}>
                {tx(lang, 'Primær Rolle', 'Primary Role')}
              </label>
              <select
                className={UI_CLASSES.select}
                value={selectedRole}
                onChange={(e) =>
                  setNewUser({ ...newUser, primaryRole: e.target.value as UserRole })
                }
              >
                {roleOptions.map((role) => (
                  <option key={role} value={role}>
                    {getRoleLabel(role, lang)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleCreateClubUser}
              disabled={isSubmitting}
              className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-2 px-3 rounded-md transition-colors w-full flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-orange-500" strokeWidth={3} />
              {isSubmitting
                ? tx(lang, 'Opretter...', 'Creating...')
                : userAuthMode === 'invite'
                ? tx(lang, 'Opret & Send Invitation', 'Create & Send Invite')
                : tx(lang, 'Opret Bruger', 'Create User')}
            </button>
          </div>

          {activeTeams.length > 0 && (
            <div className="bg-neutral-50 border border-neutral-200 rounded-md p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className={UI_CLASSES.label}>
                  {tx(
                    lang,
                    'Tilknyt hold / grupper (vælg ét eller flere)',
                    'Assign teams / groups (select one or more)'
                  )}
                </span>
                {newUserTeamIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setNewUserTeamIds([])}
                    className="text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:text-orange-600 transition-colors cursor-pointer"
                  >
                    {tx(lang, 'Ryd valg', 'Clear')} ({newUserTeamIds.length})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeTeams.map((team) => {
                  const isSelected = newUserTeamIds.includes(team.id);
                  return (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() => toggleNewUserTeam(team.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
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
            </div>
          )}

          <div className="bg-neutral-50 border border-neutral-200 rounded-md p-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className={UI_CLASSES.label}>
                {tx(lang, 'Login & Adgangskode', 'Login & Password')}
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider text-orange-600">
                {userAuthMode === 'invite'
                  ? tx(lang, 'Online-standard', 'Online standard')
                  : tx(
                      lang,
                      `Min. ${PASSWORD_MIN_LENGTH} tegn`,
                      `Min. ${PASSWORD_MIN_LENGTH} chars`
                    )}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-200/70 p-0.5 rounded-md max-w-md">
              <button
                type="button"
                onClick={() => setUserAuthMode('invite')}
                className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  userAuthMode === 'invite'
                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <Mail className="w-3 h-3 shrink-0" />
                <span>{tx(lang, 'Send invitationsmail', 'Send invite email')}</span>
              </button>
              <button
                type="button"
                onClick={() => setUserAuthMode('manual')}
                className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  userAuthMode === 'manual'
                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <KeyRound className="w-3 h-3 shrink-0" />
                <span>{tx(lang, 'Sæt kode manuelt (Test)', 'Manual password (Test)')}</span>
              </button>
            </div>

            {userAuthMode === 'invite' ? (
              <p className="text-[11px] text-neutral-600 leading-relaxed">
                {tx(
                  lang,
                  'Anbefalet til rigtige brugere: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og brugeren modtager en mail til selv at vælge sin adgangskode.',
                  'Recommended for real users: The account is created with a random background secret, and the user receives an email to set their own password.'
                )}
              </p>
            ) : (
              <div className="space-y-2 max-w-md">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[9px] font-bold uppercase tracking-tight text-neutral-500">
                    {tx(lang, 'Stærk Adgangskode *', 'Strong Password *')}
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateUserPassword}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black hover:bg-neutral-800 text-white text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-2.5 h-2.5 text-orange-500" />
                    {tx(lang, 'Generer stærk kode', 'Generate strong')}
                  </button>
                </div>

                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showUserPassword ? 'text' : 'password'}
                    name="dtl-club-user-password"
                    autoComplete="new-password"
                    className={`${UI_CLASSES.input} pl-8 pr-8 font-mono`}
                    placeholder={tx(
                      lang,
                      'Min. 12 tegn (A-z + 0-9)',
                      'Min. 12 chars (A-z + 0-9)'
                    )}
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowUserPassword((prev) => !prev)}
                    aria-label={tx(lang, 'Vis/skjul adgangskode', 'Show/hide password')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                  >
                    {showUserPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {renderPasswordRequirements(userPasswordCheck)}
              </div>
            )}
          </div>

          {showAddressFields && (
            <div
              className={`bg-neutral-50 border border-neutral-200 rounded-lg space-y-3 ${GLOBAL_SPACING.card}`}
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-white border border-neutral-200 overflow-hidden flex items-center justify-center shrink-0">
                  {userPhotoPreview ? (
                    <img
                      src={userPhotoPreview}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserIcon className="w-5 h-5 text-neutral-400" />
                  )}
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-orange-500" />
                  {tx(lang, 'Vælg profilbillede', 'Upload photo')}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUserPhotoChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div
                className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 ${GLOBAL_SPACING.grid}`}
              >
                <div>
                  <label className={UI_CLASSES.label}>{tx(lang, 'Telefon', 'Phone')}</label>
                  <input
                    type="tel"
                    className={UI_CLASSES.input}
                    placeholder="+45 12 34 56 78"
                    value={newUser.phone}
                    onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'Fødselsdato', 'Date of Birth')}
                  </label>
                  <input
                    type="date"
                    className={UI_CLASSES.input}
                    value={newUser.birthDate}
                    onChange={(e) => setNewUser({ ...newUser, birthDate: e.target.value })}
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
                    value={newUser.address}
                    onChange={(e) => setNewUser({ ...newUser, address: e.target.value })}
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
                    value={newUser.postalCode}
                    onChange={(e) => setNewUser({ ...newUser, postalCode: e.target.value })}
                  />
                </div>
                <div>
                  <label className={UI_CLASSES.label}>{tx(lang, 'By', 'City')}</label>
                  <input
                    type="text"
                    className={UI_CLASSES.input}
                    placeholder="Esbjerg"
                    value={newUser.city}
                    onChange={(e) => setNewUser({ ...newUser, city: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={UI_CLASSES.label}>{tx(lang, 'Land', 'Country')}</label>
                  <select
                    className={UI_CLASSES.select}
                    value={newUser.country}
                    onChange={(e) => setNewUser({ ...newUser, country: e.target.value })}
                  >
                    {countriesList.map((c) => (
                      <option key={c.code} value={c.code}>
                        {isEn ? c.en : c.da} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BRUGERTABEL */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-neutral-200">
          <thead className="bg-neutral-50">
            <tr>
              <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                {renderSortHeader('name', tx(lang, 'Navn & Kontakt', 'Name & Contact'))}
              </th>
              <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                {renderSortHeader('role', tx(lang, 'Rolle', 'Role'))}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Hold / Grupper', 'Teams / Groups')}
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
          <tbody className="divide-y divide-neutral-100 bg-white">
            {displayedList.map((u: DTLUser) => {
              const isEditingTeams = editingUserTeamsId === u.id;
              const assignedIds = getUserTeamIds(u);
              const assignedNames = assignedIds
                .map((id) => teamNameById.get(id))
                .filter((name): name is string => Boolean(name));
              const lastLoginLabel = formatLastLogin(u.lastLoginAt, lang);

              return (
                <tr
                  key={u.id}
                  onClick={() => {
                    if (!isEditingTeams) onSelectProfileUser(u);
                  }}
                  className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                >
                  <td className={GLOBAL_SPACING.cell}>
                    <div className="flex items-center gap-2.5">
                      {renderAvatar(u.name, u.photoUrl)}
                      <div>
                        <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors">
                          {u.name}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {[u.email, u.phone, u.city].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* INLINE ROLLE-SKIFT */}
                  <td
                    className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canManageUsers ? (
                      <select
                        value={u.role}
                        disabled={updatingUserRoleId === u.id}
                        onChange={(e) =>
                          handleInlineUserRoleChange(u, e.target.value as UserRole)
                        }
                        aria-label={tx(lang, 'Skift rolle', 'Change role')}
                        className="bg-neutral-900 text-white text-[9px] font-black uppercase tracking-wider rounded px-2.5 py-1 border border-neutral-800 hover:border-orange-500 focus:outline-none focus:border-orange-500 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <optgroup
                          label={tx(lang, 'Trænere & Ledere', 'Coaches & Staff')}
                          className="bg-white text-neutral-900 font-bold"
                        >
                          {CLUB_STAFF_ROLES.map((role) => (
                            <option
                              key={role}
                              value={role}
                              className="bg-white text-neutral-900 font-bold"
                            >
                              {getRoleLabel(role, lang)}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup
                          label={tx(lang, 'Spillere', 'Players')}
                          className="bg-white text-neutral-900 font-bold"
                        >
                          {PLAYER_ROLES.map((role) => (
                            <option
                              key={role}
                              value={role}
                              className="bg-white text-neutral-900 font-bold"
                            >
                              {getRoleLabel(role, lang)}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    ) : (
                      <span className="text-xs text-neutral-600">
                        {getRoleLabel(u.role, lang)}
                      </span>
                    )}
                  </td>

                  {/* HOLD / GRUPPER */}
                  <td
                    className={GLOBAL_SPACING.cell}
                    onClick={(e) => {
                      if (isEditingTeams) e.stopPropagation();
                    }}
                  >
                    {isEditingTeams ? (
                      <div className="space-y-2 min-w-[200px]">
                        <div className="flex flex-wrap gap-1">
                          {activeTeams.length > 0 ? (
                            activeTeams.map((team) => {
                              const isSelected = editUserTeamIds.includes(team.id);
                              return (
                                <button
                                  key={team.id}
                                  type="button"
                                  onClick={() => toggleEditUserTeam(team.id)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-orange-500 border-orange-500 text-white'
                                      : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
                                  }`}
                                >
                                  {isSelected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                                  {team.name}
                                </button>
                              );
                            })
                          ) : (
                            <span className="text-[11px] text-neutral-400">
                              {tx(lang, 'Ingen aktive hold oprettet.', 'No active teams.')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSaveUserTeams(u)}
                            disabled={isSavingUserTeams}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black text-white text-[9px] font-black uppercase tracking-wider hover:bg-orange-500 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <Check className="w-2.5 h-2.5 text-orange-400" strokeWidth={3} />
                            {isSavingUserTeams
                              ? tx(lang, 'Gemmer...', 'Saving...')
                              : tx(lang, 'Gem', 'Save')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUserTeamsId(null)}
                            disabled={isSavingUserTeams}
                            className="px-2 py-1 rounded border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-600 hover:border-neutral-900 hover:text-neutral-900 transition-colors cursor-pointer"
                          >
                            {tx(lang, 'Annuller', 'Cancel')}
                          </button>
                        </div>
                      </div>
                    ) : assignedNames.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {assignedNames.map((name) => (
                          <span
                            key={name}
                            className="px-2 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-[9px] font-bold uppercase tracking-wider text-neutral-800"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-neutral-400">
                        {tx(lang, 'Ikke tildelt', 'Unassigned')}
                      </span>
                    )}
                  </td>

                  {/* SIDST AKTIV / AFVENTER LOGIN */}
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

                  {/* STATUS */}
                  <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                    <span
                      className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                        u.isActive
                      )}`}
                    >
                      {u.isActive !== false
                        ? tx(lang, 'Aktiv', 'Active')
                        : tx(lang, 'Inaktiv', 'Inactive')}
                    </span>
                  </td>

                  {/* HANDLINGER */}
                  <td
                    className={`${GLOBAL_SPACING.cell} text-right whitespace-nowrap`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-2">
                      {canManageUsers && u.email && (
                        <button
                          type="button"
                          onClick={() => handleSendUserPasswordReset(u)}
                          disabled={sendingResetUserId === u.id}
                          title={tx(
                            lang,
                            'Gensend invitation / nulstil adgangskode',
                            'Resend invite / reset password'
                          )}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-700 hover:border-orange-500 hover:text-orange-600 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3 text-orange-500" />
                          {sendingResetUserId === u.id
                            ? tx(lang, 'Sender...', 'Sending...')
                            : tx(lang, 'Send kode', 'Send link')}
                        </button>
                      )}
                      {canManageUsers && !isEditingTeams && (
                        <button
                          type="button"
                          onClick={() => handleStartEditUserTeams(u)}
                          title={tx(lang, 'Tilknyt hold', 'Assign teams')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          <Users className="w-3 h-3 text-orange-500" />
                          {tx(lang, 'Hold', 'Teams')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectProfileUser(u)}
                        className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                      >
                        {tx(lang, 'Profil', 'Profile')}
                      </button>
                      {canManageUsers && (
                        <>
                          {u.isActive !== false ? (
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteConfirm({
                                  type: 'user',
                                  id: u.id,
                                  name: u.name || u.email || u.id,
                                  mode: 'soft',
                                })
                              }
                              className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                            >
                              {tx(lang, 'Deaktiver', 'Deactivate')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onRestoreItem('user', u.id)}
                              className="px-2 py-1 rounded-md bg-neutral-900 text-white text-[9px] font-bold uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                            >
                              {tx(lang, 'Gendan', 'Restore')}
                            </button>
                          )}
                          {canDeletePermanently && (
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteConfirm({
                                  type: 'user',
                                  id: u.id,
                                  name: u.name || u.email || u.id,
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
            {displayedList.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                >
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}