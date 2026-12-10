import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import {
  COMMANDS,
  COMMAND_NAMES,
  OPTION_TYPE,
  PUBLISH_OPTION,
  getCommandSpec,
  isCommandName,
  type CommandName,
  type CommandSpec,
} from './catalog';

/** Réglage effectif d'une commande (valeurs par défaut : activée, jamais publique). */
export interface CommandSettingView {
  command: CommandName;
  enabled: boolean;
  allowPublic: boolean;
  version: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

export type CommandSettings = Record<CommandName, CommandSettingView>;

export async function getCommandSettings(prisma: PrismaClient): Promise<CommandSettings> {
  const rows = await prisma.discordCommandSetting.findMany();
  const byName = new Map(rows.map((r) => [r.command, r]));
  return Object.fromEntries(
    COMMAND_NAMES.map((command) => {
      const row = byName.get(command);
      const spec = getCommandSpec(command)!;
      return [
        command,
        {
          command,
          enabled: row?.enabled ?? true,
          // Défense en profondeur : la publication n'existe que pour les commandes publiables, même si la base disait autre chose.
          allowPublic: spec.shareable ? (row?.allowPublic ?? false) : false,
          version: row?.version ?? 0,
          updatedBy: row?.updatedBy ?? null,
          updatedAt: row?.updatedAt.toISOString() ?? null,
        } satisfies CommandSettingView,
      ];
    }),
  ) as CommandSettings;
}

export async function getCommandSetting(prisma: PrismaClient, command: CommandName): Promise<CommandSettingView> {
  return (await getCommandSettings(prisma))[command];
}

export type UpdateSettingResult =
  { ok: true; setting: CommandSettingView } | { ok: false; code: 'unknown_command' | 'not_shareable' | 'conflict'; message: string };

export async function updateCommandSetting(
  prisma: PrismaClient,
  p: {
    command: string;
    enabled?: boolean | undefined;
    allowPublic?: boolean | undefined;
    /** Version lue par l'éditeur (0 = jamais modifiée) : détecte une modification concurrente. */
    expectedVersion: number;
    actor: { discordId: string; username: string };
    ip?: string | null;
    now: Date;
  },
): Promise<UpdateSettingResult> {
  if (!isCommandName(p.command)) return { ok: false, code: 'unknown_command', message: 'Commande inconnue.' };
  const spec = getCommandSpec(p.command)!;
  if (p.allowPublic === true && !spec.shareable) {
    return {
      ok: false,
      code: 'not_shareable',
      message: 'Cette commande ne peut jamais être publiée dans un salon (données financières détaillées).',
    };
  }
  const command = p.command;
  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.discordCommandSetting.findUnique({ where: { command } });
      if ((before?.version ?? 0) !== p.expectedVersion) {
        return {
          ok: false,
          code: 'conflict',
          message: 'Ces réglages ont été modifiés entre-temps. Rechargez la page avant de réessayer.',
        } as const;
      }
      const next = {
        enabled: p.enabled ?? before?.enabled ?? true,
        allowPublic: spec.shareable ? (p.allowPublic ?? before?.allowPublic ?? false) : false,
      };
      const row = before
        ? await tx.discordCommandSetting.update({
            where: { command },
            data: { ...next, version: before.version + 1, updatedBy: p.actor.discordId },
          })
        : await tx.discordCommandSetting.create({ data: { command, ...next, version: 1, updatedBy: p.actor.discordId } });
      await tx.discordCommandRegistration.upsert({
        where: { id: 'guild' },
        create: { id: 'guild', requestedAt: p.now },
        update: { requestedAt: p.now },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'discord_command.updated',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'discord_command',
        targetId: command,
        details: {
          before: { enabled: before?.enabled ?? true, allowPublic: before?.allowPublic ?? false },
          after: { enabled: row.enabled, allowPublic: row.allowPublic },
        },
        ip: p.ip ?? null,
      });
      const setting: CommandSettingView = {
        command,
        enabled: row.enabled,
        allowPublic: spec.shareable ? row.allowPublic : false,
        version: row.version,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt.toISOString(),
      };
      return { ok: true, setting } as const;
    });
  } catch (err) {
    // Deux créations simultanées de la même ligne : l'une gagne, l'autre est un conflit de version.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { ok: false, code: 'conflict', message: 'Ces réglages ont été modifiés entre-temps. Rechargez la page avant de réessayer.' };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------- enregistrement

export interface CommandRegistrationView {
  status: 'never' | 'ok' | 'error';
  requestedAt: string | null;
  registeredAt: string | null;
  commandCount: number;
  lastError: string | null;
  /** Une réinstallation est en attente (demandée après le dernier enregistrement réussi). */
  pending: boolean;
}

export async function readCommandRegistration(prisma: PrismaClient): Promise<CommandRegistrationView> {
  const row = await prisma.discordCommandRegistration.findUnique({ where: { id: 'guild' } });
  const status = row?.status === 'ok' || row?.status === 'error' ? row.status : 'never';
  return {
    status,
    requestedAt: row?.requestedAt?.toISOString() ?? null,
    registeredAt: row?.registeredAt?.toISOString() ?? null,
    commandCount: row?.commandCount ?? 0,
    lastError: row?.lastError ?? null,
    pending: Boolean(row?.requestedAt && (!row.registeredAt || row.requestedAt > row.registeredAt)),
  };
}

/** « Réinstaller les commandes » : le bot les réenregistre à son prochain passage (moins d'une minute). */
export async function requestCommandReinstall(
  prisma: PrismaClient,
  p: { actor: { discordId: string; username: string }; ip?: string | null; now: Date },
): Promise<CommandRegistrationView> {
  await prisma.$transaction(async (tx) => {
    await tx.discordCommandRegistration.upsert({
      where: { id: 'guild' },
      create: { id: 'guild', requestedAt: p.now },
      update: { requestedAt: p.now },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'discord_command.reinstall_requested',
      actorDiscordId: p.actor.discordId,
      actorName: p.actor.username,
      targetType: 'discord_command',
      targetId: 'all',
      ip: p.ip ?? null,
    });
  });
  return readCommandRegistration(prisma);
}

// ---------------------------------------------------------------------------------------------- définitions

export interface CommandPayload {
  name: string;
  description: string;
  type: 1;
  /** Les commandes n'existent que sur le serveur : jamais en message privé. */
  dm_permission: false;
  /** Aucune restriction native : l'accès est vérifié à CHAQUE utilisation d'après les rôles Discord actuels. */
  default_member_permissions: null;
  options: readonly unknown[];
}

function payloadOf(spec: CommandSpec, setting: CommandSettingView): CommandPayload {
  // Discord exige les options obligatoires avant les facultatives ; « publier » vient en dernier.
  const withPublish = spec.shareable && setting.allowPublic;
  const hasSub = spec.options.some((o) => o.type === OPTION_TYPE.SUB_COMMAND);
  // Avec des sous-commandes, « publier » se place DANS les sous-commandes publiables (Discord interdit les options au premier niveau).
  const options = hasSub
    ? spec.options.map((o) => {
        const { publishable, ...rest } = o;
        return publishable && withPublish ? { ...rest, options: [...(o.options ?? []), PUBLISH_OPTION] } : rest;
      })
    : [...spec.options, ...(withPublish ? [PUBLISH_OPTION] : [])];
  return { name: spec.name, description: spec.description, type: 1, dm_permission: false, default_member_permissions: null, options };
}

/** Commandes à enregistrer : seulement les commandes ACTIVÉES, avec « publier » si l'administrateur l'a autorisé. */
export function desiredCommands(settings: CommandSettings): CommandPayload[] {
  return COMMANDS.filter((c) => settings[c.name].enabled).map((c) => payloadOf(c, settings[c.name]));
}

/** Empreinte stable de la liste (sert à ne réenregistrer que si quelque chose a changé). */
export function commandsHash(payload: readonly CommandPayload[]): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}
