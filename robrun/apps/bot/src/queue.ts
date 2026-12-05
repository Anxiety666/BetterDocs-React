/**
 * File d'exécution par clé : les tâches d'une même clé s'exécutent strictement l'une après l'autre, dans l'ordre
 * d'arrivée ; des clés différentes s'exécutent en parallèle. Garantit qu'un « départ » n'est jamais traité avant
 * l'« arrivée » qui le précède pour le même membre (les gestionnaires d'événements sont asynchrones).
 */
export class KeyedQueue {
  private readonly tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.tails.set(key, next);
    const cleanup = () => {
      if (this.tails.get(key) === next) this.tails.delete(key);
    };
    next.then(cleanup, cleanup);
    return next;
  }

  /** Nombre de clés actuellement en cours de traitement (diagnostic / tests). */
  get pending(): number {
    return this.tails.size;
  }
}
