import { DiscordText } from './discord-text';

/**
 * Aperçu fidèle d'un message Discord (embed, bannière, vignette, boutons) construit à partir du message RÉEL renvoyé par les constructeurs
 * du cœur. Les images sont celles du site (`/scenes`, `/icons`), choisies par identifiant : aucune adresse libre n'est affichée.
 */
export interface PreviewEmbed {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: { text: string };
}
export interface PreviewMessage {
  content?: string;
  embeds: PreviewEmbed[];
  components?: { components?: { label?: string; url?: string }[] }[];
}

/** Bannières de la phase 13.7 : préfixe de fichier `disc-` (les six historiques gardent `discord-`). */
const LEGACY = new Set(['depart', 'operation', 'niveau', 'saison', 'rapport', 'accueil']);
export const bannerPath = (name: string): string => `/scenes/${LEGACY.has(name) ? 'discord' : 'disc'}-${name}.webp`;

const hex = (n: number | undefined): string => `#${(n ?? 0x5865f2).toString(16).padStart(6, '0')}`;

export function DiscordEmbedPreview({
  message,
  botName,
  banner,
  thumbnail,
  device = 'desktop',
}: {
  message: PreviewMessage;
  botName: string;
  banner: string | null;
  thumbnail: string | null;
  device?: 'desktop' | 'phone';
}) {
  const embed = message.embeds[0];
  const buttons = message.components?.[0]?.components ?? [];
  const phone = device === 'phone';
  return (
    <div
      className="rounded-lg border border-line bg-[#313338] p-3 text-[#dbdee1]"
      style={{ width: phone ? 340 : '100%', maxWidth: '100%' }}
      aria-label={`Aperçu Discord (${phone ? 'téléphone' : 'ordinateur'})`}
    >
      <div className="flex gap-3">
        <div
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#5865f2] text-xs font-semibold text-white"
          aria-hidden="true"
        >
          {botName.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            <span className="font-medium text-white">{botName}</span>{' '}
            <span className="rounded bg-[#5865f2] px-1 text-[10px] text-white">BOT</span>
          </p>
          {message.content && <DiscordText text={message.content} className="mt-0.5 text-sm" />}
          {embed && (
            <div
              className="mt-1 max-w-[520px] overflow-hidden rounded border-l-4 bg-[#2b2d31]"
              style={{ borderLeftColor: hex(embed.color) }}
            >
              <div className="space-y-2 p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    {embed.title && <p className="break-words font-semibold text-white">{embed.title}</p>}
                    {embed.description && <DiscordText text={embed.description} className="break-words text-sm" />}
                  </div>
                  {thumbnail && (
                    // eslint-disable-next-line @next/next/no-img-element -- aperçu : icône locale du catalogue
                    <img
                      src={`/icons/${thumbnail}-96.webp`}
                      alt=""
                      width={56}
                      height={56}
                      className="size-14 shrink-0 rounded object-contain"
                    />
                  )}
                </div>
                {embed.fields && embed.fields.length > 0 && (
                  <div className={phone ? 'grid gap-2' : 'grid gap-2 sm:grid-cols-3'}>
                    {embed.fields.map((f, i) => (
                      <div key={i} className={f.inline || phone ? '' : 'sm:col-span-3'}>
                        <p className="text-xs font-semibold text-white">{f.name}</p>
                        <DiscordText text={f.value} className="break-words text-sm" />
                      </div>
                    ))}
                  </div>
                )}
                {banner && (
                  // eslint-disable-next-line @next/next/no-img-element -- aperçu : bannière locale du catalogue
                  <img
                    src={bannerPath(banner)}
                    alt=""
                    width={1024}
                    height={427}
                    className="w-full rounded"
                    loading="lazy"
                    decoding="async"
                  />
                )}
                {embed.footer && <p className="text-xs text-[#949ba4]">{embed.footer.text}</p>}
              </div>
            </div>
          )}
          {buttons.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {buttons.map((b, i) => (
                <span key={i} className="rounded bg-[#4e5058] px-3 py-1.5 text-sm text-white">
                  {b.label} <span aria-hidden="true">↗</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
