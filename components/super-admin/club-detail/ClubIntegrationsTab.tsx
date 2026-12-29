// components/super-admin/club-detail/ClubIntegrationsTab.tsx
'use client';

import React, { useState, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Plug,
  Palette,
  Save,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { DTLClub } from '@/lib/server/data';
import { db } from '@/firebase/config';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  FeedbackMessage,
  tx,
} from '../superAdminConfig';

export type IntegrationCategory = 'video' | 'gps' | 'scouting' | 'import';
export type ClubAiAccessMode = 'plan' | 'enabled' | 'disabled';

export interface ClubIntegrationProvider {
  id: string;
  category: IntegrationCategory;
  name: string;
  status: 'active' | 'pending';
  referenceId?: string;
}

interface ClubIntegrationsTabProps {
  club: DTLClub;
  lang: string;
  canManageClubs: boolean;
  canEditIntegrations: boolean;
  canEditAi: boolean;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

const DTL_DEFAULT_PRIMARY_COLOR = '#000000';
const DTL_DEFAULT_SECONDARY_COLOR = '#f97316';
const CUSTOM_PROVIDER_VALUE = '__custom__';

const INTEGRATION_CATALOG: Record<
  IntegrationCategory,
  { labelDa: string; labelEn: string; providers: string[] }
> = {
  video: {
    labelDa: 'Video',
    labelEn: 'Video',
    providers: ['Veo', 'Spiideo', 'Hudl', 'Pixellot', 'XPS Sideline', 'Trace'],
  },
  gps: {
    labelDa: 'GPS / Fysisk',
    labelEn: 'GPS / Physical',
    providers: [
      'Catapult',
      'Next11',
      'STATSports',
      'Polar',
      'Playermaker',
      'PlayerTek',
      'Oliver',
      'KINEXON',
    ],
  },
  scouting: {
    labelDa: 'Scouting & Data',
    labelEn: 'Scouting & Data',
    providers: ['Wyscout', 'StatsBomb', 'Opta', 'SkillCorner', 'TransferRoom'],
  },
  import: {
    labelDa: 'Universal Import',
    labelEn: 'Universal Import',
    providers: ['XML (Hudl / Sportscode)', 'CSV / Excel'],
  },
};

export const extractClubProviders = (club: DTLClub): ClubIntegrationProvider[] => {
  const raw = club.integrations as any;
  if (Array.isArray(raw?.providers)) {
    return raw.providers;
  }

  const migrated: ClubIntegrationProvider[] = [];
  if (raw?.veoEnabled) {
    migrated.push({ id: 'legacy-veo', category: 'video', name: 'Veo', status: 'active' });
  }
  if (raw?.wyscoutEnabled) {
    migrated.push({
      id: 'legacy-wyscout',
      category: 'scouting',
      name: 'Wyscout',
      status: 'active',
      referenceId: raw?.wyscoutApiKeyId || '',
    });
  }
  if (raw?.catapultEnabled) {
    migrated.push({
      id: 'legacy-catapult',
      category: 'gps',
      name: 'Catapult',
      status: 'active',
    });
  }
  if (raw?.next11Enabled) {
    migrated.push({
      id: 'legacy-next11',
      category: 'gps',
      name: 'Next11',
      status: 'active',
    });
  }
  return migrated;
};

const hasCustomClubColors = (club: DTLClub): boolean => {
  const tenant = club.tenantConfig as any;
  if (typeof tenant?.useCustomBranding === 'boolean') {
    return tenant.useCustomBranding;
  }
  const primary = (tenant?.primaryColorHex || '').toLowerCase();
  const secondary = (tenant?.secondaryColorHex || '').toLowerCase();
  return (
    (primary !== '' && primary !== DTL_DEFAULT_PRIMARY_COLOR) ||
    (secondary !== '' && secondary !== DTL_DEFAULT_SECONDARY_COLOR)
  );
};

export default function ClubIntegrationsTab({
  club,
  lang,
  canManageClubs,
  canEditIntegrations,
  canEditAi,
  onFeedback,
  onRefreshData,
}: ClubIntegrationsTabProps) {
  const isEn = lang === 'en';
  const canEditAny = canEditIntegrations || canEditAi || canManageClubs;

  const [providers, setProviders] = useState<ClubIntegrationProvider[]>(() =>
    extractClubProviders(club)
  );
  const [newProviderCategory, setNewProviderCategory] =
    useState<IntegrationCategory>('video');
  const [newProviderChoice, setNewProviderChoice] = useState<string>(
    INTEGRATION_CATALOG.video.providers[0]
  );
  const [customProviderName, setCustomProviderName] = useState('');
  const [newProviderRefId, setNewProviderRefId] = useState('');

  const [useCustomBranding, setUseCustomBranding] = useState<boolean>(() =>
    hasCustomClubColors(club)
  );
  const [primaryColorHex, setPrimaryColorHex] = useState<string>(
    club.tenantConfig?.primaryColorHex || DTL_DEFAULT_PRIMARY_COLOR
  );
  const [secondaryColorHex, setSecondaryColorHex] = useState<string>(
    club.tenantConfig?.secondaryColorHex || DTL_DEFAULT_SECONDARY_COLOR
  );
  const [aiAccessMode, setAiAccessMode] = useState<ClubAiAccessMode>(
    ((club.aiSettings as any)?.accessMode as ClubAiAccessMode) || 'plan'
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setProviders(extractClubProviders(club));
    setUseCustomBranding(hasCustomClubColors(club));
    setPrimaryColorHex(club.tenantConfig?.primaryColorHex || DTL_DEFAULT_PRIMARY_COLOR);
    setSecondaryColorHex(
      club.tenantConfig?.secondaryColorHex || DTL_DEFAULT_SECONDARY_COLOR
    );
    setAiAccessMode(((club.aiSettings as any)?.accessMode as ClubAiAccessMode) || 'plan');
  }, [club]);

  const handleProviderCategoryChange = (nextCat: IntegrationCategory) => {
    setNewProviderCategory(nextCat);
    setNewProviderChoice(INTEGRATION_CATALOG[nextCat].providers[0]);
    setCustomProviderName('');
  };

  const handleAddProvider = () => {
    if (!canEditIntegrations) return;

    const resolvedName =
      newProviderChoice === CUSTOM_PROVIDER_VALUE
        ? customProviderName.trim()
        : newProviderChoice;

    if (!resolvedName) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Skriv navnet på udbyderen før du tilføjer.',
          'Please enter the provider name before adding.'
        ),
      });
      return;
    }

    const alreadyExists = providers.some(
      (p) =>
        p.category === newProviderCategory &&
        p.name.trim().toLowerCase() === resolvedName.toLowerCase()
    );

    if (alreadyExists) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          `"${resolvedName}" er allerede tilføjet under denne kategori.`,
          `"${resolvedName}" is already added under this category.`
        ),
      });
      return;
    }

    const cleanRef = newProviderRefId.trim();
    const nextItem: ClubIntegrationProvider = {
      id: `prov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category: newProviderCategory,
      name: resolvedName,
      status: cleanRef || newProviderCategory === 'import' ? 'active' : 'pending',
      referenceId: cleanRef,
    };

    setProviders((prev) => [...prev, nextItem]);
    setCustomProviderName('');
    setNewProviderRefId('');
    onFeedback(null);
  };

  const handleToggleProviderStatus = (providerId: string) => {
    if (!canEditIntegrations) return;
    setProviders((prev) =>
      prev.map((p) =>
        p.id === providerId
          ? { ...p, status: p.status === 'active' ? 'pending' : 'active' }
          : p
      )
    );
  };

  const handleRemoveProvider = (providerId: string) => {
    if (!canEditIntegrations) return;
    setProviders((prev) => prev.filter((p) => p.id !== providerId));
  };

  const handleResetToDtlColors = () => {
    if (!canManageClubs) return;
    setPrimaryColorHex(DTL_DEFAULT_PRIMARY_COLOR);
    setSecondaryColorHex(DTL_DEFAULT_SECONDARY_COLOR);
    setUseCustomBranding(false);
  };

  const handleSave = async () => {
    if (!canEditAny || isSaving) return;

    setIsSaving(true);
    onFeedback(null);

    try {
      const payload: Record<string, any> = {
        updatedAt: serverTimestamp(),
      };

      if (canEditIntegrations) {
        const hasActiveName = (needle: string) =>
          providers.some(
            (p) => p.status === 'active' && p.name.toLowerCase().includes(needle)
          );
        const wyscoutEntry = providers.find((p) =>
          p.name.toLowerCase().includes('wyscout')
        );

        payload.integrations = {
          ...(club.integrations || {}),
          providers,
          veoEnabled: hasActiveName('veo'),
          wyscoutEnabled: hasActiveName('wyscout'),
          catapultEnabled: hasActiveName('catapult'),
          next11Enabled: hasActiveName('next11'),
          wyscoutApiKeyId: wyscoutEntry?.referenceId || '',
        };
      }

      if (canManageClubs) {
        payload.tenantConfig = {
          ...(club.tenantConfig || {}),
          useCustomBranding,
          primaryColorHex: useCustomBranding
            ? primaryColorHex || DTL_DEFAULT_PRIMARY_COLOR
            : DTL_DEFAULT_PRIMARY_COLOR,
          secondaryColorHex: useCustomBranding
            ? secondaryColorHex || DTL_DEFAULT_SECONDARY_COLOR
            : DTL_DEFAULT_SECONDARY_COLOR,
        };
      }

      if (canEditAi) {
        payload.aiSettings = {
          ...(club.aiSettings || {}),
          accessMode: aiAccessMode,
        };
      }

      await updateDoc(doc(db, 'clubs', club.id), payload);

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Integrationer & branding for "${club.name}" er gemt.`,
          `Integrations & branding for "${club.name}" have been saved.`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error saving integrations and branding:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme integrationer og branding.',
          'Could not save integrations and branding.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const previewPrimaryColor = useCustomBranding
    ? primaryColorHex
    : DTL_DEFAULT_PRIMARY_COLOR;
  const previewSecondaryColor = useCustomBranding
    ? secondaryColorHex
    : DTL_DEFAULT_SECONDARY_COLOR;

  const isNonDefaultColors =
    useCustomBranding ||
    primaryColorHex.toLowerCase() !== DTL_DEFAULT_PRIMARY_COLOR ||
    secondaryColorHex.toLowerCase() !== DTL_DEFAULT_SECONDARY_COLOR;

  return (
    <div className={GLOBAL_SPACING.stack}>
      {/* 1. EKSTERNE SYSTEMER & UDBYDERE (DYNAMISK KATALOG) */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Åbent Økosystem', 'Open Ecosystem')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
              <Plug className="w-3.5 h-3.5 text-orange-500" />
              {tx(
                lang,
                'Video, GPS & Scouting-integrationer',
                'Video, GPS & Scouting Integrations'
              )}
            </h3>
          </div>
          <span className="self-start sm:self-auto text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-neutral-900 text-orange-500">
            {providers.filter((p) => p.status === 'active').length} / {providers.length}{' '}
            {tx(lang, 'Aktive', 'Active')}
          </span>
        </div>

        <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
          {canEditIntegrations && (
            <div
              className={`bg-neutral-50 border border-neutral-200 rounded-lg ${GLOBAL_SPACING.card}`}
            >
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 items-end ${GLOBAL_SPACING.grid}`}
              >
                <div className="lg:col-span-3">
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'Kategori', 'Category')}
                  </label>
                  <select
                    className={UI_CLASSES.select}
                    value={newProviderCategory}
                    onChange={(e) =>
                      handleProviderCategoryChange(e.target.value as IntegrationCategory)
                    }
                  >
                    {(Object.keys(INTEGRATION_CATALOG) as IntegrationCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {isEn
                          ? INTEGRATION_CATALOG[cat].labelEn
                          : INTEGRATION_CATALOG[cat].labelDa}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  className={
                    newProviderChoice === CUSTOM_PROVIDER_VALUE
                      ? 'lg:col-span-2'
                      : 'lg:col-span-4'
                  }
                >
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'Udbyder', 'Provider')}
                  </label>
                  <select
                    className={UI_CLASSES.select}
                    value={newProviderChoice}
                    onChange={(e) => setNewProviderChoice(e.target.value)}
                  >
                    {INTEGRATION_CATALOG[newProviderCategory].providers.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    <option value={CUSTOM_PROVIDER_VALUE}>
                      {tx(lang, '+ Anden udbyder...', '+ Other provider...')}
                    </option>
                  </select>
                </div>

                {newProviderChoice === CUSTOM_PROVIDER_VALUE && (
                  <div className="lg:col-span-2">
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Navn på udbyder *', 'Provider Name *')}
                    </label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder={tx(lang, 'F.eks. InStat / Trackman', 'e.g. InStat')}
                      value={customProviderName}
                      onChange={(e) => setCustomProviderName(e.target.value)}
                    />
                  </div>
                )}

                <div className="lg:col-span-3">
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'API / Konto-ID (Valgfrit)', 'API / Account ID (Optional)')}
                  </label>
                  <input
                    type="text"
                    className={`${UI_CLASSES.input} font-mono`}
                    placeholder={tx(lang, 'F.eks. klub-key-123', 'e.g. club-key-123')}
                    value={newProviderRefId}
                    onChange={(e) => setNewProviderRefId(e.target.value)}
                  />
                </div>

                <div className="lg:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddProvider}
                    className="w-full bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-2 px-3 rounded-md transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-orange-500" strokeWidth={3} />
                    {tx(lang, 'Tilføj', 'Add')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {providers.length > 0 ? (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 ${GLOBAL_SPACING.grid}`}
            >
              {providers.map((item) => {
                const catInfo = INTEGRATION_CATALOG[item.category];
                const isActive = item.status === 'active';
                return (
                  <div
                    key={item.id}
                    className={`rounded-lg border flex flex-col justify-between gap-2.5 ${GLOBAL_SPACING.card} ${
                      isActive
                        ? 'bg-neutral-950 border-neutral-800 text-white'
                        : 'bg-neutral-50 border-neutral-200 text-neutral-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={`inline-block text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded mb-1 ${
                            isActive
                              ? 'bg-neutral-800 text-orange-400'
                              : 'bg-white text-neutral-500 border border-neutral-200'
                          }`}
                        >
                          {isEn ? catInfo.labelEn : catInfo.labelDa}
                        </span>
                        <div className="text-xs font-black uppercase tracking-wider truncate">
                          {item.name}
                        </div>
                        {item.referenceId && (
                          <div
                            className={`text-[10px] font-mono mt-0.5 truncate ${
                              isActive ? 'text-neutral-400' : 'text-neutral-500'
                            }`}
                          >
                            ID: {item.referenceId}
                          </div>
                        )}
                      </div>

                      <span
                        className={`text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0 ${
                          isActive
                            ? 'bg-orange-500 text-white'
                            : 'bg-orange-50 text-orange-600 border border-orange-500/30'
                        }`}
                      >
                        {isActive
                          ? tx(lang, 'Aktiv', 'Active')
                          : tx(lang, 'Afventer nøgle', 'Pending key')}
                      </span>
                    </div>

                    {canEditIntegrations && (
                      <div
                        className={`flex items-center justify-between pt-2 border-t ${
                          isActive ? 'border-neutral-800' : 'border-neutral-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleProviderStatus(item.id)}
                          className={`text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                            isActive
                              ? 'text-neutral-300 hover:text-orange-400'
                              : 'text-neutral-700 hover:text-orange-600'
                          }`}
                        >
                          {isActive
                            ? tx(lang, 'Sæt på pause', 'Set pending')
                            : tx(lang, 'Markér som aktiv', 'Mark active')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveProvider(item.id)}
                          className={`inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                            isActive
                              ? 'text-neutral-400 hover:text-orange-500'
                              : 'text-neutral-500 hover:text-orange-600'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                          {tx(lang, 'Fjern', 'Remove')}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50/60 py-5 px-4 text-center">
              <p className="text-xs font-bold text-neutral-600">
                {tx(
                  lang,
                  'Ingen eksterne systemer tilknyttet denne klub endnu.',
                  'No external providers connected to this club yet.'
                )}
              </p>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                {tx(
                  lang,
                  'Tilføj kun de video-, GPS- eller dataværktøjer, klubben faktisk bruger.',
                  'Only add the video, GPS, or data tools this club actually uses.'
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 2. BRANDING (DTL STANDARD VS. WHITE-LABEL + GENDAN DTL-FARVER) */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Visuel Identitet', 'Visual Identity')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-orange-500" />
              {tx(lang, 'Klubfarver & Branding', 'Club Colors & Branding')}
            </h3>
          </div>

          {canManageClubs && isNonDefaultColors && (
            <button
              type="button"
              onClick={handleResetToDtlColors}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-neutral-200 bg-white hover:border-orange-500 hover:text-orange-600 text-[9px] font-bold uppercase tracking-wider text-neutral-700 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 text-orange-500" />
              {tx(lang, 'Gendan DTL-farver', 'Reset to DTL colors')}
            </button>
          )}
        </div>

        <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-100 p-1 rounded-md max-w-md border border-neutral-200/80">
            <button
              type="button"
              disabled={!canManageClubs}
              onClick={() => {
                setUseCustomBranding(false);
                setPrimaryColorHex(DTL_DEFAULT_PRIMARY_COLOR);
                setSecondaryColorHex(DTL_DEFAULT_SECONDARY_COLOR);
              }}
              className={`py-1.5 px-3 rounded text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer disabled:cursor-not-allowed ${
                !useCustomBranding
                  ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {tx(lang, 'Brug DTL Standarddesign', 'Use DTL Default')}
            </button>
            <button
              type="button"
              disabled={!canManageClubs}
              onClick={() => setUseCustomBranding(true)}
              className={`py-1.5 px-3 rounded text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer disabled:cursor-not-allowed ${
                useCustomBranding
                  ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {tx(lang, 'Tilpas Klubfarver (White-Label)', 'Custom Club Colors')}
            </button>
          </div>

          {useCustomBranding && (
            <div className={`grid grid-cols-1 sm:grid-cols-2 max-w-xl ${GLOBAL_SPACING.grid}`}>
              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Primær Klubfarve', 'Primary Club Color')}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    disabled={!canManageClubs}
                    value={primaryColorHex}
                    onChange={(e) => setPrimaryColorHex(e.target.value)}
                    className="h-8 w-10 rounded border border-neutral-200 bg-white p-0.5 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <input
                    type="text"
                    disabled={!canManageClubs}
                    value={primaryColorHex}
                    onChange={(e) => setPrimaryColorHex(e.target.value)}
                    className={`${UI_CLASSES.input} font-mono uppercase`}
                  />
                </div>
              </div>

              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Sekundær Accentfarve', 'Secondary Accent Color')}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    disabled={!canManageClubs}
                    value={secondaryColorHex}
                    onChange={(e) => setSecondaryColorHex(e.target.value)}
                    className="h-8 w-10 rounded border border-neutral-200 bg-white p-0.5 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <input
                    type="text"
                    disabled={!canManageClubs}
                    value={secondaryColorHex}
                    onChange={(e) => setSecondaryColorHex(e.target.value)}
                    className={`${UI_CLASSES.input} font-mono uppercase`}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-neutral-200 overflow-hidden max-w-xl">
            <div
              className="px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
              style={{ backgroundColor: previewPrimaryColor }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                  {club.logoUrl ? (
                    <img
                      src={club.logoUrl}
                      alt={club.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[9px] font-black text-neutral-700">
                      {club.name ? club.name.substring(0, 2).toUpperCase() : 'DT'}
                    </span>
                  )}
                </div>
                <span className="text-xs font-black uppercase tracking-wider text-white truncate">
                  {club.name}
                </span>
              </div>
              <span
                className="px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider text-white shrink-0"
                style={{ backgroundColor: previewSecondaryColor }}
              >
                {useCustomBranding
                  ? tx(lang, 'White-Label', 'White-Label')
                  : tx(lang, 'DTL Standard', 'DTL Default')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. ENKEL AI-ADGANG (KOMPAKT LINJE) */}
      <div
        className={`bg-white rounded-lg border border-neutral-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${GLOBAL_SPACING.card}`}
      >
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-md bg-neutral-950 text-orange-500 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'AI-funktioner for klubben', 'Club AI Access')}
            </div>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              {tx(
                lang,
                `Følger som standard klubbens abonnement (${club.subscriptionLevel}). Overstyr kun ved pilot-aftaler.`,
                `Follows the club subscription (${club.subscriptionLevel}) by default. Override only for pilot clubs.`
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-neutral-100 p-1 rounded-md border border-neutral-200/80 shrink-0">
          {(
            [
              { id: 'plan', label: tx(lang, 'Følger pakke', 'Follow plan') },
              { id: 'enabled', label: tx(lang, 'Pilot: Til', 'Pilot: On') },
              { id: 'disabled', label: tx(lang, 'Slået fra', 'Off') },
            ] as const
          ).map((opt) => {
            const isSelected = aiAccessMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={!canEditAi}
                onClick={() => setAiAccessMode(opt.id)}
                className={`px-2.5 py-1.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer disabled:cursor-not-allowed ${
                  isSelected
                    ? 'bg-black text-orange-500 shadow-sm'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {canEditAny && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-orange-500" />
            {isSaving
              ? tx(lang, 'Gemmer...', 'Saving...')
              : tx(lang, 'Gem Integrationer & Branding', 'Save Integrations & Branding')}
          </button>
        </div>
      )}
    </div>
  );
}