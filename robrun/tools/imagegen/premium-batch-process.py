#!/usr/bin/env python3
"""Phase 13.4.2 — traite en local (gratuit) toutes les planches générées d'un lot : lit la file de génération et les prompts figés,
lance premium-process.py par planche. Usage : premium-batch-process.py SORTIE [--only=P1,P2]"""
import json, os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
out = sys.argv[1]
only = next((a.split('=')[1].split(',') for a in sys.argv[2:] if a.startswith('--only=')), None)
q = json.load(open(os.path.join(root, 'assets/illustrations/imagegen/queue.json')))
prompts = json.load(open(os.path.join(here, 'premium-prompts-13-4-2.json')))
sheets = {s['id']: s for s in prompts['planches']}
heroes = {h['id']: h for h in prompts['heros']}
for j in q['jobs']:
    if not str(j.get('scene', '')).startswith('premium-') or j.get('status') not in ('generated', 'rejected', 'selected') or not j.get('file'):
        continue
    key = j['scene'][8:]
    if only and key not in only:
        continue
    src = os.path.join(root, j['file'])
    if key in sheets:
        names, g = sheets[key]['icones'], sheets[key]['grille']
    else:
        names, g = [key], 1
    dest = os.path.join(out, key)
    r = subprocess.run([sys.executable, os.path.join(here, 'premium-process.py'), src, dest, f'--grille={g}', f'--noms={",".join(names)}',
                        '--modele=flux.2-pro', f'--graine={j["seed"]}', f'--prompt-id={key}:{j["id"]}'], capture_output=True, text=True)
    print(key, j['id'], r.stdout.strip().splitlines()[-1] if r.stdout.strip() else r.stderr.strip()[:200])
