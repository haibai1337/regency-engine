import type { Scenario } from '../core/schema';
import { portIncomeRule } from '../core/ports';
import { daubreisch, kiergardId, addKiergardGeography } from './kiergard-geography';
import { markgraf, resistance, drivers, sayer, kiergardCharacters } from './kiergard-characters15';

const crown = 'anuire-realm-17';
const evidence = {
  status: 'ENHANCED_DESIGN' as const,
  source:
    'TSR 3129 Havens of the Great Bay pp.24–25, 29–30, 34, 47 and poster. TSR 3100 Ruins of Empire p.53.',
  note: 'HD registration, movement, military equivalents, upkeep and court conversions in docs/systems/ANUIRE_DATA.md.',
};

// TSR 3129 p.24. Keep zero-level interests distinct from unclaimed slots.
// The Western Reaches directory (pp.29–30) credits FOA to the Gorgon.
type Row = [
  name: string,
  level: number,
  magic: number,
  law: number,
  foa: number | null,
  sd: number | null,
  bm: number | null,
  cb: number | null,
];
const table: Row[] = [
  ['Daubreisch', 5, 2, 5, 5, 5, null, null],
  ['Auchsward', 4, 2, 3, 1, 3, 0, null],
  ['Coullibaird', 1, 4, 1, 1, 1, null, 2],
  ['Esmersdan', 1, 6, 0, null, null, null, null],
  ['Faulfell', 3, 2, 2, 1, 0, null, null],
  ['Gaurgonsbaet', 2, 5, 1, 1, 1, null, null],
  ['Kierholme', 3, 2, 0, 0, 2, null, null],
  ['Lausrüf', 2, 3, 1, 1, 1, null, null],
  ['Meklsburg', 4, 3, 4, 0, 1, null, null],
  ['Torinaur', 5, 2, 2, null, 1, 3, 2],
];

/** Append to the standard campaign's private copy, never to the Sierra import. */
export function addKiergard(s: Scenario) {
  const init = s.initial;
  s.regions.push({
    id: 'kiergard-brechtur',
    name: 'Brechtür',
    culture: 'Brecht',
    provenance: evidence,
  });
  s.selection!.overrides![markgraf] = true;
  addKiergardGeography(
    s,
    new Map(table.map(([name, level, magic]) => [name, level + magic])),
    evidence,
  );
  for (const { person, regent, sheet } of kiergardCharacters) {
    const { id, name, color, seat } = person,
      landed = id === markgraf;
    s.regents!.push(regent);
    for (const realm of s.realms) {
      if (realm.domainType === 'inactive' || realm.domainType === 'special') continue;
      const fealty = landed && realm.id === crown;
      const rival = id === resistance && (realm.id === markgraf || realm.id === crown);
      const opinion = fealty ? 15 : rival ? -30 : 0;
      init.treaties.push({
        a: realm.id,
        b: id,
        kind: fealty ? 'vassal' : 'peace',
        opinion,
        since: 1,
        reactionA: 50 + opinion,
        reactionB: 50 + opinion,
        ...(fealty ? { vassal: markgraf } : {}),
      });
    }
    s.realms.push({
      id,
      name,
      color,
      adjective: 'Kiergardian',
      sigil: landed ? 'crown' : 'tower',
      regent,
      motto: landed ? 'Markgraf of Kiergard · Daum · Fealty to the Gorgon' : name,
      regentCandidates: [regent.id],
      technicalPlayable: landed,
      originalPlayable: false,
      ...(landed ? { capital: daubreisch } : {}),
      domainType: landed ? 'territorial' : 'holding',
      specialBehavior: 'standard',
      controller: 'ai',
      survival: 'domain-assets',
      provenance: evidence,
    });
    // Available stocks only. Exclude Onwen's hidden funds and the Sayer's off-map production.
    init.domains!.push({
      id,
      treasury: id === sayer ? 22 : 15,
      regency: landed ? 20 : id === sayer ? 65 : person.score,
      court: landed ? 2 : 1,
    });
    init.characters!.push({
      id: id + '-officer',
      sourceId: regent.id,
      realmId: id,
      regentId: regent.id,
      role: 'regent',
      provinceId: kiergardId(seat),
      typeCode: sheet.inventory.avatarId!,
    });
  }
  for (const [name, level, , law, foa, sd, bm, cb] of table) {
    const id = kiergardId(name);
    init.provinces.push({
      id,
      owner: markgraf,
      level,
      fort: 0,
      loyalty: 2,
      tax: 'moderate',
      occupiedBy: null,
      contested: false,
    });
    function add(
      type: Scenario['initial']['holdings'][number]['type'],
      realmId: string,
      value: number | null,
    ) {
      if (value !== null)
        init.holdings.push({
          id: [id, type, realmId].join('-'),
          provinceId: id,
          type,
          realmId,
          level: value,
          contested: false,
        });
    }
    add('law', markgraf, law);
    add('temple', crown, foa);
    add('guild', drivers, sd);
    add('guild', resistance, bm);
    add('source', sayer, cb);
  }
  init.ports!.push({
    id: 'kiergard-daum',
    sourceId: 'kiergard-daum-quay',
    provinceId: daubreisch,
    realmId: markgraf,
    kind: 'seaport',
    incomeRule: portIncomeRule('seaport'),
  });

  // Fifteen land companies (p.24). HD deployment. One regular infantry
  // profile stands in for the orogs, absent from the Sierra military roster.
  function garrison(provinceId: string, icons: number[]) {
    init.armies.push({
      id: provinceId + '-guard',
      provinceId,
      realmId: markgraf,
      moved: false,
      units: icons.map((icon, i) => ({
        id: provinceId + '-company-' + i,
        type: 'pc-unit-' + icon,
        strength: 100,
      })),
    });
  }
  garrison(daubreisch, [19, 19, 20, 20, 1, 14, 14]);
  garrison(kiergardId('Gaurgonsbaet'), [20, 20, 22, 22]);
  garrison(kiergardId('Auchsward'), [23, 23, 7, 7]);
}
