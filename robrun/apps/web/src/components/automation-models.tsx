'use client';

import { GameIcon } from './ui/game-icon';
import { MESSAGE_STYLE_ICON } from '@/lib/premium-art';
import { useState } from 'react';
import { DiscordText } from './discord-text';

/** Un modèle prédéfini (phase 12.6) tel que renvoyé par `GET /api/admin/automation/presets`. */
export interface ModelView {
  title: string;
  body: string;
  color: number;
  params: Record<string, string | number | boolean>;
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
}
export interface ModelItem {
  key: string;
  advice: { emoji: string; frequency: string; schedule: string; thresholds: string; mention: string; tip?: string };
  recommended: string;
  styles: Record<string, ModelView>;
}
export interface ModelStyle {
  id: string;
  label: string;
  help: string;
}

/**
 * Choix d'un modèle depuis la carte même : charge titre, introduction, couleur et réglages recommandés DANS LE FORMULAIRE.
 * Rien n'est enregistré avant « Enregistrer » (l'aperçu, la confirmation d'envoi complet et les droits habituels s'appliquent) ;
 * aucune activation, aucun salon, aucune mention n'est modifié par un modèle.
 */
export function ModelPicker({
  item,
  styles,
  customised,
  disabled,
  onLoad,
}: {
  item: ModelItem;
  styles: ModelStyle[];
  customised: boolean;
  disabled: boolean;
  onLoad: (view: ModelView) => void;
}) {
  const [style, setStyle] = useState(item.recommended);
  const [confirm, setConfirm] = useState(false);
  const view = item.styles[style];
  if (!view) return null;
  const apply = () => {
    onLoad(view);
    setConfirm(false);
  };
  return (
    <div className="space-y-3 rounded-md border border-line p-3" aria-label="Modèles recommandés">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Modèle recommandé</p>
          <p className="text-xs text-dim">
            {item.advice.frequency} · {item.advice.schedule}
          </p>
        </div>
        <div>
          <label htmlFor={`md-${item.key}`} className="label">
            Style
          </label>
          <select id={`md-${item.key}`} className="input" value={style} disabled={disabled} onChange={(e) => setStyle(e.target.value)}>
            {styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
                {s.id === item.recommended ? ' (recommandé)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div
        className="flex gap-3 rounded border-l-4 bg-panel-2 p-3 text-sm"
        style={{ borderColor: `#${view.color.toString(16).padStart(6, '0')}` }}
      >
        {MESSAGE_STYLE_ICON[style] && <GameIcon id={MESSAGE_STYLE_ICON[style]!} size={40} className="shrink-0" />}
        <div className="min-w-0">
          <p className="font-medium">{view.title}</p>
          <DiscordText text={view.body} className="mt-1 text-dim" />
        </div>
      </div>
      {item.advice.thresholds && <p className="text-xs text-dim">Seuils conseillés : {item.advice.thresholds}</p>}
      <p className="text-xs text-dim">Mention : {item.advice.mention}</p>
      {item.advice.tip && <p className="text-xs text-dim">Conseil : {item.advice.tip}</p>}
      {confirm ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            Votre texte et vos réglages actuels seront remplacés dans le formulaire (rien n’est enregistré avant « Enregistrer »).
          </span>
          <button type="button" className="btn btn-primary !py-1" onClick={apply}>
            Oui, charger le modèle
          </button>
          <button type="button" className="btn !py-1" onClick={() => setConfirm(false)}>
            Annuler
          </button>
        </div>
      ) : (
        <button type="button" className="btn !py-1" disabled={disabled} onClick={() => (customised ? setConfirm(true) : apply())}>
          Charger ce modèle dans le formulaire
        </button>
      )}
    </div>
  );
}
