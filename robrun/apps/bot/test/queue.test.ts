import { describe, expect, it } from 'vitest';
import { KeyedQueue } from '../src/queue';

const tick = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('file par clé', () => {
  it("exécute dans l'ordre d'arrivée pour une même clé, même si la première tâche est plus lente", async () => {
    const q = new KeyedQueue();
    const order: string[] = [];
    await Promise.all([
      q.run('m1', async () => {
        await tick(30);
        order.push('arrivée');
      }),
      q.run('m1', () => Promise.resolve(order.push('mise à jour'))),
      q.run('m1', () => Promise.resolve(order.push('départ'))),
    ]);
    expect(order).toEqual(['arrivée', 'mise à jour', 'départ']);
  });

  it('des clés différentes ne se bloquent pas', async () => {
    const q = new KeyedQueue();
    const order: string[] = [];
    await Promise.all([
      q.run('a', async () => {
        await tick(30);
        order.push('a');
      }),
      q.run('b', () => Promise.resolve(order.push('b'))),
    ]);
    expect(order).toEqual(['b', 'a']);
  });

  it('une tâche en échec ne bloque pas la suivante et la file se nettoie', async () => {
    const q = new KeyedQueue();
    const failing = q.run('k', () => Promise.reject(new Error('boom')));
    const after = q.run('k', () => Promise.resolve('ok'));
    await expect(failing).rejects.toThrow('boom');
    await expect(after).resolves.toBe('ok');
    await tick(5);
    expect(q.pending).toBe(0);
  });
});
