// components/super-admin/ClubDetailView.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Building2,
  Shield,
  ShieldCheck,
  Users,
  UserCog,
  Plug,
  CreditCard,
  Pencil,
  Camera,
  Trash2,
  X,
  Save,
} from 'lucide-react';
import {
  UserRole,
  DTLClub,
  DTLTeam,
  DTLUser,
} from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import {
  GLOBAL_SPACING,
  ageGroupsList,
  federationsList,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getCountryName,
  getStatusBadge,
  getEffectiveDtlPermissions,
} from './superAdminConfig';
import ClubOverviewTab from './club-detail/ClubOverviewTab';
import ClubTeamsTab from './club-detail/ClubTeamsTab';
import ClubUsersTab from './club-detail/ClubUsersTab';
import ClubIntegrationsTab, {
  extractClubProviders,
} from './club-detail/ClubIntegrationsTab';
import BillingAndModulesPanel from './BillingAndModulesPanel';

export type ClubSubTab =
  | 'overview'
  | 'teams'
  | 'players'
  | 'staff'
  | 'integrations'
  | 'billing';

interface ClubDetailViewProps {
  club: DTLClub;
  teams: DTLTeam[];
  clubUsers: DTLUser[];
  lang: string;
  canManageClubs: boolean;
  canManageUsers: boolean;
  canManageSubscription: boolean;
  initialSubTab?: ClubSubTab;
  backLabel?: string;
  onBack: () => void;
  onSelectProfileUser: (user: DTLUser) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreItem: (type: 'team' | 'user', id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

const PLAYER_ROLES: UserRole[] = [UserRole.Player, UserRole.ExternalPlayer];

const sortTeams = (list: DTLTeam[]): DTLTeam[] => {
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

export default function ClubDetailView({
  club,
  teams,
  clubUsers,
  lang,
  canManageClubs,
  canManageUsers,
  canManageSubscription,
  initialSubTab = 'overview',
  backLabel,
  onBack,
  onSelectProfileUser,
  onDeleteConfirm,
  onRestoreItem,
  onFeedback,
  onRefreshData,
}: ClubDetailViewProps) {
  const router = useRouter();
  const { user: currentUser, startClubSupportSession } = useUser();
  const effectivePermissions = useMemo(
    () => getEffectiveDtlPermissions(currentUser),
    [currentUser]
  );

  const canDeletePermanently = effectivePermissions.canDeleteDataPermanently;
  const canImpersonate = effectivePermissions.canImpersonateUsers;
  const canEditIntegrations =
    canManageClubs || effectivePermissions.canManageAPIGateway;
  const canEditAi = canManageClubs || effectivePermissions.canManageAICenter;
  const canEditOverview = canManageClubs || canManageSubscription;
  const canViewBilling =
    canManageClubs || canManageSubscription || effectivePermissions.canViewFinances;
  const canEditBilling =
    canManageClubs || canManageSubscription || effectivePermissions.canViewFinances;

  const [activeSubTab, setActiveSubTab] = useState<ClubSubTab>(initialSubTab);

  // Redigeringstilstand for klubprofil & logo
  const [isEditingClub, setIsEditingClub] = useState(false);
  const [isSavingClubProfile, setIsSavingClubProfile] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string>(club.logoUrl || '');
  const [removeLogo, setRemoveLogo] = useState(false);

  useEffect(() => {
    setLogoFile(null);
    setLogoPreview(club.logoUrl || '');
    setRemoveLogo(false);
    setIsEditingClub(false);
  }, [club.id, club.logoUrl]);

  useEffect(() => {
    setActiveSubTab(initialSubTab);
  }, [club.id, initialSubTab]);

  useEffect(() => {
    if (!canViewBilling && activeSubTab === 'billing') {
      setActiveSubTab('overview');
    }
  }, [canViewBilling, activeSubTab]);

  const sortedTeams = useMemo(() => sortTeams(teams), [teams]);

  const playerUsers = useMemo(
    () => clubUsers.filter((u) => PLAYER_ROLES.includes(u.role)),
    [clubUsers]
  );

  const staffUsers = useMemo(
    () => clubUsers.filter((u) => !PLAYER_ROLES.includes(u.role)),
    [clubUsers]
  );

  const providersCount = useMemo(
    () => extractClubProviders(club).length,
    [club]
  );

  const federationName = useMemo(() => {
    const fedId = club.tenantConfig?.parentFederationId;
    if (!fedId) return null;
    const found = federationsList.find((f) => f.id === fedId);
    return found ? found.name : fedId;
  }, [club.tenantConfig?.parentFederationId]);

  const handleLogoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isEditingClub || !canManageClubs) return;
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file));
      setRemoveLogo(false);
    }
  };

  const handleRemoveLogo = () => {
    if (!isEditingClub || !canManageClubs) return;
    setLogoFile(null);
    setLogoPreview('');
    setRemoveLogo(true);
  };

  const handleCancelClubEdit = () => {
    setIsEditingClub(false);
    setLogoFile(null);
    setLogoPreview(club.logoUrl || '');
    setRemoveLogo(false);
  };

  const handleOpenSupportView = () => {
    if (!canImpersonate) return;
    startClubSupportSession({
      id: club.id,
      name: club.name,
      subscriptionLevel: club.subscriptionLevel,
    });
    router.push(`/${lang}/club`);
  };

  const subTabs: {
    id: ClubSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    {
      id: 'overview',
      label: tx(lang, 'Overblik & Kontakter', 'Overview & Contacts'),
      icon: Building2,
    },
    {
      id: 'teams',
      label: tx(lang, 'Hold', 'Teams'),
      icon: Shield,
      count: sortedTeams.length,
    },
    {
      id: 'players',
      label: tx(lang, 'Spillere', 'Players'),
      icon: Users,
      count: playerUsers.length,
    },
    {
      id: 'staff',
      label: tx(lang, 'Trænere & Ledere', 'Coaches & Staff'),
      icon: UserCog,
      count: staffUsers.length,
    },
    {
      id: 'integrations',
      label: tx(lang, 'Integrationer & Branding', 'Integrations & Branding'),
      icon: Plug,
      count: providersCount > 0 ? providersCount : undefined,
    },
    ...(canViewBilling
      ? [
          {
            id: 'billing' as ClubSubTab,
            label: tx(lang, 'Økonomi & Moduler', 'Billing & Modules'),
            icon: CreditCard,
          },
        ]
      : []),
  ];

  return (
    <div className={GLOBAL_SPACING.stack}>
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[10px] 2xl:text-xs font-bold uppercase tracking-wider text-neutral-500 hover:text-orange-600 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {backLabel || tx(lang, 'Tilbage til alle klubber', 'Back to all clubs')}
        </button>
      </div>

      {/* KLUB HEADER KORT */}
      <div
        className={`bg-white rounded-lg border border-neutral-200 flex flex-col lg:flex-row items-start lg:items-center justify-between ${GLOBAL_SPACING.grid} ${GLOBAL_SPACING.card}`}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative h-20 w-20 bg-white p-1.5 rounded-xl flex items-center justify-center overflow-hidden border border-neutral-200 shrink-0">
            {logoPreview ? (
              <img
                src={logoPreview}
                alt={club.name}
                className="h-full w-full object-contain"
              />
            ) : (
              <span className="text-base font-black text-neutral-500">
                {club.name ? club.name.substring(0, 2).toUpperCase() : 'DT'}
              </span>
            )}

            {isEditingClub && canManageClubs && (
              <div className="absolute inset-x-0 bottom-0 bg-black/80 text-white py-1 px-1 flex items-center justify-center gap-1.5">
                <label
                  title={tx(lang, 'Skift logo', 'Change logo')}
                  className="inline-flex items-center gap-0.5 text-[8px] font-black uppercase tracking-wider hover:text-orange-400 cursor-pointer"
                >
                  <Camera className="w-2.5 h-2.5" />
                  <span>{tx(lang, 'Logo', 'Logo')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoSelect}
                    className="hidden"
                  />
                </label>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    title={tx(lang, 'Fjern logo', 'Remove logo')}
                    className="text-neutral-300 hover:text-orange-400 cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base 2xl:text-lg font-black uppercase tracking-wider text-neutral-900 truncate">
                {club.name}
              </h2>
              <span
                className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                  club.isActive
                )}`}
              >
                {club.isActive !== false
                  ? tx(lang, 'Aktiv', 'Active')
                  : tx(lang, 'Inaktiv', 'Inactive')}
              </span>
              <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                {club.subscriptionLevel}
              </span>
            </div>
            <p className="text-xs text-neutral-500 truncate mt-1">
              {[
                getCountryName(club.country, lang),
                federationName,
                club.foundedYear ? `${tx(lang, 'Stiftet', 'Est.')} ${club.foundedYear}` : null,
                `${sortedTeams.length} ${tx(lang, 'hold', 'teams')}`,
                `${playerUsers.length} ${tx(lang, 'spillere', 'players')}`,
                `${staffUsers.length} ${tx(lang, 'stab', 'staff')}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>

        {/* HANDLINGER: KUN SUPPORT & REDIGER/GEM/ANNULLER */}
        <div
          className={`flex flex-wrap items-center ${GLOBAL_SPACING.grid} w-full lg:w-auto justify-start lg:justify-end shrink-0`}
        >
          {canImpersonate && !isEditingClub && (
            <button
              type="button"
              onClick={handleOpenSupportView}
              title={tx(
                lang,
                'Åbn klubben i Zero-Trust Support-visning (persondata sløret fra start)',
                'Open club in Zero-Trust Support View (personal data masked by default)'
              )}
              className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-neutral-900 bg-white hover:bg-black hover:text-white text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span>{tx(lang, 'Åbn som Support', 'Open as Support')}</span>
            </button>
          )}

          {canEditOverview && activeSubTab === 'overview' && (
            !isEditingClub ? (
              <button
                type="button"
                onClick={() => setIsEditingClub(true)}
                className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 text-orange-500" />
                <span>{tx(lang, 'Rediger', 'Edit')}</span>
              </button>
            ) : (
              <div className={`inline-flex items-center ${GLOBAL_SPACING.grid}`}>
                <button
                  type="button"
                  onClick={handleCancelClubEdit}
                  disabled={isSavingClubProfile}
                  className="h-8 inline-flex items-center gap-1 px-3 rounded-md border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{tx(lang, 'Annuller', 'Cancel')}</span>
                </button>
                <button
                  type="submit"
                  form="club-profile-form"
                  disabled={isSavingClubProfile}
                  className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {isSavingClubProfile
                      ? tx(lang, 'Gemmer...', 'Saving...')
                      : tx(lang, 'Gem', 'Save')}
                  </span>
                </button>
              </div>
            )
          )}
        </div>
      </div>

      {/* UNDERFANE-NAVIGATION */}
      <div className="overflow-x-auto no-scrollbar">
        <div className="inline-flex min-w-full sm:min-w-0 bg-neutral-100 rounded-lg p-1 gap-1 border border-neutral-200/80">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] 2xl:text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                    : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-black ${
                      isActive
                        ? 'bg-orange-500 text-white'
                        : 'bg-neutral-200/80 text-neutral-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* AKTIV UNDERFANE */}
      {activeSubTab === 'overview' && (
        <ClubOverviewTab
          club={club}
          clubUsers={clubUsers}
          lang={lang}
          canManageClubs={canManageClubs}
          canManageSubscription={canManageSubscription}
          isEditingClub={isEditingClub}
          logoFile={logoFile}
          removeLogo={removeLogo}
          onFinishClubEdit={handleCancelClubEdit}
          onFeedback={onFeedback}
          onRefreshData={onRefreshData}
          onSavingStateChange={setIsSavingClubProfile}
        />
      )}

      {activeSubTab === 'teams' && (
        <ClubTeamsTab
          club={club}
          teams={sortedTeams}
          clubUsers={clubUsers}
          lang={lang}
          canManageUsers={canManageUsers}
          canDeletePermanently={canDeletePermanently}
          onSelectProfileUser={onSelectProfileUser}
          onDeleteConfirm={onDeleteConfirm}
          onRestoreItem={onRestoreItem}
          onFeedback={onFeedback}
          onRefreshData={onRefreshData}
        />
      )}

      {activeSubTab === 'players' && (
        <ClubUsersTab
          kind="players"
          club={club}
          teams={sortedTeams}
          users={playerUsers}
          lang={lang}
          canManageUsers={canManageUsers}
          canDeletePermanently={canDeletePermanently}
          onSelectProfileUser={onSelectProfileUser}
          onDeleteConfirm={onDeleteConfirm}
          onRestoreItem={onRestoreItem}
          onFeedback={onFeedback}
          onRefreshData={onRefreshData}
        />
      )}

      {activeSubTab === 'staff' && (
        <ClubUsersTab
          kind="staff"
          club={club}
          teams={sortedTeams}
          users={staffUsers}
          lang={lang}
          canManageUsers={canManageUsers}
          canDeletePermanently={canDeletePermanently}
          onSelectProfileUser={onSelectProfileUser}
          onDeleteConfirm={onDeleteConfirm}
          onRestoreItem={onRestoreItem}
          onFeedback={onFeedback}
          onRefreshData={onRefreshData}
        />
      )}

      {activeSubTab === 'integrations' && (
        <ClubIntegrationsTab
          club={club}
          lang={lang}
          canManageClubs={canManageClubs}
          canEditIntegrations={canEditIntegrations}
          canEditAi={canEditAi}
          onFeedback={onFeedback}
          onRefreshData={onRefreshData}
        />
      )}

      {activeSubTab === 'billing' && canViewBilling && (
        <BillingAndModulesPanel
          entityType="club"
          entityId={club.id}
          entityName={club.name}
          subscriptionLevel={club.subscriptionLevel}
          billing={club.billing}
          moduleAccess={club.moduleAccess}
          createdAt={club.createdAt}
          lang={lang}
          canEdit={canEditBilling}
          onFeedback={onFeedback}
          onRefreshData={onRefreshData}
        />
      )}
    </div>
  );
}