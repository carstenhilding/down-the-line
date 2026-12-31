// app/[lang]/(secure)/club/ClubAdminClient.tsx
'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Building2,
  Shield,
  Users,
  UserCheck,
  Search,
  SlidersHorizontal,
  Plus,
  X,
  Lock,
  AlertCircle,
  Check,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
  RefreshCw,
  Pencil,
  Trash2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import {
  inviteAuthUserAsAdmin,
  createAuthUserAsAdmin,
  validateStrongPassword,
  generateStrongPassword,
  PASSWORD_MIN_LENGTH,
} from '@/firebase/auth';
import { DTLClub, DTLTeam, DTLUser, UserRole } from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import UserProfileView from '@/components/profile/UserProfileView';
import DeleteConfirmModal from '@/components/super-admin/DeleteConfirmModal';
import TeamRosterPanel, { getUserTeamIds } from '@/components/super-admin/TeamRosterPanel';
import StripeReturnBanner from '@/components/billing/StripeReturnBanner';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  StatusFilter,
  DeleteConfirmState,
  FeedbackMessage,
  ageGroupsList,
  clubUserRoles,
  dtlStaffRoles,
  tx,
  getRoleLabel,
  getCountryName,
  getStatusBadge,
  getFilterBtnStyle,
  getEffectiveDtlPermissions,
} from '@/components/super-admin/superAdminConfig';

interface ClubAdminClientProps {
  lang: 'da' | 'en';
  dict?: any;
}

type ClubTab = 'teams' | 'players' | 'staff';
type TeamSortKey = 'order' | 'name' | 'ageGroup' | 'level' | 'status';
type UserSortKey = 'name' | 'role' | 'teams' | 'status';

const CLUB_ADMIN_ROLES: UserRole[] = [UserRole.ClubOwner, UserRole.ClubAdmin];
const PLAYER_ROLES: UserRole[] = [UserRole.Player, UserRole.ExternalPlayer];

const maskEmail = (email?: string): string => {
  if (!email) return '';
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex === -1) return '••••••';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const dotIndex = domain.lastIndexOf('.');
  const tld = dotIndex !== -1 ? domain.slice(dotIndex) : '';
  const visiblePrefix = local.length > 0 ? local[0] : '';
  return `${visiblePrefix}•••@•••${tld}`;
};

const maskPhone = (phone?: string): string => {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 2) return '••••••';
  return `••••••${digits.slice(-2)}`;
};

export default function ClubAdminClient({ lang }: ClubAdminClientProps) {
  const { user, baseUser, isAuthLoading, isSupportMode } = useUser();
  const isPrivacyShieldActive = isSupportMode && user.privacyShieldEnabled !== false;

  const effectivePermissions = useMemo(
    () => getEffectiveDtlPermissions(baseUser),
    [baseUser]
  );

  // Navigation & Toolbar
  const [activeTab, setActiveTab] = useState<ClubTab>('teams');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isCreatePanelOpen, setIsCreatePanelOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  // Sortering i tabellerne
  const [teamSortKey, setTeamSortKey] = useState<TeamSortKey>('order');
  const [teamSortDir, setTeamSortDir] = useState<'asc' | 'desc'>('asc');
  const [userSortKey, setUserSortKey] = useState<UserSortKey>('name');
  const [userSortDir, setUserSortDir] = useState<'asc' | 'desc'>('asc');

  // Firestore Data
  const [club, setClub] = useState<DTLClub | null>(null);
  const [teams, setTeams] = useState<DTLTeam[]>([]);
  const [members, setMembers] = useState<DTLUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isReordering, setIsReordering] = useState(false);
  const [message, setMessage] = useState<FeedbackMessage | null>(null);

  // Modaler & valgt hold / brugerside
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [selectedProfileUserId, setSelectedProfileUserId] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState>(null);

  // Opret hold-formular
  const [teamName, setTeamName] = useState('');
  const [teamAgeGroup, setTeamAgeGroup] = useState('U15');
  const [teamGender, setTeamGender] = useState<'Male' | 'Female' | 'Mixed'>('Mixed');
  const [teamLevel, setTeamLevel] = useState('Bredde');
  const [isSubmittingTeam, setIsSubmittingTeam] = useState(false);

  // Redigering af eksisterende hold
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editTeamForm, setEditTeamForm] = useState({
    name: '',
    ageGroup: '',
    gender: 'Mixed' as 'Male' | 'Female' | 'Mixed',
    level: 'Bredde',
  });
  const [isSavingTeamEdit, setIsSavingTeamEdit] = useState(false);

  // Opret person-formular
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserTitle, setNewUserTitle] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>(UserRole.Player);
  const [newUserTeamIds, setNewUserTeamIds] = useState<string[]>([]);
  const [userAuthMode, setUserAuthMode] = useState<'invite' | 'manual'>('invite');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [isSubmittingUser, setIsSubmittingUser] = useState(false);

  // Redigering af hold-tilknytning på eksisterende bruger
  const [editingUserTeamsId, setEditingUserTeamsId] = useState<string | null>(null);
  const [editUserTeamIds, setEditUserTeamIds] = useState<string[]>([]);
  const [isSavingUserTeams, setIsSavingUserTeams] = useState(false);

  const isRealDtlStaff =
    baseUser.isOwner ||
    baseUser.isDTLStaff ||
    dtlStaffRoles.includes(baseUser.role);

  const isClubAdmin = CLUB_ADMIN_ROLES.includes(user.role);
  const activeClubId = user.clubId || '';
  const hasAccess = isClubAdmin || isRealDtlStaff;

  useEffect(() => {
    if (isPrivacyShieldActive && selectedProfileUserId) {
      setSelectedProfileUserId(null);
    }
  }, [isPrivacyShieldActive, selectedProfileUserId]);

  const handleOpenProfileUser = useCallback(
    (target: DTLUser) => {
      if (isPrivacyShieldActive) {
        setMessage({
          type: 'error',
          text: tx(
            lang,
            'Privacy Shield er aktivt. Slå Privacy Shield fra i support-bjælken øverst for at åbne brugersiden.',
            'Privacy Shield is active. Turn off Privacy Shield in the top support bar to open the user page.'
          ),
        });
        return;
      }
      setSelectedProfileUserId(target.id);
    },
    [isPrivacyShieldActive, lang]
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadClubData = useCallback(async () => {
    setIsLoading(true);
    try {
      let targetClubId = activeClubId;

      if (!targetClubId && isRealDtlStaff) {
        const clubsSnap = await getDocs(collection(db, 'clubs'));
        const activeDoc =
          clubsSnap.docs.find((d) => d.data().isActive !== false) || clubsSnap.docs[0];
        if (activeDoc) {
          targetClubId = activeDoc.id;
        }
      }

      if (!targetClubId) {
        setClub(null);
        setTeams([]);
        setMembers([]);
        setIsLoading(false);
        return;
      }

      const clubSnap = await getDoc(doc(db, 'clubs', targetClubId));
      if (clubSnap.exists()) {
        const cData = clubSnap.data();
        setClub({
          id: clubSnap.id,
          name: cData.name || user.clubName || 'Klub',
          country: cData.country || 'DK',
          subscriptionLevel: cData.subscriptionLevel || user.subscriptionLevel || 'Starter',
          isActive: cData.isActive !== false,
          createdAt: cData.createdAt || Date.now(),
          logoUrl: cData.logoUrl || '',
          contacts: cData.contacts || [],
        });
      } else {
        setClub(null);
      }

      const [teamsSnap, usersSnap] = await Promise.all([
        getDocs(query(collection(db, 'teams'), where('clubId', '==', targetClubId))),
        getDocs(query(collection(db, 'users'), where('clubId', '==', targetClubId))),
      ]);

      const loadedTeams: DTLTeam[] = teamsSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          clubId: data.clubId,
          name: data.name || '',
          ageGroup: data.ageGroup || '',
          gender: data.gender || 'Mixed',
          level: data.level || 'Bredde',
          sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 999,
          isActive: data.isActive !== false,
          createdAt: data.createdAt || Date.now(),
        };
      });

      loadedTeams.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
      setTeams(loadedTeams);

      const clubNameFallback = clubSnap.exists() ? clubSnap.data()?.name || '' : '';
      const clubSubFallback = clubSnap.exists()
        ? clubSnap.data()?.subscriptionLevel || 'Starter'
        : 'Starter';

      const loadedMembers: DTLUser[] = usersSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          role: (data.role as UserRole) || UserRole.Coach,
          secondaryRoles: data.secondaryRoles || [],
          subscriptionLevel: data.subscriptionLevel || clubSubFallback,
          name: data.fullName || data.name || data.email || 'Bruger',
          email: data.email || '',
          title: data.title || '',
          clubId: data.clubId,
          clubName: data.clubName || clubNameFallback,
          teamId: data.teamId || '',
          teamName: data.teamName || '',
          teamIds: Array.isArray(data.teamIds)
            ? data.teamIds
            : data.teamId
            ? [data.teamId]
            : [],
          teamNames: Array.isArray(data.teamNames)
            ? data.teamNames
            : data.teamName
            ? [data.teamName]
            : [],
          position: data.position || '',
          secondaryPosition: data.secondaryPosition || '',
          preferredFoot: data.preferredFoot,
          shirtNumber: data.shirtNumber || '',
          heightCm: typeof data.heightCm === 'number' ? data.heightCm : undefined,
          weightKg: typeof data.weightKg === 'number' ? data.weightKg : undefined,
          coachingLicense: data.coachingLicense || '',
          specialties: data.specialties || '',
          availabilityStatus: data.availabilityStatus,
          matchesPlayed: typeof data.matchesPlayed === 'number' ? data.matchesPlayed : undefined,
          minutesPlayed: typeof data.minutesPlayed === 'number' ? data.minutesPlayed : undefined,
          isActive: data.isActive !== false,
          isDTLStaff: data.isDTLStaff === true,
          isOwner: data.isOwner === true,
          photoUrl: data.photoUrl || '',
          phone: data.phone || '',
          birthDate: data.birthDate || '',
          address: data.address || '',
          postalCode: data.postalCode || '',
          city: data.city || '',
          country: data.country || 'DK',
          emergencyContactName: data.emergencyContactName || '',
          emergencyContactPhone: data.emergencyContactPhone || '',
          adminNotes: data.adminNotes || '',
          lastLoginAt: data.lastLoginAt || null,
        };
      });

      setMembers(loadedMembers);
    } catch (err) {
      console.error('Fejl ved indlæsning af klubdata:', err);
      setMessage({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke hente klubdata fra Firestore.',
          'Could not load club data from Firestore.'
        ),
      });
    } finally {
      setIsLoading(false);
    }
  }, [activeClubId, isRealDtlStaff, lang, user.clubName, user.subscriptionLevel]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!hasAccess) {
      setIsLoading(false);
      return;
    }
    loadClubData();
  }, [isAuthLoading, hasAccess, loadClubData]);

  useEffect(() => {
    if (selectedTeamId && !teams.some((t) => t.id === selectedTeamId)) {
      setSelectedTeamId(null);
    }
  }, [teams, selectedTeamId]);

  const targetClubId = club?.id || activeClubId;

  const activeTeams = useMemo(() => teams.filter((t) => t.isActive !== false), [teams]);
  const teamNameById = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams]);

  const activeProfileUser = useMemo(
    () =>
      selectedProfileUserId
        ? members.find((m) => m.id === selectedProfileUserId) || null
        : null,
    [members, selectedProfileUserId]
  );

  const rosterMembers = useMemo(() => {
    if (!isPrivacyShieldActive) return members;
    return members.map((m) => ({
      ...m,
      email: maskEmail(m.email),
      phone: maskPhone(m.phone),
    }));
  }, [members, isPrivacyShieldActive]);

  const playerMembers = useMemo(
    () => members.filter((m) => PLAYER_ROLES.includes(m.role)),
    [members]
  );
  const staffMembers = useMemo(
    () => members.filter((m) => !PLAYER_ROLES.includes(m.role)),
    [members]
  );

  const playerRoleOptions = useMemo(
    () => clubUserRoles.filter((role) => PLAYER_ROLES.includes(role)),
    []
  );
  const staffRoleOptions = useMemo(
    () => clubUserRoles.filter((role) => !PLAYER_ROLES.includes(role)),
    []
  );

  const passwordCheck = useMemo(
    () => validateStrongPassword(newUserPassword),
    [newUserPassword]
  );

  const matchesStatus = useCallback(
    (isActive?: boolean) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'active') return isActive !== false;
      return isActive === false;
    },
    [statusFilter]
  );

  const q = searchQuery.trim().toLowerCase();

  const handleTeamSort = (key: TeamSortKey) => {
    if (teamSortKey === key) {
      setTeamSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setTeamSortKey(key);
      setTeamSortDir('asc');
    }
  };

  const handleUserSort = (key: UserSortKey) => {
    if (userSortKey === key) {
      setUserSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setUserSortKey(key);
      setUserSortDir('asc');
    }
  };

  const filteredTeams = useMemo(() => {
    const filtered = teams.filter((t) => {
      if (!matchesStatus(t.isActive)) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.ageGroup || '').toLowerCase().includes(q) ||
        (t.level || '').toLowerCase().includes(q)
      );
    });

    const dir = teamSortDir === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      if (teamSortKey === 'order') {
        return ((a.sortOrder ?? 999) - (b.sortOrder ?? 999)) * dir;
      }
      if (teamSortKey === 'name') {
        return (a.name || '').localeCompare(b.name || '', lang) * dir;
      }
      if (teamSortKey === 'ageGroup') {
        const idxA = ageGroupsList.indexOf(a.ageGroup);
        const idxB = ageGroupsList.indexOf(b.ageGroup);
        const normA = idxA === -1 ? 999 : idxA;
        const normB = idxB === -1 ? 999 : idxB;
        if (normA !== normB) return (normA - normB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      if (teamSortKey === 'level') {
        const cmp = (a.level || '').localeCompare(b.level || '', lang);
        return cmp !== 0 ? cmp * dir : (a.name || '').localeCompare(b.name || '', lang);
      }
      if (teamSortKey === 'status') {
        const activeA = a.isActive !== false ? 0 : 1;
        const activeB = b.isActive !== false ? 0 : 1;
        if (activeA !== activeB) return (activeA - activeB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      return 0;
    });
  }, [teams, matchesStatus, q, teamSortKey, teamSortDir, lang]);

  const filterAndSortMembers = useCallback(
    (source: DTLUser[]) => {
      const filtered = source.filter((m) => {
        if (!matchesStatus(m.isActive)) return false;
        if (!q) return true;
        const roleLabel = getRoleLabel(m.role, lang).toLowerCase();
        const memberTeamNames = getUserTeamIds(m)
          .map((id) => teamNameById.get(id) || '')
          .join(' ')
          .toLowerCase();

        const contactHit =
          !isPrivacyShieldActive &&
          ((m.email || '').toLowerCase().includes(q) ||
            (m.phone || '').toLowerCase().includes(q));

        return (
          (m.name || '').toLowerCase().includes(q) ||
          contactHit ||
          (m.position || '').toLowerCase().includes(q) ||
          (m.teamName || '').toLowerCase().includes(q) ||
          memberTeamNames.includes(q) ||
          roleLabel.includes(q)
        );
      });

      const dir = userSortDir === 'asc' ? 1 : -1;

      return [...filtered].sort((a, b) => {
        if (userSortKey === 'name') {
          return (a.name || '').localeCompare(b.name || '', lang) * dir;
        }
        if (userSortKey === 'role') {
          const cmp = getRoleLabel(a.role, lang).localeCompare(getRoleLabel(b.role, lang), lang);
          return cmp !== 0 ? cmp * dir : (a.name || '').localeCompare(b.name || '', lang);
        }
        if (userSortKey === 'teams') {
          const teamsA = getUserTeamIds(a)
            .map((id) => teamNameById.get(id))
            .filter(Boolean)
            .join(', ');
          const teamsB = getUserTeamIds(b)
            .map((id) => teamNameById.get(id))
            .filter(Boolean)
            .join(', ');
          if (!teamsA && !teamsB) return (a.name || '').localeCompare(b.name || '', lang);
          if (!teamsA) return 1;
          if (!teamsB) return -1;
          const cmp = teamsA.localeCompare(teamsB, lang);
          return cmp !== 0 ? cmp * dir : (a.name || '').localeCompare(b.name || '', lang);
        }
        if (userSortKey === 'status') {
          const activeA = a.isActive !== false ? 0 : 1;
          const activeB = b.isActive !== false ? 0 : 1;
          if (activeA !== activeB) return (activeA - activeB) * dir;
          return (a.name || '').localeCompare(b.name || '', lang);
        }
        return 0;
      });
    },
    [matchesStatus, q, userSortKey, userSortDir, lang, teamNameById, isPrivacyShieldActive]
  );

  const filteredPlayers = useMemo(
    () => filterAndSortMembers(playerMembers),
    [filterAndSortMembers, playerMembers]
  );

  const filteredStaff = useMemo(
    () => filterAndSortMembers(staffMembers),
    [filterAndSortMembers, staffMembers]
  );

  const canManualReorder =
    teamSortKey === 'order' && teamSortDir === 'asc' && q.length === 0 && statusFilter === 'all';

  const handleTabChange = (tab: ClubTab) => {
    setActiveTab(tab);
    setSelectedProfileUserId(null);
    setIsCreatePanelOpen(false);
    setSearchQuery('');
    setEditingTeamId(null);
    setEditingUserTeamsId(null);
    if (tab === 'players') {
      setNewUserRole(UserRole.Player);
    } else if (tab === 'staff') {
      setNewUserRole(UserRole.Coach);
    }
  };

  // --- HOLDSTYRING ---
  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetClubId || !teamName.trim()) {
      setMessage({
        type: 'error',
        text: tx(lang, 'Holdnavn er påkrævet.', 'Team name is required.'),
      });
      return;
    }

    setIsSubmittingTeam(true);
    setMessage(null);

    try {
      const teamRef = doc(collection(db, 'teams'));
      const payload: DTLTeam = {
        id: teamRef.id,
        clubId: targetClubId,
        name: teamName.trim(),
        ageGroup: teamAgeGroup,
        gender: teamGender,
        level: teamLevel,
        sortOrder: teams.length,
        isActive: true,
        createdAt: Date.now(),
      };

      await setDoc(teamRef, payload);
      setTeams((prev) => [...prev, payload]);
      setTeamName('');
      setIsCreatePanelOpen(false);
      setMessage({
        type: 'success',
        text: tx(
          lang,
          `Holdet "${payload.name}" blev oprettet.`,
          `Team "${payload.name}" was created.`
        ),
      });
    } catch (err) {
      console.error('Fejl ved oprettelse af hold:', err);
      setMessage({
        type: 'error',
        text: tx(lang, 'Kunne ikke oprette holdet.', 'Could not create team.'),
      });
    } finally {
      setIsSubmittingTeam(false);
    }
  };

  const handleStartEditTeam = (team: DTLTeam) => {
    setEditingTeamId(team.id);
    setEditTeamForm({
      name: team.name || '',
      ageGroup: team.ageGroup || '',
      gender: (team.gender as 'Male' | 'Female' | 'Mixed') || 'Mixed',
      level: team.level || 'Bredde',
    });
  };

  const handleSaveTeamEdit = async (teamId: string) => {
    if (isSavingTeamEdit) return;
    if (!editTeamForm.name.trim()) {
      setMessage({
        type: 'error',
        text: tx(lang, 'Holdnavn må ikke være tomt.', 'Team name cannot be empty.'),
      });
      return;
    }

    setIsSavingTeamEdit(true);
    setMessage(null);

    try {
      const updatedFields = {
        name: editTeamForm.name.trim(),
        ageGroup: editTeamForm.ageGroup,
        gender: editTeamForm.gender,
        level: editTeamForm.level,
      };

      await updateDoc(doc(db, 'teams', teamId), {
        ...updatedFields,
        updatedAt: serverTimestamp(),
      });

      setTeams((prev) => prev.map((t) => (t.id === teamId ? { ...t, ...updatedFields } : t)));
      setEditingTeamId(null);
      setMessage({
        type: 'success',
        text: tx(
          lang,
          `Holdet "${updatedFields.name}" blev opdateret.`,
          `Team "${updatedFields.name}" was updated.`
        ),
      });
    } catch (err) {
      console.error('Fejl ved redigering af hold:', err);
      setMessage({
        type: 'error',
        text: tx(lang, 'Kunne ikke gemme ændringerne på holdet.', 'Could not save team changes.'),
      });
    } finally {
      setIsSavingTeamEdit(false);
    }
  };

  const handleMoveTeam = async (index: number, direction: 'up' | 'down') => {
    if (!canManualReorder) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= teams.length || isReordering) return;

    const updated = [...teams];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);

    const reindexed = updated.map((t, idx) => ({ ...t, sortOrder: idx }));
    setTeams(reindexed);
    setIsReordering(true);

    try {
      const batch = writeBatch(db);
      reindexed.forEach((t) => {
        batch.update(doc(db, 'teams', t.id), { sortOrder: t.sortOrder });
      });
      await batch.commit();
    } catch (err) {
      console.error('Fejl ved sortering af hold:', err);
      setMessage({
        type: 'error',
        text: tx(lang, 'Kunne ikke gemme rækkefølgen.', 'Could not save order.'),
      });
      loadClubData();
    } finally {
      setIsReordering(false);
    }
  };

  // --- DEAKTIVERING, GENDANNELSE & PERMANENT SLETNING ---
  const handleRestoreItem = async (type: 'team' | 'user', id: string) => {
    const col = type === 'team' ? 'teams' : 'users';
    try {
      await updateDoc(doc(db, col, id), { isActive: true, updatedAt: serverTimestamp() });
      if (type === 'team') {
        setTeams((prev) => prev.map((t) => (t.id === id ? { ...t, isActive: true } : t)));
      } else {
        setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, isActive: true } : m)));
      }
      setMessage({
        type: 'success',
        text: tx(lang, 'Elementet blev gendannet.', 'Item was restored.'),
      });
    } catch (err) {
      console.error('Fejl ved gendannelse:', err);
      setMessage({
        type: 'error',
        text: tx(lang, 'Kunne ikke gendanne elementet.', 'Could not restore item.'),
      });
    }
  };

  const executeDeleteOrDeactivate = async () => {
    if (!deleteConfirm) return;
    const col = deleteConfirm.type === 'team' ? 'teams' : 'users';
    const isPermanent = deleteConfirm.mode === 'permanent';

    try {
      if (isPermanent) {
        await deleteDoc(doc(db, col, deleteConfirm.id));
        if (deleteConfirm.type === 'team') {
          setTeams((prev) => prev.filter((t) => t.id !== deleteConfirm.id));
          if (selectedTeamId === deleteConfirm.id) setSelectedTeamId(null);
        } else {
          setMembers((prev) => prev.filter((m) => m.id !== deleteConfirm.id));
          if (selectedProfileUserId === deleteConfirm.id) setSelectedProfileUserId(null);
        }
        setMessage({
          type: 'success',
          text: tx(
            lang,
            `"${deleteConfirm.name}" blev slettet permanent.`,
            `"${deleteConfirm.name}" was permanently deleted.`
          ),
        });
      } else {
        await updateDoc(doc(db, col, deleteConfirm.id), {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
        if (deleteConfirm.type === 'team') {
          setTeams((prev) =>
            prev.map((t) => (t.id === deleteConfirm.id ? { ...t, isActive: false } : t))
          );
        } else {
          setMembers((prev) =>
            prev.map((m) => (m.id === deleteConfirm.id ? { ...m, isActive: false } : m))
          );
        }
        setMessage({
          type: 'success',
          text: tx(
            lang,
            `"${deleteConfirm.name}" blev flyttet til inaktiv.`,
            `"${deleteConfirm.name}" was moved to inactive.`
          ),
        });
      }
    } catch (err) {
      console.error('Fejl ved sletning/deaktivering:', err);
      setMessage({
        type: 'error',
        text: isPermanent
          ? tx(lang, 'Kunne ikke slette elementet permanent.', 'Could not permanently delete item.')
          : tx(lang, 'Kunne ikke deaktivere elementet.', 'Could not deactivate item.'),
      });
    } finally {
      setDeleteConfirm(null);
    }
  };

  // --- BRUGERSTYRING ---
  const toggleNewUserTeam = (teamId: string) => {
    setNewUserTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handleStartEditUserTeams = (u: DTLUser) => {
    setEditingUserTeamsId(u.id);
    setEditUserTeamIds(getUserTeamIds(u));
  };

  const toggleEditUserTeam = (teamId: string) => {
    setEditUserTeamIds((prev) =>
      prev.includes(teamId) ? prev.filter((id) => id !== teamId) : [...prev, teamId]
    );
  };

  const handleSaveUserTeams = async (targetUser: DTLUser) => {
    if (isSavingUserTeams) return;
    setIsSavingUserTeams(true);
    setMessage(null);

    try {
      const validIds = teams.filter((t) => editUserTeamIds.includes(t.id)).map((t) => t.id);
      const teamNames = teams.filter((t) => validIds.includes(t.id)).map((t) => t.name);

      await updateDoc(doc(db, 'users', targetUser.id), {
        teamIds: validIds,
        teamNames,
        teamId: validIds[0] || '',
        teamName: teamNames[0] || '',
        updatedAt: serverTimestamp(),
      });

      setMembers((prev) =>
        prev.map((m) =>
          m.id === targetUser.id
            ? {
                ...m,
                teamIds: validIds,
                teamNames,
                teamId: validIds[0] || '',
                teamName: teamNames[0] || '',
              }
            : m
        )
      );
      setEditingUserTeamsId(null);
      setMessage({
        type: 'success',
        text: tx(
          lang,
          `Hold-tilknytning for "${targetUser.name}" blev opdateret.`,
          `Team assignment for "${targetUser.name}" was updated.`
        ),
      });
    } catch (err) {
      console.error('Fejl ved opdatering af brugerens hold:', err);
      setMessage({
        type: 'error',
        text: tx(lang, 'Kunne ikke gemme hold-tilknytningen.', 'Could not save team assignment.'),
      });
    } finally {
      setIsSavingUserTeams(false);
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetClubId || !newUserName.trim() || !newUserEmail.trim()) {
      setMessage({
        type: 'error',
        text: tx(lang, 'Navn og email er påkrævet.', 'Name and email are required.'),
      });
      return;
    }

    if (userAuthMode === 'manual' && !passwordCheck.isValid) {
      setMessage({
        type: 'error',
        text: tx(
          lang,
          `Adgangskoden skal være mindst ${PASSWORD_MIN_LENGTH} tegn og indeholde store bogstaver, små bogstaver og tal.`,
          `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include uppercase, lowercase, and numbers.`
        ),
      });
      return;
    }

    setIsSubmittingUser(true);
    setMessage(null);

    try {
      const cleanEmail = newUserEmail.trim().toLowerCase();
      let createdUid = '';
      let inviteSent = false;

      if (userAuthMode === 'invite') {
        const inviteResult = await inviteAuthUserAsAdmin(cleanEmail);
        createdUid = inviteResult.uid;
        inviteSent = inviteResult.inviteSent;
      } else {
        const manualResult = await createAuthUserAsAdmin(cleanEmail, newUserPassword.trim());
        createdUid = manualResult.uid;
      }

      const selectedTeams = teams.filter((t) => newUserTeamIds.includes(t.id));
      const selectedTeamIds = selectedTeams.map((t) => t.id);
      const selectedTeamNames = selectedTeams.map((t) => t.name);
      const clubName = club?.name || user.clubName || '';
      const subLevel = club?.subscriptionLevel || user.subscriptionLevel || 'Starter';

      const newMember: DTLUser = {
        id: createdUid,
        role: newUserRole,
        secondaryRoles: [],
        subscriptionLevel: subLevel,
        name: newUserName.trim(),
        email: cleanEmail,
        title: newUserTitle.trim(),
        phone: newUserPhone.trim(),
        clubId: targetClubId,
        clubName,
        teamIds: selectedTeamIds,
        teamNames: selectedTeamNames,
        teamId: selectedTeamIds[0] || '',
        teamName: selectedTeamNames[0] || '',
        isActive: true,
        isDTLStaff: false,
        isOwner: false,
      };

      await setDoc(doc(db, 'users', createdUid), {
        ...newMember,
        authUid: createdUid,
        fullName: newMember.name,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      setMembers((prev) => [newMember, ...prev]);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPhone('');
      setNewUserTitle('');
      setNewUserTeamIds([]);
      setNewUserPassword('');
      setShowUserPassword(false);
      setUserAuthMode('invite');
      setIsCreatePanelOpen(false);

      setMessage({
        type: 'success',
        text:
          userAuthMode === 'invite'
            ? inviteSent
              ? tx(
                  lang,
                  `"${newMember.name}" blev oprettet, og mail til valg af adgangskode er sendt til ${cleanEmail}.`,
                  `"${newMember.name}" was created, and a password setup email was sent to ${cleanEmail}.`
                )
              : tx(
                  lang,
                  `"${newMember.name}" blev oprettet (${cleanEmail}), men invitationsmailen kunne ikke sendes automatisk.`,
                  `"${newMember.name}" was created (${cleanEmail}), but the invite email could not be sent automatically.`
                )
            : tx(
                lang,
                `"${newMember.name}" blev oprettet med login (${cleanEmail}).`,
                `"${newMember.name}" was created with login (${cleanEmail}).`
              ),
      });
    } catch (err: any) {
      console.error('Fejl ved oprettelse af klub-bruger:', err);
      const errText =
        err?.code === 'auth/email-already-in-use'
          ? tx(
              lang,
              'Denne email findes allerede i Firebase Login. Brug en anden email.',
              'This email is already registered in Firebase Auth. Please use another email.'
            )
          : tx(lang, 'Kunne ikke oprette personen.', 'Could not create user.');
      setMessage({ type: 'error', text: errText });
    } finally {
      setIsSubmittingUser(false);
    }
  };

  const renderTeamSortHeader = (key: TeamSortKey, label: string) => {
    const isActive = teamSortKey === key;
    return (
      <button
        type="button"
        onClick={() => handleTeamSort(key)}
        className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors cursor-pointer ${
          isActive ? 'text-orange-600' : 'text-neutral-500 hover:text-neutral-900'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          teamSortDir === 'asc' ? (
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

  const renderUserSortHeader = (key: UserSortKey, label: string) => {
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

  if (isAuthLoading || isLoading) {
    return (
      <div className="h-full flex flex-col bg-[#F8FAFC] text-neutral-900 font-sans">
        <div className={GLOBAL_SPACING.page}>
          <div className="h-24 rounded-lg bg-white border border-neutral-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div
        className={`h-full flex items-center justify-center bg-[#F8FAFC] text-neutral-900 ${GLOBAL_SPACING.page}`}
      >
        <div
          className={`bg-white rounded-lg border border-neutral-200 shadow-sm max-w-md w-full text-center ${GLOBAL_SPACING.card}`}
        >
          <div className="w-10 h-10 bg-black text-orange-500 rounded-lg flex items-center justify-center mx-auto mb-3">
            <Lock className="w-4 h-4" />
          </div>
          <h1 className="text-sm font-black uppercase tracking-wider text-neutral-900">
            {tx(lang, 'Adgang Nægtet', 'Access Denied')}
          </h1>
          <p className="text-xs text-neutral-500 mt-1.5 mb-4">
            {tx(
              lang,
              'Denne side kræver rollen Klub-Admin eller Klubejer med en tilknyttet klub.',
              'This page requires the Club Admin or Club Owner role with an assigned club.'
            )}
          </p>
          <Link
            href={`/${lang}/dashboard`}
            className="bg-black hover:bg-neutral-900 text-white text-[10px] 2xl:text-xs font-black uppercase tracking-wider py-2 px-4 rounded-lg transition-colors inline-block w-full"
          >
            {tx(lang, 'Tilbage til kontrolpanel', 'Back to Dashboard')}
          </Link>
        </div>
      </div>
    );
  }

  const tabs: { id: ClubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] =
    [
      { id: 'teams', label: `${tx(lang, 'Hold', 'Teams')} (${teams.length})`, icon: Shield },
      {
        id: 'players',
        label: `${tx(lang, 'Spillere', 'Players')} (${playerMembers.length})`,
        icon: Users,
      },
      {
        id: 'staff',
        label: `${tx(lang, 'Trænere & Ledere', 'Coaches & Staff')} (${staffMembers.length})`,
        icon: UserCheck,
      },
    ];

  const activeFiltersCount = statusFilter !== 'all' ? 1 : 0;
  const isPlayersTab = activeTab === 'players';
  const isPeopleTab = activeTab === 'players' || activeTab === 'staff';
  const currentPeopleList = isPlayersTab ? filteredPlayers : filteredStaff;
  const currentRoleOptions = isPlayersTab ? playerRoleOptions : staffRoleOptions;

  const createBtnLabel =
    activeTab === 'teams'
      ? tx(lang, 'Nyt Hold', 'New Team')
      : activeTab === 'players'
      ? tx(lang, 'Ny Spiller', 'New Player')
      : tx(lang, 'Ny Træner / Leder', 'New Coach / Staff');

  const searchPlaceholder =
    activeTab === 'teams'
      ? tx(lang, 'Søg efter hold, årgang...', 'Search teams, age group...')
      : activeTab === 'players'
      ? tx(lang, 'Søg spiller, position, hold...', 'Search player, position, team...')
      : tx(lang, 'Søg træner, leder, hold...', 'Search coach, staff, team...');

  return (
    <div className="h-full flex flex-col bg-[#F8FAFC] text-neutral-900 relative font-sans">
      {/* --- STICKY TOOLBAR --- */}
      <StripeReturnBanner
  lang={lang === 'en' ? 'en' : 'da'}
  entityType="club"
  entityId={activeClubId}
  paymentStatus={club?.billing?.paymentStatus}
  hasStripeCustomer={Boolean(club?.billing?.stripeCustomerId)}
  canManageBilling={
    user.role === UserRole.ClubOwner || user.role === UserRole.ClubAdmin
  }
/>
      <div
        className={`sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-neutral-200 flex flex-col lg:flex-row items-stretch lg:items-center justify-between shrink-0 shadow-sm isolate overflow-visible transition-all duration-300 ${GLOBAL_SPACING.toolbar}`}
      >
        <div className="flex items-center w-full lg:w-auto overflow-x-auto no-scrollbar">
          <div className="flex bg-neutral-100 rounded-md 2xl:rounded-lg p-0.5 2xl:p-1 shrink-0 w-full lg:w-auto justify-between lg:justify-start gap-0.5 2xl:gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id && !activeProfileUser;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`
                    flex-1 lg:flex-none flex items-center justify-center gap-1.5 2xl:gap-2
                    px-2.5 py-1 2xl:px-3 2xl:py-1.5
                    rounded 2xl:rounded-md
                    text-[10px] 2xl:text-xs font-bold uppercase tracking-wider
                    transition-all whitespace-nowrap cursor-pointer
                    ${
                      isActive
                        ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                        : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/50'
                    }
                  `}
                >
                  <Icon className="w-3 h-3 2xl:w-3.5 2xl:h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 2xl:gap-2 w-full lg:w-auto relative z-20 justify-end">
          <div className="relative flex-1 lg:flex-none lg:w-52 xl:w-64 2xl:w-72 transition-all duration-300">
            <Search
              className={`absolute left-2.5 2xl:left-3 top-1/2 -translate-y-1/2 transition-colors w-3 h-3 2xl:w-3.5 2xl:h-3.5 ${
                searchQuery.length > 0 ? 'text-orange-500' : 'text-neutral-400'
              }`}
            />
            <input
              type="text"
              name="dtl-club-search"
              autoComplete="off"
              readOnly={!isSearchFocused}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setIsSearchFocused(false)}
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`
                w-full
                pl-7 pr-7 py-1 2xl:pl-9 2xl:pr-8 2xl:py-1.5
                bg-neutral-50 border rounded-md 2xl:rounded-lg
                text-[10px] 2xl:text-xs font-bold text-neutral-900
                focus:outline-none focus:ring-1 transition-all placeholder:text-neutral-400
                ${
                  searchQuery.length > 0
                    ? 'border-orange-500 ring-orange-500'
                    : 'border-neutral-200 focus:border-orange-500 focus:ring-orange-500'
                }
              `}
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                aria-label={tx(lang, 'Ryd søgning', 'Clear search')}
              >
                <X className="w-3 h-3 2xl:w-3.5 2xl:h-3.5" />
              </button>
            )}
          </div>

          <div className="relative" ref={filterRef}>
            <button
              type="button"
              onClick={() => setIsFilterOpen((prev) => !prev)}
              className={`
                flex items-center gap-1.5 2xl:gap-2
                px-2.5 py-1 2xl:px-3 2xl:py-1.5
                rounded-md 2xl:rounded-lg border transition-all
                text-[10px] 2xl:text-xs font-bold uppercase tracking-wide whitespace-nowrap cursor-pointer
                ${
                  isFilterOpen || activeFiltersCount > 0
                    ? 'bg-black border-black text-white'
                    : 'bg-white border-neutral-200 text-neutral-500 hover:border-orange-500 hover:text-orange-600'
                }
              `}
            >
              <SlidersHorizontal
                className="w-3 h-3 2xl:w-3.5 2xl:h-3.5"
                color={isFilterOpen || activeFiltersCount > 0 ? '#fa8f4d' : 'currentColor'}
              />
              <span className="hidden sm:inline">{tx(lang, 'Filter', 'Filter')}</span>
              {activeFiltersCount > 0 && (
                <span className="bg-orange-500 text-white text-[9px] w-3.5 h-3.5 2xl:w-4 2xl:h-4 flex items-center justify-center rounded-full ml-0.5">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            {isFilterOpen && (
              <div className="absolute top-full right-0 mt-2 w-[85vw] sm:w-64 bg-white border border-neutral-200 rounded-xl shadow-2xl z-30 overflow-hidden">
                <div className={`space-y-2.5 ${GLOBAL_SPACING.card}`}>
                  <span className={UI_CLASSES.label}>
                    {tx(lang, 'Status Filter', 'Status Filter')}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: tx(lang, 'Alle', 'All') },
                        { id: 'active', label: tx(lang, 'Aktive', 'Active') },
                        { id: 'inactive', label: tx(lang, 'Inaktive', 'Inactive') },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStatusFilter(opt.id)}
                        className={getFilterBtnStyle(statusFilter === opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="px-3 py-2 border-t border-neutral-100 flex items-center justify-between bg-white">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="text-[9px] text-neutral-400 hover:text-orange-500 font-bold uppercase tracking-wide flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    {tx(lang, 'Nulstil', 'Reset')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFilterOpen(false)}
                    className="bg-orange-500 hover:bg-orange-600 text-white px-3 py-1 rounded text-[9px] font-bold uppercase tracking-wide transition-colors cursor-pointer"
                  >
                    {tx(lang, 'Vis', 'Apply')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {!activeProfileUser && (
            <button
              type="button"
              onClick={() => setIsCreatePanelOpen((prev) => !prev)}
              className="bg-black hover:bg-neutral-900 text-white px-2.5 py-1 2xl:px-4 2xl:py-1.5 rounded-lg shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-1.5 2xl:gap-2 group whitespace-nowrap cursor-pointer"
            >
              {isCreatePanelOpen ? (
                <X className="w-3 h-3 2xl:w-4 2xl:h-4 text-orange-500" strokeWidth={3} />
              ) : (
                <Plus
                  className="w-3 h-3 2xl:w-4 2xl:h-4 text-orange-500 group-hover:scale-110 transition-transform"
                  strokeWidth={3}
                />
              )}
              <span className="hidden sm:inline text-[10px] 2xl:text-xs font-black uppercase tracking-wider">
                {isCreatePanelOpen ? tx(lang, 'Luk', 'Close') : createBtnLabel}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* --- HOVEDINDHOLD --- */}
      <div className={`flex-1 overflow-y-auto custom-scrollbar ${GLOBAL_SPACING.page}`}>
        <div className={GLOBAL_SPACING.stack}>
          {message && (
            <div
              className={`rounded-lg border flex items-center justify-between gap-3 ${GLOBAL_SPACING.card} ${
                message.type === 'success'
                  ? 'bg-white border-neutral-900 text-neutral-900'
                  : 'bg-orange-50 border-orange-500 text-neutral-900'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                    message.type === 'success'
                      ? 'bg-neutral-900 text-white'
                      : 'bg-orange-500 text-white'
                  }`}
                >
                  {message.type === 'success' ? (
                    <Check className="w-3 h-3" strokeWidth={3} />
                  ) : (
                    <AlertCircle className="w-3 h-3" strokeWidth={3} />
                  )}
                </div>
                <span className="text-xs font-bold">{message.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setMessage(null)}
                className="text-neutral-400 hover:text-neutral-900 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeProfileUser && !isPrivacyShieldActive ? (
            <UserProfileView
              targetUser={activeProfileUser}
              lang={lang}
              viewerMode="club_admin"
              backLabel={tx(
                lang,
                `Tilbage til ${club?.name || user.clubName || 'klubben'}`,
                `Back to ${club?.name || user.clubName || 'club'}`
              )}
              clubName={club?.name || user.clubName}
              availableTeams={teams}
              canEdit={hasAccess}
              canDeletePermanently={effectivePermissions.canDeleteDataPermanently}
              onBack={() => setSelectedProfileUserId(null)}
              onSaved={() => {
                loadClubData();
              }}
              onDeleteConfirm={setDeleteConfirm}
              onRestoreUser={(id) => handleRestoreItem('user', id)}
              onFeedback={setMessage}
            />
          ) : (
            <>
              {/* KLUB HEADER-KORT */}
              <div
                className={`bg-white rounded-lg border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${GLOBAL_SPACING.card}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-12 w-12 bg-white rounded-lg flex items-center justify-center overflow-hidden border border-neutral-200 p-1 shrink-0">
                    {club?.logoUrl ? (
                      <img
                        src={club.logoUrl}
                        alt={club.name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Building2 className="w-5 h-5 text-orange-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-sm 2xl:text-base font-black uppercase tracking-wider text-neutral-900 truncate">
                      {club?.name ||
                        user.clubName ||
                        tx(lang, 'Klubadministration', 'Club Administration')}
                    </h1>
                    <p className="text-[11px] text-neutral-500">
                      {tx(lang, 'Land', 'Country')}: {getCountryName(club?.country || 'DK', lang)} ·{' '}
                      {teams.length} {tx(lang, 'hold', 'teams')} · {playerMembers.length}{' '}
                      {tx(lang, 'spillere', 'players')} · {staffMembers.length}{' '}
                      {tx(lang, 'trænere/ledere', 'coaches/staff')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <span className="px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded bg-neutral-900 text-orange-500 border border-orange-500/30">
                    {club?.subscriptionLevel || user.subscriptionLevel}
                  </span>
                  <button
                    type="button"
                    onClick={loadClubData}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-700 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3 text-orange-500" />
                    {tx(lang, 'Opdater', 'Refresh')}
                  </button>
                </div>
              </div>

              {/* FANE 1: HOLD */}
              {activeTab === 'teams' && (
                <div className={GLOBAL_SPACING.stack}>
                  {isCreatePanelOpen && (
                    <form
                      onSubmit={handleCreateTeam}
                      className={`bg-white rounded-lg border border-neutral-200 space-y-3 ${GLOBAL_SPACING.card}`}
                    >
                      <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
                        <div>
                          <span className={UI_CLASSES.label}>
                            {tx(lang, 'Klubstruktur', 'Club Structure')}
                          </span>
                          <h2 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                            {tx(lang, 'Opret Nyt Hold', 'Create New Team')}
                          </h2>
                        </div>
                      </div>

                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 items-end ${GLOBAL_SPACING.grid}`}
                      >
                        <div>
                          <label className={UI_CLASSES.label}>
                            {tx(lang, 'Holdnavn *', 'Team Name *')}
                          </label>
                          <input
                            type="text"
                            required
                            className={UI_CLASSES.input}
                            placeholder={tx(lang, 'F.eks. U17 Elite', 'e.g. U17 Elite')}
                            value={teamName}
                            onChange={(e) => setTeamName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className={UI_CLASSES.label}>
                            {tx(lang, 'Årgang', 'Age Group')}
                          </label>
                          <select
                            className={UI_CLASSES.select}
                            value={teamAgeGroup}
                            onChange={(e) => setTeamAgeGroup(e.target.value)}
                          >
                            {ageGroupsList.map((a) => (
                              <option key={a} value={a}>
                                {a}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={UI_CLASSES.label}>{tx(lang, 'Køn', 'Gender')}</label>
                          <select
                            className={UI_CLASSES.select}
                            value={teamGender}
                            onChange={(e) =>
                              setTeamGender(e.target.value as 'Male' | 'Female' | 'Mixed')
                            }
                          >
                            <option value="Male">{tx(lang, 'Drenge/Herrer', 'Boys / Men')}</option>
                            <option value="Female">
                              {tx(lang, 'Piger/Kvinder', 'Girls / Women')}
                            </option>
                            <option value="Mixed">{tx(lang, 'Blandet', 'Mixed')}</option>
                          </select>
                        </div>
                        <div>
                          <label className={UI_CLASSES.label}>{tx(lang, 'Niveau', 'Level')}</label>
                          <select
                            className={UI_CLASSES.select}
                            value={teamLevel}
                            onChange={(e) => setTeamLevel(e.target.value)}
                          >
                            <option value="Elite">Elite</option>
                            <option value="Performance">Performance</option>
                            <option value="Bredde">{tx(lang, 'Bredde', 'Grassroots')}</option>
                          </select>
                        </div>
                        <button
                          type="submit"
                          disabled={isSubmittingTeam}
                          className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-2 px-3 rounded-md transition-colors w-full flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3 h-3 text-orange-500" strokeWidth={3} />
                          {isSubmittingTeam
                            ? tx(lang, 'Opretter...', 'Creating...')
                            : tx(lang, 'Opret Hold', 'Create Team')}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
                    <div
                      className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
                    >
                      <div>
                        <span className={UI_CLASSES.label}>
                          {tx(lang, 'Klubstruktur', 'Club Structure')}
                        </span>
                        <h2 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                          {tx(lang, 'Oprettede Hold', 'Club Teams')} ({filteredTeams.length})
                        </h2>
                      </div>
                      <span className="text-[10px] text-neutral-400 font-medium">
                        {tx(
                          lang,
                          'Klik på et hold for at se spillere og stab — klik på kolonne for at sortere',
                          'Click a team to view players and staff — click a column to sort'
                        )}
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-neutral-200">
                        <thead className="bg-neutral-50">
                          <tr>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold w-28`}>
                              {renderTeamSortHeader('order', tx(lang, 'Rækkefølge', 'Order'))}
                            </th>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderTeamSortHeader('name', tx(lang, 'Holdnavn', 'Team Name'))}
                            </th>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderTeamSortHeader(
                                'ageGroup',
                                tx(lang, 'Årgang & Køn', 'Age & Gender')
                              )}
                            </th>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderTeamSortHeader('level', tx(lang, 'Niveau', 'Level'))}
                            </th>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderTeamSortHeader('status', 'Status')}
                            </th>
                            <th
                              className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                            >
                              {tx(lang, 'Handling', 'Action')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 bg-white">
                          {filteredTeams.map((team, index) => {
                            const isEditing = editingTeamId === team.id;
                            const isSelected = selectedTeamId === team.id;

                            return (
                              <React.Fragment key={team.id}>
                                <tr
                                  onClick={() => {
                                    if (!isEditing) {
                                      setSelectedTeamId((prev) =>
                                        prev === team.id ? null : team.id
                                      );
                                    }
                                  }}
                                  className={`transition-colors group ${
                                    isEditing ? 'bg-neutral-50' : 'cursor-pointer hover:bg-neutral-50'
                                  } ${isSelected ? 'bg-neutral-50' : ''}`}
                                >
                                  <td
                                    className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="inline-flex items-center gap-1.5">
                                      <span className="text-[10px] font-mono font-bold text-neutral-400 w-4">
                                        {index + 1}
                                      </span>
                                      <div className="inline-flex items-center gap-0.5">
                                        <button
                                          type="button"
                                          onClick={() => handleMoveTeam(index, 'up')}
                                          disabled={
                                            index === 0 ||
                                            isReordering ||
                                            isEditing ||
                                            !canManualReorder
                                          }
                                          aria-label={tx(lang, 'Flyt op', 'Move up')}
                                          className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:border-orange-500 hover:text-orange-600 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                        >
                                          <ChevronUp className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleMoveTeam(index, 'down')}
                                          disabled={
                                            index === filteredTeams.length - 1 ||
                                            isReordering ||
                                            isEditing ||
                                            !canManualReorder
                                          }
                                          aria-label={tx(lang, 'Flyt ned', 'Move down')}
                                          className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:border-orange-500 hover:text-orange-600 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                        >
                                          <ChevronDown className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  </td>

                                  <td
                                    className={`${GLOBAL_SPACING.cell} text-xs font-bold text-neutral-900`}
                                    onClick={(e) => {
                                      if (isEditing) e.stopPropagation();
                                    }}
                                  >
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        value={editTeamForm.name}
                                        onChange={(e) =>
                                          setEditTeamForm({ ...editTeamForm, name: e.target.value })
                                        }
                                        className={`${UI_CLASSES.input} min-w-[140px]`}
                                        autoFocus
                                      />
                                    ) : (
                                      <div className="inline-flex items-center gap-1.5">
                                        <ChevronRight
                                          className={`w-3.5 h-3.5 text-neutral-400 transition-transform shrink-0 ${
                                            isSelected
                                              ? 'rotate-90 text-orange-500'
                                              : 'group-hover:text-orange-500'
                                          }`}
                                        />
                                        <span
                                          className={`transition-colors ${
                                            isSelected
                                              ? 'text-orange-600'
                                              : 'group-hover:text-orange-600'
                                          }`}
                                        >
                                          {team.name}
                                        </span>
                                      </div>
                                    )}
                                  </td>

                                  <td
                                    className={`${GLOBAL_SPACING.cell} text-xs text-neutral-500`}
                                    onClick={(e) => {
                                      if (isEditing) e.stopPropagation();
                                    }}
                                  >
                                    {isEditing ? (
                                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                                        <select
                                          value={editTeamForm.ageGroup}
                                          onChange={(e) =>
                                            setEditTeamForm({
                                              ...editTeamForm,
                                              ageGroup: e.target.value,
                                            })
                                          }
                                          className={`${UI_CLASSES.select} min-w-[85px]`}
                                        >
                                          <option value="">-</option>
                                          {ageGroupsList.map((a) => (
                                            <option key={a} value={a}>
                                              {a}
                                            </option>
                                          ))}
                                        </select>
                                        <select
                                          value={editTeamForm.gender}
                                          onChange={(e) =>
                                            setEditTeamForm({
                                              ...editTeamForm,
                                              gender: e.target.value as 'Male' | 'Female' | 'Mixed',
                                            })
                                          }
                                          className={`${UI_CLASSES.select} min-w-[100px]`}
                                        >
                                          <option value="Male">{tx(lang, 'Drenge', 'Male')}</option>
                                          <option value="Female">
                                            {tx(lang, 'Piger', 'Female')}
                                          </option>
                                          <option value="Mixed">
                                            {tx(lang, 'Blandet', 'Mixed')}
                                          </option>
                                        </select>
                                      </div>
                                    ) : (
                                      <>
                                        {team.ageGroup || '-'} ·{' '}
                                        {team.gender === 'Male'
                                          ? tx(lang, 'Drenge', 'Male')
                                          : team.gender === 'Female'
                                          ? tx(lang, 'Piger', 'Female')
                                          : tx(lang, 'Blandet', 'Mixed')}
                                      </>
                                    )}
                                  </td>

                                  <td
                                    className={`${GLOBAL_SPACING.cell} text-xs text-neutral-600`}
                                    onClick={(e) => {
                                      if (isEditing) e.stopPropagation();
                                    }}
                                  >
                                    {isEditing ? (
                                      <select
                                        value={editTeamForm.level}
                                        onChange={(e) =>
                                          setEditTeamForm({ ...editTeamForm, level: e.target.value })
                                        }
                                        className={`${UI_CLASSES.select} min-w-[105px]`}
                                      >
                                        <option value="Elite">Elite</option>
                                        <option value="Performance">Performance</option>
                                        <option value="Bredde">
                                          {tx(lang, 'Bredde', 'Grassroots')}
                                        </option>
                                      </select>
                                    ) : (
                                      team.level
                                    )}
                                  </td>

                                  <td className={GLOBAL_SPACING.cell}>
                                    <span
                                      className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                                        team.isActive
                                      )}`}
                                    >
                                      {team.isActive !== false
                                        ? tx(lang, 'Aktiv', 'Active')
                                        : tx(lang, 'Inaktiv', 'Inactive')}
                                    </span>
                                  </td>

                                  <td
                                    className={`${GLOBAL_SPACING.cell} text-right whitespace-nowrap`}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {isEditing ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => handleSaveTeamEdit(team.id)}
                                          disabled={isSavingTeamEdit}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-black text-white text-[9px] font-black uppercase tracking-wider hover:bg-orange-500 disabled:opacity-50 transition-colors cursor-pointer"
                                        >
                                          <Check className="w-3 h-3 text-orange-400" strokeWidth={3} />
                                          {isSavingTeamEdit
                                            ? tx(lang, 'Gemmer...', 'Saving...')
                                            : tx(lang, 'Gem', 'Save')}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingTeamId(null)}
                                          disabled={isSavingTeamEdit}
                                          className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-600 hover:border-neutral-900 hover:text-neutral-900 transition-colors cursor-pointer"
                                        >
                                          {tx(lang, 'Annuller', 'Cancel')}
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => handleStartEditTeam(team)}
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                                        >
                                          <Pencil className="w-3 h-3 text-orange-500" />
                                          {tx(lang, 'Rediger', 'Edit')}
                                        </button>
                                        {team.isActive !== false ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setDeleteConfirm({
                                                type: 'team',
                                                id: team.id,
                                                name: team.name,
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
                                            onClick={() => handleRestoreItem('team', team.id)}
                                            className="px-2 py-1 rounded-md bg-neutral-900 text-white text-[9px] font-bold uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                                          >
                                            {tx(lang, 'Gendan', 'Restore')}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteConfirm({
                                              type: 'team',
                                              id: team.id,
                                              name: team.name,
                                              mode: 'permanent',
                                            })
                                          }
                                          title={tx(lang, 'Slet hold permanent', 'Delete team permanently')}
                                          className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>

                                {isSelected && (
                                  <tr className="bg-neutral-50">
                                    <td colSpan={6} className={GLOBAL_SPACING.card}>
                                      <TeamRosterPanel
                                        team={team}
                                        allTeams={teams}
                                        clubUsers={rosterMembers}
                                        lang={lang}
                                        canManageUsers={hasAccess}
                                        onClose={() => setSelectedTeamId(null)}
                                        onSelectProfileUser={handleOpenProfileUser}
                                        onFeedback={setMessage}
                                        onRefreshData={loadClubData}
                                      />
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                          {filteredTeams.length === 0 && (
                            <tr>
                              <td
                                colSpan={6}
                                className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                              >
                                {tx(
                                  lang,
                                  'Ingen hold fundet. Klik på "+ NYT HOLD" øverst til højre for at oprette.',
                                  'No teams found. Click "+ NEW TEAM" in the top right to create one.'
                                )}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* FANE 2 (SPILLERE) & FANE 3 (TRÆNERE & LEDERE) */}
              {isPeopleTab && (
                <div className={GLOBAL_SPACING.stack}>
                  {isCreatePanelOpen && (
                    <form
                      onSubmit={handleCreateMember}
                      className={`bg-white rounded-lg border border-neutral-200 space-y-3 ${GLOBAL_SPACING.card}`}
                    >
                      <div className="border-b border-neutral-100 pb-2">
                        <span className={UI_CLASSES.label}>
                          {isPlayersTab
                            ? tx(lang, 'Spillertrup', 'Player Roster')
                            : tx(lang, 'Trænerstab & Ledelse', 'Coaching & Management')}
                        </span>
                        <h2 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                          {isPlayersTab
                            ? tx(lang, 'Opret Ny Spiller', 'Create New Player')
                            : tx(lang, 'Opret Ny Træner / Leder', 'Create New Coach / Staff')}
                        </h2>
                      </div>

                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${GLOBAL_SPACING.grid}`}
                      >
                        <div>
                          <label className={UI_CLASSES.label}>{tx(lang, 'Navn *', 'Name *')}</label>
                          <input
                            type="text"
                            required
                            autoComplete="off"
                            className={UI_CLASSES.input}
                            placeholder={tx(lang, 'Fulde navn', 'Full name')}
                            value={newUserName}
                            onChange={(e) => setNewUserName(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className={UI_CLASSES.label}>
                            {tx(lang, 'Email *', 'Email *')}
                          </label>
                          <input
                            type="email"
                            required
                            autoComplete="off"
                            className={UI_CLASSES.input}
                            placeholder="email@club.dk"
                            value={newUserEmail}
                            onChange={(e) => setNewUserEmail(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className={UI_CLASSES.label}>
                            {tx(lang, 'Primær Rolle', 'Primary Role')}
                          </label>
                          <select
                            className={UI_CLASSES.select}
                            value={newUserRole}
                            onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                          >
                            {currentRoleOptions.map((role) => (
                              <option key={role} value={role}>
                                {getRoleLabel(role, lang)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={UI_CLASSES.label}>
                            {tx(lang, 'Telefon', 'Phone')}
                          </label>
                          <input
                            type="tel"
                            className={UI_CLASSES.input}
                            placeholder="+45 12 34 56 78"
                            value={newUserPhone}
                            onChange={(e) => setNewUserPhone(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={UI_CLASSES.label}>{tx(lang, 'Titel', 'Title')}</label>
                          <input
                            type="text"
                            className={UI_CLASSES.input}
                            placeholder={
                              isPlayersTab
                                ? tx(lang, 'F.eks. Anfører (valgfrit)', 'e.g. Captain (optional)')
                                : tx(lang, 'F.eks. Cheftræner', 'e.g. Head Coach')
                            }
                            value={newUserTitle}
                            onChange={(e) => setNewUserTitle(e.target.value)}
                          />
                        </div>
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
                            <span>
                              {tx(lang, 'Sæt kode manuelt (Test)', 'Manual password (Test)')}
                            </span>
                          </button>
                        </div>

                        {userAuthMode === 'manual' && (
                          <div className="space-y-2 max-w-md">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-[9px] font-bold uppercase tracking-tight text-neutral-500">
                                {tx(lang, 'Stærk Adgangskode *', 'Strong Password *')}
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setNewUserPassword(generateStrongPassword(16));
                                  setShowUserPassword(true);
                                }}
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
                                autoComplete="new-password"
                                className={`${UI_CLASSES.input} pl-8 pr-8 font-mono`}
                                placeholder={tx(
                                  lang,
                                  'Min. 12 tegn (A-z + 0-9)',
                                  'Min. 12 chars (A-z + 0-9)'
                                )}
                                value={newUserPassword}
                                onChange={(e) => setNewUserPassword(e.target.value)}
                              />
                              <button
                                type="button"
                                onClick={() => setShowUserPassword((prev) => !prev)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                              >
                                {showUserPassword ? (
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
                                  label: tx(
                                    lang,
                                    `${PASSWORD_MIN_LENGTH}+ tegn`,
                                    `${PASSWORD_MIN_LENGTH}+ chars`
                                  ),
                                },
                                {
                                  ok: passwordCheck.hasUppercase,
                                  label: tx(lang, 'Stort bogstav', 'Uppercase'),
                                },
                                {
                                  ok: passwordCheck.hasLowercase,
                                  label: tx(lang, 'Lille bogstav', 'Lowercase'),
                                },
                                { ok: passwordCheck.hasNumber, label: tx(lang, 'Tal', 'Number') },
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

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsCreatePanelOpen(false)}
                          className="px-3 py-1.5 rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase tracking-wider text-neutral-600 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          {tx(lang, 'Annuller', 'Cancel')}
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingUser}
                          className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-1.5 px-4 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-3 h-3 text-orange-500" strokeWidth={3} />
                          {isSubmittingUser
                            ? tx(lang, 'Opretter...', 'Creating...')
                            : userAuthMode === 'invite'
                            ? tx(lang, 'Opret & Send Invitation', 'Create & Send Invite')
                            : isPlayersTab
                            ? tx(lang, 'Opret Spiller', 'Create Player')
                            : tx(lang, 'Opret Træner / Leder', 'Create Coach / Staff')}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
                    <div
                      className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
                    >
                      <div>
                        <span className={UI_CLASSES.label}>
                          {isPlayersTab
                            ? tx(lang, 'Spillertrup', 'Player Roster')
                            : tx(lang, 'Trænerstab & Ledelse', 'Coaching & Management')}
                        </span>
                        <h2 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                          {isPlayersTab
                            ? tx(lang, 'Spillere i klubben', 'Club Players')
                            : tx(lang, 'Trænere & Ledere', 'Coaches & Staff')}{' '}
                          ({currentPeopleList.length})
                        </h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isPrivacyShieldActive && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-900 text-orange-400 text-[9px] font-black uppercase tracking-wider">
                            <EyeOff className="w-3 h-3" />
                            {tx(lang, 'Kontaktdata sløret', 'Contact data masked')}
                          </span>
                        )}
                        <span className="text-[10px] text-neutral-400 font-medium">
                          {tx(
                            lang,
                            'Klik på en person for at åbne profilsiden — klik på kolonne for at sortere',
                            'Click a person to open profile page — click a column to sort'
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-neutral-200">
                        <thead className="bg-neutral-50">
                          <tr>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderUserSortHeader(
                                'name',
                                tx(lang, 'Navn & Kontakt', 'Name & Contact')
                              )}
                            </th>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderUserSortHeader('role', tx(lang, 'Rolle', 'Role'))}
                            </th>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderUserSortHeader(
                                'teams',
                                tx(lang, 'Hold / Grupper', 'Teams / Groups')
                              )}
                            </th>
                            <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                              {renderUserSortHeader('status', 'Status')}
                            </th>
                            <th
                              className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                            >
                              {tx(lang, 'Handling', 'Action')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 bg-white">
                          {currentPeopleList.map((m) => {
                            const isEditingTeams = editingUserTeamsId === m.id;
                            const assignedNames = getUserTeamIds(m)
                              .map((id) => teamNameById.get(id))
                              .filter((name): name is string => Boolean(name));

                            const displayEmail = m.email
                              ? isPrivacyShieldActive
                                ? maskEmail(m.email)
                                : m.email
                              : '';
                            const displayPhone = m.phone
                              ? isPrivacyShieldActive
                                ? maskPhone(m.phone)
                                : m.phone
                              : '';

                            return (
                              <tr
                                key={m.id}
                                onClick={() => {
                                  if (!isEditingTeams) handleOpenProfileUser(m);
                                }}
                                className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                              >
                                <td className={GLOBAL_SPACING.cell}>
                                  <div className="flex items-center gap-2.5">
                                    {m.photoUrl && (
                                      <div className="w-8 h-8 rounded-md shrink-0 overflow-hidden bg-neutral-100 border border-neutral-200">
                                        <img
                                          src={m.photoUrl}
                                          alt={m.name}
                                          className="w-full h-full object-cover"
                                        />
                                      </div>
                                    )}
                                    <div>
                                      <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors">
                                        {m.name}
                                      </div>
                                      <div
                                        className={`text-[11px] text-neutral-500 ${
                                          isPrivacyShieldActive ? 'font-mono tracking-tight' : ''
                                        }`}
                                      >
                                        {[displayEmail, displayPhone].filter(Boolean).join(' · ') ||
                                          '—'}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-600`}>
                                  {getRoleLabel(m.role, lang)}
                                </td>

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
                                                {isSelected && (
                                                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                                                )}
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
                                          onClick={() => handleSaveUserTeams(m)}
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

                                <td className={GLOBAL_SPACING.cell}>
                                  <span
                                    className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                                      m.isActive
                                    )}`}
                                  >
                                    {m.isActive !== false
                                      ? tx(lang, 'Aktiv', 'Active')
                                      : tx(lang, 'Inaktiv', 'Inactive')}
                                  </span>
                                </td>

                                <td
                                  className={`${GLOBAL_SPACING.cell} text-right whitespace-nowrap`}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-2">
                                    {!isEditingTeams && (
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditUserTeams(m)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                                      >
                                        <Users className="w-3 h-3 text-orange-500" />
                                        {tx(lang, 'Hold', 'Teams')}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenProfileUser(m)}
                                      title={
                                        isPrivacyShieldActive
                                          ? tx(
                                              lang,
                                              'Låst af Privacy Shield',
                                              'Locked by Privacy Shield'
                                            )
                                          : tx(lang, 'Åbn profil', 'Open profile')
                                      }
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                                        isPrivacyShieldActive
                                          ? 'border-neutral-200 bg-neutral-100 text-neutral-400'
                                          : 'border-neutral-200 bg-white text-neutral-900 hover:border-orange-500 hover:text-orange-600'
                                      }`}
                                    >
                                      {isPrivacyShieldActive && <Lock className="w-2.5 h-2.5" />}
                                      {tx(lang, 'Profil', 'Profile')}
                                    </button>
                                    {!m.isOwner && !m.isDTLStaff && (
                                      <>
                                        {m.isActive !== false ? (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setDeleteConfirm({
                                                type: 'user',
                                                id: m.id,
                                                name: m.name || m.email || m.id,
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
                                            onClick={() => handleRestoreItem('user', m.id)}
                                            className="px-2 py-1 rounded-md bg-neutral-900 text-white text-[9px] font-bold uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                                          >
                                            {tx(lang, 'Gendan', 'Restore')}
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteConfirm({
                                              type: 'user',
                                              id: m.id,
                                              name: m.name || m.email || m.id,
                                              mode: 'permanent',
                                            })
                                          }
                                          title={tx(
                                            lang,
                                            'Slet permanent',
                                            'Delete permanently'
                                          )}
                                          className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {currentPeopleList.length === 0 && (
                            <tr>
                              <td
                                colSpan={5}
                                className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                              >
                                {isPlayersTab
                                  ? tx(
                                      lang,
                                      'Ingen spillere fundet. Klik på "+ NY SPILLER" øverst til højre for at oprette.',
                                      'No players found. Click "+ NEW PLAYER" in the top right to create one.'
                                    )
                                  : tx(
                                      lang,
                                      'Ingen trænere eller ledere fundet. Klik på "+ NY TRÆNER / LEDER" øverst til højre for at oprette.',
                                      'No coaches or staff found. Click "+ NEW COACH / STAFF" in the top right to create one.'
                                    )}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          <DeleteConfirmModal
            deleteConfirm={deleteConfirm}
            lang={lang}
            onCancel={() => setDeleteConfirm(null)}
            onConfirm={executeDeleteOrDeactivate}
          />
        </div>
      </div>
    </div>
  );
}