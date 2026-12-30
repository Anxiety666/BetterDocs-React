'use client';

import { useState } from 'react';
// Import ciblé : le module de contraste est pur (aucune dépendance serveur) et reste la source de vérité du contrôle serveur.
import { MIN_ACCENT_CONTRAST, SITE_BACKGROUND, contrastRatio, isHexColor } from '@robrun/core/src/settings/contrast';
import { api } from '@/lib/client-api';
import { useUnsavedGuard } from '@/lib/use-unsaved-guard';
import { formatDate } from '@/lib/format';
import { themeVars } from '@/lib/site-theme';
import { useFeedback } from './feedback';
import { Icon } from './icons';
import { Field } from './ui/setting';

interface Settings {
  displayName: string;
  primaryColor: string;
  welcomeMessage: string;
  serverDescription: string;
  platformName: string;
  botName: string;
  assistantName: string;
  tagline: string;
  footerText: string;
  secondaryColor: string;
  mascotName: string;
  communityUrl: string;
  helpUrl: string;
  hasLogo: boolean;
  logoVersion: number;
  version: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

const MAX_LOGO = 256 * 1024;

function toBase64(buf: ArrayBuffer): string {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function SettingsForm({ initial, canManage, csrfToken }: { initial: Settings; canManage: boolean; csrfToken: string }) {
  const fb = useFeedback();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState({
    displayName: initial.displayName,
    primaryColor: initial.primaryColor,
    welcomeMessage: initial.welcomeMessage,
    serverDescription: initial.serverDescription,
    platformName: initial.platformName,
    botName: initial.botName,
    assistantName: initial.assistantName,
    tagline: initial.tagline,
    footerText: initial.footerText,
    secondaryColor: initial.secondaryColor,
    mascotName: initial.mascotName,
    communityUrl: initial.communityUrl,
    helpUrl: initial.helpUrl,
  });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);

  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== saved[k]);
  useUnsavedGuard(dirty);
  const colorOk = isHexColor(form.primaryColor);
  const ratio = colorOk ? contrastRatio(form.primaryColor, SITE_BACKGROUND) : 0;
  const contrastOk = ratio >= MIN_ACCENT_CONTRAST;
  const secOk = form.secondaryColor === '' || isHexColor(form.secondaryColor);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const conflict = (body: unknown) => {
    const cur = (body as { current?: Settings } | null)?.current;
    if (cur) {
      setSaved(cur);
      setForm({
        displayName: cur.displayName,
        primaryColor: cur.primaryColor,
        welcomeMessage: cur.welcomeMessage,
        serverDescription: cur.serverDescription,
        platformName: cur.platformName,
        botName: cur.botName,
        assistantName: cur.assistantName,
        tagline: cur.tagline,
        footerText: cur.footerText,
        secondaryColor: cur.secondaryColor,
        mascotName: cur.mascotName,
        communityUrl: cur.communityUrl,
        helpUrl: cur.helpUrl,
      });
    }
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    const patch = Object.fromEntries(
      (Object.keys(form) as (keyof typeof form)[]).filter((k) => form[k] !== saved[k]).map((k) => [k, form[k]]),
    );
    const r = await api<{ settings: Settings }>('/api/settings', csrfToken, {
      method: 'PATCH',
      json: { expectedVersion: saved.version, ...patch },
    });
    setBusy(false);
    if (r.ok) {
      setSaved(r.data.settings);
      fb.success('Configuration enregistrée. Le nouveau thème s’applique au prochain chargement de page.');
      return;
    }
    if (r.status === 409) {
      conflict(r.body);
      fb.error(
        'Les réglages ont été modifiés par quelqu’un d’autre : la version la plus récente est affichée, vos modifications n’ont pas été enregistrées.',
      );
      return;
    }
    const champs = (r.body as { champs?: { field: string; message: string }[] } | null)?.champs;
    if (champs) setErrors(Object.fromEntries(champs.map((c) => [c.field, c.message])));
    fb.error(r.message);
  }

  function pick(file: File | undefined) {
    setLogoFile(null);
    setLogoPreview(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
      return fb.error('Format non pris en charge : PNG, JPEG ou WebP uniquement.');
    if (file.size > MAX_LOGO) return fb.error('Le logo ne peut dépasser 256 Ko.');
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
    setLogoFile(file);
  }

  async function uploadLogo(remove: boolean) {
    if (remove) {
      const ok = await fb.confirm({
        title: 'Retirer le logo ?',
        message: 'Le logo par défaut sera de nouveau affiché.',
        confirmLabel: 'Retirer',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    const data = remove || !logoFile ? null : toBase64(await logoFile.arrayBuffer());
    const r = await api<{ settings: Settings }>('/api/settings/logo', csrfToken, {
      method: 'PUT',
      json: { expectedVersion: saved.version, data },
    });
    setBusy(false);
    if (r.ok) {
      setSaved(r.data.settings);
      setLogoFile(null);
      setLogoPreview(null);
      fb.success(remove ? 'Logo retiré.' : 'Logo enregistré.');
    } else {
      if (r.status === 409) conflict(r.body);
      fb.error(r.message);
    }
  }

  const previewStyle = colorOk ? (themeVars(form.primaryColor) as React.CSSProperties) : undefined;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={(e) => void save(e)} className="card space-y-5 p-6 lg:col-span-2" noValidate>
        <fieldset disabled={!canManage || busy} className="space-y-5">
          <legend className="eyebrow mb-2">Identité du site</legend>
          <Field
            label="Nom du site"
            htmlFor="s-name"
            info={{
              what: 'Le nom affiché en haut de chaque page et dans l’onglet du navigateur.',
              why: 'Donner une identité au site de votre clan.',
              effect: 'Change immédiatement le nom que voient tous les membres, y compris sur la page de connexion.',
              recommended: 'le nom de votre clan, 40 caractères au plus',
            }}
          >
            <input
              id="s-name"
              className="input"
              value={form.displayName}
              maxLength={40}
              onChange={(e) => set('displayName', e.target.value)}
              aria-invalid={Boolean(errors.displayName)}
            />
            {errors.displayName && <p className="hint !text-signal">{errors.displayName}</p>}
          </Field>
          <Field
            label="Couleur du site"
            htmlFor="s-color"
            info={{
              what: 'La couleur des boutons principaux et des mises en avant.',
              why: 'Faire ressembler le site aux couleurs de votre clan.',
              effect:
                'Tous les membres voient la nouvelle couleur au prochain chargement. Une couleur trop sombre est refusée : le texte deviendrait illisible.',
              recommended: 'une couleur vive, le contrôle de lisibilité ci-dessous doit rester vert',
            }}
          >
            <div className="flex items-center gap-3">
              <input
                type="color"
                aria-label="Choisir la couleur principale"
                className="h-10 w-14 cursor-pointer rounded-md border border-line bg-ink p-1"
                value={colorOk ? form.primaryColor : '#c0392b'}
                onChange={(e) => set('primaryColor', e.target.value)}
              />
              <input
                id="s-color"
                className="input !w-36 font-mono"
                value={form.primaryColor}
                maxLength={7}
                onChange={(e) => set('primaryColor', e.target.value)}
                aria-invalid={!colorOk || !contrastOk || Boolean(errors.primaryColor)}
                aria-describedby="s-color-hint"
              />
            </div>
            <p id="s-color-hint" className={!colorOk || !contrastOk || errors.primaryColor ? 'hint !text-signal' : 'hint'}>
              {errors.primaryColor ??
                (!colorOk
                  ? 'Format attendu : #rrggbb.'
                  : !contrastOk
                    ? `Contraste ${ratio.toFixed(1)}:1 avec le fond : trop sombre (minimum ${MIN_ACCENT_CONTRAST}:1).`
                    : `Contraste ${ratio.toFixed(1)}:1 avec le fond : lisible.`)}
            </p>
          </Field>
          <Field
            label="Message d’accueil"
            htmlFor="s-welcome"
            info={{
              what: 'Un court texte affiché sur la page d’accueil de chaque membre.',
              why: 'Souhaiter la bienvenue, rappeler une règle ou une priorité du moment.',
              effect: 'Visible par tous les membres connectés dès l’enregistrement. Laissez vide pour ne rien afficher.',
            }}
          >
            <textarea
              id="s-welcome"
              className="input min-h-24"
              value={form.welcomeMessage}
              maxLength={500}
              onChange={(e) => set('welcomeMessage', e.target.value)}
            />
            <p className="hint">{[...form.welcomeMessage].length} / 500 caractères</p>
          </Field>
          <Field
            label="Présentation du clan"
            htmlFor="s-desc"
            info={{
              what: 'Une description plus longue de votre clan ou de votre serveur.',
              why: 'Présenter le clan aux nouveaux membres.',
              effect: 'Affichée aux membres ; aucun effet sur les droits, les finances ni le bot.',
            }}
          >
            <textarea
              id="s-desc"
              className="input min-h-28"
              value={form.serverDescription}
              maxLength={1000}
              onChange={(e) => set('serverDescription', e.target.value)}
            />
            <p className="hint">{[...form.serverDescription].length} / 1000 caractères</p>
          </Field>
        </fieldset>
        <fieldset disabled={!canManage || busy} className="space-y-5 border-t border-line pt-5" id="marque">
          <legend className="eyebrow mb-2">Marque et identité (provisoire)</legend>
          <p className="text-xs text-dim">
            Les noms ci-dessous remplacent les noms d’origine dans les messages et les embeds publiés par le bot, ainsi que sur la page de
            connexion et les pages légales. Rien d’autre ne change : jetons, serveur Discord et administrateurs restent dans la
            configuration du serveur.
          </p>
          <Field
            label="Nom de la plateforme"
            htmlFor="s-platform"
            info={{
              what: 'Le nom de la plateforme, utilisé dans les textes et pieds de page.',
              why: 'Préparer un futur changement d’identité sans toucher au code.',
              effect: 'Remplace « EL ZOBIUM » dans les messages du bot et sur les pages publiques.',
              recommended: 'laisser le nom actuel tant que l’identité n’est pas définitive',
            }}
          >
            <input
              id="s-platform"
              className="input"
              value={form.platformName}
              maxLength={40}
              onChange={(e) => set('platformName', e.target.value)}
              aria-invalid={Boolean(errors.platformName)}
            />
            {errors.platformName && <p className="hint !text-signal">{errors.platformName}</p>}
          </Field>
          <Field
            label="Nom du bot"
            htmlFor="s-bot"
            info={{
              what: 'Le nom donné au bot dans ses messages et son aide.',
              why: 'Suivre un futur changement de nom du bot.',
              effect: 'Remplace « El Zobbot » dans les textes. Le nom réel du bot sur Discord se change dans le portail développeur.',
              recommended: 'laisser le nom actuel',
            }}
          >
            <input
              id="s-bot"
              className="input"
              value={form.botName}
              maxLength={40}
              onChange={(e) => set('botName', e.target.value)}
              aria-invalid={Boolean(errors.botName)}
            />
            {errors.botName && <p className="hint !text-signal">{errors.botName}</p>}
          </Field>
          <Field
            label="Nom de l’assistant"
            htmlFor="s-assistant"
            info={{
              what: 'Le nom de l’assistant de connaissances.',
              why: 'Suivre un futur changement de nom.',
              effect: 'Remplace « ZOBIUM INTELLIGENCE » dans les réponses.',
              recommended: 'laisser le nom actuel',
            }}
          >
            <input
              id="s-assistant"
              className="input"
              value={form.assistantName}
              maxLength={40}
              onChange={(e) => set('assistantName', e.target.value)}
              aria-invalid={Boolean(errors.assistantName)}
            />
            {errors.assistantName && <p className="hint !text-signal">{errors.assistantName}</p>}
          </Field>
          <Field
            label="Pied de page des messages"
            htmlFor="s-footer"
            info={{
              what: 'Le court texte en bas des messages du bot.',
              why: 'Rappeler le cadre du jeu et l’identité.',
              effect: 'Remplace le pied « EL ZOBIUM · argent virtuel du jeu ». Le repère « Automatisation n° … » n’est jamais modifié.',
              recommended: 'garder la mention « argent virtuel du jeu »',
            }}
          >
            <input
              id="s-footer"
              className="input"
              value={form.footerText}
              maxLength={100}
              onChange={(e) => set('footerText', e.target.value)}
              aria-invalid={Boolean(errors.footerText)}
            />
            {errors.footerText && <p className="hint !text-signal">{errors.footerText}</p>}
          </Field>
          <Field
            label="Slogan"
            htmlFor="s-tagline"
            info={{
              what: 'Une phrase courte de présentation.',
              why: 'Accompagner le nom de la plateforme.',
              effect: 'Affichée là où le slogan est utilisé ; vide = rien.',
              recommended: '120 caractères au plus',
            }}
          >
            <input
              id="s-tagline"
              className="input"
              value={form.tagline}
              maxLength={120}
              onChange={(e) => set('tagline', e.target.value)}
              aria-invalid={Boolean(errors.tagline)}
            />
            {errors.tagline && <p className="hint !text-signal">{errors.tagline}</p>}
          </Field>
          <Field
            label="Nom de la mascotte"
            htmlFor="s-mascot"
            info={{
              what: 'Le nom d’une éventuelle mascotte.',
              why: 'Préparer l’identité visuelle future.',
              effect: 'Mémorisé pour les futurs visuels ; aucun effet immédiat.',
              recommended: 'laisser vide tant qu’elle n’existe pas',
            }}
          >
            <input
              id="s-mascot"
              className="input"
              value={form.mascotName}
              maxLength={40}
              onChange={(e) => set('mascotName', e.target.value)}
              aria-invalid={Boolean(errors.mascotName)}
            />
            {errors.mascotName && <p className="hint !text-signal">{errors.mascotName}</p>}
          </Field>
          <Field
            label="Lien de la communauté"
            htmlFor="s-community"
            info={{
              what: 'L’adresse https de votre serveur Discord ou site.',
              why: 'Donner un lien d’accueil aux nouveaux membres.',
              effect: 'Mémorisé pour l’aide et les futurs messages ; seules les adresses https sont acceptées.',
              recommended: 'une invitation https permanente, ou vide',
            }}
          >
            <input
              id="s-community"
              className="input"
              value={form.communityUrl}
              maxLength={200}
              onChange={(e) => set('communityUrl', e.target.value)}
              aria-invalid={Boolean(errors.communityUrl)}
            />
            {errors.communityUrl && <p className="hint !text-signal">{errors.communityUrl}</p>}
          </Field>
          <Field
            label="Lien d’aide"
            htmlFor="s-helpurl"
            info={{
              what: 'L’adresse https d’une page d’aide.',
              why: 'Orienter les membres en difficulté.',
              effect: 'Mémorisé ; seules les adresses https sont acceptées.',
              recommended: 'laisser vide si inutile',
            }}
          >
            <input
              id="s-helpurl"
              className="input"
              value={form.helpUrl}
              maxLength={200}
              onChange={(e) => set('helpUrl', e.target.value)}
              aria-invalid={Boolean(errors.helpUrl)}
            />
            {errors.helpUrl && <p className="hint !text-signal">{errors.helpUrl}</p>}
          </Field>
          <Field
            label="Couleur secondaire"
            htmlFor="s-color2"
            info={{
              what: 'Une seconde couleur de la charte.',
              why: 'Préparer une identité à deux couleurs.',
              effect: 'Mémorisée pour les futurs visuels ; aucun effet immédiat sur le site.',
              recommended: 'format #rrggbb',
            }}
          >
            <input
              id="s-color2"
              className="input !w-36 font-mono"
              value={form.secondaryColor}
              maxLength={7}
              onChange={(e) => set('secondaryColor', e.target.value)}
              aria-invalid={!secOk || Boolean(errors.secondaryColor)}
            />
            {(!secOk || errors.secondaryColor) && (
              <p className="hint !text-signal">{errors.secondaryColor ?? 'Format attendu : #rrggbb.'}</p>
            )}
          </Field>
        </fieldset>
        {canManage ? (
          <div className="flex items-center gap-3">
            <button type="submit" className="btn btn-primary" disabled={busy || !dirty || !colorOk || !contrastOk || !secOk}>
              <Icon name="check" className="size-4" /> {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            {dirty && <span className="text-xs text-dim">Modifications non enregistrées.</span>}
          </div>
        ) : (
          <p className="text-sm text-dim">Lecture seule : vos rôles ne permettent pas de modifier la configuration.</p>
        )}
        {saved.updatedAt && (
          <p className="text-xs text-dim">
            Dernière modification {formatDate(saved.updatedAt)}
            {saved.updatedBy ? ` par ${saved.updatedBy}` : ''} · version {saved.version}
          </p>
        )}
      </form>

      <div className="space-y-6">
        <section className="card p-6" aria-labelledby="s-logo">
          <h2 id="s-logo" className="eyebrow">
            Logo
          </h2>
          <div className="mt-4 flex items-center gap-4">
            {logoPreview || saved.hasLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoPreview ?? `/api/site/logo?v=${saved.logoVersion}`}
                alt="Logo actuel"
                className="size-16 rounded-lg border border-line bg-panel-2 object-contain"
              />
            ) : (
              <span className="grid size-16 place-items-center rounded-lg border border-dashed border-line text-xs text-dim">
                Par défaut
              </span>
            )}
            <p className="text-xs text-dim">PNG, JPEG ou WebP · 256 Ko max · de 16 à 1024 px. Le SVG est refusé par sécurité.</p>
          </div>
          {canManage && (
            <div className="mt-4 space-y-3">
              <label htmlFor="s-logo-file" className="label">
                Choisir une image
              </label>
              <input
                id="s-logo-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="input"
                onChange={(e) => pick(e.target.files?.[0])}
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn" disabled={busy || !logoFile} onClick={() => void uploadLogo(false)}>
                  Téléverser
                </button>
                {saved.hasLogo && (
                  <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void uploadLogo(true)}>
                    Retirer
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="card p-6" aria-labelledby="s-preview" style={previewStyle}>
          <h2 id="s-preview" className="eyebrow">
            Aperçu
          </h2>
          <p className="mt-4 text-xl font-display font-medium">{form.displayName || '—'}</p>
          <div className="mt-3 flex items-center gap-3">
            <span className="btn btn-primary">Bouton principal</span>
            <span className="text-sm font-semibold text-signal">Texte d&apos;accent</span>
          </div>
        </section>

        <p className="flex items-start gap-2 text-xs text-dim">
          <Icon name="lock" className="mt-0.5 size-3.5 shrink-0" />
          Seuls des réglages d&apos;affichage sont modifiables ici. Les secrets et l&apos;infrastructure (jetons, base de données, serveur
          Discord) restent dans la configuration du serveur.
        </p>
      </div>
    </div>
  );
}
