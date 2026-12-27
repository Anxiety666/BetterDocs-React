'use client';

import Link from 'next/link';
import { useState } from 'react';
import { FeedbackProvider } from '../feedback';
import { GameIcon } from '../ui/game-icon';
import { Icon } from '../icons';
import { Async, useLoad } from './common';
import { api } from '@/lib/client-api';
import { BackupsPanel, ChannelsPanel, RolesPanel } from './structure-panels';
import { RecruitmentPanel, TicketsPanel, VoicePanel, WelcomePanel } from './community-panels';
import { SettingsPanel, StatsPanel } from './stats-settings-panels';

interface Overview {
  writeEnabled: boolean;
  isOwner: boolean;
  zones: Record<string, boolean>;
  csrfToken: string;
}

interface Tab {
  id: string;
  label: string;
  emblem: string;
  show: (z: Record<string, boolean>) => boolean;
}
const TABS: Tab[] = [
  { id: 'roles', label: 'Rôles', emblem: 'emb-discord', show: (z) => !!z.roles },
  { id: 'salons', label: 'Salons', emblem: 'vide-salon', show: (z) => !!z.channels },
  { id: 'accueil', label: 'Accueil', emblem: 'annonce', show: (z) => !!z.welcome },
  { id: 'tickets', label: 'Tickets', emblem: 'mod-signaler', show: (z) => !!z.tickets },
  { id: 'recrutement', label: 'Recrutement', emblem: 'sondage', show: (z) => !!z.recruitment },
  { id: 'vocal', label: 'Vocal', emblem: 'etat-direct', show: (z) => !!z.voice },
  { id: 'stats', label: 'Statistiques', emblem: 'vide-historique', show: (z) => !!z.stats },
  { id: 'sauvegardes', label: 'Sauvegardes', emblem: 'vide-coffre', show: (z) => !!z.backups },
  { id: 'reglages', label: 'Réglages', emblem: 'emb-command', show: (z) => !!z.settings },
];

/** SERVER MANAGER : navigation par zones (selon les droits), liens croisés avec le DISCORD CONTROL CENTER. Le serveur revérifie chaque action. */
export function ServerManager({ csrf }: { csrf: string }) {
  const ov = useLoad(() => api<Overview>('/api/admin/manager/overview', csrf), []);
  const [tab, setTab] = useState<string | null>(null);

  return (
    <FeedbackProvider>
      <Async state={ov}>
        {(o) => {
          const tabs = TABS.filter((t) => t.show(o.zones));
          const current = tabs.find((t) => t.id === tab) ?? tabs[0];
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p role="status" className={`chip ${o.writeEnabled ? 'text-ok' : 'text-gold'}`}>
                  <span aria-hidden="true">{o.writeEnabled ? '●' : '○'}</span>{' '}
                  {o.writeEnabled ? 'Modifications sur Discord autorisées' : 'Lecture seule : modifications désactivées'}
                </p>
                {o.zones.center && (
                  <Link href="/admin/discord" className="btn">
                    <Icon name="megaphone" className="size-4" /> DISCORD CONTROL CENTER
                  </Link>
                )}
              </div>
              <nav aria-label="Zones du SERVER MANAGER" className="flex gap-2 overflow-x-auto pb-1">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-current={current?.id === t.id ? 'page' : undefined}
                    onClick={() => setTab(t.id)}
                    className={`btn shrink-0 ${current?.id === t.id ? 'btn-primary' : ''}`}
                  >
                    <GameIcon id={t.emblem} size={20} /> {t.label}
                  </button>
                ))}
              </nav>
              {!current && <p className="text-sm text-dim">Aucune zone ne vous est accessible.</p>}
              {current?.id === 'roles' && <RolesPanel csrf={csrf} canManage={!!o.zones.rolesManage} />}
              {current?.id === 'salons' && <ChannelsPanel csrf={csrf} />}
              {current?.id === 'accueil' && <WelcomePanel csrf={csrf} />}
              {current?.id === 'tickets' && (
                <TicketsPanel csrf={csrf} canHandle={!!o.zones.ticketsHandle} canManage={!!o.zones.ticketsManage} />
              )}
              {current?.id === 'recrutement' && (
                <RecruitmentPanel csrf={csrf} canReview={!!o.zones.recruitmentReview} canManage={!!o.zones.recruitmentManage} />
              )}
              {current?.id === 'vocal' && <VoicePanel csrf={csrf} />}
              {current?.id === 'stats' && <StatsPanel csrf={csrf} />}
              {current?.id === 'sauvegardes' && (
                <BackupsPanel csrf={csrf} canCreate={!!o.zones.backupCreate} canRestore={!!o.zones.backupRestore} />
              )}
              {current?.id === 'reglages' && <SettingsPanel csrf={csrf} />}
            </div>
          );
        }}
      </Async>
    </FeedbackProvider>
  );
}
