import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

/** PHASE 13.8 — formulaires : alerte avant de perdre une saisie et protection contre le double envoi. */
describe('13.8 — formulaires harmonisés', () => {
  it('profil et configuration du site préviennent avant de quitter une saisie non enregistrée', () => {
    for (const f of ['components/profile-editor.tsx', 'components/settings-form.tsx'])
      expect(read(f), f).toMatch(/useUnsavedGuard\(dirty\)/);
  });

  it('les fenêtres d’annonce et d’opération demandent confirmation avant de fermer une saisie modifiée', () => {
    for (const f of ['components/announcements-admin.tsx', 'components/operations-admin.tsx']) {
      const s = read(f);
      expect(s, f).toContain('UNSAVED_MESSAGE');
      expect(s, f).toMatch(/onCancel=/);
      expect(s, f).toMatch(/if \(busy\) return;/);
    }
  });

  it('le garde n’écoute que les liens internes et se retire quand le formulaire est propre', () => {
    const s = read('lib/use-unsaved-guard.ts');
    expect(s).toMatch(/if \(!dirty\) return;/);
    expect(s).toMatch(/startsWith\('\/'\)/);
    expect(s).toMatch(/removeEventListener\('beforeunload'/);
  });
});
