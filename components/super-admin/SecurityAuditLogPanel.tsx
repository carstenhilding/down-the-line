// components/super-admin/SecurityAuditLogPanel.tsx
'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  History,
  RefreshCw,
  Trash2,
  Building2,
  UserX,
  Shield,
  ShieldCheck,
  Eye,
  EyeOff,
} from 'lucide-react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '@/firebase/config';
import { UserRole } from '@/lib/server/data';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  tx,
  getRoleLabel,
} from './superAdminConfig';

type SecurityLogCategory = 'deletion' | 'support';
type SecurityLogFilter = 'all' | 'deletion' | 'support';
type SupportAuditAction =
  | 'session_started'
  | 'privacy_shield_disabled'
  | 'privacy_shield_enabled'
  | 'session_ended';

interface SecurityLogEntry {
  id: string;
  category: SecurityLogCategory;
  entityType: 'user' | 'club' | 'support';
  entityId: string;
  entityName: string;
  entityEmail?: string | null;
  entityRole?: string | null;
  authDeleted?: boolean;
  teamsDeleted?: number;
  usersDeleted?: number;
  authUsersDeleted?: number;
  supportAction?: SupportAuditAction;
  privacyShieldEnabled?: boolean;
  durationSeconds?: number | null;
  performedByName: string;
  performedByRole?: string | null;
  timestampMs: number | null;
}

interface SecurityAuditLogPanelProps {
  lang: string;
  onCountLoaded?: (count: number) => void;
}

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

const formatDateTime = (ms: number | null, lang: string): string => {
  if (!ms) return '—';
  const date = new Date(ms);
  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  const dateStr = date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${dateStr} · ${timeStr}`;
};

const formatDuration = (seconds: number, lang: string): string => {
  if (seconds < 60) {
    return tx(lang, `${seconds} sek.`, `${seconds}s`);
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (secs === 0) {
    return tx(lang, `${mins} min.`, `${mins}m`);
  }
  return tx(lang, `${mins} min. ${secs} sek.`, `${mins}m ${secs}s`);
};

export default function SecurityAuditLogPanel({
  lang,
  onCountLoaded,
}: SecurityAuditLogPanelProps) {
  const [logs, setLogs] = useState<SecurityLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<SecurityLogFilter>('all');

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    setErrorText(null);

    try {
      const deletionQuery = query(
        collection(db, 'deletionLogs'),
        orderBy('deletedAt', 'desc'),
        limit(100)
      );
      const supportQuery = query(
        collection(db, 'supportAuditLogs'),
        orderBy('createdAt', 'desc'),
        limit(100)
      );

      const [deletionRes, supportRes] = await Promise.allSettled([
        getDocs(deletionQuery),
        getDocs(supportQuery),
      ]);

      const combined: SecurityLogEntry[] = [];

      if (deletionRes.status === 'fulfilled') {
        deletionRes.value.docs.forEach((d) => {
          const data = d.data();
          const entityType = data.entityType === 'club' ? 'club' : 'user';
          combined.push({
            id: `del_${d.id}`,
            category: 'deletion',
            entityType,
            entityId: String(data.entityId || d.id),
            entityName: String(data.entityName || data.entityEmail || data.entityId || '—'),
            entityEmail: data.entityEmail || null,
            entityRole: data.entityRole || null,
            authDeleted: typeof data.authDeleted === 'boolean' ? data.authDeleted : undefined,
            teamsDeleted: typeof data.teamsDeleted === 'number' ? data.teamsDeleted : undefined,
            usersDeleted: typeof data.usersDeleted === 'number' ? data.usersDeleted : undefined,
            authUsersDeleted:
              typeof data.authUsersDeleted === 'number' ? data.authUsersDeleted : undefined,
            performedByName: String(data.deletedByName || tx(lang, 'Ukendt', 'Unknown')),
            performedByRole: data.deletedByRole || null,
            timestampMs: parseTimestampMs(data.deletedAt),
          });
        });
      } else {
        console.warn('Kunne ikke hente deletionLogs:', deletionRes.reason);
      }

      if (supportRes.status === 'fulfilled') {
        supportRes.value.docs.forEach((d) => {
          const data = d.data();
          const rawAction = String(data.action || 'session_started') as SupportAuditAction;
          combined.push({
            id: `sup_${d.id}`,
            category: 'support',
            entityType: 'support',
            entityId: String(data.clubId || d.id),
            entityName: String(data.clubName || data.clubId || '—'),
            supportAction: rawAction,
            privacyShieldEnabled: data.privacyShieldEnabled !== false,
            durationSeconds:
              typeof data.durationSeconds === 'number' ? data.durationSeconds : null,
            performedByName: String(data.performedByName || tx(lang, 'Ukendt', 'Unknown')),
            performedByRole: data.performedByRole || null,
            timestampMs: parseTimestampMs(data.createdAt),
          });
        });
      } else {
        console.warn('Kunne ikke hente supportAuditLogs:', supportRes.reason);
      }

      if (deletionRes.status === 'rejected' && supportRes.status === 'rejected') {
        setErrorText(
          tx(
            lang,
            'Kunne ikke hente sikkerhedsloggen. Tjek at du har rettighed og at Firestore-reglerne er udgivet.',
            'Could not load the security log. Please verify your permissions and published Firestore rules.'
          )
        );
      }

      combined.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));

      setLogs(combined);
      onCountLoaded?.(combined.length);
    } catch (error) {
      console.error('Error fetching security audit logs:', error);
      setErrorText(
        tx(
          lang,
          'Kunne ikke hente sikkerhedsloggen. Prøv igen.',
          'Could not load the security log. Please try again.'
        )
      );
    } finally {
      setIsLoading(false);
    }
  }, [lang, onCountLoaded]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const counts = useMemo(() => {
    const deletion = logs.filter((l) => l.category === 'deletion').length;
    const support = logs.filter((l) => l.category === 'support').length;
    return {
      all: logs.length,
      deletion,
      support,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (activeFilter === 'all') return logs;
    return logs.filter((l) => l.category === activeFilter);
  }, [logs, activeFilter]);

  const filterButtons: { id: SecurityLogFilter; label: string; count: number }[] = [
    { id: 'all', label: tx(lang, 'Alle hændelser', 'All events'), count: counts.all },
    { id: 'deletion', label: tx(lang, 'Sletninger', 'Deletions'), count: counts.deletion },
    {
      id: 'support',
      label: tx(lang, 'Support-sessioner', 'Support sessions'),
      count: counts.support,
    },
  ];

  const renderActionBadge = (entry: SecurityLogEntry) => {
    if (entry.category === 'deletion') {
      const isClub = entry.entityType === 'club';
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-orange-500 bg-white text-orange-600 text-[9px] font-black uppercase tracking-wider">
          <Trash2 className="w-3 h-3 shrink-0" />
          {isClub
            ? tx(lang, 'Klub slettet', 'Club deleted')
            : tx(lang, 'Bruger slettet', 'User deleted')}
        </span>
      );
    }

    if (entry.supportAction === 'privacy_shield_disabled') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-orange-500 text-white text-[9px] font-black uppercase tracking-wider">
          <Eye className="w-3 h-3 shrink-0" />
          {tx(lang, 'Privacy Shield: Fra', 'Privacy Shield: Off')}
        </span>
      );
    }

    if (entry.supportAction === 'privacy_shield_enabled') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-neutral-900 bg-white text-neutral-900 text-[9px] font-black uppercase tracking-wider">
          <EyeOff className="w-3 h-3 shrink-0 text-orange-500" />
          {tx(lang, 'Privacy Shield: Til', 'Privacy Shield: On')}
        </span>
      );
    }

    if (entry.supportAction === 'session_ended') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-700 text-[9px] font-black uppercase tracking-wider">
          <Shield className="w-3 h-3 shrink-0 text-neutral-500" />
          {tx(lang, 'Support afsluttet', 'Support ended')}
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-neutral-900 text-white text-[9px] font-black uppercase tracking-wider">
        <ShieldCheck className="w-3 h-3 shrink-0 text-orange-500" />
        {tx(lang, 'Support startet', 'Support started')}
      </span>
    );
  };

  const renderDetails = (entry: SecurityLogEntry) => {
    if (entry.category === 'support') {
      if (entry.supportAction === 'privacy_shield_disabled') {
        return {
          headline: tx(
            lang,
            'Sløring af persondata (Privacy Shield) blev slået FRA.',
            'Personal data masking (Privacy Shield) was turned OFF.'
          ),
          subline: tx(
            lang,
            `Kontaktoplysninger blev synlige under support · Klub-ID: ${entry.entityId}`,
            `Contact details became visible during support · Club ID: ${entry.entityId}`
          ),
        };
      }

      if (entry.supportAction === 'privacy_shield_enabled') {
        return {
          headline: tx(
            lang,
            'Sløring af persondata (Privacy Shield) blev slået TIL igen.',
            'Personal data masking (Privacy Shield) was turned back ON.'
          ),
          subline: tx(
            lang,
            `Persondata er igen skjult · Klub-ID: ${entry.entityId}`,
            `Personal data masked again · Club ID: ${entry.entityId}`
          ),
        };
      }

      if (entry.supportAction === 'session_ended') {
        const durationPart =
          typeof entry.durationSeconds === 'number'
            ? tx(
                lang,
                `Varighed: ${formatDuration(entry.durationSeconds, lang)}`,
                `Duration: ${formatDuration(entry.durationSeconds, lang)}`
              )
            : tx(lang, 'Session afsluttet', 'Session closed');
        const shieldPart =
          entry.privacyShieldEnabled !== false
            ? tx(lang, 'Privacy Shield var TIL ved afslutning', 'Privacy Shield was ON at exit')
            : tx(lang, 'Privacy Shield var FRA ved afslutning', 'Privacy Shield was OFF at exit');
        return {
          headline: tx(
            lang,
            'Zero-Trust support-session blev afsluttet.',
            'Zero-Trust support session was ended.'
          ),
          subline: `${durationPart} · ${shieldPart}`,
        };
      }

      return {
        headline: tx(
          lang,
          'Åbnede klubben i Zero-Trust support-visning.',
          'Opened club in Zero-Trust support view.'
        ),
        subline: tx(
          lang,
          `Privacy Shield aktiv fra start · Klub-ID: ${entry.entityId}`,
          `Privacy Shield active by default · Club ID: ${entry.entityId}`
        ),
      };
    }

    if (entry.entityType === 'club') {
      const teamsCount = entry.teamsDeleted ?? 0;
      const usersCount = entry.usersDeleted ?? 0;
      const authPart =
        typeof entry.authUsersDeleted === 'number'
          ? tx(
              lang,
              ` · ${entry.authUsersDeleted} login-konti fjernet`,
              ` · ${entry.authUsersDeleted} login accounts removed`
            )
          : '';
      return {
        headline: tx(
          lang,
          `Klub slettet permanent (${teamsCount} hold, ${usersCount} brugere).`,
          `Club permanently deleted (${teamsCount} teams, ${usersCount} users).`
        ),
        subline: `ID: ${entry.entityId}${authPart}`,
      };
    }

    const authStatus =
      entry.authDeleted === true
        ? tx(
            lang,
            'Login-konto (Firebase Auth) også slettet',
            'Login account (Firebase Auth) also deleted'
          )
        : entry.authDeleted === false
        ? tx(
            lang,
            'Ingen tilknyttet Firebase Auth-konto fundet',
            'No linked Firebase Auth account found'
          )
        : tx(
            lang,
            'Bruger-dokument fjernet fra databasen',
            'User document removed from database'
          );

    const roleSuffix = entry.entityRole
      ? ` · ${getRoleLabel(entry.entityRole as UserRole, lang)}`
      : '';

    return {
      headline: tx(lang, 'Bruger slettet permanent.', 'User permanently deleted.'),
      subline: `${authStatus}${roleSuffix}`,
    };
  };

  return (
    <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
      {/* HEADER */}
      <div
        className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${GLOBAL_SPACING.card}`}
      >
        <div>
          <span className={UI_CLASSES.label}>
            {tx(lang, 'Sporbarhed & Sikkerhed', 'Traceability & Security')}
          </span>
          <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900 flex items-center gap-2 mt-0.5">
            <History className="w-4 h-4 text-orange-500 shrink-0" />
            <span>
              {tx(lang, 'Sikkerhedslog', 'Security Audit Log')} ({filteredLogs.length})
            </span>
          </h2>
        </div>

        <button
          type="button"
          onClick={fetchLogs}
          disabled={isLoading}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-900 bg-white hover:bg-neutral-900 hover:text-white text-neutral-900 text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-orange-500 ${isLoading ? 'animate-spin' : ''}`}
          />
          <span>{tx(lang, 'Opdater', 'Refresh')}</span>
        </button>
      </div>

      {/* FILTER-KNAPPER */}
      <div
        className={`border-b border-neutral-100 bg-white flex flex-wrap items-center gap-2 ${GLOBAL_SPACING.card}`}
      >
        {filterButtons.map((btn) => {
          const isActive = activeFilter === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={() => setActiveFilter(btn.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[9px] 2xl:text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                isActive
                  ? 'border-orange-500 bg-orange-50/50 text-orange-600'
                  : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-900 hover:text-neutral-900'
              }`}
            >
              <span>{btn.label}</span>
              <span
                className={`px-1 rounded text-[8px] font-black ${
                  isActive
                    ? 'bg-orange-500 text-white'
                    : 'bg-neutral-100 text-neutral-500'
                }`}
              >
                {btn.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* FEJLBESKED */}
      {errorText && (
        <div
          className={`${GLOBAL_SPACING.card} bg-orange-50 border-b border-orange-200 text-xs font-bold text-neutral-900`}
        >
          {errorText}
        </div>
      )}

      {/* TABEL */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-neutral-200">
          <thead className="bg-neutral-50">
            <tr>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Tidspunkt', 'Timestamp')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Handling', 'Action')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Mål / Område', 'Target / Area')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Detaljer', 'Details')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Udført af', 'Performed by')}
              </th>
            </tr>
          </thead>

          <tbody className="bg-white divide-y divide-neutral-100">
            {isLoading ? (
              <tr>
                <td
                  colSpan={5}
                  className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                >
                  {tx(lang, 'Henter sikkerhedslog...', 'Loading security log...')}
                </td>
              </tr>
            ) : filteredLogs.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                >
                  {activeFilter === 'support'
                    ? tx(
                        lang,
                        'Ingen support-sessioner logget endnu.',
                        'No support sessions logged yet.'
                      )
                    : tx(
                        lang,
                        'Ingen hændelser fundet i sikkerhedsloggen.',
                        'No events found in the security log.'
                      )}
                </td>
              </tr>
            ) : (
              filteredLogs.map((entry) => {
                const details = renderDetails(entry);
                const isClubOrSupport =
                  entry.entityType === 'club' || entry.entityType === 'support';

                return (
                  <tr key={entry.id} className="hover:bg-neutral-50 transition-colors">
                    <td
                      className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-[11px] font-medium text-neutral-600`}
                    >
                      {formatDateTime(entry.timestampMs, lang)}
                    </td>

                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      {renderActionBadge(entry)}
                    </td>

                    <td className={GLOBAL_SPACING.cell}>
                      <div className="flex items-start gap-2">
                        <div className="w-6 h-6 rounded bg-neutral-100 border border-neutral-200 flex items-center justify-center shrink-0 mt-0.5">
                          {isClubOrSupport ? (
                            <Building2 className="w-3.5 h-3.5 text-neutral-700" />
                          ) : (
                            <UserX className="w-3.5 h-3.5 text-orange-500" />
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-neutral-900">
                            {entry.entityName}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {entry.category === 'support'
                              ? tx(lang, 'Klub · Zero-Trust Support', 'Club · Zero-Trust Support')
                              : entry.entityType === 'club'
                              ? tx(lang, 'Klub', 'Club')
                              : entry.entityEmail || tx(lang, 'Bruger', 'User')}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className={GLOBAL_SPACING.cell}>
                      <div className="text-xs font-bold text-neutral-900">
                        {details.headline}
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        {details.subline}
                      </div>
                    </td>

                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-right`}>
                      <div className="text-xs font-bold text-neutral-900">
                        {entry.performedByName}
                      </div>
                      {entry.performedByRole && (
                        <div className="text-[10px] text-neutral-500">
                          {getRoleLabel(entry.performedByRole as UserRole, lang)}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}