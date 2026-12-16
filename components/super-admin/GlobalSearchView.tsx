// components/super-admin/GlobalSearchView.tsx
'use client';

import React from 'react';
import { X, ArrowUpRight } from 'lucide-react';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  GlobalSearchResult,
  tx,
  getEntityBadge,
  getStatusBadge,
} from './superAdminConfig';

interface GlobalSearchViewProps {
  searchQuery: string;
  results: GlobalSearchResult[];
  lang: string;
  onClearSearch: () => void;
  onOpenResult: (item: GlobalSearchResult) => void;
  onOpenClub: (clubId: string) => void;
}

export default function GlobalSearchView({
  searchQuery,
  results,
  lang,
  onClearSearch,
  onOpenResult,
  onOpenClub,
}: GlobalSearchViewProps) {
  return (
    <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
      <div
        className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
      >
        <div>
          <span className={UI_CLASSES.label}>
            {tx(
              lang,
              'Global Søgning · Klubber, Hold, Stab & Brugere',
              'Global Search · Clubs, Teams, Staff & Users'
            )}
          </span>
          <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
            &quot;{searchQuery}&quot; ({results.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={onClearSearch}
          className="inline-flex items-center gap-1 self-start sm:self-auto px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-600 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
        >
          <X className="w-3 h-3" />
          {tx(lang, 'Ryd søgning', 'Clear search')}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-neutral-200">
          <thead className="bg-white">
            <tr>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Type', 'Type')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Navn / Detaljer', 'Name / Details')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Tilknytning / Rolle', 'Affiliation / Role')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                Status
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Handling', 'Action')}
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-neutral-100">
            {results.map((item) => {
              const badge = getEntityBadge(item.entityType, lang);
              const isUserRow =
                item.entityType === 'dtl_staff' ||
                item.entityType === 'club_user' ||
                item.entityType === 'standalone_user';
              const initials = (item.title || 'D').trim().substring(0, 2).toUpperCase();

              return (
                <tr
                  key={`${item.entityType}-${item.id}`}
                  onClick={() => onOpenResult(item)}
                  className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                >
                  <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                    <span
                      className={`px-2 py-0.5 text-[8px] font-black uppercase tracking-wider rounded ${badge.style}`}
                    >
                      {badge.label}
                    </span>
                  </td>
                  <td className={GLOBAL_SPACING.cell}>
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-md flex items-center justify-center font-black text-[10px] shrink-0 overflow-hidden bg-neutral-100 text-neutral-900 border border-neutral-200">
                        {item.photoUrl ? (
                          <img
                            src={item.photoUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          initials
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-neutral-500">{item.subtitle}</div>
                      </div>
                    </div>
                  </td>
                  <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-600`}>
                    {item.meta || '—'}
                  </td>
                  <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                    <span
                      className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                        item.isActive
                      )}`}
                    >
                      {item.isActive
                        ? tx(lang, 'Aktiv', 'Active')
                        : tx(lang, 'Inaktiv', 'Inactive')}
                    </span>
                  </td>
                  <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-right`}>
                    <div className="inline-flex items-center gap-1.5">
                      {item.entityType === 'club_user' && item.clubId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenClub(item.clubId!);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-600 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          {tx(lang, 'Klub', 'Club')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenResult(item);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                      >
                        <span>
                          {isUserRow
                            ? tx(lang, 'Adressekort', 'Profile Card')
                            : tx(lang, 'Åbn Klub', 'Open Club')}
                        </span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {results.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                >
                  {tx(
                    lang,
                    `Ingen resultater fundet for "${searchQuery}".`,
                    `No results found for "${searchQuery}".`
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