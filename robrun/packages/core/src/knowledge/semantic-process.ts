/** Chargeur « processus enfant » du moteur sémantique : le modèle n'existe que dans l'enfant, arrêté après inactivité (mémoire rendue). */
import { fork, type ChildProcess } from 'node:child_process';
import type { RawLoader } from './semantic';

/** Variables transmises à l'enfant : liste blanche (jamais de secret : ni base, ni jeton Discord, ni clé de session). */
const PASSTHROUGH = [
  'PATH',
  'HOME',
  'TMPDIR',
  'NODE_OPTIONS',
  'NODE_EXTRA_CA_CERTS',
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'NO_PROXY',
  'https_proxy',
  'http_proxy',
  'no_proxy',
  'HF_HOME',
  'TRANSFORMERS_CACHE',
  'HF_HUB_OFFLINE',
];
function passthroughEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of PASSTHROUGH) {
    const v = process.env[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function createWorkerLoader(opts: {
  workerPath: string;
  model: string;
  readyTimeoutMs?: number;
  maxOldSpaceMb?: number;
}): RawLoader {
  return () =>
    new Promise((resolve, reject) => {
      const child: ChildProcess = fork(opts.workerPath, [], {
        env: { ...passthroughEnv(), ASSISTANT_SEMANTIC_MODEL: opts.model } as unknown as NodeJS.ProcessEnv,
        execArgv: [`--max-old-space-size=${opts.maxOldSpaceMb ?? 256}`],
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      });
      const pending = new Map<number, { ok: (v: number[][]) => void; ko: (e: Error) => void }>();
      let seq = 0;
      let done = false;
      const fatal = (e: Error) => {
        for (const p of pending.values()) p.ko(e);
        pending.clear();
      };
      const timer = setTimeout(() => {
        if (!done) {
          child.kill('SIGKILL');
          reject(new Error('chargement du modèle trop long'));
        }
      }, opts.readyTimeoutMs ?? 60_000);
      timer.unref();
      child.on('message', (m: { ready?: boolean; error?: string; id?: number; ok?: boolean; vectors?: number[][] }) => {
        if (m.ready !== undefined) {
          done = true;
          clearTimeout(timer);
          if (!m.ready) return reject(new Error(m.error ?? 'modèle indisponible'));
          return resolve({
            encode: (texts, kind) =>
              new Promise((ok, ko) => {
                const id = ++seq;
                pending.set(id, { ok, ko });
                child.send({ id, op: 'encode', texts, kind }, (err) => {
                  if (err) {
                    pending.delete(id);
                    ko(err);
                  }
                });
              }),
            close: () =>
              new Promise<void>((res) => {
                child.once('exit', () => res());
                fatal(new Error('arrêt'));
                child.kill('SIGTERM');
                setTimeout(() => child.kill('SIGKILL'), 2000).unref();
              }),
          });
        }
        const p = m.id === undefined ? undefined : pending.get(m.id);
        if (!p || m.id === undefined) return;
        pending.delete(m.id);
        if (m.ok && m.vectors) p.ok(m.vectors);
        else p.ko(new Error(m.error ?? 'erreur'));
      });
      child.on('exit', () => {
        clearTimeout(timer);
        if (!done) reject(new Error('le processus du modèle s’est arrêté'));
        fatal(new Error('processus arrêté'));
      });
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
}
