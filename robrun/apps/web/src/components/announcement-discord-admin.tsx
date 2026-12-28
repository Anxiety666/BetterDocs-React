'use client';

import { DiscordLinkStatus, type DiscordLinkState } from './ui/discord-link-status';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { useFeedback } from './feedback';
import { ErrorBox, Loading } from './ui/states';

interface Channel {
  id: string;
  name: string;
  botCanPost: boolean;
  missing: string[];
  publicToEveryone: boolean;
}
interface Snapshot {
  canManage: boolean;
  channelId: string | null;
  available: boolean;
  discord: DiscordLinkState;
  channels: Channel[];
  botRequirements: string[];
}

const MISSING: Record<string, string> = {
  view_channel: 'Voir le salon',
  send_messages: 'Envoyer des messages',
  embed_links: 'Intégrer des liens',
};

/**
 * Salon Discord de destination des annonces. Le bot n'a besoin que de trois droits DANS CE SALON (voir, écrire, intégrer des
 * liens) — jamais de droit global. Les annonces réservées à certains rôles ne partent que dans un salon réservé à ces rôles.
 */
export function AnnouncementDiscordAdmin({ csrfToken }: { csrfToken: string }) {
  const fb = useFeedback();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<Snapshot>('/api/admin/announcement-discord', csrfToken);
    if (r.ok) {
      setError(null);
      setSnap(r.data);
      setChoice(r.data.channelId ?? '');
    } else setError(r.message);
  }, [csrfToken]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save() {
    setBusy(true);
    const r = await api('/api/admin/announcement-discord', csrfToken, { method: 'PUT', json: { channelId: choice || null } });
    setBusy(false);
    if (r.ok) fb.success(choice ? 'Salon des annonces enregistré.' : 'Publication Discord désactivée.');
    else fb.error(r.message);
    void load();
  }

  const selected = snap?.channels.find((c) => c.id === choice);
  return (
    <section className="card space-y-4 p-6" aria-labelledby="ann-discord-titre">
      <div>
        <h2 id="ann-discord-titre" className="text-lg font-display font-medium">
          Annonces sur Discord
        </h2>
        <p className="mt-1 text-sm text-dim">
          Salon où le bot publie les annonces cochées « Publier aussi sur Discord ». Le bot doit y disposer de :{' '}
          {snap?.botRequirements.join(', ') ?? '…'}. Aucun autre droit n&apos;est nécessaire.
        </p>
      </div>
      {error && <ErrorBox message={error} onRetry={() => void load()} />}
      {!snap && !error && <Loading />}
      {snap && (
        <>
          {!snap.available && <DiscordLinkStatus state={snap.discord} onRetry={() => void load()} />}
          <div>
            <label htmlFor="ann-channel" className="label">
              Salon de destination
            </label>
            <select
              id="ann-channel"
              className="input"
              value={choice}
              disabled={!snap.canManage || busy}
              onChange={(e) => setChoice(e.target.value)}
            >
              <option value="">Aucun (annonces sur le site uniquement)</option>
              {snap.channels.map((c) => (
                <option key={c.id} value={c.id} disabled={!c.botCanPost}>
                  #{c.name}
                  {c.botCanPost ? '' : ` — droits du bot manquants`}
                </option>
              ))}
            </select>
            {selected && selected.publicToEveryone && (
              <p className="hint !text-gold">
                Ce salon est visible de tous les membres : les annonces réservées à des rôles n&apos;y seront jamais publiées.
              </p>
            )}
            {snap.channels.some((c) => !c.botCanPost) && (
              <p className="hint">
                Salons grisés : accordez au bot, dans le salon,{' '}
                {snap.channels
                  .find((c) => !c.botCanPost)
                  ?.missing.map((m) => MISSING[m] ?? m)
                  .join(', ')}{' '}
                (exemple) ; aucun droit global n&apos;est requis.
              </p>
            )}
          </div>
          {snap.canManage && (
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || choice === (snap.channelId ?? '')}
                onClick={() => void save()}
              >
                {busy ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
