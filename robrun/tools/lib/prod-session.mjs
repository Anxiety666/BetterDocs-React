// Session authentifiée pour mesurer la PRODUCTION locale (next build + next start) sans affaiblir l'authentification et sans vrai Discord.
//
// Principe : l'application de production recalcule les droits à chaque requête ; une permission ordinaire est acceptée sur le cache de
// la base pendant 60 s maximum (`User.rolesVerifiedAt`, voir CLAUDE.md « Fraîcheur »). Ce module joue seulement le rôle du bot :
//   1. il crée une ligne `Session` EXACTEMENT comme le fait `createSession` (jeton aléatoire 256 bits, empreinte HMAC `session:<jeton>`),
//   2. il rafraîchit `rolesVerifiedAt` d'UN membre de la base de démonstration toutes les 20 s (ce que fait la réconciliation du bot).
// Aucun code de l'application n'est modifié ; aucune règle de fraîcheur n'est assouplie ; les pages à permission SENSIBLE (administration,
// finances détaillées : 10 s ou vérification en direct) ne sont donc PAS mesurables ainsi — elles retombent en 503, comme en vrai si Discord est injoignable.
// Garde-fous : base locale uniquement, nom contenant « test », jamais de secret affiché.
import { createHmac, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';

function sql(conn, statement) {
  const r = spawnSync(
    'psql',
    ['-h', conn.host, '-p', String(conn.port), '-U', conn.user, '-d', conn.db, '-tA', '-v', 'ON_ERROR_STOP=1', '-c', statement],
    {
      env: { ...process.env, PGPASSWORD: conn.password },
      encoding: 'utf8',
    },
  );
  if (r.status !== 0) throw new Error(`psql a échoué : ${r.stderr.trim().split('\n')[0]}`);
  return r.stdout.trim();
}

/** `conn` = { host, port, user, password, db } ; `secret` = SESSION_SECRET du serveur mesuré ; `userId` = User.id d'un membre de démonstration. */
export function mintSession({ conn, secret, userId, refreshMs = 20_000 }) {
  if (!['localhost', '127.0.0.1'].includes(conn.host)) throw new Error('base refusée : locale uniquement');
  if (!/test/i.test(conn.db)) throw new Error('base refusée : le nom doit contenir « test » (base de démonstration)');
  if (!/^[a-z0-9]{20,32}$/.test(userId)) throw new Error('identifiant de membre invalide');
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHmac('sha256', secret).update(`session:${token}`).digest('base64url');
  const id = `perf${randomBytes(10).toString('hex')}`;
  sql(
    conn,
    `INSERT INTO "Session" (id, "tokenHash", "userId", "expiresAt", "lastSeenAt", "userAgent") VALUES ('${id}', '${tokenHash}', '${userId}', now() + interval '2 hours', now(), 'mesure-performance-locale')`,
  );
  const refresh = () => sql(conn, `UPDATE "User" SET "rolesVerifiedAt" = now() WHERE id = '${userId}'`);
  refresh();
  const timer = setInterval(() => {
    try {
      refresh();
    } catch {
      /* la mesure échouera visiblement (503) plutôt que de rester silencieuse */
    }
  }, refreshMs);
  return {
    token,
    stop() {
      clearInterval(timer);
      sql(conn, `DELETE FROM "Session" WHERE id = '${id}'`); // la session de mesure ne survit pas à la mesure
    },
  };
}
