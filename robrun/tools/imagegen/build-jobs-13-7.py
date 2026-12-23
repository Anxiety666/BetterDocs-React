import json
# 138 sujets ORIGINAUX, chacun avec sa silhouette et sa matière propres (aucune recoloration d'un même modèle).
A = {  # SMART AUTOMATION (icone)
 'assistant-configuration':'a brass-and-steel wizard console: a small control box with a glowing amber guide lens on top and three engraved selector knobs',
 'modele-sobre':'a plain riveted steel template plate with a single thin engraved line and one small white lamp',
 'modele-tactique':'a steel tactical map clipboard with a folded grid map, a brass compass and a red pin',
 'modele-festif':'a brass fanfare horn wrapped with a strip of small coloured steel pennants and tiny lamps',
 'modele-minimal':'a single smooth dark steel disc on a small stand with one centered amber dot',
 'modele-rapport':'a steel report binder with a brass spine, a ribbon bookmark and a small bar-chart plate on the cover',
 'regle-planifiee':'a brass clockwork gear assembly with a small steel lever and a green indicator lamp',
 'regle-declencheur':'a heavy steel trigger relay switch with a red guarded toggle cover and coiled copper wire',
 'salon-cible':'a steel radio dish antenna aimed at a small round target plate with concentric rings',
 'apercu-test':'a steel magnifying inspection lens on a stand over a small blank paper card, dummy test stamp, no text',
 'execution-manuelle':'a big round red push-button on a riveted steel panel with a protective hinged ring',
 'historique-execution':'a steel ledger drum: a rolling paper tape reel with punched holes inside a brass frame',
}
E_ = {  # catégories de l'encyclopédie (carte 16:9, scène)
 'cat-armes':'a wall rack of worn rifles and pistols silhouettes in a dim armoury, brass shell casings on a steel bench','cat-munitions':'stacked ammunition crates and rows of brass cartridges and grenades on a concrete floor',
 'cat-protections':'a steel body-armour vest and a helmet on a mannequin stand in a workshop, scratched plates','cat-vetements':'hanging tactical jackets, boots and gloves on a steel rail in a locker room',
 'cat-sacs':'a pile of rugged canvas backpacks and duffel bags with buckles on a warehouse shelf','cat-consommables':'a steel shelf with canned food, water bottles and syringes in a dim shelter',
 'cat-medical':'a field medical station: steel case open with bandages, ampoules and a lamp','cat-cles-outils':'a workbench with heavy keys on a ring, wrenches, a crowbar and a lockpick set',
 'cat-ressources':'sorted piles of scrap metal, wooden planks, wires and circuit boards in a depot','cat-collection':'a glass display cabinet of rare curios, coins, medals and strange trinkets under a warm lamp',
 'cat-vehicules':'a rugged armoured jeep in a garage bay with open hood and hanging tools','cat-pieces-vehicule':'engine parts, tyres, a steel gearbox and a turbo on a garage floor',
 'cat-construction':'half-built reinforced steel walls and scaffolding with a crane in a fortified yard',
}
C = {  # outils du clan (icone)
 'outil-calendrier':'a steel desk calendar block with brass binding rings and a red date marker pin','outil-composition':'a tabletop squad roster board with a steel frame and slotted brass name plates',
 'outil-disponibilites':'a steel hourglass with brass caps and a row of small green lamps beneath','outil-briefing':'a steel briefing easel board with a rolled map and a laser pointer',
 'outil-preparation':'an open steel equipment case with foam cut-outs holding a flashlight, a radio and a flask','outil-journal':'a bronze-bound captain log book with a fountain pen and a candle-like amber lamp',
 'outil-annonces':'a brass megaphone with a steel horn and a small amber lamp','outil-annuaire':'a steel rotary card file box with index tabs, brass crank and tiny stamped cards',
 'outil-roles':'a set of three steel badges of different shapes on a brass pin bar','outil-rappels':'a brass wind-up alarm bell clock with two bells and a hammer',
}
T = {  # trophées (icone)
 'trophee-combat':'a trophy cup made from two crossed steel blades over a bronze chalice','trophee-butin':'an overflowing bronze treasure chest trophy with gold coins and gems on a steel plinth',
 'trophee-logistique':'a trophy shaped like a steel forklift pallet stack crowned with a brass crate','trophee-exploration':'a bronze trophy globe on a steel tripod with a compass rose ring',
 'trophee-commandement':'a bronze and steel chess-king-like tower on a riveted base with a small amber lantern at the top','trophee-endurance':'a bronze trophy of a clenched steel gauntlet fist rising from a stone base',
 'trophee-precision':'a bronze trophy shaped like a sniper scope with concentric ring reticle on a steel stand','trophee-entraide':'a trophy of two bronze hands clasping a steel ring, on a riveted base',
 'trophee-discretion':'a trophy of a black steel hooded mask with one amber eye slit on a bronze stand','trophee-collection':'a glass dome trophy holding a few tiny bronze curios on a steel base',
 'medaille-honneur':'a large round medal: bronze disc with a steel laurel border, a star in the middle, a short red-and-black ribbon','ruban-serie':'a long twisted ribbon streak trophy of red cloth with brass counters and a steel clasp',
}
L = {}  # écussons de niveaux
tiers=[(5,20,'raw dark iron','small round buckler shield'),(25,45,'oxidised bronze','kite shield'),(50,70,'polished silver steel','heater shield with winged sides'),(75,100,'gold and obsidian','tall ornate shield with a crown top')]
emb={5:'a single rivet star',10:'two crossed small chevrons',15:'three chevrons',20:'a small flame',25:'a bronze laurel wreath',30:'crossed swords behind a star',35:'an eagle head',40:'a lantern',45:'a castle tower',50:'a silver star inside a laurel wreath and a chevron band',55:'a wolf head',60:'a compass rose',65:'a lighthouse beam',70:'a phoenix',75:'a golden sun with rays',80:'a golden crown over crossed swords',85:'a dragon curled around a star',90:'a winged lantern',95:'a radiant sunburst with obsidian rays',100:'a golden crown above a glowing amber lantern star and wings'}
for lv in range(5,101,5):
  t=[x for x in tiers if x[0]<=lv<=x[1] or (lv>x[1] and x==tiers[-1])][0]
  for x in tiers:
    if x[0]<=lv<=x[1]: t=x
  L[f'ecusson-{lv:03d}'.replace('ecusson-0','ecusson-') if False else f'ecusson-{lv}']=f'a heraldic level crest: {t[3]} of {t[2]}, centered emblem of {emb[lv]}, the number of plates and rivets grows with rank'
L.update({'jalon-25':'a bronze milestone medal-plaque on a steel stand with a large engraved quarter-circle arc','jalon-50':'a silver milestone obelisk with a half-circle arc ring and a star','jalon-75':'a golden milestone pillar with three-quarter arc ring and small crown','jalon-100':'a monumental golden milestone monolith with a full ring halo and a flame at the top','jalon-prestige':'a black obsidian and gold prestige monolith crowned with a floating amber star ring'})
G = {  # grades et distinctions
 'grade-sentinelle':'a steel watchtower badge with a single eye lens','grade-vanguard':'a bronze arrowhead spearpoint emblem with two wings','grade-strategiste':'a steel chess knight head badge with a gold map rim',
 'grade-maitre':'a silver hammer and anvil badge with a laurel','grade-sommet':'a steel mountain peak badge with a golden sun at the summit','grade-fondateur':'a gold and black keystone arch badge with a lantern',
 'distinction-mentor':'a brass lantern passed between two steel hands badge','distinction-bras-droit':'a steel gauntlet arm bracer plaque with a bronze star','distinction-ancien':'a weathered bronze hourglass badge with cracked stone frame',
 'distinction-recrue-etoile':'a small steel star pin with a green ribbon','distinction-saison':'a round steel seasonal seal with four small gemmed quarters','distinction-mecene':'a gold coin-shaped emblem with a steel hand giving a spark',
}
F = {  # cadres de profil (anneau avec trou central)
 'cadre-forge':'a circular profile frame ring with an empty round hole in the centre, forged blackened steel with glowing orange forge-metal inlays and rivets',
 'cadre-givre':'a circular ring frame with an empty round hole in the centre, ice-blue frosted steel with crystalline icicles and white frost',
 'cadre-braise':'a circular ring frame with an empty round hole in the centre, charred black metal cracked with glowing red embers',
 'cadre-circuit':'a circular ring frame with an empty round hole in the centre, dark green circuit-board plates with gold traces and tiny cyan lamps',
 'cadre-lierre':'a circular ring frame with an empty round hole in the centre, aged bronze entwined with ivy leaves and small berries',
 'cadre-obsidienne':'a circular ring frame with an empty round hole in the centre, polished black obsidian shards with thin violet edge glow',
 'cadre-aurore':'a circular ring frame with an empty round hole in the centre, brushed steel with a soft gradient of teal and pink aurora light inlays',
 'cadre-rouille':'a circular ring frame with an empty round hole in the centre, heavily rusted riveted iron plates with bolts and chains',
 'cadre-cristal':'a circular ring frame with an empty round hole in the centre, faceted clear crystal prisms set in silver',
 'cadre-couronne-or':'a circular ring frame with an empty round hole in the centre, gold ring with a small crown on top and jewelled studs',
}
S = {  # bannières d'escouade
 'banniere-loup':'a vertical hanging banner of grey cloth with a howling wolf head emblem in white thread on a steel pole','banniere-aigle':'a vertical hanging banner of deep blue cloth with a spread-wing eagle emblem in gold thread on a bronze pole',
 'banniere-serpent':'a vertical hanging banner of green cloth with a coiled serpent emblem in black and gold thread','banniere-tour':'a vertical hanging banner of stone-grey cloth with a castle tower emblem in silver thread',
 'banniere-ancre':'a vertical hanging banner of navy cloth with an anchor and chain emblem in cream thread','banniere-eclair':'a vertical hanging banner of black cloth with a yellow lightning bolt emblem',
 'banniere-faucille':'a vertical hanging banner of ochre cloth with a crossed sickle and wheat emblem in brown thread','banniere-boussole':'a vertical hanging banner of olive cloth with a compass-star emblem in cream thread',
}
SE = {  # saisons (scène carrée)
 'saison-hiver-sceau':'a large steel wax-seal medallion with frost crystals and a snowflake, snow on its rim','saison-hiver-fond':'a snowy fortified industrial yard at dusk, blue light and one amber lamp',
 'saison-printemps-sceau':'a large bronze seal medallion with budding branches and pink blossoms','saison-printemps-fond':'a fortified industrial yard in spring rain, green weeds through concrete, one amber lamp',
 'saison-ete-sceau':'a large brass seal medallion with a blazing sun and wheat ears','saison-ete-fond':'a fortified industrial yard under a hot orange sunset, heat haze, one amber lamp',
 'saison-automne-sceau':'a large copper seal medallion with maple leaves and acorns','saison-automne-fond':'a fortified industrial yard covered in red and gold leaves at twilight, one amber lamp',
}
M = {  # mobile
 'mobile-installer':'a steel smartphone silhouette with a glowing downward arrow plate','mobile-hors-ligne':'a steel smartphone with a crossed-out Wi-Fi arc plate and a small amber lamp',
 'mobile-minuteur-libre':'a steel kitchen-style dial timer with a brass knob and red hand','mobile-liste-courses':'a steel clipboard with a paper checklist, brass clip and a pencil',
 'mobile-ecran-allume':'a steel smartphone with a bright sun-shaped lamp above its screen','mobile-recherche':'a steel smartphone with a brass magnifying lens overlapping it',
 'mobile-partage':'a steel smartphone with a curved brass arrow leaving it','mobile-raccourci':'a steel smartphone with a small lightning-shaped brass key attached',
}
N = {  # notifications
 'notif-niveau':'a steel bell with a small golden up-arrow chevron plate','notif-trophee':'a steel bell with a tiny bronze cup hanging as its clapper','notif-operation':'a steel bell with a miniature crossed-swords emblem on its face',
 'notif-depart':'a steel bell shaped like a rocket nose with an amber flame','notif-rapport':'a steel bell with a rolled paper scroll attached to its handle','notif-objectif':'a steel bell with a small round target plate on its face',
 'notif-saison':'a steel bell wrapped by a small four-leaf seasonal wreath','notif-annonce':'a steel bell with a small brass megaphone horn attached','notif-alerte':'a steel bell with a red warning lamp on top',
 'notif-bienvenue':'a steel bell with a small green sprout and an open-door plate',
}
D = {  # Discord (bannière 16:9, scène sans texte)
 'disc-classement':'a dramatic podium of three steel pedestals under a spotlight in a dark hangar','disc-recompense':'an open armoured chest releasing amber light and gold sparks, dark vault',
 'disc-accueil':'a heavy steel gate opening onto a warm amber-lit courtyard, welcoming','disc-rapport-hebdo':'a long steel table with maps, a lantern and a single clipboard under a lamp',
 'disc-rapport-mensuel':'a war-room wall of pinned maps and red string under hanging bulbs','disc-carte-profil':'a steel and brass dossier desk with a blank id card and a lamp',
 'disc-objectif-atteint':'a hoisted flag on a steel rooftop at sunrise, amber light','disc-saison-ouverte':'rolling shutters lifting on a bright industrial market hall at dawn',
 'disc-saison-close':'rolling shutters closing on an industrial market hall at dusk, lamps off','disc-aide':'a lone amber lantern on a steel workbench next to rolled blueprints',
}
groups=[('automation',A,'icone'),('encyclopedie',E_,'carte'),('gestion-clan',C,'icone'),('trophees',T,'icone'),('niveaux',L,'icone'),('grades',G,'icone'),('cadres',F,'icone'),('escouades',S,'icone'),('saisons',SE,'scene'),('mobile',M,'icone'),('notifications',N,'icone'),('discord',D,'banniere')]
jobs=[]
for g,d,f in groups:
  for k,v in d.items():
    jobs.append({'id':k,'groupe':g,'format':f,'sujet':v})
print(len(jobs))
json.dump({'modele':'black-forest-labs/flux.2-klein-4b','modeleScene':'tongyi-mai/z-image-turbo','jobs':jobs},open('catalogue-jobs-13-7.json','w'),ensure_ascii=False,indent=1)
