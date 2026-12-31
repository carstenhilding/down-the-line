// app/[lang]/(secure)/super-admin/SuperAdminClient.tsx
'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  Shield,
  Building2,
  Users,
  CreditCard,
  Cpu,
  Plug,
  Search,
  SlidersHorizontal,
  Plus,
  X,
  Lock,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  UserRole,
  DTLClub,
  DTLTeam,
  DTLUser,
  FULL_OWNER_PERMISSIONS,
} from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import UserProfileModal from '@/components/UserProfileModal';
import UserProfileView, { ProfileSubTab } from '@/components/profile/UserProfileView';
import { db } from '@/firebase/config';
import { getAuth } from 'firebase/auth';
import {
  collection,
  getDocs,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';

import {
  GLOBAL_SPACING,
  UI_CLASSES,
  ActiveTab,
  StatusFilter,
  DeleteConfirmState,
  GlobalSearchResult,
  FeedbackMessage,
  dtlStaffRoles,
  tx,
  getRoleLabel,
  getCountryName,
  getFilterBtnStyle,
  getEffectiveDtlPermissions,
  canAccessSuperAdminTab,
} from '@/components/super-admin/superAdminConfig';
import DeleteConfirmModal from '@/components/super-admin/DeleteConfirmModal';
import EditStaffPermissionsModal from '@/components/super-admin/EditStaffPermissionsModal';
import GlobalSearchView from '@/components/super-admin/GlobalSearchView';
import StaffTab from '@/components/super-admin/StaffTab';
import ClubsTab from '@/components/super-admin/ClubsTab';
import ClubDetailView, { ClubSubTab } from '@/components/super-admin/ClubDetailView';
import IndividualsTab from '@/components/super-admin/IndividualsTab';
import FinanceTab from '@/components/super-admin/FinanceTab';

export default function SuperAdminClient({ lang }: { lang: string }) {
  const { user, setUser } = useUser();

  // Navigation & Toolbar
  const [activeTab, setActiveTab] = useState<ActiveTab>('dtl_staff');
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);
  const [clubInitialSubTab, setClubInitialSubTab] = useState<ClubSubTab>('overview');
  const [selectedProfilePageUserId, setSelectedProfilePageUserId] = useState<string | null>(null);
  const [profileInitialSubTab, setProfileInitialSubTab] = useState<ProfileSubTab>('account');
  const [openedFromFinance, setOpenedFromFinance] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isCreatePanelOpen, setIsCreatePanelOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  // Firestore Data
  const [clubs, setClubs] = useState<DTLClub[]>([]);
  const [teams, setTeams] = useState<DTLTeam[]>([]);
  const [systemUsers, setSystemUsers] = useState<DTLUser[]>([]);

  // Modaler (kun til DTL-ansatte) & Status
  const [editingStaff, setEditingStaff] = useState<any | null>(null);
  const [selectedStaffModalUser, setSelectedStaffModalUser] = useState<DTLUser | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState>(null);
  const [isSavingPermissions, setIsSavingPermissions] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [message, setMessage] = useState<FeedbackMessage | null>(null);

  const fetchAllData = useCallback(async () => {
    try {
      const [clubsSnap, teamsSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'clubs')),
        getDocs(collection(db, 'teams')),
        getDocs(collection(db, 'users')),
      ]);

      const clubList: DTLClub[] = [];
      clubsSnap.forEach((d) => clubList.push({ id: d.id, ...d.data() } as DTLClub));
      clubList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setClubs(clubList);

      const teamList: DTLTeam[] = [];
      teamsSnap.forEach((d) => teamList.push({ id: d.id, ...d.data() } as DTLTeam));
      setTeams(teamList);

      const userList: DTLUser[] = [];
      usersSnap.forEach((d) => {
        const data = d.data();
        userList.push({
          id: d.id,
          ...data,
          name: data.fullName || data.name || '',
        } as DTLUser);
      });
      setSystemUsers(userList);
    } catch (error) {
      console.error('Error fetching Super Admin data:', error);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // --- AKTIVE DTL-RETTIGHEDER & SYNLIGE FANER ---
  const effectivePermissions = useMemo(
    () => getEffectiveDtlPermissions(user),
    [user]
  );

  const allTabs = useMemo<
    {
      id: ActiveTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }[]
  >(
    () => [
      { id: 'dtl_staff', label: tx(lang, 'DTL Stab', 'DTL Staff'), icon: Shield },
      { id: 'clubs', label: tx(lang, 'Klubber', 'Clubs'), icon: Building2 },
      { id: 'users', label: tx(lang, 'Individuelle', 'Individuals'), icon: Users },
      { id: 'finance', label: tx(lang, 'Økonomi', 'Finance'), icon: CreditCard },
      { id: 'ai', label: tx(lang, 'AI Center', 'AI Center'), icon: Cpu },
      { id: 'api', label: tx(lang, 'API Gateway', 'API Gateway'), icon: Plug },
    ],
    [lang]
  );

  const visibleTabs = useMemo(
    () => allTabs.filter((tab) => canAccessSuperAdminTab(tab.id, effectivePermissions)),
    [allTabs, effectivePermissions]
  );

  const canAccessClubsTab = canAccessSuperAdminTab('clubs', effectivePermissions);
  const canAccessUsersTab = canAccessSuperAdminTab('users', effectivePermissions);

  const q = searchQuery.trim().toLowerCase();
  const isGlobalSearchActive = q.length > 0;

  const canCreateOnTab =
    !selectedClubId &&
    !selectedProfilePageUserId &&
    !isGlobalSearchActive &&
    ((activeTab === 'dtl_staff' && effectivePermissions.canManageDTLStaff) ||
      (activeTab === 'clubs' && effectivePermissions.canManageClubs) ||
      (activeTab === 'users' && effectivePermissions.canManageUsers));

  // Skift automatisk til første tilladte fane, hvis aktiv fane ikke er tilladt
  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
      setSelectedClubId(null);
      setClubInitialSubTab('overview');
      setSelectedProfilePageUserId(null);
      setProfileInitialSubTab('account');
      setOpenedFromFinance(false);
      setIsCreatePanelOpen(false);
    }
  }, [visibleTabs, activeTab]);

  useEffect(() => {
    if (selectedClubId && !canAccessClubsTab) {
      setSelectedClubId(null);
      setClubInitialSubTab('overview');
      setOpenedFromFinance(false);
    }
  }, [selectedClubId, canAccessClubsTab]);

  useEffect(() => {
    if (isCreatePanelOpen && !canCreateOnTab) {
      setIsCreatePanelOpen(false);
    }
  }, [isCreatePanelOpen, canCreateOnTab]);

  // --- HANDLERS ---
  const handleTabChange = (tab: ActiveTab) => {
    if (!canAccessSuperAdminTab(tab, effectivePermissions)) return;
    setActiveTab(tab);
    setSelectedClubId(null);
    setClubInitialSubTab('overview');
    setSelectedProfilePageUserId(null);
    setProfileInitialSubTab('account');
    setOpenedFromFinance(false);
    setIsCreatePanelOpen(false);
    setSearchQuery('');
  };

  // DTL-ansatte åbner popup; klubbrugere & individuelle brugere åbner fuld brugerside
  const handleOpenUserProfile = (target: DTLUser) => {
    const isDtlStaff =
      target.isDTLStaff === true ||
      target.isOwner === true ||
      dtlStaffRoles.includes(target.role);

    if (isDtlStaff) {
      setSelectedStaffModalUser(target);
      return;
    }

    setProfileInitialSubTab('account');
    if (!selectedClubId) {
      setOpenedFromFinance(false);
    }
    setSelectedProfilePageUserId(target.id);
  };

  const handleOpenClubFromFinance = (clubId: string) => {
    if (!canAccessClubsTab) return;
    setSelectedProfilePageUserId(null);
    setProfileInitialSubTab('account');
    setSelectedClubId(clubId);
    setClubInitialSubTab('billing');
    setOpenedFromFinance(true);
  };

  const handleOpenUserFromFinance = (target: DTLUser) => {
    setSelectedClubId(null);
    setClubInitialSubTab('overview');
    setSelectedProfilePageUserId(target.id);
    setProfileInitialSubTab('billing');
    setOpenedFromFinance(true);
  };

  const handleSaveStaffEdit = async () => {
    if (!editingStaff || !effectivePermissions.canManageDTLStaff) return;
    setIsSavingPermissions(true);
    setMessage(null);

    try {
      const staffRef = doc(db, 'users', editingStaff.id);
      await updateDoc(staffRef, {
        role: editingStaff.role,
        isOwner: editingStaff.role === UserRole.DTLOwner,
        title: editingStaff.title || '',
        customPermissions:
          editingStaff.role === UserRole.DTLOwner
            ? FULL_OWNER_PERMISSIONS
            : editingStaff.customPermissions,
      });
      setMessage({
        type: 'success',
        text: tx(
          lang,
          `Rettigheder for "${editingStaff.name}" er opdateret.`,
          `Permissions for "${editingStaff.name}" have been updated.`
        ),
      });
      setEditingStaff(null);
      await fetchAllData();
    } catch (error) {
      console.error('Error updating permissions:', error);
      setMessage({
        type: 'error',
        text: tx(lang, 'Kunne ikke gemme ændringerne.', 'Could not save changes.'),
      });
    } finally {
      setIsSavingPermissions(false);
    }
  };

  const isProtectedClubUser = (u: DTLUser) =>
    u.id === 'owner-carsten-hilding' ||
    u.role === UserRole.DTLOwner ||
    !!u.isOwner ||
    !!u.isDTLStaff ||
    dtlStaffRoles.includes(u.role);

  const handleOpenDeleteConfirm = (target: NonNullable<DeleteConfirmState>) => {
    if (target.mode === 'permanent' && target.type === 'club') {
      const clubTeamsCount = teams.filter((t) => t.clubId === target.id).length;
      const clubUsersCount = systemUsers.filter(
        (u) => u.clubId === target.id && !isProtectedClubUser(u)
      ).length;
      setDeleteConfirm({
        ...target,
        clubTeamsCount,
        clubUsersCount,
      });
      return;
    }
    setDeleteConfirm(target);
  };

  const canMutateTarget = (
    type: 'club' | 'team' | 'user',
    id: string,
    mode: 'soft' | 'permanent' = 'soft'
  ) => {
    if (mode === 'permanent' && !effectivePermissions.canDeleteDataPermanently) {
      return false;
    }
    if (type === 'club') return effectivePermissions.canManageClubs;
    if (type === 'team') return effectivePermissions.canManageUsers;
    const target = systemUsers.find((u) => u.id === id);
    const isTargetStaff =
      !!target && (target.isDTLStaff || dtlStaffRoles.includes(target.role));
    return isTargetStaff
      ? effectivePermissions.canManageDTLStaff
      : effectivePermissions.canManageUsers;
  };

  const executeSoftDelete = async () => {
    if (!deleteConfirm || isDeleting) return;
    const mode = deleteConfirm.mode || 'soft';
    const isPermanent = mode === 'permanent';

    if (!canMutateTarget(deleteConfirm.type, deleteConfirm.id, mode)) {
      setMessage({
        type: 'error',
        text: isPermanent
          ? tx(
              lang,
              'Du har ikke rettighed til at slette data permanent.',
              'You do not have permission to permanently delete data.'
            )
          : tx(
              lang,
              'Du har ikke rettighed til at udføre denne handling.',
              'You do not have permission to perform this action.'
            ),
      });
      setDeleteConfirm(null);
      return;
    }

    const collectionMap = { club: 'clubs', team: 'teams', user: 'users' } as const;

    if (isPermanent && deleteConfirm.type === 'user') {
      const targetUser = systemUsers.find((u) => u.id === deleteConfirm.id);
      const isProtectedOwner =
        deleteConfirm.id === 'owner-carsten-hilding' ||
        targetUser?.role === UserRole.DTLOwner ||
        targetUser?.isOwner;

      if (isProtectedOwner) {
        setMessage({
          type: 'error',
          text: tx(
            lang,
            'Ejer-kontoen kan aldrig slettes.',
            'The Owner account can never be deleted.'
          ),
        });
        setDeleteConfirm(null);
        return;
      }
    }

    // Hjælper der sletter brugerens login-konto (Firebase Auth) + Firestore-dokument på serveren
    const deleteUsersOnServer = async (
      userIds: string[],
      options: {
        clubId?: string;
        deleteFirestoreDocs?: boolean;
        logIndividualDeletions?: boolean;
      } = {}
    ) => {
      const currentUser = getAuth().currentUser;
      const idToken = currentUser ? await currentUser.getIdToken() : null;
      if (!idToken) {
        throw new Error(
          tx(
            lang,
            'Kunne ikke verificere dit login. Prøv at logge ind igen.',
            'Could not verify your login. Please sign in again.'
          )
        );
      }

      const res = await fetch('/api/admin/delete-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-firebase-token': idToken,
        },
        body: JSON.stringify({
          userIds,
          lang,
          clubId: options.clubId,
          deleteFirestoreDocs: options.deleteFirestoreDocs ?? true,
          logIndividualDeletions: options.logIndividualDeletions ?? true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error ||
            tx(
              lang,
              'Kunne ikke slette brugerkontoen på serveren.',
              'Could not delete the user account on the server.'
            )
        );
      }

      return data as {
        ok: boolean;
        firestoreDeletedCount?: number;
        authDeletedCount?: number;
        authNotFoundCount?: number;
      };
    };

    setIsDeleting(true);
    try {
      if (isPermanent && deleteConfirm.type === 'club') {
        const targetClub = clubs.find((c) => c.id === deleteConfirm.id);
        if (targetClub && targetClub.isActive !== false) {
          setMessage({
            type: 'error',
            text: tx(
              lang,
              'Klubben skal deaktiveres først, før den kan slettes permanent.',
              'The club must be deactivated first before it can be permanently deleted.'
            ),
          });
          setDeleteConfirm(null);
          return;
        }

        const clubTeamsToDelete = teams.filter((t) => t.clubId === deleteConfirm.id);
        const clubUsersToDelete = systemUsers.filter(
          (u) => u.clubId === deleteConfirm.id && !isProtectedClubUser(u)
        );

        // 1. Slet først klubbens brugere (både Firebase Auth og Firestore) via server-API
        let authDeletedCount = 0;
        if (clubUsersToDelete.length > 0) {
          const authResult = await deleteUsersOnServer(
            clubUsersToDelete.map((u) => u.id),
            {
              clubId: deleteConfirm.id,
              deleteFirestoreDocs: true,
              logIndividualDeletions: false,
            }
          );
          authDeletedCount = authResult.authDeletedCount || 0;
        }

        // 2. Slet derefter selve klubben og klubbens hold i Firestore
        const refsToDelete = [
          doc(db, 'clubs', deleteConfirm.id),
          ...clubTeamsToDelete.map((t) => doc(db, 'teams', t.id)),
        ];

        const CHUNK_SIZE = 450;
        for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          refsToDelete.slice(i, i + CHUNK_SIZE).forEach((ref) => batch.delete(ref));
          await batch.commit();
        }

        try {
          await addDoc(collection(db, 'deletionLogs'), {
            entityType: 'club',
            entityId: deleteConfirm.id,
            entityName: deleteConfirm.name,
            teamsDeleted: clubTeamsToDelete.length,
            usersDeleted: clubUsersToDelete.length,
            authUsersDeleted: authDeletedCount,
            deletedByUserId: user?.id || null,
            deletedByName: user?.name || '',
            deletedByRole: user?.role || null,
            deletedAt: serverTimestamp(),
          });
        } catch (logError) {
          console.warn('Klub slettet, men deletionLogs kunne ikke gemmes:', logError);
        }

        if (selectedClubId === deleteConfirm.id) {
          setSelectedClubId(null);
          setClubInitialSubTab('overview');
          setOpenedFromFinance(false);
        }
        if (
          selectedProfilePageUserId &&
          clubUsersToDelete.some((u) => u.id === selectedProfilePageUserId)
        ) {
          setSelectedProfilePageUserId(null);
          setProfileInitialSubTab('account');
        }

        setMessage({
          type: 'success',
          text: tx(
            lang,
            `Klubben "${deleteConfirm.name}" blev slettet permanent (${clubTeamsToDelete.length} hold og ${clubUsersToDelete.length} brugere inkl. login-konti fjernet).`,
            `Club "${deleteConfirm.name}" was permanently deleted (${clubTeamsToDelete.length} teams and ${clubUsersToDelete.length} users including login accounts removed).`
          ),
        });

        setDeleteConfirm(null);
        await fetchAllData();
        return;
      }

      if (isPermanent && deleteConfirm.type === 'user') {
        await deleteUsersOnServer([deleteConfirm.id], {
          deleteFirestoreDocs: true,
          logIndividualDeletions: true,
        });

        if (selectedStaffModalUser?.id === deleteConfirm.id) {
          setSelectedStaffModalUser(null);
        }
        if (selectedProfilePageUserId === deleteConfirm.id) {
          setSelectedProfilePageUserId(null);
          setProfileInitialSubTab('account');
          if (!selectedClubId) setOpenedFromFinance(false);
        }
        setMessage({
          type: 'success',
          text: tx(
            lang,
            `"${deleteConfirm.name}" blev slettet permanent (inkl. login-konto).`,
            `"${deleteConfirm.name}" was permanently deleted (including login account).`
          ),
        });

        setDeleteConfirm(null);
        await fetchAllData();
        return;
      }

      const docRef = doc(db, collectionMap[deleteConfirm.type], deleteConfirm.id);

      if (isPermanent) {
        await deleteDoc(docRef);
        setMessage({
          type: 'success',
          text: tx(
            lang,
            `"${deleteConfirm.name}" blev slettet permanent.`,
            `"${deleteConfirm.name}" was permanently deleted.`
          ),
        });
      } else {
        await updateDoc(docRef, {
          isActive: false,
          deactivatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setMessage({
          type: 'success',
          text: tx(lang, 'Elementet blev flyttet til inaktiv.', 'Item was moved to inactive.'),
        });
      }

      setDeleteConfirm(null);
      await fetchAllData();
    } catch (error) {
      console.error('Error deleting/deactivating item:', error);
      const customMessage = error instanceof Error && error.message ? error.message : null;
      setMessage({
        type: 'error',
        text:
          customMessage ||
          (isPermanent
            ? tx(lang, 'Kunne ikke slette elementet permanent.', 'Could not permanently delete item.')
            : tx(lang, 'Kunne ikke deaktivere elementet.', 'Could not deactivate item.')),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestore = async (type: 'club' | 'team' | 'user', id: string) => {
    if (!canMutateTarget(type, id, 'soft')) {
      setMessage({
        type: 'error',
        text: tx(
          lang,
          'Du har ikke rettighed til at gendanne dette element.',
          'You do not have permission to restore this item.'
        ),
      });
      return;
    }

    const collectionMap = { club: 'clubs', team: 'teams', user: 'users' } as const;

    try {
      const docRef = doc(db, collectionMap[type], id);
      await updateDoc(docRef, {
        isActive: true,
        deactivatedAt: null,
        updatedAt: serverTimestamp(),
      });
      setMessage({
        type: 'success',
        text: tx(lang, 'Elementet blev gendannet.', 'Item was restored.'),
      });
      await fetchAllData();
    } catch (error) {
      console.error('Error restoring item:', error);
      setMessage({
        type: 'error',
        text: tx(lang, 'Kunne ikke gendanne elementet.', 'Could not restore item.'),
      });
    }
  };

  // --- FILTRERING & GLOBAL SØGNING ---
  const matchesStatus = useCallback(
    (isActive?: boolean) => {
      if (statusFilter === 'all') return true;
      if (statusFilter === 'active') return isActive !== false;
      return isActive === false;
    },
    [statusFilter]
  );

  const clubNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    clubs.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [clubs]);

  const ownerRecord = useMemo(() => {
    if (!user) return user;
    const cleanEmail = (user.email || '').trim().toLowerCase();
    return (
      systemUsers.find((u) => u.id === user.id) ||
      (cleanEmail
        ? systemUsers.find((u) => (u.email || '').trim().toLowerCase() === cleanEmail)
        : undefined) ||
      user
    );
  }, [systemUsers, user]);

  const activeProfilePageUser = useMemo(
    () =>
      selectedProfilePageUserId
        ? systemUsers.find((u) => u.id === selectedProfilePageUserId) || null
        : null,
    [systemUsers, selectedProfilePageUserId]
  );

  const globalSearchResults = useMemo<GlobalSearchResult[]>(() => {
    if (!q) return [];
    const results: GlobalSearchResult[] = [];

    if (canAccessClubsTab) {
      clubs.forEach((c: any) => {
        if (!matchesStatus(c.isActive)) return;
        const cCountry = getCountryName(c.country || '', lang);
        const hit =
          (c.name || '').toLowerCase().includes(q) ||
          (c.id || '').toLowerCase().includes(q) ||
          (c.country || '').toLowerCase().includes(q) ||
          cCountry.toLowerCase().includes(q) ||
          (c.subscriptionLevel || '').toLowerCase().includes(q);
        if (hit) {
          results.push({
            id: c.id,
            entityType: 'club',
            title: c.name || tx(lang, 'Unavngivet klub', 'Unnamed club'),
            subtitle: `${cCountry} · ID: ${c.id}`,
            meta: c.subscriptionLevel || '',
            isActive: c.isActive !== false,
            clubId: c.id,
            photoUrl: c.logoUrl || '',
            raw: c,
          });
        }
      });

      teams.forEach((t: any) => {
        if (!matchesStatus(t.isActive)) return;
        const parentClub = clubNameMap[t.clubId] || t.clubId || '';
        const hit =
          (t.name || '').toLowerCase().includes(q) ||
          (t.ageGroup || '').toLowerCase().includes(q) ||
          (t.level || '').toLowerCase().includes(q) ||
          parentClub.toLowerCase().includes(q);
        if (hit) {
          results.push({
            id: t.id,
            entityType: 'team',
            title: t.name || tx(lang, 'Unavngivet hold', 'Unnamed team'),
            subtitle: `${parentClub}${t.ageGroup ? ` · ${t.ageGroup}` : ''}`,
            meta: t.level || '',
            isActive: t.isActive !== false,
            clubId: t.clubId,
            raw: t,
          });
        }
      });
    }

    systemUsers.forEach((u: any) => {
      if (!matchesStatus(u.isActive)) return;
      const isStaff = u.isDTLStaff || dtlStaffRoles.includes(u.role);

      if (isStaff && !effectivePermissions.canManageDTLStaff) return;
      if (!isStaff && u.clubId && !canAccessClubsTab) return;
      if (!isStaff && !u.clubId && !canAccessUsersTab) return;

      const uRole = getRoleLabel(u.role, lang);
      const uClub = u.clubId ? clubNameMap[u.clubId] || '' : '';
      const hit =
        (u.name || '').toLowerCase().includes(q) ||
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.city || '').toLowerCase().includes(q) ||
        (u.title || '').toLowerCase().includes(q) ||
        uRole.toLowerCase().includes(q) ||
        uClub.toLowerCase().includes(q) ||
        (u.subscriptionLevel || '').toLowerCase().includes(q);
      if (hit) {
        results.push({
          id: u.id,
          entityType: isStaff ? 'dtl_staff' : u.clubId ? 'club_user' : 'standalone_user',
          title: u.name || u.fullName || u.email || tx(lang, 'Ukendt bruger', 'Unknown user'),
          subtitle: [u.email, u.phone, u.city].filter(Boolean).join(' · '),
          meta: uClub ? `${uClub} · ${uRole}` : uRole,
          isActive: u.isActive !== false,
          clubId: u.clubId,
          photoUrl: u.photoUrl || '',
          raw: u,
        });
      }
    });

    return results;
  }, [
    q,
    clubs,
    teams,
    systemUsers,
    matchesStatus,
    clubNameMap,
    lang,
    canAccessClubsTab,
    canAccessUsersTab,
    effectivePermissions.canManageDTLStaff,
  ]);

  const dtlStaffMembers = useMemo(() => {
    const currentEmail = (user?.email || '').trim().toLowerCase();
    return systemUsers
      .filter(
        (u: any) => (u.isDTLStaff || dtlStaffRoles.includes(u.role)) && matchesStatus(u.isActive)
      )
      .map((u: DTLUser) => {
        const isCurrent =
          !!user &&
          (u.id === user.id ||
            (currentEmail !== '' && (u.email || '').trim().toLowerCase() === currentEmail));

        if (isCurrent && user?.lastLoginAt) {
          return { ...u, lastLoginAt: user.lastLoginAt };
        }
        return u;
      });
  }, [systemUsers, matchesStatus, user]);

  const filteredClubs = useMemo(
    () => clubs.filter((c: any) => matchesStatus(c.isActive)),
    [clubs, matchesStatus]
  );

  const standaloneUsers = useMemo(
    () =>
      systemUsers.filter(
        (u: any) =>
          !u.clubId && !u.isDTLStaff && !dtlStaffRoles.includes(u.role) && matchesStatus(u.isActive)
      ),
    [systemUsers, matchesStatus]
  );

  const handleOpenSearchResult = (item: GlobalSearchResult) => {
    if ((item.entityType === 'club' || item.entityType === 'team') && item.clubId) {
      if (!canAccessClubsTab) return;
      setActiveTab('clubs');
      setSelectedClubId(item.clubId);
      setClubInitialSubTab('overview');
      setSelectedProfilePageUserId(null);
      setProfileInitialSubTab('account');
      setOpenedFromFinance(false);
      setSearchQuery('');
      return;
    }
    if (item.entityType === 'dtl_staff' && item.raw) {
      setSelectedStaffModalUser(item.raw as DTLUser);
      return;
    }
    if (
      (item.entityType === 'club_user' || item.entityType === 'standalone_user') &&
      item.raw
    ) {
      const target = item.raw as DTLUser;
      if (target.clubId) {
        setActiveTab('clubs');
        setSelectedClubId(target.clubId);
        setClubInitialSubTab('overview');
      } else {
        setActiveTab('users');
        setSelectedClubId(null);
      }
      setSelectedProfilePageUserId(target.id);
      setProfileInitialSubTab('account');
      setOpenedFromFinance(false);
      setSearchQuery('');
    }
  };

  // --- SIKKERHEDSLÅS ---
  if (!user || (!user.isDTLStaff && !user.isOwner && !dtlStaffRoles.includes(user.role))) {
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
              'Dette område er udelukkende for Down The Line personale.',
              'This area is restricted to authorized Down The Line staff.'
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

  // --- DTL-ROLLE UDEN SUPER ADMIN-FANER ---
  if (visibleTabs.length === 0) {
    return (
      <div
        className={`h-full flex items-center justify-center bg-[#F8FAFC] text-neutral-900 ${GLOBAL_SPACING.page}`}
      >
        <div
          className={`bg-white rounded-lg border border-neutral-200 shadow-sm max-w-md w-full text-center ${GLOBAL_SPACING.card}`}
        >
          <div className="w-10 h-10 bg-black text-orange-500 rounded-lg flex items-center justify-center mx-auto mb-3">
            <Shield className="w-4 h-4" />
          </div>
          <h1 className="text-sm font-black uppercase tracking-wider text-neutral-900">
            {tx(lang, 'Ingen Super Admin-faner tildelt', 'No Super Admin Tabs Assigned')}
          </h1>
          <p className="text-xs text-neutral-500 mt-1.5 mb-4">
            {tx(
              lang,
              `Din nuværende rolle (${getRoleLabel(user.role, lang)}) har ikke adgang til backoffice-fanerne i Super Admin.`,
              `Your current role (${getRoleLabel(user.role, lang)}) does not have access to backoffice tabs in Super Admin.`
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

  const selectedClub = clubs.find((c) => c.id === selectedClubId);
  const activeFiltersCount = statusFilter !== 'all' ? 1 : 0;

  const createBtnLabel =
    activeTab === 'dtl_staff'
      ? tx(lang, 'Ny Ansat', 'New Staff')
      : activeTab === 'clubs'
      ? tx(lang, 'Ny Klub', 'New Club')
      : tx(lang, 'Ny Bruger', 'New User');

  const profilePageBackLabel = selectedClub
    ? tx(lang, `Tilbage til ${selectedClub.name}`, `Back to ${selectedClub.name}`)
    : openedFromFinance
    ? tx(lang, 'Tilbage til Økonomi', 'Back to Finance')
    : activeProfilePageUser?.clubId && clubNameMap[activeProfilePageUser.clubId]
    ? tx(
        lang,
        `Tilbage til ${clubNameMap[activeProfilePageUser.clubId]}`,
        `Back to ${clubNameMap[activeProfilePageUser.clubId]}`
      )
    : tx(lang, 'Tilbage til Individuelle', 'Back to Individuals');

  return (
    <div className="h-full flex flex-col bg-[#F8FAFC] text-neutral-900 relative font-sans">
      {/* --- STICKY TOOLBAR --- */}
      <div
        className={`sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-neutral-200 flex flex-col lg:flex-row items-stretch lg:items-center justify-between shrink-0 shadow-sm isolate overflow-visible transition-all duration-300 ${GLOBAL_SPACING.toolbar}`}
      >
        {/* Venstre: Pill-navigation (kun tilladte faner) */}
        <div className="flex items-center w-full lg:w-auto overflow-x-auto no-scrollbar">
          <div className="flex bg-neutral-100 rounded-md 2xl:rounded-lg p-0.5 2xl:p-1 shrink-0 w-full lg:w-auto justify-between lg:justify-start gap-0.5 2xl:gap-1">
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive =
                activeTab === tab.id &&
                !selectedClubId &&
                !selectedProfilePageUserId &&
                !isGlobalSearchActive;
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
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Højre: Global Søgning + Filter + Primær Opret-knap */}
        <div className="flex items-center gap-1.5 2xl:gap-2 w-full lg:w-auto relative z-20 justify-end">
          <div className="relative flex-1 lg:flex-none lg:w-52 xl:w-64 2xl:w-72 transition-all duration-300">
            <Search
              className={`absolute left-2.5 2xl:left-3 top-1/2 -translate-y-1/2 transition-colors w-3 h-3 2xl:w-3.5 2xl:h-3.5 ${
                searchQuery.length > 0 ? 'text-orange-500' : 'text-neutral-400'
              }`}
            />
            <input
              type="text"
              name="dtl-global-search"
              autoComplete="off"
              readOnly={!isSearchFocused}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setIsSearchFocused(false)}
              placeholder={tx(
                lang,
                'Søg globalt: klub, hold, bruger...',
                'Global search: club, team, user...'
              )}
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

          {canCreateOnTab && (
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

      {/* --- HOVEDINDHOLD (Global Spacing) --- */}
      <div className={`flex-1 overflow-y-auto custom-scrollbar ${GLOBAL_SPACING.page}`}>
        <div className={GLOBAL_SPACING.stack}>
          {/* STATUS-BESKED */}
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

          {/* POPUP KUN TIL DTL-ANSATTE */}
          <UserProfileModal
            isOpen={!!selectedStaffModalUser}
            onClose={() => setSelectedStaffModalUser(null)}
            targetUser={selectedStaffModalUser}
            lang={lang}
            mode="admin"
            clubName="Down The Line"
            roleDisplayLabel={
              selectedStaffModalUser ? getRoleLabel(selectedStaffModalUser.role, lang) : undefined
            }
            onSaved={(updatedFields) => {
              if (selectedStaffModalUser) {
                setSelectedStaffModalUser({ ...selectedStaffModalUser, ...updatedFields });
                if (user && user.id === selectedStaffModalUser.id) {
                  setUser({ ...user, ...updatedFields });
                }
              }
              fetchAllData();
            }}
            onOpenPermissions={
              selectedStaffModalUser && effectivePermissions.canManageDTLStaff
                ? () => {
                    const target = selectedStaffModalUser;
                    const isOwnerRow =
                      target.email === 'carstenhilding@gmail.com' ||
                      target.role === UserRole.DTLOwner ||
                      target.isOwner;
                    const perms = isOwnerRow
                      ? FULL_OWNER_PERMISSIONS
                      : target.customPermissions || {};
                    setSelectedStaffModalUser(null);
                    setEditingStaff({ ...target, customPermissions: perms });
                  }
                : undefined
            }
          />

          <DeleteConfirmModal
            deleteConfirm={deleteConfirm}
            lang={lang}
            isLoading={isDeleting}
            onCancel={() => {
              if (!isDeleting) setDeleteConfirm(null);
            }}
            onConfirm={executeSoftDelete}
          />

          <EditStaffPermissionsModal
            editingStaff={editingStaff}
            lang={lang}
            isLoading={isSavingPermissions}
            onChange={setEditingStaff}
            onClose={() => setEditingStaff(null)}
            onSave={handleSaveStaffEdit}
          />

          {/* AKTIV VISNING */}
          {isGlobalSearchActive ? (
            <GlobalSearchView
              searchQuery={searchQuery}
              results={globalSearchResults}
              lang={lang}
              onClearSearch={() => setSearchQuery('')}
              onOpenResult={handleOpenSearchResult}
              onOpenClub={(clubId) => {
                if (!canAccessClubsTab) return;
                setActiveTab('clubs');
                setSelectedClubId(clubId);
                setClubInitialSubTab('overview');
                setSelectedProfilePageUserId(null);
                setProfileInitialSubTab('account');
                setOpenedFromFinance(false);
                setSearchQuery('');
              }}
            />
          ) : activeProfilePageUser ? (
            <UserProfileView
              targetUser={activeProfilePageUser}
              lang={lang}
              viewerMode="super_admin"
              backLabel={profilePageBackLabel}
              initialSubTab={profileInitialSubTab}
              clubName={
                activeProfilePageUser.clubId
                  ? clubNameMap[activeProfilePageUser.clubId] || activeProfilePageUser.clubName
                  : undefined
              }
              availableTeams={
                activeProfilePageUser.clubId
                  ? teams.filter((t) => t.clubId === activeProfilePageUser.clubId)
                  : []
              }
              canEdit={effectivePermissions.canManageUsers}
              canManageSubscription={
                effectivePermissions.canManageClubs || effectivePermissions.canViewFinances
              }
              canDeletePermanently={effectivePermissions.canDeleteDataPermanently}
              onBack={() => {
                setSelectedProfilePageUserId(null);
                setProfileInitialSubTab('account');
                if (!selectedClubId) {
                  setOpenedFromFinance(false);
                }
              }}
              onSaved={() => {
                fetchAllData();
              }}
              onDeleteConfirm={handleOpenDeleteConfirm}
              onRestoreUser={(id) => handleRestore('user', id)}
              onFeedback={setMessage}
            />
          ) : selectedClubId && selectedClub && canAccessClubsTab ? (
            <ClubDetailView
              club={selectedClub}
              teams={teams.filter((t) => t.clubId === selectedClubId)}
              clubUsers={systemUsers.filter((u) => u.clubId === selectedClubId)}
              lang={lang}
              canManageClubs={effectivePermissions.canManageClubs}
              canManageUsers={effectivePermissions.canManageUsers}
              canManageSubscription={
                effectivePermissions.canManageClubs || effectivePermissions.canViewFinances
              }
              initialSubTab={clubInitialSubTab}
              backLabel={
                openedFromFinance
                  ? tx(lang, 'Tilbage til Økonomi', 'Back to Finance')
                  : undefined
              }
              onBack={() => {
                setSelectedClubId(null);
                setClubInitialSubTab('overview');
                setSelectedProfilePageUserId(null);
                setProfileInitialSubTab('account');
                setOpenedFromFinance(false);
              }}
              onSelectProfileUser={handleOpenUserProfile}
              onDeleteConfirm={handleOpenDeleteConfirm}
              onRestoreItem={(type, id) => handleRestore(type, id)}
              onFeedback={setMessage}
              onRefreshData={fetchAllData}
            />
          ) : (
            <>
              {activeTab === 'dtl_staff' &&
                canAccessSuperAdminTab('dtl_staff', effectivePermissions) && (
                  <StaffTab
                    lang={lang}
                    ownerRecord={ownerRecord}
                    dtlStaffMembers={dtlStaffMembers}
                    isCreatePanelOpen={isCreatePanelOpen}
                    onCloseCreatePanel={() => setIsCreatePanelOpen(false)}
                    onSelectProfileUser={handleOpenUserProfile}
                    onEditStaffPermissions={setEditingStaff}
                    onDeleteConfirm={handleOpenDeleteConfirm}
                    onRestoreUser={(id) => handleRestore('user', id)}
                    onFeedback={setMessage}
                    onRefreshData={fetchAllData}
                  />
                )}

              {activeTab === 'clubs' &&
                canAccessSuperAdminTab('clubs', effectivePermissions) && (
                  <ClubsTab
                    lang={lang}
                    clubs={filteredClubs}
                    teams={teams}
                    systemUsers={systemUsers}
                    isCreatePanelOpen={isCreatePanelOpen}
                    canManageClubs={effectivePermissions.canManageClubs}
                    canDeletePermanently={effectivePermissions.canDeleteDataPermanently}
                    onCloseCreatePanel={() => setIsCreatePanelOpen(false)}
                    onSelectClub={(clubId) => {
                      setClubInitialSubTab('overview');
                      setOpenedFromFinance(false);
                      setSelectedClubId(clubId);
                    }}
                    onDeleteConfirm={handleOpenDeleteConfirm}
                    onRestoreClub={(id) => handleRestore('club', id)}
                    onFeedback={setMessage}
                    onRefreshData={fetchAllData}
                  />
                )}

              {activeTab === 'users' &&
                canAccessSuperAdminTab('users', effectivePermissions) && (
                  <IndividualsTab
                    lang={lang}
                    standaloneUsers={standaloneUsers}
                    isCreatePanelOpen={isCreatePanelOpen}
                    canManageUsers={effectivePermissions.canManageUsers}
                    canManageSubscription={
                      effectivePermissions.canManageClubs || effectivePermissions.canViewFinances
                    }
                    onCloseCreatePanel={() => setIsCreatePanelOpen(false)}
                    onSelectProfileUser={handleOpenUserProfile}
                    onDeleteConfirm={handleOpenDeleteConfirm}
                    onRestoreUser={(id) => handleRestore('user', id)}
                    onFeedback={setMessage}
                    onRefreshData={fetchAllData}
                  />
                )}

              {activeTab === 'finance' &&
                canAccessSuperAdminTab('finance', effectivePermissions) && (
                  <FinanceTab
                    lang={lang}
                    clubs={filteredClubs}
                    standaloneUsers={standaloneUsers}
                    canEditBilling={
                      effectivePermissions.canManageClubs || effectivePermissions.canViewFinances
                    }
                    onOpenClubBilling={handleOpenClubFromFinance}
                    onOpenUserBilling={handleOpenUserFromFinance}
                    onFeedback={setMessage}
                    onRefreshData={fetchAllData}
                  />
                )}

              {activeTab === 'ai' &&
                canAccessSuperAdminTab('ai', effectivePermissions) && (
                  <div
                    className={`bg-white rounded-lg border border-neutral-200 flex flex-col items-center justify-center min-h-[45vh] text-center ${GLOBAL_SPACING.card}`}
                  >
                    <div className="w-10 h-10 bg-black text-orange-500 rounded-lg flex items-center justify-center mb-3">
                      <Cpu className="w-4 h-4" />
                    </div>
                    <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
                      AI Command Center
                    </h2>
                    <p className="text-xs text-neutral-500 max-w-md mt-1.5">
                      {tx(
                        lang,
                        'Klar til implementering. Herfra styres Down The Lines AI-modeller, risikotolerancer og globale prompts.',
                        'Ready for implementation. Manage Down The Line AI models, risk tolerances, and global prompts from here.'
                      )}
                    </p>
                  </div>
                )}

              {activeTab === 'api' &&
                canAccessSuperAdminTab('api', effectivePermissions) && (
                  <div
                    className={`bg-white rounded-lg border border-neutral-200 flex flex-col items-center justify-center min-h-[45vh] text-center ${GLOBAL_SPACING.card}`}
                  >
                    <div className="w-10 h-10 bg-black text-orange-500 rounded-lg flex items-center justify-center mb-3">
                      <Plug className="w-4 h-4" />
                    </div>
                    <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
                      Ecosystem Gateway
                    </h2>
                    <p className="text-xs text-neutral-500 max-w-md mt-1.5">
                      {tx(
                        lang,
                        'Klar til implementering. Herfra styres Catapult, Next11, Veo og Wyscout integrationer pr. klub.',
                        'Ready for implementation. Configure Catapult, Next11, Veo, and Wyscout integrations per club.'
                      )}
                    </p>
                  </div>
                )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}