#!/usr/bin/env bash
# Lance les 46 armes, une graine par famille (même graine pour Mk1/Mk2/Mk3). Un seul processus, séquentiel.
cd "$(dirname "$0")"
O=../../assets/illustrations/imagegen/graphics-13-7-1/armes
node -e "
const j=require('./graphics-13-7-1-armes.json').jobs;const f={};for(const x of j){(f[x.famille]??=[]).push(x)}
for(const k in f)console.log(f[k][0].seed,f[k].map(x=>x.id).join(','))" | while read seed ids; do
  node site-13-7-run.mjs --jobs=graphics-13-7-1-armes.json --out=$O --seed=$seed --only=$ids --stage=site-13-7 --stage-max=1.5 || { echo "ARRET famille $seed"; exit 1; }
done
echo FIN
