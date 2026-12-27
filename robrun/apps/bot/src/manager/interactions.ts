import {
  ONBOARDING_BUTTON,
  RECRUITMENT_BUTTON,
  TICKET_BUTTON,
  VOICE_BUTTON,
  actFromChannel,
  applicationNotifyBody,
  canSeeCategory,
  completeOnboardingStep,
  getRecruitmentConfig,
  openTicket,
  ownerAction,
  parseOnboardingId,
  questionSchema,
  submitApplication,
  toggleSelfRole,
  ticketIntroBody,
  type CenterDeps,
  type CommandEnv,
} from '@robrun/core';

/** Interactions du SERVER MANAGER (13.7.5) : tickets, candidatures, règlement et intégration, salons vocaux temporaires. */
export interface ModalSpec {
  customId: string;
  title: string;
  fields: { id: string; label: string; style: 'short' | 'paragraph'; required: boolean; maxLength: number; placeholder?: string }[];
}

export interface ManagerPayload {
  content?: string;
  embeds?: unknown[];
  components?: unknown[];
}

export interface ManagerInteractionLike {
  id: string;
  guildId: string | null;
  user: { id: string; bot: boolean; username: string };
  customId: string;
  kind: 'component' | 'modal';
  values?: readonly string[];
  /** Valeur d'un champ de formulaire (chaîne vide si absent). */
  field(id: string): string;
  /** Réponse privée immédiate. */
  reply(payload: ManagerPayload): Promise<void>;
  deferReply(): Promise<void>;
  editReply(payload: ManagerPayload): Promise<void>;
  showModal(modal: ModalSpec): Promise<void>;
}

export interface VoiceView {
  membersIn(channelId: string): string[];
}

export type ManagerEnv = Pick<CommandEnv, 'prisma' | 'discord' | 'guildId' | 'siteUrl' | 'logger' | 'now' | 'ownerDiscordIds'>;

export const MANAGER_PREFIXES: readonly string[] = [ONBOARDING_BUTTON, TICKET_BUTTON, RECRUITMENT_BUTTON, VOICE_BUTTON];
export const isManagerCustomId = (id: string): boolean => MANAGER_PREFIXES.includes(id.split(':')[0] ?? '');

const SNOW = /^\d{17,20}$/;
const txt = (content: string): ManagerPayload => ({ content: content.slice(0, 1900) });
const depsOf = (env: ManagerEnv): CenterDeps => ({
  prisma: env.prisma,
  discord: env.discord,
  guildId: env.guildId,
  now: env.now,
  ...(env.siteUrl ? { siteUrl: env.siteUrl } : {}),
});

/** Rôles du cliqueur lus EN DIRECT (jamais ceux d'un message ni d'un cache) ; `null` si Discord ne répond pas. */
async function liveRoles(env: ManagerEnv, discordId: string): Promise<string[] | null> {
  try {
    return (await env.discord.getGuildMember(env.guildId, discordId))?.roles ?? null;
  } catch {
    return null;
  }
}

const PROBLEM = 'Discord ne répond pas pour le moment : réessayez dans un instant.';

/** Retourne `true` si l'interaction appartenait au SERVER MANAGER (traitée ou refusée), `false` sinon. */
export async function handleManagerInteraction(env: ManagerEnv, voice: VoiceView, i: ManagerInteractionLike): Promise<boolean> {
  if (!isManagerCustomId(i.customId)) return false;
  try {
    if (i.guildId !== env.guildId || i.user.bot) {
      await i.reply(txt('Cette action n’est disponible que sur le serveur du clan.'));
      return true;
    }
    const [prefix, action, arg] = i.customId.split(':');
    const deps = depsOf(env);
    if (prefix === ONBOARDING_BUTTON) await onboarding(deps, i);
    else if (prefix === TICKET_BUTTON) await tickets(env, deps, i, action, arg);
    else if (prefix === RECRUITMENT_BUTTON) await recruitment(env, deps, i, action);
    else await voiceControls(env, deps, voice, i, action, arg);
  } catch (error) {
    env.logger?.error('Échec d’une interaction du SERVER MANAGER', { error });
    await i.reply(txt(PROBLEM)).catch(() => i.editReply(txt(PROBLEM)).catch(() => undefined));
  }
  return true;
}

async function answer(i: ManagerInteractionLike, payload: ManagerPayload): Promise<void> {
  await i.editReply(payload);
}

// ------------------------------------------------------------------------------------------------ règlement et intégration
async function onboarding(deps: CenterDeps, i: ManagerInteractionLike): Promise<void> {
  const parsed = parseOnboardingId(i.customId);
  if (!parsed) return void (await i.reply(txt('Bouton inconnu.')));
  await i.deferReply();
  if (parsed.action === 'selfrole') {
    if (!parsed.arg || !SNOW.test(parsed.arg)) return answer(i, txt('Rôle invalide.'));
    const r = await toggleSelfRole(deps, i.user.id, parsed.arg);
    return answer(i, txt(r.ok ? (r.added ? 'Rôle ajouté.' : 'Rôle retiré.') : r.message));
  }
  const r = await completeOnboardingStep(
    deps,
    i.user.id,
    parsed.action === 'rules' ? { kind: 'rules' } : { kind: 'step', stepId: parsed.arg ?? '' },
  );
  if (!r.ok) return answer(i, txt(r.message));
  const done = r.completed ? 'Votre intégration est terminée. Bienvenue.' : 'C’est noté.';
  return answer(i, txt(r.roleGranted ? `${done} Le rôle du règlement vous a été attribué.` : done));
}

// ------------------------------------------------------------------------------------------------ tickets
function formModal(
  customId: string,
  title: string,
  qs: { id: string; label: string; required: boolean; maxLength: number }[],
  withSubject: boolean,
): ModalSpec {
  const fields: ModalSpec['fields'] = [];
  if (withSubject) fields.push({ id: 'subject', label: 'Sujet', style: 'short', required: true, maxLength: 100 });
  for (const q of qs.slice(0, withSubject ? 4 : 5))
    fields.push({
      id: q.id,
      label: q.label,
      style: q.maxLength > 120 ? 'paragraph' : 'short',
      required: q.required,
      maxLength: Math.min(q.maxLength, 1000),
    });
  return { customId, title: title.slice(0, 45), fields };
}

async function tickets(
  env: ManagerEnv,
  deps: CenterDeps,
  i: ManagerInteractionLike,
  action: string | undefined,
  arg: string | undefined,
): Promise<void> {
  const isOwner = env.ownerDiscordIds.includes(i.user.id);
  if (action === 'open' && i.kind === 'component') {
    const categoryKey = i.values?.[0] ?? '';
    const roles = await liveRoles(env, i.user.id);
    if (!roles) return void (await i.reply(txt(PROBLEM)));
    const category = await env.prisma.ticketCategory.findUnique({ where: { key: categoryKey } });
    if (!category?.enabled || !canSeeCategory(category, { roleIds: roles, isOwner }))
      return void (await i.reply(txt('Cette catégorie n’est pas disponible.')));
    const qs = questionSchema.array().safeParse(category.questions).data ?? [];
    return void (await i.showModal(formModal(`${TICKET_BUTTON}:form:${category.key}`, category.label, qs, true)));
  }
  if (action === 'form' && i.kind === 'modal' && arg) {
    await i.deferReply();
    const category = await env.prisma.ticketCategory.findUnique({ where: { key: arg } });
    if (!category?.enabled) return answer(i, txt('Cette catégorie n’est plus disponible.'));
    const roles = await liveRoles(env, i.user.id);
    if (!roles || !canSeeCategory(category, { roleIds: roles, isOwner })) return answer(i, txt('Cette catégorie n’est pas disponible.'));
    const qs = questionSchema.array().safeParse(category.questions).data ?? [];
    const answers = Object.fromEntries(qs.map((q) => [q.id, i.field(q.id)]));
    const subject = i.field('subject');
    const r = await openTicket(deps, { discordId: i.user.id, username: i.user.username }, { categoryKey: category.key, subject, answers });
    if (!r.ok) return answer(i, txt(r.message));
    await env.discord
      .createMessage(
        r.channelId,
        ticketIntroBody({ number: r.number, subject: subject.slice(0, 100) || category.label }, category) as never,
        `tkt-intro:${r.number}`,
      )
      .catch((error: unknown) => env.logger?.warn('Message d’accueil du ticket non publié', { error }));
    return answer(i, txt(`Ticket n° ${r.number} ouvert : <#${r.channelId}>`));
  }
  if ((action === 'close' || action === 'claim') && arg && /^\d{1,9}$/.test(arg)) {
    await i.deferReply();
    const roles = await liveRoles(env, i.user.id);
    if (!roles) return answer(i, txt(PROBLEM));
    const r = await actFromChannel(deps, { discordId: i.user.id, roleIds: roles }, Number(arg), action);
    return answer(i, txt(r.message));
  }
  await i.reply(txt('Bouton inconnu.'));
}

// ------------------------------------------------------------------------------------------------ candidatures
async function recruitment(env: ManagerEnv, deps: CenterDeps, i: ManagerInteractionLike, action: string | undefined): Promise<void> {
  if (action === 'apply' && i.kind === 'component') {
    const cfg = await getRecruitmentConfig(env.prisma);
    if (!cfg.enabled) return void (await i.reply(txt('Le recrutement est fermé pour le moment.')));
    return void (await i.showModal(formModal(`${RECRUITMENT_BUTTON}:form`, 'Candidature', cfg.questions, false)));
  }
  if (action === 'form' && i.kind === 'modal') {
    await i.deferReply();
    const cfg = await getRecruitmentConfig(env.prisma);
    const r = await submitApplication(deps, i.user.id, Object.fromEntries(cfg.questions.map((q) => [q.id, i.field(q.id)])));
    if (!r.ok) return answer(i, txt(r.message));
    if (cfg.notifyChannelId)
      await env.discord
        .createMessage(cfg.notifyChannelId, applicationNotifyBody(r.number) as never, `rec:${r.number}`)
        .catch((error: unknown) => env.logger?.warn('Avis de candidature non publié', { error }));
    return answer(i, txt(`Candidature n° ${r.number} envoyée. Les responsables la liront.`));
  }
  await i.reply(txt('Bouton inconnu.'));
}

// ------------------------------------------------------------------------------------------------ salons vocaux temporaires
async function nameOf(env: ManagerEnv, id: string): Promise<string> {
  try {
    const m = await env.discord.getGuildMember(env.guildId, id);
    return (m?.nick ?? m?.user?.global_name ?? m?.user?.username ?? id).slice(0, 80);
  } catch {
    return id;
  }
}

async function voiceControls(
  env: ManagerEnv,
  deps: CenterDeps,
  voice: VoiceView,
  i: ManagerInteractionLike,
  action: string | undefined,
  channelId: string | undefined,
): Promise<void> {
  if (!action || !channelId || !SNOW.test(channelId)) return void (await i.reply(txt('Bouton inconnu.')));
  const run = (a: Parameters<typeof ownerAction>[1]['action']) =>
    ownerAction(deps, { channelId, actorDiscordId: i.user.id, inChannel: voice.membersIn(channelId), action: a });
  const owns = async () => (await env.prisma.tempVoiceChannel.findUnique({ where: { channelId } }))?.ownerDiscordId === i.user.id;
  if (i.kind === 'component' && (action === 'limit' || action === 'rename')) {
    if (!(await owns())) return void (await i.reply(txt('Seul le propriétaire du salon peut faire cela.')));
    return void (await i.showModal(
      action === 'limit'
        ? {
            customId: `${VOICE_BUTTON}:limitm:${channelId}`,
            title: 'Limite de participants',
            fields: [{ id: 'value', label: '0 = illimité', style: 'short', required: true, maxLength: 2 }],
          }
        : {
            customId: `${VOICE_BUTTON}:renamem:${channelId}`,
            title: 'Renommer le salon',
            fields: [{ id: 'value', label: 'Nouveau nom', style: 'short', required: true, maxLength: 50 }],
          },
    ));
  }
  if (i.kind === 'modal') {
    await i.deferReply();
    const value = i.field('value').trim();
    if (action === 'limitm') {
      const r = await run({ kind: 'limit', limit: /^\d{1,2}$/.test(value) ? Number(value) : -1 });
      return answer(i, txt(r.ok ? 'Limite mise à jour.' : r.message));
    }
    if (action === 'renamem') {
      const r = await run({ kind: 'rename', name: value });
      return answer(i, txt(r.ok ? 'Salon renommé.' : r.message));
    }
    return answer(i, txt('Formulaire inconnu.'));
  }
  if (action === 'lock' || action === 'unlock') {
    await i.deferReply();
    const r = await run({ kind: 'lock', locked: action === 'lock' });
    return answer(i, txt(r.ok ? (action === 'lock' ? 'Salon verrouillé.' : 'Salon déverrouillé.') : r.message));
  }
  if (action === 'manage') {
    await i.deferReply();
    if (!(await owns())) return answer(i, txt('Seul le propriétaire du salon peut faire cela.'));
    const others = voice
      .membersIn(channelId)
      .filter((id) => id !== i.user.id)
      .slice(0, 25);
    if (others.length === 0) return answer(i, txt('Personne d’autre n’est dans votre salon.'));
    const options = await Promise.all(others.map(async (id) => ({ label: await nameOf(env, id), value: id })));
    const menu = (a: string, placeholder: string) => ({
      type: 1,
      components: [{ type: 3, custom_id: `${VOICE_BUTTON}:${a}:${channelId}`, placeholder, options }],
    });
    return answer(i, {
      content: 'Choisissez une personne.',
      components: [menu('transfer', 'Transférer la propriété à…'), menu('kick', 'Expulser du salon…')],
    });
  }
  if ((action === 'transfer' || action === 'kick') && i.values?.[0]) {
    await i.deferReply();
    const target = i.values[0];
    const r = await run(action === 'transfer' ? { kind: 'transfer', toDiscordId: target } : { kind: 'kick', targetDiscordId: target });
    return answer(i, txt(r.ok ? (action === 'transfer' ? 'Propriété transférée.' : 'Personne expulsée du salon.') : r.message));
  }
  await i.reply(txt('Bouton inconnu.'));
}
