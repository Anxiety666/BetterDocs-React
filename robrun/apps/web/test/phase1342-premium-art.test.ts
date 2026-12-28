import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import manifest from '../src/lib/game-icons.manifest.json';
import { levelRingIcon, gradeIcon, referencedIconIds, levelIcon, LEVEL_EMBLEM_BY_BAND, MEDAL_ICON } from '../src/lib/premium-art';
import { iconSrc, ICON_SIZES } from '../src/lib/game-icons';

const ROOT = join(__dirname, '..', '..', '..');
const catalogue = JSON.parse(readFileSync(join(ROOT, 'docs/ressources/premium-13-4-2-catalogue.json'), 'utf8')) as {
  icones: { id: string }[];
};
interface Prov {
  retenues: Record<string, { sha256Original: string; revueHumaine: string }>;
  refusees?: Record<string, string>;
}
const prov1342 = JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-13-4-2/provenance.json'), 'utf8')) as Prov;
// 13.6.1 (lot A) : les 4 icônes refusées en 13.4.2 ont été régénérées et retenues ; la provenance des deux phases s'additionne.
const prov1361 = JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-13-6-1/provenance.json'), 'utf8')) as Prov;
// 13.7 : 105 icônes retenues après relecture (les scènes y figurent aussi, avec type 'scene', et ne sont pas des icônes du manifeste).
const prov137raw = JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-13-7/provenance.json'), 'utf8')) as {
  retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
};
const prov137 = Object.fromEntries(Object.entries(prov137raw.retenues).filter(([, e]) => e.type === 'icone'));
// 13.7 (site) : classes d'armes/objets, emblèmes d'univers (créations originales, graine 51) ; les scènes ne sont pas des icônes du manifeste.
const provSiteRaw = JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-site-13-7/provenance.json'), 'utf8')) as {
  retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
};
const provSite = Object.fromEntries(Object.entries(provSiteRaw.retenues).filter(([, e]) => e.type === 'icone'));
// 13.7.1 : armes (46) et objets (76) ; `objet-autoradio` remplace la version de 13.7 (même identifiant, nouvelle empreinte : on garde la plus récente).
const provG = Object.fromEntries(
  Object.entries(
    (
      JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-graphics-13-7-1/provenance.json'), 'utf8')) as {
        retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
      }
    ).retenues,
  ).filter(([, e]) => e.type === 'icone'),
);
// 13.7.2 : 295 illustrations individuelles d'objets + refonte des graphismes du site (mêmes identifiants que 13.4.2 à 13.7.1 pour les remplacements).
const provH = Object.fromEntries(
  ['objets', 'site'].flatMap((part) =>
    Object.entries(
      (
        JSON.parse(readFileSync(join(ROOT, `assets/illustrations/premium-graphics-13-7-2/${part}/provenance.json`), 'utf8')) as {
          retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
        }
      ).retenues,
    ).filter(([, e]) => e.type === 'icone'),
  ),
);
// 13.7.3 : emblème et état vide du DISCORD CONTROL CENTER (Quest, graine 8300) ; les six reprises locales gardent leur identifiant.
const prov1373 = Object.fromEntries(
  Object.entries(
    (
      JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-graphics-13-7-3/discord/provenance.json'), 'utf8')) as {
        retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
      }
    ).retenues,
  ).filter(([, e]) => e.type === 'icone'),
);
// 13.7.4 : 19 icônes du centre Discord premium + 30 objets repris (identifiants existants, jamais comptés deux fois).
const prov1374 = (
  JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-13-7-4/provenance.json'), 'utf8')) as {
    retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
  }
).retenues;
// 13.7.5 : 16 icônes du SERVER MANAGER (les scènes et bannières ne sont pas des icônes).
const prov1375 = Object.fromEntries(
  Object.entries(
    (
      JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-13-7-5/provenance.json'), 'utf8')) as {
        retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
      }
    ).retenues,
  ).filter(([, e]) => e.type === 'icone'),
);
// 13.7.7 : 15 icônes SMART AUTOPILOT.
const prov1377 = Object.fromEntries(
  Object.entries(
    (
      JSON.parse(readFileSync(join(ROOT, 'assets/illustrations/premium-13-7-7/provenance.json'), 'utf8')) as {
        retenues: Record<string, { sha256Original: string; revueHumaine: string; type: string }>;
      }
    ).retenues,
  ).filter(([, e]) => e.type === 'icone'),
);
const provGNew = Object.keys(provG).filter((id) => !(id in provSite) && !(id in prov137));
const provHNew = Object.keys(provH).filter(
  (id) => !(id in provG) && !(id in provSite) && !(id in prov137) && !(id in prov1361.retenues) && !(id in prov1342.retenues),
);
const provenance = {
  retenues: {
    ...prov1342.retenues,
    ...prov1361.retenues,
    ...prov137,
    ...provSite,
    ...provG,
    ...provH,
    ...prov1373,
    ...prov1374,
    ...prov1375,
    ...prov1377,
  },
  refusees: Object.fromEntries(Object.entries(prov1342.refusees ?? {}).filter(([id]) => !(id in prov1361.retenues))),
};
const catalogue13 = JSON.parse(readFileSync(join(ROOT, 'docs/ressources/direction-artistique-13-6-1.json'), 'utf8')) as {
  icones: { id: string }[];
};

describe('catalogue graphique centralisé (13.4.2)', () => {
  it('chaque identifiant référencé par le code existe au catalogue, est retenu et a ses fichiers WebP', () => {
    const ids = new Set(
      [...catalogue.icones, ...catalogue13.icones]
        .map((i) => i.id)
        .concat(
          Object.keys(prov137),
          Object.keys(provSite),
          Object.keys(provG),
          Object.keys(provH),
          Object.keys(prov1373),
          Object.keys(prov1374),
          Object.keys(prov1375),
          Object.keys(prov1377),
        ),
    );
    for (const id of new Set(referencedIconIds())) {
      expect(ids.has(id), `${id} absent du catalogue`).toBe(true);
      expect(manifest.available, `${id} non retenu`).toContain(id);
      for (const s of ICON_SIZES) expect(existsSync(join(ROOT, 'apps/web/public/icons', `${id}-${s}.webp`)), `${id}-${s}`).toBe(true);
    }
  });

  it('le manifeste ne contient que des icônes relues, avec provenance et empreinte ; les refusées n’y sont pas', () => {
    for (const id of manifest.available) {
      expect(provenance.retenues[id]?.revueHumaine).toBe('retenue');
      expect(provenance.retenues[id]?.sha256Original).toMatch(/^[0-9a-f]{64}$/);
    }
    for (const id of Object.keys(provenance.refusees)) {
      expect(manifest.available).not.toContain(id);
      expect(iconSrc(id, 64)).toBeNull();
    }
    expect(manifest.available.length + Object.keys(provenance.refusees).length).toBe(
      catalogue.icones.length +
        Object.keys(prov1361.retenues).length +
        Object.keys(prov137).length +
        Object.keys(provSite).length +
        provGNew.length +
        provHNew.length +
        Object.keys(prov1373).length +
        Object.keys(prov1374).filter(
          (id) =>
            !(id in prov137) &&
            !(id in provSite) &&
            !(id in provG) &&
            !(id in provH) &&
            !(id in prov1373) &&
            !(id in prov1361.retenues) &&
            !(id in prov1342.retenues),
        ).length +
        Object.keys(prov1375).length +
        Object.keys(prov1377).length -
        4,
    );
  });

  it('les 9 paliers de niveau et les 5 raretés ont une icône ; seul le dernier palier est légendaire', () => {
    expect(LEVEL_EMBLEM_BY_BAND).toHaveLength(9);
    expect(levelIcon(8)).toBe('niveau-5');
    expect(levelIcon(7)).not.toBe('niveau-5');
    expect(levelIcon(-3)).toBe('niveau-1');
    expect(levelIcon(99)).toBe('niveau-5');
    expect(new Set(Object.values(MEDAL_ICON)).size).toBe(5);
  });

  it('une icône absente du manifeste ne rend rien (jamais d’image cassée)', () => {
    expect(iconSrc('icone-inexistante', 48)).toBeNull();
    expect(iconSrc('../etc/passwd', 48)).toBeNull();
    expect(iconSrc('univers-qg', 20)).toBe('/icons/univers-qg-32.webp');
  });

  it('public/icons ne contient que des WebP d’icônes au bon format (le dossier est public, sans session)', () => {
    const files = readdirSync(join(__dirname, '..', 'public', 'icons'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f, f).toMatch(/^[a-z0-9-]+-(32|48|64|96|128|256|512)\.webp$/u);
    for (const id of manifest.available)
      for (const n of [32, 48, 64, 96, 128, 256, 512]) expect(files, `${id}-${n}`).toContain(`${id}-${n}.webp`);
  });
});

describe('anneaux de niveau et grades (13.6.1)', () => {
  it('choisit l’anneau par palier et n’invente aucun grade hors plage', () => {
    expect([1, 29, 30, 59, 60, 89, 90, 100].map(levelRingIcon)).toEqual([
      'anneau-niveau-acier',
      'anneau-niveau-acier',
      'anneau-niveau-bronze',
      'anneau-niveau-bronze',
      'anneau-niveau-or',
      'anneau-niveau-or',
      'anneau-niveau-mythe',
      'anneau-niveau-mythe',
    ]);
    expect([5, 10, 19, 20, 39, 40, 49, 50, 60, 74, 75, 89, 90].map(gradeIcon)).toEqual([
      null,
      'grade-eclaireur',
      'grade-eclaireur',
      null,
      null,
      'grade-tacticien',
      'grade-tacticien',
      null,
      'grade-champion',
      'grade-champion',
      'grade-legende',
      'grade-legende',
      null,
    ]);
  });
  it('les icônes utilisées sont toutes au manifeste', () => {
    for (const id of referencedIconIds()) expect(manifest.available, id).toContain(id);
  });
});
