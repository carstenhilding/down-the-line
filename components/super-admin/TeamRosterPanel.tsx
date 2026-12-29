// components/super-admin/TeamRosterPanel.tsx
'use client';

import React, { useMemo, useState } from 'react';
import { Plus, X, UserMinus, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/firebase/config';
import { DTLTeam, DTLUser, UserRole } from '@/lib/server/data';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  FeedbackMessage,
  tx,
  getRoleLabel,
} from './superAdminConfig';

interface TeamRosterPanelProps {
  team: DTLTeam;
  allTeams: DTLTeam[];
  clubUsers: DTLUser[];
  lang: string;
  canManageUsers: boolean;
  onClose: () => void;
  onSelectProfileUser: (user: DTLUser) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

type PlayerSortKey = 'name' | 'position' | 'birthYear' | 'status' | 'matches';

const PLAYER_ROLES: UserRole[] = [UserRole.Player, UserRole.ExternalPlayer];

const TECHNICAL_STAFF_ORDER: UserRole[] = [
  UserRole.Coach,
  UserRole.AssistantCoach,
  UserRole.HeadOfCoach,
  UserRole.YouthDevelopmentCoach,
  UserRole.KeeperCoach,
  UserRole.TransitionsCoach,
  UserRole.AttackCoach,
  UserRole.DefenseCoach,
  UserRole.DeadBallCoach,
  UserRole.IndividualCoach,
  UserRole.FitnessCoach,
  UserRole.Analyst,
  UserRole.Physio,
];

const OTHER_STAFF_ORDER: UserRole[] = [
  UserRole.TeamLead,
  UserRole.AcademyDirector,
  UserRole.ClubAdmin,
  UserRole.ClubOwner,
  UserRole.Management,
  UserRole.Scout,
  UserRole.Parent,
];

const STATUS_SORT_ORDER: Record<NonNullable<DTLUser['availabilityStatus']>, number> = {
  ready: 1,
  limited: 2,
  ill: 3,
  injured: 4,
};

export const getUserTeamIds = (u: DTLUser): string[] => {
  if (Array.isArray(u.teamIds) && u.teamIds.length > 0) {
    return u.teamIds;
  }
  if (u.teamId) {
    return [u.teamId];
  }
  return [];
};

const sortByRoleOrder = (list: DTLUser[], order: UserRole[]): DTLUser[] => {
  return [...list].sort((a, b) => {
    const idxA = order.indexOf(a.role);
    const idxB = order.indexOf(b.role);
    const normA = idxA === -1 ? 999 : idxA;
    const normB = idxB === -1 ? 999 : idxB;
    if (normA !== normB) return normA - normB;
    return (a.name || '').localeCompare(b.name || '');
  });
};

const getBirthYearNum = (birthDate?: string): number | null => {
  if (!birthDate) return null;
  const year = birthDate.trim().slice(0, 4);
  return /^\d{4}$/.test(year) ? Number(year) : null;
};

const getBirthYear = (birthDate?: string): string => {
  const year = getBirthYearNum(birthDate);
  return year ? String(year) : '—';
};

const formatMatchesAndMinutes = (matches?: number, minutes?: number): string => {
  const hasMatches = typeof matches === 'number';
  const hasMinutes = typeof minutes === 'number';
  if (!hasMatches && !hasMinutes) return '—';
  if (hasMatches && hasMinutes) return `${matches} · ${minutes}'`;
  if (hasMatches) return `${matches}`;
  return `${minutes}'`;
};

const getAvailabilityBadge = (
  status: DTLUser['availabilityStatus'],
  lang: string
): { label: string; className: string } | null => {
  switch (status) {
    case 'ready':
      return {
        label: tx(lang, 'Klar', 'Ready'),
        className: 'bg-neutral-900 text-white',
      };
    case 'limited':
      return {
        label: tx(lang, 'Begrænset', 'Limited'),
        className: 'bg-white border border-orange-500 text-orange-600',
      };
    case 'injured':
      return {
        label: tx(lang, 'Skadet', 'Injured'),
        className: 'bg-orange-500 text-white',
      };
    case 'ill':
      return {
        label: tx(lang, 'Syg', 'Ill'),
        className: 'bg-neutral-200 text-neutral-700',
      };
    default:
      return null;
  }
};

export default function TeamRosterPanel({
  team,
  allTeams,
  clubUsers,
  lang,
  canManageUsers,
  onClose,
  onSelectProfileUser,
  onFeedback,
  onRefreshData,
}: TeamRosterPanelProps) {
  const [addUserToTeamId, setAddUserToTeamId] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  // Sortering af spillertabellen
  const [sortKey, setSortKey] = useState<PlayerSortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: PlayerSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'matches' ? 'desc' : 'asc');
    }
  };

  const members = useMemo(
    () => clubUsers.filter((u) => getUserTeamIds(u).includes(team.id)),
    [clubUsers, team.id]
  );

  const players = useMemo(() => {
    const list = members.filter((u) => PLAYER_ROLES.includes(u.role));
    const dir = sortDir === 'asc' ? 1 : -1;

    return [...list].sort((a, b) => {
      if (sortKey === 'name') {
        return (a.name || '').localeCompare(b.name || '', lang) * dir;
      }

      if (sortKey === 'position') {
        const posA = (a.position || '').trim();
        const posB = (b.position || '').trim();
        if (!posA && !posB) return (a.name || '').localeCompare(b.name || '', lang);
        if (!posA) return 1;
        if (!posB) return -1;
        const cmp = posA.localeCompare(posB, lang);
        return cmp !== 0 ? cmp * dir : (a.name || '').localeCompare(b.name || '', lang);
      }

      if (sortKey === 'birthYear') {
        const yearA = getBirthYearNum(a.birthDate);
        const yearB = getBirthYearNum(b.birthDate);
        if (yearA === null && yearB === null) {
          return (a.name || '').localeCompare(b.name || '', lang);
        }
        if (yearA === null) return 1;
        if (yearB === null) return -1;
        if (yearA !== yearB) return (yearA - yearB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }

      if (sortKey === 'status') {
        const rankA = a.availabilityStatus ? STATUS_SORT_ORDER[a.availabilityStatus] : null;
        const rankB = b.availabilityStatus ? STATUS_SORT_ORDER[b.availabilityStatus] : null;
        if (rankA === null && rankB === null) {
          return (a.name || '').localeCompare(b.name || '', lang);
        }
        if (rankA === null) return 1;
        if (rankB === null) return -1;
        if (rankA !== rankB) return (rankA - rankB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }

      if (sortKey === 'matches') {
        const matchesA = typeof a.matchesPlayed === 'number' ? a.matchesPlayed : null;
        const matchesB = typeof b.matchesPlayed === 'number' ? b.matchesPlayed : null;
        if (matchesA === null && matchesB === null) {
          return (a.name || '').localeCompare(b.name || '', lang);
        }
        if (matchesA === null) return 1;
        if (matchesB === null) return -1;
        if (matchesA !== matchesB) return (matchesA - matchesB) * dir;

        const minA = typeof a.minutesPlayed === 'number' ? a.minutesPlayed : 0;
        const minB = typeof b.minutesPlayed === 'number' ? b.minutesPlayed : 0;
        if (minA !== minB) return (minA - minB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }

      return 0;
    });
  }, [members, sortKey, sortDir, lang]);

  const technicalStaff = useMemo(
    () =>
      sortByRoleOrder(
        members.filter((u) => TECHNICAL_STAFF_ORDER.includes(u.role)),
        TECHNICAL_STAFF_ORDER
      ),
    [members]
  );

  const otherStaff = useMemo(
    () =>
      sortByRoleOrder(
        members.filter(
          (u) => !PLAYER_ROLES.includes(u.role) && !TECHNICAL_STAFF_ORDER.includes(u.role)
        ),
        OTHER_STAFF_ORDER
      ),
    [members]
  );

  const unassignedClubUsers = useMemo(
    () =>
      clubUsers
        .filter((u) => !getUserTeamIds(u).includes(team.id))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [clubUsers, team.id]
  );

  const handleAddUserToTeam = async () => {
    if (!canManageUsers || !addUserToTeamId || isUpdating) return;
    const targetUser = clubUsers.find((u) => u.id === addUserToTeamId);
    if (!targetUser) return;

    const currentIds = getUserTeamIds(targetUser);
    if (currentIds.includes(team.id)) {
      setAddUserToTeamId('');
      return;
    }

    setIsUpdating(true);
    onFeedback(null);

    try {
      const nextIdSet = new Set([...currentIds, team.id]);
      const validIds = allTeams.filter((t) => nextIdSet.has(t.id)).map((t) => t.id);
      const teamNames = allTeams.filter((t) => validIds.includes(t.id)).map((t) => t.name);

      await updateDoc(doc(db, 'users', targetUser.id), {
        teamIds: validIds,
        teamNames,
        teamId: validIds[0] || '',
        teamName: teamNames[0] || '',
        updatedAt: serverTimestamp(),
      });

      setAddUserToTeamId('');
      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `"${targetUser.name}" blev tilknyttet holdet "${team.name}".`,
          `"${targetUser.name}" was added to team "${team.name}".`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error adding user to team:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke tilknytte personen til holdet.',
          'Could not add person to team.'
        ),
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRemoveUserFromTeam = async (targetUser: DTLUser) => {
    if (!canManageUsers || isUpdating) return;

    setIsUpdating(true);
    onFeedback(null);

    try {
      const remainingIds = getUserTeamIds(targetUser).filter((id) => id !== team.id);
      const validIds = allTeams.filter((t) => remainingIds.includes(t.id)).map((t) => t.id);
      const teamNames = allTeams.filter((t) => validIds.includes(t.id)).map((t) => t.name);

      await updateDoc(doc(db, 'users', targetUser.id), {
        teamIds: validIds,
        teamNames,
        teamId: validIds[0] || '',
        teamName: teamNames[0] || '',
        updatedAt: serverTimestamp(),
      });

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `"${targetUser.name}" blev fjernet fra holdet "${team.name}".`,
          `"${targetUser.name}" was removed from team "${team.name}".`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error removing user from team:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke fjerne personen fra holdet.',
          'Could not remove person from team.'
        ),
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const renderSortHeader = (key: PlayerSortKey, label: string) => {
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

  const renderStaffRow = (member: DTLUser) => (
    <div
      key={member.id}
      onClick={() => onSelectProfileUser(member)}
      className={`flex items-center justify-between gap-3 bg-white hover:bg-neutral-50 transition-colors cursor-pointer group ${GLOBAL_SPACING.cell}`}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors truncate">
          {member.name}
        </span>
        <span className="px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-[9px] font-bold uppercase tracking-wider text-neutral-700">
          {getRoleLabel(member.role, lang)}
        </span>
        {member.isActive === false && (
          <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-neutral-200 text-neutral-600">
            {tx(lang, 'Inaktiv', 'Inactive')}
          </span>
        )}
      </div>

      <div
        className="flex items-center gap-1.5 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => onSelectProfileUser(member)}
          className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
        >
          {tx(lang, 'Kort', 'Card')}
        </button>
        {canManageUsers && (
          <button
            type="button"
            onClick={() => handleRemoveUserFromTeam(member)}
            disabled={isUpdating}
            title={tx(lang, 'Fjern fra dette hold', 'Remove from this team')}
            aria-label={tx(lang, 'Fjern fra dette hold', 'Remove from this team')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:border-orange-500 hover:text-orange-600 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <UserMinus className="w-3 h-3" />
            {tx(lang, 'Fjern', 'Remove')}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={`bg-white rounded-lg border border-neutral-200 ${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}
    >
      {/* Topbjælke */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-100">
        <div>
          <span className={UI_CLASSES.label}>
            {tx(lang, 'Holdoversigt', 'Team Roster')}
          </span>
          <h4 className="text-xs font-black uppercase tracking-wider text-neutral-900">
            {team.name}
          </h4>
          <p className="text-[10px] text-neutral-500 mt-0.5">
            {tx(
              lang,
              'Klik på en person for at åbne kontaktkort',
              'Click a person to open contact card'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageUsers && unassignedClubUsers.length > 0 && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              <select
                value={addUserToTeamId}
                onChange={(e) => setAddUserToTeamId(e.target.value)}
                disabled={isUpdating}
                aria-label={tx(lang, 'Vælg person at tilknytte', 'Select person to assign')}
                className={`${UI_CLASSES.select} w-auto min-w-[200px]`}
              >
                <option value="">
                  {tx(lang, 'Vælg person fra klubben...', 'Select club member...')}
                </option>
                {unassignedClubUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({getRoleLabel(u.role, lang)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddUserToTeam}
                disabled={!addUserToTeamId || isUpdating}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-black hover:bg-orange-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-wider transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3 h-3 text-orange-400" strokeWidth={3} />
                {tx(lang, 'Tilføj til hold', 'Add to team')}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-600 hover:border-neutral-900 hover:text-neutral-900 transition-colors cursor-pointer"
          >
            <X className="w-3 h-3" />
            {tx(lang, 'Luk', 'Close')}
          </button>
        </div>
      </div>

      {members.length > 0 ? (
        <div className={GLOBAL_SPACING.stack}>
          {/* 1. SPILLERE (Sorterbar tabel) */}
          {players.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-neutral-900 block">
                {tx(lang, 'Spillere', 'Players')} ({players.length})
              </span>
              <div className="rounded-lg border border-neutral-200 overflow-x-auto">
                <table className="min-w-full divide-y divide-neutral-200">
                  <thead className="bg-neutral-50">
                    <tr>
                      <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                        {renderSortHeader('name', tx(lang, 'Navn', 'Name'))}
                      </th>
                      <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                        {renderSortHeader('position', tx(lang, 'Position', 'Position'))}
                      </th>
                      <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                        {renderSortHeader('birthYear', tx(lang, 'Årgang', 'Born'))}
                      </th>
                      <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                        {renderSortHeader('status', tx(lang, 'Status', 'Status'))}
                      </th>
                      <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                        {renderSortHeader('matches', tx(lang, 'Kampe / Min.', 'Matches / Min.'))}
                      </th>
                      <th
                        className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                      >
                        {tx(lang, 'Handling', 'Action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 bg-white">
                    {players.map((player) => {
                      const badge = getAvailabilityBadge(player.availabilityStatus, lang);
                      return (
                        <tr
                          key={player.id}
                          onClick={() => onSelectProfileUser(player)}
                          className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                        >
                          <td className={`${GLOBAL_SPACING.cell} text-xs font-bold text-neutral-900`}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="group-hover:text-orange-600 transition-colors">
                                {player.name}
                              </span>
                              {player.isActive === false && (
                                <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-neutral-200 text-neutral-600">
                                  {tx(lang, 'Inaktiv', 'Inactive')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-700`}>
                            {player.position || '—'}
                          </td>
                          <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-600`}>
                            {getBirthYear(player.birthDate)}
                          </td>
                          <td className={GLOBAL_SPACING.cell}>
                            {badge ? (
                              <span
                                className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            ) : (
                              <span className="text-xs text-neutral-400">—</span>
                            )}
                          </td>
                          <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-600`}>
                            {formatMatchesAndMinutes(player.matchesPlayed, player.minutesPlayed)}
                          </td>
                          <td
                            className={`${GLOBAL_SPACING.cell} text-right whitespace-nowrap`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onSelectProfileUser(player)}
                                className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                              >
                                {tx(lang, 'Kort', 'Card')}
                              </button>
                              {canManageUsers && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveUserFromTeam(player)}
                                  disabled={isUpdating}
                                  title={tx(lang, 'Fjern fra dette hold', 'Remove from this team')}
                                  aria-label={tx(
                                    lang,
                                    'Fjern fra dette hold',
                                    'Remove from this team'
                                  )}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:border-orange-500 hover:text-orange-600 disabled:opacity-40 transition-colors cursor-pointer"
                                >
                                  <UserMinus className="w-3 h-3" />
                                  {tx(lang, 'Fjern', 'Remove')}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 2. TEKNISK STAB */}
          {technicalStaff.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-neutral-900 block">
                {tx(lang, 'Teknisk stab', 'Technical Staff')} ({technicalStaff.length})
              </span>
              <div className="rounded-lg border border-neutral-200 divide-y divide-neutral-100 overflow-hidden">
                {technicalStaff.map((staff) => renderStaffRow(staff))}
              </div>
            </div>
          )}

          {/* 3. ØVRIG STAB */}
          {otherStaff.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-neutral-900 block">
                {tx(lang, 'Øvrig stab', 'Other Staff')} ({otherStaff.length})
              </span>
              <div className="rounded-lg border border-neutral-200 divide-y divide-neutral-100 overflow-hidden">
                {otherStaff.map((staff) => renderStaffRow(staff))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-4 text-xs text-neutral-400">
          {tx(
            lang,
            'Ingen spillere eller personer tilknyttet dette hold endnu.',
            'No players or staff assigned to this team yet.'
          )}
        </div>
      )}
    </div>
  );
}