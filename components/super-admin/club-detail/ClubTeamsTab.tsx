// components/super-admin/club-detail/ClubTeamsTab.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Zap,
  X,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Trash2,
  Check,
  Pencil,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { DTLClub, DTLTeam, DTLUser } from '@/lib/server/data';
import { db } from '@/firebase/config';
import {
  collection,
  addDoc,
  doc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_TEAM_FORM,
  ageGroupsList,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getStatusBadge,
} from '../superAdminConfig';
import TeamRosterPanel from '../TeamRosterPanel';

interface ClubTeamsTabProps {
  club: DTLClub;
  teams: DTLTeam[];
  clubUsers: DTLUser[];
  lang: string;
  canManageUsers: boolean;
  canDeletePermanently: boolean;
  onSelectProfileUser: (user: DTLUser) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreItem: (type: 'team' | 'user', id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

type TeamSortKey = 'order' | 'name' | 'ageGroup' | 'level' | 'status';

const QUICK_TEAM_PRESETS = [
  {
    id: 'academy',
    labelDa: 'Akademi (U13–Senior)',
    labelEn: 'Academy (U13–Senior)',
    groups: ['Senior', 'U19', 'U17', 'U15', 'U14', 'U13'],
  },
  {
    id: 'youth',
    labelDa: 'Ungdom (U13–U19)',
    labelEn: 'Youth (U13–U19)',
    groups: ['U19', 'U17', 'U16', 'U15', 'U14', 'U13'],
  },
  {
    id: 'kids',
    labelDa: 'Børneklub (U5–U12)',
    labelEn: 'Kids (U5–U12)',
    groups: ['U12', 'U11', 'U10', 'U9', 'U8', 'U7', 'U6', 'U5'],
  },
];

const sortTeamsByOrder = (list: DTLTeam[]): DTLTeam[] => {
  return [...list].sort((a, b) => {
    const hasOrderA = typeof a.sortOrder === 'number';
    const hasOrderB = typeof b.sortOrder === 'number';

    if (hasOrderA && hasOrderB) {
      return (a.sortOrder as number) - (b.sortOrder as number);
    }
    if (hasOrderA) return -1;
    if (hasOrderB) return 1;

    const idxA = ageGroupsList.indexOf(a.ageGroup);
    const idxB = ageGroupsList.indexOf(b.ageGroup);
    const normA = idxA === -1 ? 999 : idxA;
    const normB = idxB === -1 ? 999 : idxB;
    if (normA !== normB) return normA - normB;

    return (a.name || '').localeCompare(b.name || '');
  });
};

export default function ClubTeamsTab({
  club,
  teams,
  clubUsers,
  lang,
  canManageUsers,
  canDeletePermanently,
  onSelectProfileUser,
  onDeleteConfirm,
  onRestoreItem,
  onFeedback,
  onRefreshData,
}: ClubTeamsTabProps) {
  const isEn = lang === 'en';

  const [orderedTeams, setOrderedTeams] = useState<DTLTeam[]>(() =>
    sortTeamsByOrder(teams)
  );
  const [isReordering, setIsReordering] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  // Sortering i tabellen
  const [teamSortKey, setTeamSortKey] = useState<TeamSortKey>('order');
  const [teamSortDir, setTeamSortDir] = useState<'asc' | 'desc'>('asc');

  // Opret enkelt hold
  const [isCreateTeamOpen, setIsCreateTeamOpen] = useState(false);
  const [newTeam, setNewTeam] = useState(EMPTY_TEAM_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Rediger eksisterende hold
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editTeamForm, setEditTeamForm] = useState({
    name: '',
    ageGroup: '',
    gender: 'Male' as 'Male' | 'Female' | 'Mixed',
    level: 'Bredde',
  });
  const [isSavingTeamEdit, setIsSavingTeamEdit] = useState(false);

  // Hurtig hold-opretter
  const [isQuickTeamOpen, setIsQuickTeamOpen] = useState(false);
  const [quickAgeGroups, setQuickAgeGroups] = useState<string[]>([]);
  const [quickGender, setQuickGender] = useState<'Male' | 'Female' | 'Mixed'>('Male');
  const [quickLevel, setQuickLevel] = useState('Bredde');
  const [quickSuffix, setQuickSuffix] = useState('');

  useEffect(() => {
    const sorted = sortTeamsByOrder(teams);
    setOrderedTeams(sorted);
    if (selectedTeamId && !sorted.some((t) => t.id === selectedTeamId)) {
      setSelectedTeamId(null);
    }
  }, [teams, selectedTeamId]);

  useEffect(() => {
    setIsCreateTeamOpen(false);
    setIsQuickTeamOpen(false);
    setSelectedTeamId(null);
    setEditingTeamId(null);
    setTeamSortKey('order');
    setTeamSortDir('asc');
  }, [club.id]);

  useEffect(() => {
    if (!canManageUsers) {
      if (isCreateTeamOpen) setIsCreateTeamOpen(false);
      if (isQuickTeamOpen) setIsQuickTeamOpen(false);
      if (editingTeamId) setEditingTeamId(null);
    }
  }, [canManageUsers, isCreateTeamOpen, isQuickTeamOpen, editingTeamId]);

  const canManualReorder = teamSortKey === 'order' && teamSortDir === 'asc';

  const handleSort = (key: TeamSortKey) => {
    if (teamSortKey === key) {
      setTeamSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setTeamSortKey(key);
      setTeamSortDir('asc');
    }
  };

  const displayedTeams = useMemo(() => {
    if (teamSortKey === 'order') {
      return teamSortDir === 'asc' ? orderedTeams : [...orderedTeams].reverse();
    }

    const dir = teamSortDir === 'asc' ? 1 : -1;
    return [...orderedTeams].sort((a, b) => {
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
        return cmp !== 0
          ? cmp * dir
          : (a.name || '').localeCompare(b.name || '', lang);
      }
      if (teamSortKey === 'status') {
        const activeA = a.isActive !== false ? 0 : 1;
        const activeB = b.isActive !== false ? 0 : 1;
        if (activeA !== activeB) return (activeA - activeB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      return 0;
    });
  }, [orderedTeams, teamSortKey, teamSortDir, lang]);

  const handleToggleTeamSelection = (teamId: string) => {
    setSelectedTeamId((prev) => (prev === teamId ? null : teamId));
  };

  const handleStartEditTeam = (team: DTLTeam) => {
    if (!canManageUsers) return;
    setEditingTeamId(team.id);
    setEditTeamForm({
      name: team.name || '',
      ageGroup: team.ageGroup || '',
      gender: (team.gender as 'Male' | 'Female' | 'Mixed') || 'Mixed',
      level: team.level || 'Bredde',
    });
  };

  const handleSaveTeamEdit = async (teamId: string) => {
    if (!canManageUsers || isSavingTeamEdit) return;
    if (!editTeamForm.name.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Holdnavn må ikke være tomt.', 'Team name cannot be empty.'),
      });
      return;
    }

    setIsSavingTeamEdit(true);
    onFeedback(null);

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

      setOrderedTeams((prev) =>
        prev.map((t) => (t.id === teamId ? { ...t, ...updatedFields } : t))
      );
      setEditingTeamId(null);
      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Holdet "${updatedFields.name}" blev opdateret.`,
          `Team "${updatedFields.name}" was updated.`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating team:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme ændringerne på holdet.',
          'Could not save team changes.'
        ),
      });
    } finally {
      setIsSavingTeamEdit(false);
    }
  };

  const handleMoveTeam = async (index: number, direction: 'up' | 'down') => {
    if (!canManageUsers || !canManualReorder) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= orderedTeams.length || isReordering) return;

    const updated = [...orderedTeams];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);

    const withOrder = updated.map((team, idx) => ({
      ...team,
      sortOrder: idx,
    }));

    setOrderedTeams(withOrder);
    setIsReordering(true);

    try {
      const batch = writeBatch(db);
      withOrder.forEach((team, idx) => {
        batch.update(doc(db, 'teams', team.id), { sortOrder: idx });
      });
      await batch.commit();
      await onRefreshData();
    } catch (error) {
      console.error('Error saving team order:', error);
      setOrderedTeams(sortTeamsByOrder(teams));
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme rækkefølgen for holdene.',
          'Could not save the team order.'
        ),
      });
    } finally {
      setIsReordering(false);
    }
  };

  const toggleQuickAgeGroup = (group: string) => {
    setQuickAgeGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const buildQuickTeamName = (ageGroup: string) => {
    const cleanSuffix = quickSuffix.trim();
    return cleanSuffix ? `${ageGroup} ${cleanSuffix}` : ageGroup;
  };

  const handleQuickCreateTeams = async () => {
    if (!canManageUsers) return;

    if (quickAgeGroups.length === 0) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Vælg mindst én årgang først.', 'Select at least one age group first.'),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const existingNames = new Set(
        orderedTeams.map((t) => (t.name || '').trim().toLowerCase())
      );

      const orderedGroups = ageGroupsList.filter((g) => quickAgeGroups.includes(g));
      const teamsCol = collection(db, 'teams');
      const batch = writeBatch(db);

      let createdCount = 0;
      let skippedCount = 0;
      const baseOrder = orderedTeams.length;

      orderedGroups.forEach((ageGroup) => {
        const teamName = buildQuickTeamName(ageGroup);
        if (existingNames.has(teamName.toLowerCase())) {
          skippedCount += 1;
          return;
        }
        const newRef = doc(teamsCol);
        batch.set(newRef, {
          name: teamName,
          ageGroup,
          gender: quickGender,
          level: quickLevel,
          clubId: club.id,
          sortOrder: baseOrder + createdCount,
          isActive: true,
          createdAt: serverTimestamp(),
        });
        createdCount += 1;
      });

      if (createdCount === 0) {
        onFeedback({
          type: 'error',
          text: tx(
            lang,
            'Alle valgte hold findes allerede i klubben.',
            'All selected teams already exist in this club.'
          ),
        });
        setIsSubmitting(false);
        return;
      }

      await batch.commit();

      const skippedTextDa =
        skippedCount > 0 ? ` (${skippedCount} sprunget over, da de allerede findes)` : '';
      const skippedTextEn =
        skippedCount > 0 ? ` (${skippedCount} skipped as they already exist)` : '';

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `${createdCount} hold blev oprettet i ${club.name}${skippedTextDa}.`,
          `${createdCount} teams were created in ${club.name}${skippedTextEn}.`
        ),
      });

      setQuickAgeGroups([]);
      setQuickSuffix('');
      setIsQuickTeamOpen(false);
      await onRefreshData();
    } catch (error) {
      console.error('Error quick-creating teams:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Der skete en fejl under hurtig-oprettelse af hold.',
          'An error occurred while quick-creating teams.'
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateTeam = async () => {
    if (!canManageUsers) return;

    if (!newTeam.name.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Holdnavn er påkrævet.', 'Team name is required.'),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const teamsRef = collection(db, 'teams');
      await addDoc(teamsRef, {
        name: newTeam.name.trim(),
        ageGroup: newTeam.ageGroup,
        gender: newTeam.gender,
        level: newTeam.level,
        clubId: club.id,
        sortOrder: orderedTeams.length,
        isActive: true,
        createdAt: serverTimestamp(),
      });

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Holdet "${newTeam.name}" blev oprettet under klubben.`,
          `Team "${newTeam.name}" was created under the club.`
        ),
      });
      setNewTeam(EMPTY_TEAM_FORM);
      setIsCreateTeamOpen(false);
      await onRefreshData();
    } catch (error) {
      console.error('Error creating team:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Der skete en fejl. Kunne ikke oprette holdet.',
          'Error. Could not create team.'
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderSortHeader = (key: TeamSortKey, label: string) => {
    const isActive = teamSortKey === key;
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

  const orderedQuickPreview = ageGroupsList
    .filter((g) => quickAgeGroups.includes(g))
    .map(buildQuickTeamName);

  return (
    <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
      <div
        className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
      >
        <div>
          <span className={UI_CLASSES.label}>
            {tx(lang, 'Klubstruktur', 'Club Structure')}
          </span>
          <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
            {tx(lang, `Hold i ${club.name}`, `Teams in ${club.name}`)} ({orderedTeams.length})
          </h3>
          <p className="text-[10px] text-neutral-500 mt-0.5">
            {tx(
              lang,
              'Klik på et hold for at se spillere, teknisk stab og øvrig stab',
              'Click a team to view players, technical staff and other staff'
            )}
          </p>
        </div>

        {canManageUsers && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsCreateTeamOpen((prev) => !prev);
                setIsQuickTeamOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-orange-500 hover:text-orange-600 text-[10px] font-black uppercase tracking-wider text-neutral-900 transition-colors cursor-pointer"
            >
              {isCreateTeamOpen ? (
                <X className="w-3.5 h-3.5 text-orange-500" />
              ) : (
                <Plus className="w-3.5 h-3.5 text-orange-500" strokeWidth={3} />
              )}
              <span>
                {isCreateTeamOpen
                  ? tx(lang, 'Luk', 'Close')
                  : tx(lang, 'Opret Hold', 'Create Team')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsQuickTeamOpen((prev) => !prev);
                setIsCreateTeamOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                isQuickTeamOpen
                  ? 'bg-orange-500 text-white hover:bg-orange-600'
                  : 'bg-black text-white hover:bg-neutral-900'
              }`}
            >
              {isQuickTeamOpen ? (
                <X className="w-3.5 h-3.5" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-orange-500" />
              )}
              <span>
                {isQuickTeamOpen
                  ? tx(lang, 'Luk Hurtig-opretter', 'Close Quick Creator')
                  : tx(lang, 'Hurtig-opret flere hold', 'Quick Create Teams')}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* HURTIG HOLD-OPRETTER PANEL */}
      {isQuickTeamOpen && canManageUsers && (
        <div
          className={`border-b border-neutral-200 bg-neutral-950 text-white ${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-neutral-800">
            <div>
              <div className="text-[9px] font-bold text-orange-500 uppercase tracking-wider">
                {tx(lang, '1-kliks Holdstruktur', '1-Click Team Setup')}
              </div>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                {tx(
                  lang,
                  'Vælg en skabelon eller klik på de årgange, der skal oprettes på én gang.',
                  'Pick a preset or toggle the age groups you want to create in one batch.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEAM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setQuickAgeGroups(preset.groups)}
                  className="px-2.5 py-1 rounded-md border border-neutral-700 bg-neutral-900 hover:border-orange-500 hover:text-orange-500 text-[9px] font-bold uppercase tracking-wider text-neutral-200 transition-colors cursor-pointer"
                >
                  {isEn ? preset.labelEn : preset.labelDa}
                </button>
              ))}
              {quickAgeGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuickAgeGroups([])}
                  className="px-2 py-1 rounded-md border border-neutral-800 text-[9px] font-bold uppercase tracking-wider text-neutral-400 hover:text-white transition-colors cursor-pointer"
                >
                  {tx(lang, 'Ryd', 'Clear')}
                </button>
              )}
            </div>
          </div>

          <div>
            <span className="text-[9px] font-bold text-neutral-400 uppercase tracking-tight block mb-2">
              {tx(lang, 'Vælg årgange', 'Select age groups')} ({quickAgeGroups.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ageGroupsList.map((group) => {
                const isSelected = quickAgeGroups.includes(group);
                return (
                  <button
                    key={group}
                    type="button"
                    onClick={() => toggleQuickAgeGroup(group)}
                    className={`px-2.5 py-1 rounded-md border text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-orange-500 border-orange-500 text-white shadow-sm'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-orange-500 hover:text-white'
                    }`}
                  >
                    {group}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`grid grid-cols-1 sm:grid-cols-3 ${GLOBAL_SPACING.grid}`}>
            <div>
              <label className="text-[9px] font-bold text-neutral-400 uppercase mb-1 block tracking-tight">
                {tx(lang, 'Køn for valgte hold', 'Gender for selected teams')}
              </label>
              <select
                className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-orange-500"
                value={quickGender}
                onChange={(e) =>
                  setQuickGender(e.target.value as 'Male' | 'Female' | 'Mixed')
                }
              >
                <option value="Male">{tx(lang, 'Drenge/Herrer', 'Boys / Men')}</option>
                <option value="Female">{tx(lang, 'Piger/Kvinder', 'Girls / Women')}</option>
                <option value="Mixed">{tx(lang, 'Blandet', 'Mixed')}</option>
              </select>
            </div>
            <div>
              <label className="text-[9px] font-bold text-neutral-400 uppercase mb-1 block tracking-tight">
                {tx(lang, 'Niveau', 'Level')}
              </label>
              <select
                className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-orange-500"
                value={quickLevel}
                onChange={(e) => setQuickLevel(e.target.value)}
              >
                <option value="Elite">Elite</option>
                <option value="Performance">Performance</option>
                <option value="Bredde">{tx(lang, 'Bredde', 'Grassroots')}</option>
              </select>
            </div>
            <div>
              <label className="text-[9px] font-bold text-neutral-400 uppercase mb-1 block tracking-tight">
                {tx(lang, 'Navne-tillæg (Valgfrit)', 'Name Suffix (Optional)')}
              </label>
              <input
                type="text"
                className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2.5 py-1.5 text-xs font-medium text-white placeholder:text-neutral-500 focus:outline-none focus:border-orange-500"
                placeholder={tx(lang, 'F.eks. Drenge, Piger, Elite', 'e.g. Boys, Girls, Elite')}
                value={quickSuffix}
                onChange={(e) => setQuickSuffix(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-neutral-800">
            <div className="text-[11px] text-neutral-300">
              {orderedQuickPreview.length > 0 ? (
                <>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400 mr-2">
                    {tx(lang, 'Opretter:', 'Will create:')}
                  </span>
                  <span className="font-bold text-white">
                    {orderedQuickPreview.join(', ')}
                  </span>
                </>
              ) : (
                <span className="text-neutral-500">
                  {tx(lang, 'Ingen årgange valgt endnu.', 'No age groups selected yet.')}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleQuickCreateTeams}
              disabled={isSubmitting || quickAgeGroups.length === 0}
              className="bg-orange-500 hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-wider py-2 px-4 rounded-md transition-colors shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              {isSubmitting
                ? tx(lang, 'Opretter hold...', 'Creating teams...')
                : tx(
                    lang,
                    `Opret ${quickAgeGroups.length} valgte hold`,
                    `Create ${quickAgeGroups.length} selected teams`
                  )}
            </button>
          </div>
        </div>
      )}

      {/* OPRET ENKELT HOLD PANEL */}
      {isCreateTeamOpen && canManageUsers && (
        <div className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}>
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 items-end ${GLOBAL_SPACING.grid}`}
          >
            <div>
              <label className={UI_CLASSES.label}>
                {tx(lang, 'Holdnavn *', 'Team Name *')}
              </label>
              <input
                type="text"
                className={UI_CLASSES.input}
                placeholder={tx(lang, 'F.eks. U17 Elite', 'e.g. U17 Elite')}
                value={newTeam.name}
                onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })}
              />
            </div>
            <div>
              <label className={UI_CLASSES.label}>{tx(lang, 'Årgang', 'Age Group')}</label>
              <select
                className={UI_CLASSES.select}
                value={newTeam.ageGroup}
                onChange={(e) => setNewTeam({ ...newTeam, ageGroup: e.target.value })}
              >
                <option value="">{tx(lang, 'Vælg årgang', 'Select age group')}</option>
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
                value={newTeam.gender}
                onChange={(e) => setNewTeam({ ...newTeam, gender: e.target.value })}
              >
                <option value="Male">{tx(lang, 'Drenge/Herrer', 'Boys / Men')}</option>
                <option value="Female">{tx(lang, 'Piger/Kvinder', 'Girls / Women')}</option>
                <option value="Mixed">{tx(lang, 'Blandet', 'Mixed')}</option>
              </select>
            </div>
            <div>
              <label className={UI_CLASSES.label}>{tx(lang, 'Niveau', 'Level')}</label>
              <select
                className={UI_CLASSES.select}
                value={newTeam.level}
                onChange={(e) => setNewTeam({ ...newTeam, level: e.target.value })}
              >
                <option value="Elite">Elite</option>
                <option value="Performance">Performance</option>
                <option value="Bredde">{tx(lang, 'Bredde', 'Grassroots')}</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleCreateTeam}
              disabled={isSubmitting}
              className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-2 px-3 rounded-md transition-colors w-full flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3 h-3 text-orange-500" strokeWidth={3} />
              {tx(lang, 'Opret Hold', 'Create Team')}
            </button>
          </div>
        </div>
      )}

      {/* HOLD-TABEL */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-neutral-200">
          <thead className="bg-neutral-50">
            <tr>
              <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold w-28`}>
                {renderSortHeader('order', tx(lang, 'Rækkefølge', 'Order'))}
              </th>
              <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                {renderSortHeader('name', tx(lang, 'Holdnavn', 'Team Name'))}
              </th>
              <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                {renderSortHeader('ageGroup', tx(lang, 'Årgang & Køn', 'Age & Gender'))}
              </th>
              <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                {renderSortHeader('level', tx(lang, 'Niveau', 'Level'))}
              </th>
              <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                {renderSortHeader('status', 'Status')}
              </th>
              {canManageUsers && (
                <th
                  className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Handling', 'Action')}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 bg-white">
            {displayedTeams.map((team, index) => {
              const isEditing = editingTeamId === team.id;
              const isSelected = selectedTeamId === team.id;

              return (
                <React.Fragment key={team.id}>
                  <tr
                    onClick={() => {
                      if (!isEditing) handleToggleTeamSelection(team.id);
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
                        {canManageUsers && (
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleMoveTeam(index, 'up')}
                              disabled={
                                index === 0 || isReordering || isEditing || !canManualReorder
                              }
                              aria-label={tx(lang, 'Flyt op', 'Move up')}
                              title={tx(lang, 'Flyt op', 'Move up')}
                              className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:border-orange-500 hover:text-orange-600 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              <ChevronUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveTeam(index, 'down')}
                              disabled={
                                index === displayedTeams.length - 1 ||
                                isReordering ||
                                isEditing ||
                                !canManualReorder
                              }
                              aria-label={tx(lang, 'Flyt ned', 'Move down')}
                              title={tx(lang, 'Flyt ned', 'Move down')}
                              className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:border-orange-500 hover:text-orange-600 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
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
                          placeholder={tx(lang, 'Holdnavn *', 'Team Name *')}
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
                              setEditTeamForm({ ...editTeamForm, ageGroup: e.target.value })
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
                            <option value="Female">{tx(lang, 'Piger', 'Female')}</option>
                            <option value="Mixed">{tx(lang, 'Blandet', 'Mixed')}</option>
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
                          <option value="Bredde">{tx(lang, 'Bredde', 'Grassroots')}</option>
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

                    {canManageUsers && (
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
                              title={tx(lang, 'Rediger hold', 'Edit team')}
                              aria-label={tx(lang, 'Rediger hold', 'Edit team')}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 text-orange-500" />
                              {tx(lang, 'Rediger', 'Edit')}
                            </button>
                            {team.isActive !== false ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteConfirm({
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
                                onClick={() => onRestoreItem('team', team.id)}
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
                                    type: 'team',
                                    id: team.id,
                                    name: team.name,
                                    mode: 'permanent',
                                  })
                                }
                                title={tx(lang, 'Slet hold permanent', 'Delete team permanently')}
                                aria-label={tx(
                                  lang,
                                  'Slet hold permanent',
                                  'Delete team permanently'
                                )}
                                className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>

                  {isSelected && (
                    <tr className="bg-neutral-50">
                      <td colSpan={canManageUsers ? 6 : 5} className={GLOBAL_SPACING.card}>
                        <TeamRosterPanel
                          team={team}
                          allTeams={orderedTeams}
                          clubUsers={clubUsers}
                          lang={lang}
                          canManageUsers={canManageUsers}
                          onClose={() => setSelectedTeamId(null)}
                          onSelectProfileUser={onSelectProfileUser}
                          onFeedback={onFeedback}
                          onRefreshData={onRefreshData}
                        />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {displayedTeams.length === 0 && (
              <tr>
                <td
                  colSpan={canManageUsers ? 6 : 5}
                  className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                >
                  {tx(
                    lang,
                    'Ingen hold oprettet under denne klub endnu.',
                    'No teams created under this club yet.'
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}