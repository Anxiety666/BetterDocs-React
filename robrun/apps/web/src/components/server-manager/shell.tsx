'use client';

import { ScrollRail } from '@/components/ui/scroll-rail';
import Link from 'next/link';
import { useState } from 'react';
import { FeedbackProvider } from '../feedback';
import { GameIcon } from '../ui/game-icon';
import { MANAGER_ICON, MANAGER_STATE_ICON } from '@/lib/premium-art';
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
/** Bandeau d'ambiance par zone (illustrations originales générées, jamais des images du jeu). */
const TAB_SCENE: Record<string, string> = {
  accueil: 'fond-accueil-serveur',
  tickets: 'fond-tickets',
  recrutement: 'fond-recrutement',
  sauvegardes: 'fond-sauvegardes',
};
const TABS: Tab[] = [
  { id: 'roles', label: 'Rôles', emblem: 'emb-discord', show: (z) => !!z.roles },
  { id: 'salons', label: 'Salons', emblem: 'vide-salon', show: (z) => !!z.channels },
  { id: 'accueil', label: 'Accueil', emblem: MANAGER_ICON.accueil!, show: (z) => !!z.welcome },
  { id: 'tickets', label: 'Tickets', emblem: MANAGER_ICON.tickets!, show: (z) => !!z.tickets },
  { id: 'recrutement', label: 'Recrutement', emblem: MANAGER_ICON.recrutement!, show: (z) => !!z.recruitment },
  { id: 'vocal', label: 'Vocal', emblem: MANAGER_ICON.vocal!, show: (z) => !!z.voice },
  { id: 'stats', label: 'Statistiques', emblem: MANAGER_ICON.stats!, show: (z) => !!z.stats },
  { id: 'sauvegardes', label: 'Sauvegardes', emblem: MANAGER_ICON.sauvegardes!, show: (z) => !!z.backups },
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
                  {o.writeEnabled ? (
                    <span aria-hidden="true">●</span>
                  ) : (
                    <GameIcon id={MANAGER_STATE_ICON.ecrituresOff} size={20} className="inline-block align-text-bottom" />
                  )}{' '}
                  {o.writeEnabled ? 'Modifications sur Discord autorisées' : 'Lecture seule : modifications désactivées'}
                </p>
                {o.zones.center && (
                  <Link href="/admin/discord" className="btn">
                    <Icon name="megaphone" className="size-4" /> DISCORD CONTROL CENTER
                  </Link>
                )}
              </div>
              <ScrollRail label="Zones du SERVER MANAGER" className="flex gap-2 pb-1">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-current={current?.id === t.id ? 'page' : undefined}
                    onClick={() => setTab(t.id)}
                    className={`btn mgr-tab shrink-0 ${current?.id === t.id ? 'btn-primary' : ''}`}
                  >
                    <GameIcon id={t.emblem} size={20} /> {t.label}
                  </button>
                ))}
              </ScrollRail>
              {!current && <p className="text-sm text-dim">Aucune zone ne vous est accessible.</p>}
              {current && TAB_SCENE[current.id] && (
                <div
                  key={`scene-${current.id}`}
                  className="mgr-scene"
                  aria-hidden="true"
                  style={{ backgroundImage: `url(/scenes/${TAB_SCENE[current.id]}.webp)` }}
                />
              )}
              <div key={current?.id ?? 'none'} className="mgr-panel">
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
            </div>
          );
        }}
      </Async>
    </FeedbackProvider>
  );
}
