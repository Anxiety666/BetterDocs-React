#!/usr/bin/env python3
"""Phase 13.7.2 — une illustration INDIVIDUELLE par objet du catalogue (hors de la première de chaque groupe qui garde son visuel).
Entrée : un JSON {id d'illustration actuelle: ["slug|Nom|categorie|type", ...]} produit en lecture seule depuis la base (scripts/graphics-132-groups.ts).
Sortie : graphics-13-7-2-objets.json (tâches pour site-13-7-run.mjs) et graphics-13-7-2-objets-map.json (slug -> identifiant d'icône, ordre de lot).
Aucun réseau, aucune dépense. Usage : graphics-13-7-2-objets-build.py <groups.json>"""
import json, os, re, sys, hashlib

HERE = os.path.dirname(os.path.abspath(__file__))
groups = json.load(open(sys.argv[1]))

COL = ['matte black', 'brushed silver', 'deep red', 'navy blue', 'forest green', 'burnished gold', 'pearl white', 'copper bronze', 'dark purple', 'burnt orange']
WEAR = ['pristine and glossy', 'worn with scratches', 'dusty and old', 'new with a ribbon tag', 'dented', 'polished chrome']

# groupe (identifiant d'illustration actuel) -> (gabarit avec {v} = variante de couleur/matière, {n} = nom nettoyé) ; défaut = nom seul
T = {
    'objet-etabli': 'a generic workshop item: {n}, worn steel and wood, workbench equipment',
    'objet-cartes': None,
    'objet-cadeau': 'a generic {n}, richly finished, {v} tones',
    'objet-ordinateur': 'a generic {k}, {v} casing, sleek modern electronics, no screen text',
    'objet-bande-dessinee': 'a generic printed {k} with an illustrated cover showing an abstract colourful scene, {v} accents, no title text',
    'objet-statuette': 'a generic collectible {n}, detailed sculpture, {v} finish',
    'objet-appareil-photo': 'a generic digital camera with a lens, {v} body',
    'objet-trophee': 'a generic collectible curio: {n}, display piece, {v} accents',
    'objet-sachet': 'a generic illicit product package: {n}, plain wrapping, {v} tint, no labels',
    'objet-entrepot': 'a small isometric miniature building of a {n}, game base structure, {v} tones, detailed roof and walls',
    'objet-produit-conso': 'a generic consumer product: {n}, plain packaging with no text, {v} tones',
    'objet-titre-foncier': 'a generic official property document, {n}, folded parchment with a wax seal and ribbon, {v} seal, no text',
    'objet-whisky': 'a generic glass spirits bottle (whisky), {v} liquid and label area left blank, cork stopper',
    'objet-optique': 'a generic technical instrument: {n}, rugged tactical electronics, {v} housing',
    'objet-piece-moteur': 'a generic car performance part: {n}, machined metal, {v} anodised accents',
    'objet-cargaison': 'a generic sealed cargo document folder with a wax stamp and a strap, {v} cover, no text',
    'objet-machine-labo': 'a generic laboratory machine: {n}, stainless steel and glass, {v} indicator lights',
    'objet-electronique': 'a generic {k}, {v} body, glass screen blank',
    'objet-vodka': 'a generic frosted glass vodka bottle, {v} cap and a blank label, premium look',
    'objet-cle': 'a generic hotel room key on a keyring with a {v} plastic fob, no numbers',
    'objet-casque-audio': 'a generic pair of over-ear headphones, {v} ear cups',
    'arme-munitions': 'a generic ammunition: {n}, brass and steel, neatly arranged',
    'objet-caisse': 'a generic junk item: {n}, battered, {v} tones',
    'objet-porte-bagages': 'a generic car cargo accessory: {n}, {v} fabric or metal frame',
    'objet-briquet': 'a generic pocket lighter, {v} body, engraved with an abstract pattern, no text',
    'objet-meuble': 'a generic piece of furniture: {n}, steel and wood, {v} tones',
    'objet-parfum': 'a generic perfume bottle with a sculpted cap, {v} glass, no label text',
    'objet-jeton': 'a small stack of casino poker chips, {v} chips with edge stripes and no numbers',
    'objet-cle-coffre-argent': 'a generic safe key with a bow, silver, {v} tag, no numbers',
    'objet-cle-coffre-laiton': 'a generic safe key with a bow, brass, {v} tag, no numbers',
    'objet-gemme': 'a generic gemstone display: {n}, faceted stone in a small case, {v}',
    'objet-drogue': 'a generic everyday substance: {n}, plain presentation, {v} tones',
    'objet-mousqueton': 'a generic climbing carabiner: {n}, {v} anodised aluminium',
    'objet-cloture': 'a generic section of {n}, game base defence, weathered, {v} tones',
    'objet-fusible': 'a generic electronic fuse module, {v} casing with exposed contacts',
    'arme-grenade': 'a generic grenade: {n}, military grenade body, {v} markings without text',
    'objet-cle-coffre': 'a generic safe key with a bow, {v} tag, no numbers',
    'objet-tableau': 'a generic framed oil painting, {v} dominant palette, abstract landscape, ornate frame',
    'objet-cle-chambre-ancienne': 'an old-fashioned brass room key with a {v} tassel, ornate bow',
    'objet-alarme': 'a generic alarm system unit: wall siren box with a {v} light, wires',
    'objet-reacteur-chimique': 'a generic chemical reactor vessel, stainless steel with pipes and gauges, {v} valves',
    'objet-decodeur': 'a generic code decoder device with dials and a small screen, {v} casing, no text',
    'objet-congelateur': 'a generic industrial chest freezer, {v} lid and steel body',
    'objet-cle-chambre-etiquette': 'a generic room key with a rectangular {v} tag, no numbers',
    'objet-coupe-boulons': 'a generic bolt cutter with long handles, {v} grips',
    'objet-tablette-code': 'a generic engraved stone code tablet with abstract glyphs, {v} patina, no letters',
    'objet-cles-coffre-depot': 'a generic ring of deposit-box keys, {v} tags, no numbers',
    'objet-badge-id': 'a generic plastic ID card with a blank photo area and a {v} stripe, no text',
    'objet-seringue': 'a generic medical injector pen, {v} cap',
    'objet-carte-acces-bleue': 'a generic magnetic access keycard with a {v} stripe and a chip, no text',
    'objet-plaquette-pilules': 'a generic blister pack of pills, {v} tablets, silver foil',
    'objet-plaque-acier': 'a generic steel armor plate insert, {v} edge paint',
    'objet-outil-usb': 'a generic USB hacking stick with a {v} casing and a small antenna',
    'objet-sacoche': 'a generic tactical utility pouch with straps, {v} fabric',
    'objet-sacoche-noire': 'a generic tactical utility pouch with straps, {v} fabric',
}
SERIES_NAMES = {'objet-cle', 'objet-cle-coffre-argent', 'objet-cle-coffre-laiton', 'objet-cle-coffre', 'objet-cle-chambre-ancienne', 'objet-cle-chambre-etiquette'}

# nom exact -> description complète (priorité sur le gabarit)
D = {
    'Additional Collection': 'a generic display case holding a small set of collectible curios, bronze frame',
    'Special Collection': 'a generic display case holding a set of rare collectible curios, silver frame',
    'Unique Collection': 'a generic glass display case holding unique golden collectible curios, ornate gold frame',
    'Banknote Counter': 'a generic banknote counting machine with a stack of bills',
    'Bench Vise': 'a generic heavy bench vise, red cast iron with a steel screw',
    'Cargo Saw': 'a generic heavy two-handed cargo saw with a rugged steel blade',
    'Industrial Thermometer': 'a generic industrial dial thermometer with a steel probe',
    'Locksmith Tools': 'a generic locksmith tool roll with picks and tension wrenches',
    'Quality Refrigerant': 'a generic gas refrigerant canister, blue with a pressure valve, no text',
    'Tool Box': 'a generic red steel tool box with a handle',
    'UV Lamp': 'a generic handheld ultraviolet lamp with a purple glow',
    "Ace's Dominion Deck": 'a generic box of playing cards with a gold spade emblem, no text',
    'Bad Habit Deck': 'a generic deck of playing cards fanned out, black and red with a skull back design, no text',
    "Joker's Choice Deck": 'a generic deck of playing cards with a jester emblem, purple and gold, no text',
    'Mystic Card Chronicles Deck': 'a generic deck of fantasy collectible cards with a mystical blue back design, no text',
    'Poker Powerplay Deck': 'a generic deck of playing cards with a poker chip emblem, green and black, no text',
    'Crime Boss Matryoshka': 'a generic nesting doll of a mob boss in a dark suit and hat, glossy lacquer',
    'Robber Matryoshka': 'a generic nesting doll of a masked robber with a bag, glossy lacquer',
    'Sheriff Matryoshka': 'a generic nesting doll of a sheriff with a hat and star badge, glossy lacquer',
    'Skull Matryoshka': 'a generic nesting doll painted as a skull, glossy lacquer, ornate patterns',
    'Jewelry Box': 'a generic wooden jewelry box with an open lid and velvet interior',
    'Large Gift': 'a large wrapped gift box with a big ribbon bow, gold wrapping',
    'Medium Gift': 'a medium wrapped gift box with a ribbon bow, red wrapping',
    'Small Gift': 'a small wrapped gift box with a ribbon bow, blue wrapping',
    'Poker Case': 'a generic aluminium poker case with chips and cards inside',
    'Police Case': 'a generic rugged blue evidence case with latches, no text',
    'U-Pax Parcel': 'a generic cardboard shipping parcel tied with twine, no text',
    'HD X900 Graphics Card': 'a generic PC graphics card with two fans and a black shroud',
    'RG 7700 Graphics Card': 'a generic PC graphics card with three fans and a red shroud',
    'X-STATION Console': 'a generic home video game console, white and blue, with a controller',
    'X-STATION VR Console': 'a generic virtual reality headset with two controllers, white and blue',
    'Copper Pitcher': 'a generic hammered copper water pitcher with a curved handle',
    'Deity Statue': 'a generic ancient bronze statue of a deity with raised arms, on a base',
    'Golden Cat Statue': 'a generic golden lucky cat statue with a raised paw',
    'Stone Maiden Statue': 'a generic weathered stone statue of a maiden holding a jar',
    'Wooden Figure': 'a generic hand-carved wooden figure of a standing soldier',
    'Wooden Totem': 'a generic tall carved wooden totem pole with animal faces, painted',
    'Aeron Collectible Knife': 'a generic collectible combat knife with a sleek curved blade and a blue handle',
    'Cyber Collectible Knife': 'a generic collectible combat knife with a neon-cyan angular blade and a black handle',
    'Imperial Collectible Knife': 'a generic collectible dagger with a gold ornate guard and a crimson handle',
    'Nightfall Collectible Knife': 'a generic collectible combat knife with a black blade and a purple handle',
    'Shade Collectible Knife': 'a generic collectible combat knife with a dark grey serrated blade and a green handle',
    'Streamline Collectible Knife': 'a generic collectible folding knife with a silver blade and a white handle',
    'Cheap Antiques': 'a generic small pile of cheap antiques: a clock, a candlestick and a plate',
    'CollectiToy x TA': 'a generic limited-edition collectible toy figure in a clear display box, no text',
    'Fragile Figurine': 'a generic delicate porcelain figurine of a dancer, glossy white and blue',
    'Brick': 'a generic wrapped compressed brick package of white powder, taped, no labels',
    'Crystalline Powder': 'a generic clear plastic bag of crystalline white powder, sealed, no labels',
    'Harvest Package': 'a generic vacuum-sealed package of dried green plant material, no labels',
    'Loose Leaves': 'a generic small heap of loose dried green leaves on a surface',
    'Powder': 'a generic small pile of fine white powder on a metal tray',
    'Car Garage': 'a small isometric miniature building of a one-car garage with a roller door',
    'Cargo Workbench': 'a generic heavy cargo workbench with a vise and tool rack, steel and wood',
    'Helipad': 'a small isometric miniature helipad platform with a painted circle and a landing light',
    'Large Car Garage': 'a small isometric miniature building of a large multi-car garage with two roller doors',
    'Mansion': 'a small isometric miniature luxury mansion with columns and a driveway',
    'Small House': 'a small isometric miniature modest house with a pitched roof and a chimney',
    'Trailer': 'a small isometric miniature caravan trailer, weathered, with an awning',
    'Warehouse': 'a small isometric miniature large industrial warehouse with a corrugated roof',
    'Workshop': 'a small isometric miniature workshop building with a workbench visible through a wide door',
    'Eviction Right': 'a generic official eviction notice paper with a stamp and a red ribbon, no text',
    'Lost Wallet': 'a generic worn brown leather wallet, slightly open with a card showing',
    'Broken Toaster': 'a generic broken toaster, dented chrome with a bent lever and a loose cable',
    'Goodhouse Toaster': 'a generic modern retro toaster, cream and chrome, with two slots',
    'SuperDryer Hairdryer': 'a generic hairdryer, pink and chrome with a nozzle',
    'Burex Condoms': 'a generic small foil sachet packet, blue, no text',
    'Context Condoms': 'a generic small foil sachet packet, black and gold, no text',
    'LUX Condoms': 'a generic small foil sachet packet, red, no text',
    'Playgirl Condoms': 'a generic small foil sachet packet, pink, no text',
    'Zipit Condoms': 'a generic small foil sachet packet, green, no text',
    'Alcohol': 'a generic clear glass bottle of rubbing alcohol with a blue screw cap, no text',
    'Ballistic Chronograph': 'a generic ballistic chronograph, a compact bar with two optical sensors on stands',
    'Ballistics Computer': 'a generic rugged handheld ballistics computer with a small screen and keypad, no text',
    'Chronograph': 'a generic small chronograph timing sensor unit, matte black',
    'Drone Controller': 'a generic drone radio controller with two joysticks and a phone mount',
    'Gyroscope': 'a generic brass gyroscope in a metal gimbal frame',
    'Laser Rangefinder': 'a generic handheld laser rangefinder, rugged and compact, with a lens',
    'Tactical Sensor': 'a generic tactical motion sensor box with an antenna and indicator lights',
    'Car Compressor': 'a generic car supercharger compressor, polished aluminium with a belt pulley',
    'Intercooler': 'a generic aluminium car intercooler with finned core',
    'Improved Intercooler': 'a generic large high-performance aluminium intercooler with thick finned core and blue pipes',
    'Premium Car Compressor': 'a generic premium car supercharger compressor, polished chrome and carbon fibre',
    'Steering Rack': 'a generic car steering rack with tie rods, machined steel',
    'Reinforced Steering Rack': 'a generic reinforced car steering rack with thicker tie rods, red powder-coated',
    'Chemical Converter': 'a generic chemical converter apparatus with glass flasks and tubing on a steel stand',
    'Improved Evaporator': 'a generic laboratory evaporator with a glass coil and a heated base',
    'Lab Table': 'a generic stainless-steel laboratory table with glassware on top',
    'Label Printer': 'a generic desktop label printer with a roll of blank labels',
    'Plasma Cargo Cutter': 'a generic handheld plasma cutter torch with a cable and a glowing blue tip',
    'Electronics': 'a generic pile of electronic circuit boards and components',
    'Tuver Phone': 'a generic old feature phone with a keypad and a small screen, no text',
    'Broken Camera': 'a generic broken digital camera with a cracked lens and loose parts',
    'Broken Laptop': 'a generic broken laptop with a cracked screen and a hanging hinge',
    'Exotic Tool': 'a generic exotic ornate tool with a carved handle and a curved metal head',
    'Fluffy Handcuffs': 'a generic pair of pink fluffy novelty handcuffs',
    'Trash': 'a generic crumpled pile of trash: a can, a bottle and paper',
    'Cargo Rack': 'a generic black steel roof cargo rack for a car',
    'Reinforced Cargo Rack': 'a generic reinforced roof cargo rack with a strapped crate, thick steel bars',
    'Trunk Bags': 'a generic pair of black canvas trunk bags with zips',
    'Large Trunk Bags': 'a generic pair of large olive canvas trunk bags with zips',
    'Spacious Trunk Bags': 'a generic pair of spacious tan canvas trunk bags with many pockets',
    'Collection Table': 'a generic wooden display table with a glass top holding collectibles',
    'First Aid Cabinet': 'a generic white wall first-aid cabinet with a red cross emblem and open doors',
    'Large Security Cabinet': 'a generic large grey steel security cabinet with a combination lock',
    'Medium Security Cabinet': 'a generic medium steel security cabinet with a keyed lock',
    'Small Security Cabinet': 'a generic small steel security cabinet with a keyed lock',
    'Amethyst in Case': 'a generic cut amethyst gemstone in a small velvet jewel case',
    'Diamond in Case': 'a generic brilliant-cut diamond in a small velvet jewel case',
    'Topaz in Case': 'a generic cut golden topaz gemstone in a small velvet jewel case',
    'BIG EGG #53': 'a generic large ornate jewelled egg on a stand, enamel and gold',
    'Candy': 'a generic handful of wrapped sweets in bright wrappers',
    'Chewing Gum': 'a generic pack of chewing gum sticks, blue wrapper, no text',
    'Sugar': 'a generic paper bag of sugar with a scoop, no text',
    'Vitamin E': 'a generic bottle of vitamin capsules, amber glass with a gold cap, no text',
    'Carabiner Set': 'a generic set of five colourful aluminium carabiners on a ring',
    'Reinforced Carabiner': 'a generic oversized reinforced steel carabiner with a screw gate',
    'Steel Carabiner': 'a generic plain steel carabiner',
    'Tactical Carabiner': 'a generic tactical carabiner, black coated with a quick-release gate',
    'Concrete Fence': 'a generic concrete wall segment with a rebar top and barbed wire',
    'Farm Fence': 'a generic wooden farm fence segment with rails',
    'Mesh Fence': 'a generic chain-link mesh fence segment on posts',
    'Metal Fence': 'a generic corrugated metal sheet fence segment on posts',
    'Flash Grenade': 'a generic flashbang grenade, grey cylindrical body with a safety pin and holes',
    'Frag Grenade': 'a generic fragmentation grenade, olive green with a segmented body and a lever',
    'Gas Grenade': 'a generic gas grenade canister, yellow band, emitting a faint green mist',
    'Smoke Grenade': 'a generic smoke grenade canister, grey with a red top, emitting white smoke',
    'Master Key': 'a generic ornate master key with a large golden bow and a long shaft',
    'Affordable Dashcam': 'a generic cheap compact dashcam, plastic, with a suction cup',
    'Dashcam': 'a generic mid-range dashcam with a lens and a small screen, matte black',
    'Premium Dashcam': 'a generic premium dual-lens dashcam, brushed metal, with a mount',
    'Alarm System': 'a generic alarm system control panel with a keypad and a red siren light',
    'ALON GIA Necklace': 'a generic pearl necklace with a gold clasp',
    'GUDDI Necklace': 'a generic emerald pendant necklace on a gold chain',
    'MAFFI Necklace': 'a generic gold chain necklace with a large ruby pendant',
    'CHIPARDI Necklace': 'a generic diamond tennis necklace, platinum',
    'REFIER Necklace': 'a generic sapphire and diamond choker necklace, white gold',
    'ALON GIA Ring': 'a generic gold ring with a single large diamond',
    'AMINA Ring': 'a generic rose gold ring with a sapphire and small diamonds',
    'SUGI Ring': 'a generic platinum band ring with a square cut ruby',
    'GUDDI Ring': 'a generic gold ring with a large emerald',
    'MAFFI Ring': 'a generic gold signet ring with an emerald inset',
    'PRIDE Ring': 'a generic heavy gold ring with a lion-head engraving',
    'WISH Ring': 'a generic silver ring with a small star-shaped diamond',
    'AMINA Earrings': 'a generic pair of pearl drop earrings with gold hooks',
    'GUDDI Earrings': 'a generic pair of emerald stud earrings in gold settings',
    'SUGI Earrings': 'a generic pair of ruby drop earrings in white gold',
    'CHIPARDI Earrings': 'a generic pair of gold hoop earrings with diamond edges',
    'MAFFI Earrings': 'a generic pair of gold chandelier earrings with small gems',
    'Basic Gunpowder Kit': 'a generic basic reloading kit with a small scale and a powder tin',
    'Standard Gunpowder Kit': 'a generic standard reloading kit with a scale, a funnel and powder tins',
    'Refined Gunpowder Kit': 'a generic refined reloading kit in a fitted case with a precision scale and brass cases',
    'Binoculars': 'a generic pair of black binoculars',
    'Tactical Binoculars': 'a generic pair of tactical binoculars with an olive rubber armour',
    'Modern Tactical Binoculars': 'a generic modern pair of tactical night-vision binoculars with a rangefinder window',
    'Camping Stove': 'a generic small folding camping stove with a gas canister',
    'Field Stove': 'a generic rugged field stove with a pot on top, olive green',
    'High-precision Stove': 'a generic high-precision cooking stove, polished steel with a fine flame control',
    'Car Stereo': 'a generic car stereo head unit with knobs and a display',
    'Cheap Car Stereo': 'a generic cheap basic car radio with plastic buttons',
    'Premium Car Stereo': 'a generic premium car stereo with a large touchscreen and chrome knobs',
    'Chemical Laboratory': 'a generic mobile chemical laboratory unit with glassware racks and a fume hood',
    'Contraband Workbench': 'a generic hidden contraband workbench with a false bottom, tools and sealed packages',
    'Grow Room': 'a generic indoor grow room tent with purple lamps and plants',
    'Collectible Multitool': 'a generic collectible multitool with a gold-plated finish and ornate handles',
    'Premium Multitool': 'a generic premium stainless multitool with folded pliers',
    'Tactical Multitool': 'a generic tactical black multitool with a pouch',
    'ECU': 'a generic car engine control unit, a metal box with a connector',
    'High-performance ECU': 'a generic high-performance car ECU, black anodised with red connectors',
    'Improved ECU': 'a generic improved car ECU, silver box with blue connectors',
    'Fan': 'a generic industrial cooling fan with a metal cage',
    'Industrial Engine': 'a generic industrial diesel engine block, green painted',
    'Water Pump': 'a generic industrial water pump, red and steel with pipes',
    'Fine Wine Bottle': 'a generic dark glass red wine bottle with a blank label and a cork',
    'Rosefield Bottle': 'a generic rosé wine bottle in clear glass with a pink wine, blank label',
    'Velvet Dynasty Bottle': 'a generic luxury wine bottle with a velvet-black label area and a gold foil neck, blank label',
    'G-Cube Console': 'a generic cube-shaped video game console in purple with a controller',
    'Key-Ten-Do Console': 'a generic handheld video game console, red with two detachable controllers',
    'ZTX Console': 'a generic black game console with a green glowing vent, with a controller',
    'Gun Cleaning Kit': 'a generic basic gun cleaning kit with rods, brushes and oil bottles in a pouch',
    'Professional Gun Cleaning Kit': 'a generic professional gun cleaning kit in an opened hard case with rods and solvents',
    'Tactical Gun Cleaning Kit': 'a generic tactical compact gun cleaning kit in a black pouch with a pull-through cord',
    'Gun Grease': 'a generic small round tin of gun grease, open, with a brush',
    'Professional Gun Grease': 'a generic professional gun grease tube with a precision nozzle, silver',
    'Synthetic Gun Grease': 'a generic synthetic gun grease syringe applicator, transparent with blue grease',
    'Industrial Freezer': 'a generic industrial chest freezer',
    'KeKe Cigarettes': 'a generic soft pack of cigarettes with one pulled out, plain pack, no text',
    'Lucky Shot Cigarettes': 'a generic hard pack of cigarettes in gold and black, plain pack, no text',
    'Old Huba Cigars': 'a generic wooden box of cigars, open, with a paper band, no text',
    'Large Nightstand': 'a generic large wooden nightstand with two drawers and a lamp',
    'Medium Nightstand': 'a generic medium wooden nightstand with one drawer',
    'Small Nightstand': 'a generic small wooden nightstand, a simple cube with a door',
    'Large Rack': 'a generic large steel storage rack with several shelves and crates',
    'Medium Rack': 'a generic medium steel storage rack with two shelves and boxes',
    'Small Rack': 'a generic small steel storage rack with one shelf and a box',
    'Large Safe': 'a generic large heavy steel safe with a big dial and a handle, grey',
    'Medium Safe': 'a generic medium steel safe with a dial and a handle, dark green',
    'Small Safe': 'a generic small steel safe with a keypad, black',
    'Air Freshener': 'a generic pine-tree shaped air freshener hanging on a string',
    'Car Perfume': 'a generic small car perfume bottle with a wooden cap on a hanging cord',
    'Barbed Wire': 'a generic coil of barbed wire on a spool',
    'Electrified Barbed Wire': 'a generic coil of barbed wire with a yellow insulator and blue electric sparks',
    'Brake Rotor': 'a generic car brake rotor disc, plain steel, with a caliper',
    'Racing Rotor': 'a generic drilled and slotted racing brake rotor disc, with a red caliper',
    'CONSTERAN Watch': 'a generic luxury gold wristwatch with a white dial and a leather strap, blank dial',
    'PEGIUET Watch': 'a generic luxury rose-gold skeleton wristwatch with a visible mechanism',
    'NURDAN Watch': 'a generic sports chronograph wristwatch, black dial with a rubber strap',
    'PARDIN Watch': 'a generic diver wristwatch, blue dial with a steel bracelet',
    'Cosmetic Ampule': 'a generic sealed glass ampoule with pink cosmetic serum',
    'Medicinal Ampule': 'a generic sealed glass ampoule with clear medicine, a pair of ampoules',
    'Dental Loupes': 'a generic pair of binocular dental loupes glasses with a light',
    'Ophthalmoscope': 'a generic handheld ophthalmoscope with a round lens head',
    'Deposit Box Keys': 'a generic pair of small deposit-box keys on a ring',
    'Drill': 'a generic cordless power drill, yellow and black',
    'Mini Drill': 'a generic compact rotary mini drill with bits, grey and orange',
    'DW-04': 'a generic car electronic module in a black case with a connector, no text',
    'Police Radio': 'a generic police car radio unit with a coiled microphone',
    'Golden Disc': 'a generic golden record disc in a frame, glossy gold',
    'Platinum Disc': 'a generic platinum record disc in a frame, glossy silver',
    'Improved Turbo Kit': 'a generic improved turbocharger kit, large polished compressor with blue pipes',
    'Turbo Kit': 'a generic turbocharger, cast iron snail with pipes',
    'Injector': 'a generic auto-injector pen, white with an orange tip',
    'Medications': 'a generic pile of boxed medications and a blister pack, no text',
    'Vial With Supplements': 'a generic small glass vial filled with orange supplement capsules',
    'Painkillers': 'a generic small box of painkillers with a blister strip, no text',
    'Pit Bull Bobblehead': 'a generic bobblehead figurine of a pit bull with a spiked collar on a spring',
    'Plush Car Charm': 'a generic plush toy car charm hanging from a string, a small teddy bear',
    'Steel Plate': 'a generic steel armour plate insert',
    'USB Hacking Tool': 'a generic USB hacking stick with a small antenna',
    'Versatile Pouch': 'a generic tactical utility pouch with straps',
    'Vial With Illegal Drug': 'a generic small glass vial with a dark violet liquid, taped cap',
    'Vial With Liquid': 'a generic glass vial with a clear liquid and a cork',
    'Vial With Rare Medicine': 'a generic small ornate vial with a glowing gold liquid',
    'Vial With Vaccine': 'a generic small glass vial with a pale blue vaccine liquid and a rubber stopper',
    'Cargo Sheet': 'a generic cargo manifest folder with a wax stamp and a strap',
    'Poker Chips': 'a generic small stack of casino poker chips',
    'Electronic Fuse': 'a generic electronic fuse module with exposed contacts',
    'Painting': 'a generic framed oil painting with an ornate frame',
    'Room Key': 'a generic hotel room key on a keyring',
    'Safe Key': 'a generic safe key with a bow, no numbers',
    'Decoder': 'a generic code decoder device with dials and a small screen, no text',
    'Chemical Reactor': 'a generic chemical reactor vessel with pipes and gauges',
    'Bolt Cutter': 'a generic bolt cutter with long handles',
    'Code Tablet': 'a generic engraved stone code tablet with abstract glyphs, no letters',
    'ID Card': 'a generic plastic ID card with a blank photo area, no text',
    'Keycard': 'a generic magnetic access keycard with a chip, no text',
    'Action Camera': 'a generic action camera in a waterproof housing with a mount',
    'CIRCUM 360 Camera': 'a generic spherical 360-degree camera with two lenses',
    'EOS 900 Camera': 'a generic professional DSLR camera with a long zoom lens',
    'ISE S770 Camera': 'a generic compact mirrorless camera with a retro silver body',
    'Label Printer': 'a generic desktop label printer with a roll of blank labels',
}
CARDS = {
    'Bradley Sanderson Card': 'a distinguished businessman in a suit', 'Damon Strickland Card': 'a scarred bald tough guy',
    'Eason McKinley Card': 'a young woman with sunglasses', 'Harley Wanger Card': 'a grinning punk with a mohawk',
    'Maxwell Rivers Card': 'a bearded sailor with a cap', 'Trent Carver Card': 'a stern hooded fighter',
}
SMARTPHONES = {
    'D-MAX Smartphone': 'a generic large rugged smartphone, dark grey, triple camera, blank screen',
    'Flip Ring Smartphone': 'a generic flip smartphone half open, pink gold, blank screen',
    'G-FLOW Smartphone': 'a generic slim smartphone with a curved glass back, green, blank screen',
    'P-Verse Smartphone': 'a generic smartphone with a white back and one big camera ring, blank screen',
}
LAPTOPS = {
    'AIR-P Laptop': 'a generic ultra-thin silver laptop, open, blank screen',
    'HUBRID Laptop': 'a generic convertible laptop with a folded-back screen, black and orange, blank screen',
    'MSR PRO Laptop': 'a generic professional laptop with a dark grey magnesium body, open, blank screen',
    'PD STATION Laptop': 'a generic gaming laptop with red backlit keys and vents, open, blank screen',
    'SUS VILO Laptop': 'a generic white thin laptop with a rounded lid, open, blank screen',
    'UTAB Laptop': 'a generic tablet with a detachable keyboard, blue cover, blank screen',
}
BOOKS = {
    'AURORA MODE Magazine': 'a generic glossy fashion magazine with a model silhouette in pink light, no title text',
    'DIGITAL SOUL Comic Book': 'a generic comic book cover with a cyber android in neon blue, no title text',
    'HELGRIM Comic Book': 'a generic comic book cover with a horned barbarian warrior in red and black, no title text',
    'KAIRO Comic Book': 'a generic comic book cover with a ninja on a rooftop at night, no title text',
    'MASK Comic Book': 'a generic comic book cover with a masked vigilante in green, no title text',
    'MONOLITH Magazine': 'a generic architecture magazine with a concrete monolith photograph, grey, no title text',
    'OPALINE Magazine': 'a generic lifestyle magazine with a pearly opal gem cover, iridescent, no title text',
    'TADASHI Comic Book': 'a generic comic book cover with a samurai in a red sun, no title text',
    'VELVET RIOT Magazine': 'a generic music magazine with a rock singer silhouette, violet, no title text',
    'VERSIA Magazine': 'a generic travel magazine with a sunny coastline, teal, no title text',
}
BOTTLES = {
    'Amber Shift Bottle': 'a generic square whisky bottle with amber liquid and a black cap, blank label',
    'Black Pirate Bottle': 'a generic dark rum bottle shaped like a pirate flask with a skull stopper, blank label',
    'Golden Jaguar Bottle': 'a generic tall golden-liquid tequila bottle with a jaguar figurine stopper, blank label',
    'Happy Forester Bottle': 'a generic green glass bottle with a wooden cap and a tree emblem, blank label',
    "King’s Reserve Bottle": 'a generic ornate royal whisky decanter with a crown stopper, dark amber, blank label',
    'Old Pocket Bottle': 'a generic flat metal-capped pocket flask bottle, worn glass, blank label',
    'Diamond Breeze Bottle': 'a generic faceted diamond-shaped vodka bottle, blue tint, blank label',
    'Eclipse Bottle': 'a generic black vodka bottle with a circular gold ring decoration, blank label',
    'Krystal Authority Bottle': 'a generic tall crystal vodka bottle with a silver cap, blank label',
    'Krystal Light Bottle': 'a generic light frosted vodka bottle with a blue cap, blank label',
    'Omega Bottle': 'a generic round vodka bottle with an arch-shaped neck, clear glass, blank label',
    'Severka Bottle': 'a generic cold-white frosted vodka bottle with a snowflake pattern, blank label',
}
PERFUMES = {
    'DUCHEE Perfume': 'a generic perfume bottle with a pink glass and a gold bow cap',
    'FLERS Perfume': 'a generic perfume bottle with a green glass flower-shaped cap',
    'INFINITY Perfume': 'a generic perfume bottle shaped like a twisted infinity loop, blue glass',
    'LACROCAS Perfume': 'a generic perfume bottle with a cross-shaped cap and amber glass',
    'TRIO Perfume': 'a generic perfume set of three small bottles in a box, mixed colours',
}
LIGHTERS = {
    'Clipper Lighter': 'a generic cheap plastic flint lighter, translucent orange',
    'Lerrou Lighter': 'a generic luxury lighter with a silver lacquered body, gold trim',
    'RedOlive Lighter': 'a generic metal flip lighter with an olive-green enamel and red band',
    'SkyDragon Lighter': 'a generic metal lighter with an engraved dragon, blue enamel',
    'Snap-Snap Lighter': 'a generic cigarette lighter with a black matte body and a snap lid',
}
HEADPHONES = {
    'AIRHEADS Headphones': 'a generic pair of white wireless earbuds in an open charging case',
    'Beat Head Headphones': 'a generic pair of red over-ear studio headphones',
    'DS MAX Headphones': 'a generic pair of black over-ear gaming headphones with a boom microphone',
    'MS MIC Headphones': 'a generic pair of silver on-ear headphones with an inline microphone',
    'OMEGA Headphones': 'a generic pair of gold-trim premium over-ear headphones',
}
AMMO = {
    'Assault Rifle Ammo': 'a generic box of rifle cartridges with a few brass-and-steel rounds, olive box',
    'Grenade Launcher Shell': 'a generic 40mm grenade launcher shell, brass base and grey body',
    'Pistol Ammo': 'a generic small box of pistol cartridges with a few rounds',
    'Shotgun Ammo': 'a generic box of red shotgun shells with a few shells in front',
    'SMG Ammo': 'a generic blue box of submachine-gun cartridges with a few rounds',
}
ALL_OVERRIDES = {**D, **SMARTPHONES, **LAPTOPS, **BOOKS, **BOTTLES, **PERFUMES, **LIGHTERS, **HEADPHONES, **AMMO}


def clean(name):
    n = re.sub(r'[#×]\s*\d+', '', name).strip()
    return n.lower()


def noun_kind(name):
    for k in ('laptop', 'console', 'graphics card', 'smartphone', 'phone', 'magazine', 'comic book'):
        if k in name.lower():
            return k
    return 'device'


jobs = []
mapping = {}
order = []
for art, members in sorted(groups.items()):
    if len(members) < 2:
        continue
    members = sorted(members, key=lambda x: x.split('|')[0])
    for i, m in enumerate(members[1:]):
        slug, name, cat, typ = m.split('|')
        v = COL[(i + (len(slug) % 3)) % len(COL)]
        if name in CARDS:
            subj = f'a generic collectible trading card with a glossy frame showing a stylised illustrated portrait of {CARDS[name]}, gold border, no text'
        elif name in ALL_OVERRIDES and not (name in ('Room Key', 'Safe Key', 'Painting', 'Poker Chips', 'Electronic Fuse', 'Cargo Sheet', 'Decoder', 'Chemical Reactor', 'Bolt Cutter', 'Code Tablet', 'ID Card', 'Keycard', 'Action Camera', 'Industrial Freezer', 'Alarm System', 'Label Printer', 'Injector', 'Painkillers', 'Steel Plate', 'USB Hacking Tool', 'Versatile Pouch', 'Deposit Box Keys', 'Crystalline Powder', 'Harvest Package', 'Banknote Counter', 'Tool Box', 'Land Plot Title', 'Settlement Title', 'Medications')):
            subj = ALL_OVERRIDES[name]
        else:
            base = T.get(art)
            n = clean(name)
            if name in ALL_OVERRIDES:
                fin = WEAR[(i + 1) % len(WEAR)] if name in ('Crystalline Powder', 'Harvest Package', 'Medications', 'Painkillers', 'Injector', 'Banknote Counter', 'Industrial Freezer', 'Alarm System', 'Chemical Reactor', 'Bolt Cutter', 'Electronic Fuse', 'Cargo Sheet') else f'{v} finish'
                subj = ALL_OVERRIDES[name] + f', {fin}, variant {i + 1}'
            elif base:
                subj = base.format(n=n, v=v, k=noun_kind(name))
            else:
                subj = f'a generic {n}, {v} tones'
            if art == 'objet-titre-foncier':
                subj = f'a generic official property deed document, folded parchment with a wax seal and ribbon, {v} seal, variant {i + 1}, no text'
        sid = ('objet-i-' + re.sub(r'[^a-z0-9]+', '-', slug.lower()).strip('-'))[:56]
        h = hashlib.sha1(slug.encode()).hexdigest()[:4]
        if sid in mapping.values():
            sid = sid[:51] + '-' + h
        jobs.append({'id': sid, 'groupe': 'objets', 'format': 'icone', 'sujet': subj + ', one single object, whole object fully visible, centered', 'slug': slug, 'nom': name, 'groupeActuel': art})
        mapping[slug] = sid
        order.append(sid)

json.dump({'model': 'tongyi-mai/z-image-turbo', 'jobs': jobs}, open(os.path.join(HERE, 'graphics-13-7-2-objets.json'), 'w'), indent=1, ensure_ascii=False)
json.dump(mapping, open(os.path.join(HERE, 'graphics-13-7-2-objets-map.json'), 'w'), indent=1, ensure_ascii=False)
print(len(jobs), 'tâches ;', len(set(mapping.values())), 'identifiants uniques ; max longueur', max(len(x) for x in order))
