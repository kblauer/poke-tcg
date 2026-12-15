/**
 * The booster packs' real wrapper art, by set, in `public/packs/<set>/`: Gen 1's are scans of the English packs from the
 * Bulbagarden Archives (archives.bulbagarden.net), Gen 2's product photos from TCGplayer and PriceCharting (Neo Genesis's
 * Lugia a Heritage Auctions scan), Gen 3's (the EX sets, all four artworks of each) scans from the Bulbagarden Archives
 * (EX Dragon's Latios, EX Team Magma vs Team Aqua's Aggron, EX Emerald's Kyogre and EX Unseen Forces' Umbreon product
 * photos from shops and listings instead), Gen 4's (DP, Platinum, HGSS, Call of Legends) product photos from PriceCharting and
 * TCGplayer (the larger of the two; most about 450px tall), Gen 5's (the Black & White series) product photos from
 * TCGplayer (Emerging Powers' Tornadus, Boundaries Crossed's White Kyurem and Plasma Storm's Lugia from PriceCharting),
 * Gen 6's (the XY series, Generations' booster packs included, all of each set's artworks) scans from the Bulbagarden Archives, the older ones
 * only about 340–420px tall, all trimmed of their margins and resized. Each set had several artworks; the
 * Packs tab shows a random one of each per visit. Gen 2's sets have only the artworks those sources had (one or two
 * each). Gen 4's have one each (Undaunted three); Gen 5's one or two. The Black Star Promos and Southern Islands were never sold in booster packs, so theirs are drawn (BoosterPack).
 * Gen 7's (the Sun & Moon series: Hidden Fates' and Detective Pikachu's too) are the Bulbagarden Archives' scans, saved
 * by the user (2026-12-15) as they are, untrimmed. Its promos and Hidden Fates' Shiny
 * Vault (never a booster of its own) are drawn.
 */
/** Each set's wrappers: a name in `public/packs/<set>/` (`<name>.jpg`), or a full URL. */
export const PACK_ART: Record<string, string[]> = {
  base1: ['charizard', 'blastoise', 'venusaur'],
  base2: ['flareon', 'scyther', 'wigglytuff'],
  base3: ['aerodactyl', 'lapras', 'zapdos'],
  base4: ['gyarados', 'mewtwo', 'pidgeot', 'raichu'],
  base5: ['giovanni', 'gyarados', 'jessie-james', 'team-rocket'],
  gym1: ['brock', 'erika', 'misty'],
  gym2: ['blaine', 'koga', 'sabrina'],
  neo1: ['lugia', 'typhlosion'],
  neo2: ['umbreon'],
  neo3: ['suicune'],
  neo4: ['celebi', 'tyranitar'],
  ecard1: ['blastoise'],
  ecard2: ['arcanine'],
  ecard3: ['ho-oh'],
  ex1: ['lairon', 'mightyena', 'manectric', 'sceptile'],
  ex2: ['shiftry', 'seviper', 'zangoose', 'dusclops'],
  ex3: ['absol', 'rayquaza', 'latias', 'latios'],
  ex4: ['sharpedo', 'aggron', 'houndoom', 'walrein'],
  ex5: ['metagross', 'registeel', 'regice', 'regirock'],
  ex6: ['charizard', 'blastoise', 'pikachu', 'venusaur'],
  ex7: ['tyranitar', 'mewtwo', 'gyarados', 'scyther'],
  ex8: ['deoxys-normal', 'deoxys-defense', 'deoxys-attack', 'rayquaza'],
  ex9: ['groudon', 'deoxys-speed', 'rayquaza', 'kyogre'],
  ex10: ['typhlosion', 'steelix', 'raikou', 'umbreon'],
  ex11: ['flareon', 'metagross', 'salamence', 'dragonite'],
  ex12: ['banette', 'arcanine', 'mew', 'aerodactyl'],
  ex13: ['zangoose', 'mewtwo', 'kabutops', 'gyarados'],
  ex14: ['delcatty', 'blaziken', 'jirachi', 'charizard'],
  ex15: ['tyranitar', 'latias', 'salamence', 'nidoking'],
  ex16: ['aggron', 'raichu', 'walrein', 'absol'],
  dp1: ['palkia'],
  dp2: ['uxie-mesprit-azelf'],
  dp3: ['gallade'],
  dp4: ['cresselia'],
  dp5: ['darkrai'],
  dp6: ['lucario'],
  dp7: ['regigigas'],
  pl1: ['dialga'],
  pl2: ['leafeon'],
  pl3: ['charizard'],
  pl4: ['arceus'],
  hgss1: ['lugia'],
  hgss2: ['suicune'],
  hgss3: ['jolteon', 'rayquaza', 'skarmory'],
  hgss4: ['palkia'],
  col1: ['groudon'],
  bw1: ['reshiram'],
  bw2: ['braviary', 'tornadus'],
  bw3: ['victini'],
  bw4: ['mewtwo'],
  bw5: ['darkrai'],
  bw6: ['giratina'],
  dv1: ['rayquaza'],
  bw7: ['black-kyurem', 'white-kyurem'],
  bw8: ['articuno', 'lugia'],
  bw9: ['deoxys'],
  bw10: ['dialga'],
  bw11: ['zekrom'],
  xy1: ['mega-blastoise', 'mega-venusaur', 'xerneas', 'yveltal'],
  xy2: ['mega-charizard-x', 'mega-charizard-y', 'mega-kangaskhan', 'pyroar'],
  xy3: ['hawlucha', 'heracross', 'lucario', 'tyrantrum'],
  xy4: ['aegislash', 'diancie', 'gengar', 'manectric'],
  xy5: ['aggron', 'gardevoir', 'primal-groudon', 'primal-kyogre'],
  xy6: ['deoxys', 'mega-gallade', 'mega-latios', 'mega-rayquaza'],
  xy7: ['groudon', 'hoopa', 'rayquaza', 'tyranitar'],
  xy8: ['mega-houndoom', 'mega-mewtwo-x', 'mega-mewtwo-y', 'zoroark'],
  xy9: ['greninja', 'mega-gyarados', 'luxray', 'scizor'],
  g1: ['blastoise', 'charizard', 'pikachu'],
  xy10: ['alakazam', 'delphox', 'lugia', 'zygarde'],
  xy11: ['gardevoir', 'volcanion', 'xerneas', 'yveltal'],
  xy12: ['blastoise', 'charizard', 'raichu', 'venusaur'],
  sm1: ['decidueye', 'incineroar', 'lunala', 'primarina', 'solgaleo'],
  sm2: ['kommo-o', 'lycanroc', 'ninetales', 'tapu-koko'],
  sm3: ['ho-oh', 'marshadow', 'necrozma', 'tapu-fini'],
  sm4: ['buzzwole', 'guzzlord', 'kartana', 'silvally'],
  sm5: ['dawn-wings-necrozma', 'dusk-mane-necrozma', 'giratina', 'leafeon'],
  sm6: ['greninja', 'naganadel', 'necrozma', 'zygarde'],
  sm7: ['blaziken', 'jirachi', 'rayquaza', 'stakataka'],
  sm8: ['blacephalon', 'celebi', 'lugia', 'zeraora'],
  sm9: ['eevee-snorlax', 'gengar-mimikyu', 'pikachu-zekrom', 'venusaur-celebi'],
  det1: ['detective-pikachu'],
  sm10: ['charizard-reshiram', 'gardevoir-sylveon', 'lucario-melmetal', 'machamp-marshadow'],
  sm11: ['espeon-deoxys', 'garchomp-giratina', 'mewtwo-mew', 'umbreon-darkrai'],
  sm115: ['charizard', 'legendary-birds', 'mew', 'mewtwo'],
  sm12: ['blastoise-piplup', 'cleffa-igglybuff-togepi', 'dialga-palkia-arceus', 'solgaleo-lunala'],
};

/** A random wrapper for each set that has them, as image paths: picked once per visit to the Packs tab. */
export const pickPackArt = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(PACK_ART).map(([set, names]) => {
      const name = names[Math.floor(Math.random() * names.length)]!;
      return [set, name.startsWith('https://') ? name : `/packs/${set}/${name}.jpg`];
    }),
  );
