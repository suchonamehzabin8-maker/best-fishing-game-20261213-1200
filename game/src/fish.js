// Species table for Lantern Pier. Every fish is drawn procedurally from these
// numbers: body colours, stripe pattern, fin shape, size and temperament all
// come from here, so the journal, the water and the catch card agree.
//
// rarity: 0 common, 1 uncommon, 2 rare, 3 epic, 4 legendary, -1 junk
// depth:  0 surface .. 1 deep  (where its shadow cruises, and how far a cast
//         must travel before it will even look at the bait)
// fight:  how hard it pulls during the reeling duel
// value:  base coins per kilogram at the market stall

export const SPECIES = [
  { id:'minnow',   name:'Ember Minnow',    latin:'Phoxinus crepusculi', rarity:0, depth:.18, fight:.25,
    kg:[.08,.4],   cm:[9,18],   value:26,  weight:100,
    body:'#e88a4a', belly:'#ffd9a8', fin:'#c95f2e', stripe:'#a84a22', pattern:'spots',  shape:.32,
    note:'Darts through the lantern light like a spark off the pier.' },
  { id:'perch',    name:'Dusk Perch',      latin:'Perca vespertina',    rarity:0, depth:.35, fight:.45,
    kg:[.3,1.4],   cm:[18,38],  value:34,  weight:92,
    body:'#7fa653', belly:'#e8e3b0', fin:'#d97b3f', stripe:'#42592c', pattern:'bars',   shape:.42,
    note:'Bold vertical bars; first to investigate any splash.' },
  { id:'bream',    name:'Honey Bream',     latin:'Abramis mellita',     rarity:0, depth:.55, fight:.4,
    kg:[.5,2.6],   cm:[24,52],  value:30,  weight:80,
    body:'#c9a24b', belly:'#f2dfae', fin:'#9a7a33', stripe:'#8a6a2a', pattern:'scales', shape:.62,
    note:'A slow, deep-bodied grazer with scales like old coins.' },
  { id:'trout',    name:'Lantern Trout',   latin:'Salmo lucerna',       rarity:1, depth:.3,  fight:.8,
    kg:[.6,3.2],   cm:[28,62],  value:58,  weight:52,
    body:'#5d8a7a', belly:'#f4d9c8', fin:'#3f6557', stripe:'#e2703a', pattern:'rainbow',shape:.34,
    note:'Its flank catches the lantern glow and throws it back pink.' },
  { id:'pike',     name:'Reed Pike',       latin:'Esox arundinis',      rarity:1, depth:.45, fight:1.0,
    kg:[1.2,6.5],  cm:[45,105], value:52,  weight:40,
    body:'#5c7247', belly:'#d9dcb4', fin:'#42552f', stripe:'#d8e6a8', pattern:'mottle', shape:.26,
    note:'Lurks motionless in the reeds, then strikes like a thrown spear.' },
  { id:'catfish',  name:'Velvet Catfish',  latin:'Silurus velutinus',   rarity:1, depth:.85, fight:1.1,
    kg:[1.5,9],    cm:[50,130], value:46,  weight:34,
    body:'#4a4a68', belly:'#9a97b8', fin:'#33334e', stripe:'#2c2c44', pattern:'plain',  shape:.3,
    note:'Whiskers tasting the dark. Pulls like a sunken log that objects.' },
  { id:'koi',      name:'Paper Koi',       latin:'Cyprinus papyraceus', rarity:2, depth:.4,  fight:.7,
    kg:[.8,4.5],   cm:[35,80],  value:120, weight:18,
    body:'#f2ead8', belly:'#fffaf0', fin:'#e8b4a0', stripe:'#d94f30', pattern:'patches',shape:.4,
    note:'White as a festival lantern, blotched with vermilion.' },
  { id:'eel',      name:'Moon Eel',        latin:'Anguilla lunae',      rarity:2, depth:.7,  fight:1.2,
    kg:[.7,3.8],   cm:[60,140], value:105, weight:15,
    body:'#7a86a8', belly:'#d6dcf0', fin:'#565f7e', stripe:'#e8ecff', pattern:'glowline',shape:.16,
    note:'A ribbon of moonlight that ties itself in knots on the line.' },
  { id:'sturgeon', name:'Old Sturgeon',    latin:'Acipenser antiquus',  rarity:3, depth:.9,  fight:1.5,
    kg:[6,28],     cm:[110,230],value:150, weight:7,
    body:'#6b6f78', belly:'#c9ccd2', fin:'#4c4f57', stripe:'#e8e2cc', pattern:'plates', shape:.28,
    note:'Armoured, ancient, and entirely unimpressed by your rod.' },
  { id:'golden',   name:'Golden Hour Carp',latin:'Cyprinus aureus',     rarity:3, depth:.5,  fight:1.0,
    kg:[2,11],     cm:[55,115], value:260, weight:5,
    body:'#f0b93c', belly:'#ffe9a8', fin:'#d18f1e', stripe:'#fff3c8', pattern:'scales', shape:.48,
    note:'Only surfaces while the sun touches the water. Pure dusk, solid.' },
  { id:'serpent',  name:'Tidepool Serpent',latin:'Draco lacunae',       rarity:4, depth:.65, fight:1.8,
    kg:[4,18],     cm:[120,260],value:520, weight:2,
    body:'#2e8a7a', belly:'#bfe8d8', fin:'#e2703a', stripe:'#ffd166', pattern:'crest',  shape:.2,
    note:'The pier keeper swears it is real. Tonight, so will you.' },
  { id:'boot',     name:'Old Boot',        latin:'Calceus perditus',    rarity:-1,depth:.6,  fight:.15,
    kg:[.6,1.2],   cm:[26,32],  value:1,   weight:14,
    body:'#6b4a2f', belly:'#4a3220', fin:'#54381f', stripe:'#2e2013', pattern:'boot',   shape:.5,
    note:'Left foot. Size nine. The lake keeps the other one.' },
  { id:'chest',    name:'Sunken Strongbox',latin:'Arca thesauri',       rarity:3, depth:.95, fight:.6,
    kg:[3,7],      cm:[30,45],  value:190, weight:4,
    body:'#7a5a34', belly:'#5c4225', fin:'#c9a24b', stripe:'#f0c75e', pattern:'chest',  shape:.7,
    note:'Barnacled, padlocked, and rattling with something wonderful.' },
];

export const RARITY = [
  { label:'Junk',      color:'#9a8f7a', stars:0 },
  { label:'Common',    color:'#b8c4c8', stars:1 },
  { label:'Uncommon',  color:'#7fd08a', stars:2 },
  { label:'Rare',      color:'#5ab0e8', stars:3 },
  { label:'Epic',      color:'#c07fe8', stars:4 },
  { label:'Legendary', color:'#ffc93c', stars:5 },
];
export const rarityOf = (sp) => RARITY[sp.rarity + 1];

// Pick a species for a cast that landed `reach` (0 near .. 1 far) across the
// lake, given the angler's lure/bait bonuses. Deeper fish only rise for long
// casts; rare fish are coaxed up by good bait.
export function rollSpecies(rng, reach, rareBonus) {
  let total = 0;
  const weights = SPECIES.map((sp) => {
    let w = sp.weight;
    if (sp.depth > reach + 0.25) w *= 0.06;          // too deep for this cast
    else if (sp.depth > reach) w *= 0.45;
    if (sp.rarity >= 2) w *= 1 + rareBonus * (sp.rarity - 1);
    if (sp.rarity === -1) w *= Math.max(0.35, 1 - rareBonus);
    total += w;
    return w;
  });
  let r = rng() * total;
  for (let i = 0; i < SPECIES.length; i++) {
    r -= weights[i];
    if (r <= 0) return SPECIES[i];
  }
  return SPECIES[0];
}

// A caught specimen: size skews small, value follows weight and rarity.
export function rollSpecimen(rng, sp) {
  const t = Math.pow(rng(), 1.6);                    // big ones are uncommon
  const kg = sp.kg[0] + (sp.kg[1] - sp.kg[0]) * t;
  const cm = sp.cm[0] + (sp.cm[1] - sp.cm[0]) * Math.sqrt(t);
  const coins = Math.max(1, Math.round(kg * sp.value * (0.85 + rng() * 0.4)));
  return { species: sp, kg, cm, coins, t };
}
