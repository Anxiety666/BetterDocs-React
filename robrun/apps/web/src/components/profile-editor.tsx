'use client';

import { useState } from 'react';
import { api } from '@/lib/client-api';
import { useUnsavedGuard } from '@/lib/use-unsaved-guard';
import { useFeedback } from './feedback';
import { Icon } from './icons';

interface Props {
  csrfToken: string;
  initial: { robPseudo: string | null; bio: string | null };
}

/** Édition du pseudo ROB RUN (déclaratif) et de la présentation. Les informations Discord ne sont jamais modifiables ici. */
export function ProfileEditor({ csrfToken, initial }: Props) {
  const fb = useFeedback();
  const [pseudo, setPseudo] = useState(initial.robPseudo ?? '');
  const [bio, setBio] = useState(initial.bio ?? '');
  const [saved, setSaved] = useState({ pseudo: initial.robPseudo ?? '', bio: initial.bio ?? '' });
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const dirty = pseudo !== saved.pseudo || bio !== saved.bio;
  useUnsavedGuard(dirty);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFieldErrors({});
    const r = await api<{ profile: { robPseudo: string | null; bio: string | null } }>('/api/profile', csrfToken, {
      method: 'PATCH',
      json: { robPseudo: pseudo.trim() === '' ? null : pseudo, bio: bio.trim() === '' ? null : bio },
    });
    setBusy(false);
    if (r.ok) {
      const next = { pseudo: r.data.profile.robPseudo ?? '', bio: r.data.profile.bio ?? '' };
      setPseudo(next.pseudo);
      setBio(next.bio);
      setSaved(next);
      fb.success('Profil enregistré.');
      return;
    }
    const champs = (r.body as { champs?: { field: string; message: string }[] } | null)?.champs;
    if (champs) setFieldErrors(Object.fromEntries(champs.map((c) => [c.field, c.message])));
    fb.error(r.message);
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
      <div>
        <label htmlFor="p-pseudo" className="label">
          Pseudo ROB RUN
        </label>
        <input
          id="p-pseudo"
          className="input"
          value={pseudo}
          maxLength={32}
          onChange={(e) => setPseudo(e.target.value)}
          aria-invalid={Boolean(fieldErrors.robPseudo)}
          aria-describedby="p-pseudo-hint"
          autoComplete="off"
        />
        <p id="p-pseudo-hint" className={fieldErrors.robPseudo ? 'hint !text-signal' : 'hint'}>
          {fieldErrors.robPseudo ??
            'Déclaratif : le site ne peut pas vérifier ce pseudo tant qu’aucune intégration officielle du jeu n’existe. Laissez vide pour l’effacer.'}
        </p>
      </div>
      <div>
        <label htmlFor="p-bio" className="label">
          Courte présentation (facultative)
        </label>
        <textarea
          id="p-bio"
          className="input min-h-28"
          value={bio}
          maxLength={500}
          onChange={(e) => setBio(e.target.value)}
          aria-invalid={Boolean(fieldErrors.bio)}
          aria-describedby="p-bio-hint"
        />
        <p id="p-bio-hint" className={fieldErrors.bio ? 'hint !text-signal' : 'hint'}>
          {fieldErrors.bio ?? `${[...bio].length} / 500 caractères. Visible des personnes autorisées à consulter le détail des membres.`}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          <Icon name="check" className="size-4" /> {busy ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        {dirty && !busy && <span className="text-xs text-dim">Modifications non enregistrées.</span>}
      </div>
    </form>
  );
}
