import { z } from 'zod';
import { escapeMarkdown } from '../events/embed';
import { failure, type CenterDeps, type CenterFailure } from '../discord-center/context';
import { runWrite, type ManagerContext } from './context';
import { DISCORD_BANNERS, bannerImage, type DiscordBanner } from '../discord/icon-thumb';
import { isSelfAssignableRole } from './role-policy';
import { blockedAutoRoles } from './self-roles';
import { RECRUITMENT_BUTTON, getRecruitmentConfig } from './recruitment';
import { TICKET_BUTTON } from './tickets';
import { getWelcomeConfig, onboardingId, rulesComponents } from './welcome';

/**
 * Panneaux publiés dans un salon (13.7.5) : ouverture de ticket (menu), candidature (bouton), règlement et intégration (boutons).
 * Un panneau n'accorde rien par lui-même : chaque clic est revérifié par le service correspondant.
 */
export const panelInputSchema = z
  .object({
    kind: z.enum(['tickets', 'recruitment', 'rules']),
    channelId: z.string().regex(/^\d{17,20}$/),
    banner: z
      .enum(DISCORD_BANNERS as unknown as [DiscordBanner, ...DiscordBanner[]])
      .nullable()
      .default(null),
    idempotencyKey: z.string().min(16).max(64),
  })
  .strict();
export type PanelInput = z.infer<typeof panelInputSchema>;

const NO_MENTIONS = { parse: [] as 'everyone'[], roles: [] as string[], users: [] as string[] };

export async function buildPanel(
  deps: CenterDeps,
  input: Pick<PanelInput, 'kind' | 'banner'>,
): Promise<{ ok: true; body: Record<string, unknown> } | CenterFailure> {
  // Bannière par défaut du panneau (sans site https : aucune image, message inchangé).
  const fallback = input.kind === 'tickets' ? 'tickets' : input.kind === 'recruitment' ? 'recrutement' : 'reglement';
  const image = bannerImage(deps.siteUrl, input.banner ?? fallback);
  const imageField = image ? { image } : {};
  if (input.kind === 'tickets') {
    const cats = await deps.prisma.ticketCategory.findMany({
      where: { enabled: true, confidential: false },
      orderBy: [{ position: 'asc' }, { label: 'asc' }],
      take: 25,
    });
    if (cats.length === 0) return failure(409, 'aucune_categorie', 'Créez au moins une catégorie de tickets active.');
    return {
      ok: true,
      body: {
        embeds: [
          {
            title: 'Ouvrir un ticket',
            description: 'Choisissez le sujet dans le menu : un salon privé sera créé pour vous et l’équipe concernée.',
            color: 0x3fa7a0,
            ...imageField,
          },
        ],
        allowed_mentions: NO_MENTIONS,
        components: [
          {
            type: 1,
            components: [
              {
                type: 3,
                custom_id: `${TICKET_BUTTON}:open`,
                placeholder: 'Choisir un sujet…',
                options: cats.map((c) => ({
                  label: c.label.slice(0, 100),
                  value: c.key,
                  ...(c.description ? { description: c.description.slice(0, 100) } : {}),
                })),
              },
            ],
          },
        ],
      },
    };
  }
  if (input.kind === 'recruitment') {
    const cfg = await getRecruitmentConfig(deps.prisma);
    if (!cfg.enabled) return failure(409, 'recrutement_ferme', 'Activez le recrutement avant de publier le panneau.');
    return {
      ok: true,
      body: {
        embeds: [
          {
            title: 'Nous rejoindre',
            description: 'Déposez votre candidature : elle sera lue par les responsables.',
            color: 0x3fa7a0,
            ...imageField,
          },
        ],
        allowed_mentions: NO_MENTIONS,
        components: [{ type: 1, components: [{ type: 2, style: 3, label: 'Candidater', custom_id: `${RECRUITMENT_BUTTON}:apply` }] }],
      },
    };
  }
  const cfg = await getWelcomeConfig(deps.prisma);
  if (!cfg.enabled) return failure(409, 'module_desactive', 'Activez l’accueil avant de publier le règlement.');
  const roles = await deps.discord.getGuildRoles(deps.guildId);
  const bot = await deps.discord.getBotUser();
  const botMember = bot ? await deps.discord.getGuildMember(deps.guildId, bot.id) : null;
  const botTop = Math.max(-1, ...(botMember?.roles ?? []).map((id) => roles.find((r) => r.id === id)?.position ?? -1));
  const blockedSelf = await blockedAutoRoles(deps.prisma, cfg.selfRoleIds);
  const self = cfg.selfRoleIds
    .filter((id) => !blockedSelf.has(id))
    .map((id) => roles.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => !!r && isSelfAssignableRole(r, deps.guildId, botTop))
    .slice(0, 5);
  const rows: unknown[] = [...rulesComponents(cfg.rulesRoleId !== null)];
  if (cfg.steps.length > 0)
    rows.push({
      type: 1,
      components: cfg.steps
        .slice(0, 5)
        .map((s) => ({ type: 2, style: 2, label: s.title.slice(0, 80), custom_id: onboardingId('step', s.id) })),
    });
  if (self.length > 0)
    rows.push({
      type: 1,
      components: self.map((r) => ({ type: 2, style: 2, label: r.name.slice(0, 80), custom_id: onboardingId('selfrole', r.id) })),
    });
  return {
    ok: true,
    body: {
      embeds: [
        {
          title: 'Règlement et accueil',
          description: escapeMarkdown(cfg.rulesText).slice(0, 3500) || 'Bienvenue.',
          color: 0x3fa7a0,
          ...imageField,
        },
      ],
      allowed_mentions: NO_MENTIONS,
      components: rows,
    },
  };
}

/** Publication : salon textuel existant, panneau construit sur l'état courant. Écriture encadrée (interrupteur général, idempotence, anti-spam, journal, audit). */
export async function publishPanel(ctx: ManagerContext, input: PanelInput) {
  const deps = ctx.deps;
  const channel = ctx.channels.find((c) => c.id === input.channelId);
  if (!channel || (channel.type !== 0 && channel.type !== 5))
    return failure(422, 'salon_invalide', 'Le salon doit être un salon textuel du serveur.');
  if (ctx.settings.protectedChannelIds.includes(channel.id) && !ctx.isOwner)
    return failure(403, 'salon_protege', 'Ce salon est protégé : seul un administrateur principal peut y publier un panneau.');
  const built = await buildPanel(deps, input);
  if (!built.ok) return built;
  const area = input.kind === 'tickets' ? 'TICKET' : input.kind === 'recruitment' ? 'RECRUITMENT' : 'WELCOME';
  return runWrite(ctx, { area, action: 'panel', targetId: channel.id, idempotencyKey: input.idempotencyKey }, async () => {
    const sent = await deps.discord.createMessage(channel.id, built.body as never, `panel:${input.idempotencyKey}`);
    if (input.kind === 'rules') await deps.prisma.welcomeConfig.updateMany({ where: { id: 'welcome' }, data: { rulesMessageId: sent.id } });
    return { messageId: sent.id };
  });
}
