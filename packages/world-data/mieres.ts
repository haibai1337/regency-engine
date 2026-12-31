import type { Scenario } from '../core/schema';
import { validateScenario } from '../core/validation';
import { portIncomeRule } from '../core/ports';
import { district, provinceId, seaward, straits } from './mieres-geography';
import { governor, wizard, eloele, vos, nesirie, mieresCharacters } from './mieres-characters15';
import { addKiergard } from './kiergard';

const avanil = 'anuire-realm-04',
  jewel = 'anuire-realm-42';
const evidence = {
  status: 'ENHANCED_DESIGN' as const,
  source:
    'TSR 3100, Ruins of Empire pp.16,18 and Anuire map. HD registration to LGMAP, see docs/systems/ANUIRE_DATA.md.',
  note: 'Tabletop levels, law, guild, temple and source interests. HD boundaries, movements, starting resources, forces, fort and character conversions.',
};
type Row = [
  name: string,
  level: number,
  potential: number,
  law: number,
  avan: number,
  faith: string,
  source: number,
];
// The table spells Mielen “Mielien”. Seaward has a second Vos temple (1).
const table: Row[] = [
  ['Seaward', 4, 3, 2, 2, eloele, 3],
  ['Brenlie', 3, 4, 1, 0, eloele, 0],
  ['Crenier', 2, 5, 1, 0, jewel, 3],
  ['Dhalier', 1, 6, 0, 1, vos, 0],
  ['Ghaele', 2, 3, 1, 0, nesirie, 3],
  ['Lathier', 3, 4, 1, 0, eloele, 4],
  ['Mielen', 2, 5, 1, 0, eloele, 5],
  ['Serien', 4, 3, 1, 3, nesirie, 0],
];

/** Extend the validated campaign in memory. Keep the 1997 importer and Legacy
 * scenario independent, including the inactive realm at Sierra index 22. */
export async function standardCampaign15(base: Scenario): Promise<Scenario> {
  if (
    base.id !== 'anuire-template' ||
    !base.fingerprint ||
    base.provinces.length !== 206 ||
    base.policy?.strategicRules !== 'pc-1997' ||
    base.regents?.length !== 116
  )
    throw Error('Standard 1.5 needs the complete Anuire strategic campaign.');
  const s: Scenario = {
    ...base,
    name: 'Anuire, Kiergard and Mieres',
    description: 'Birthright 1.5 standard campaign',
    regions: [
      ...base.regions,
      { id: 'mieres', name: 'Mieres', culture: 'Anuirean', provenance: evidence },
    ],
    selection: {
      mode: base.selection?.mode ?? 'CLASSIC',
      overrides: { ...base.selection?.overrides, [governor]: true },
    },
    provinces: [...base.provinces],
    regents: [...base.regents],
    realms: [...base.realms],
    initial: structuredClone(base.initial),
    maritimeRoutes: straits,
  };
  const init = s.initial;
  for (const { person, regent, sheet } of mieresCharacters) {
    const { id, name, color } = person,
      landed = id === governor;
    s.regents!.push(regent);
    s.realms.push({
      id,
      name,
      color,
      adjective: 'Mieren',
      sigil: landed ? 'crown' : 'tower',
      regent,
      motto: landed ? 'Governor of Mieres · Seaward · Fealty to Avanil' : name,
      regentCandidates: [regent.id],
      technicalPlayable: landed,
      originalPlayable: false,
      ...(landed ? { capital: seaward } : {}),
      domainType: landed ? 'territorial' : 'holding',
      specialBehavior: 'standard',
      controller: 'ai',
      survival: 'domain-assets',
      provenance: evidence,
    });
    // Match the native active domains after their tenths-to-GB conversion.
    init.domains!.push({ id, treasury: 15, regency: person.score, court: landed ? 2 : 1 });
    init.characters!.push({
      id: id + '-officer',
      sourceId: regent.id,
      realmId: id,
      regentId: regent.id,
      role: 'regent',
      provinceId:
        id === wizard
          ? provinceId('Mielen')
          : id === nesirie
            ? provinceId('Serien')
            : id === vos
              ? provinceId('Dhalier')
              : seaward,
      typeCode: sheet.inventory.avatarId!,
    });
  }
  for (const [name, level, magic, law, avan, faith, source] of table) {
    const id = provinceId(name);
    s.provinces.push(district(name, level + magic, evidence));
    init.provinces.push({
      id,
      owner: governor,
      level,
      fort: id === seaward ? 2 : 0,
      loyalty: 2,
      tax: 'moderate',
      occupiedBy: null,
      contested: false,
    });
    const add = (
      type: Scenario['initial']['holdings'][number]['type'],
      realmId: string,
      value: number,
    ) => {
      init.holdings.push({
        id: [id, type, realmId].join('-'),
        type,
        realmId,
        provinceId: id,
        level: value,
        contested: false,
      });
    };
    if (law) add('law', governor, law);
    if (avan) add('law', avanil, avan);
    add('guild', governor, level);
    add('temple', faith, id === seaward ? 3 : level);
    if (id === seaward) add('temple', vos, 1);
    add('source', wizard, source);
  }
  init.ports!.push({
    id: 'mieres-harbour',
    sourceId: 'mieres-seaward-quay',
    provinceId: seaward,
    realmId: governor,
    kind: 'seaport',
    incomeRule: portIncomeRule('seaport'),
  });
  init.fortifications!.push({
    id: 'mieres-keep',
    provinceId: seaward,
    realmId: governor,
    kind: 'castle',
    level: 2,
  });
  const garrison = (provinceId: string, icons: number[]) =>
    init.armies.push({
      id: provinceId + '-guard',
      provinceId,
      realmId: governor,
      moved: false,
      units: icons.map((icon, i) => ({
        id: provinceId + '-company-' + i,
        type: 'pc-unit-' + icon,
        strength: 100,
      })),
    });
  garrison(seaward, [1, 1, 3, 5]);
  garrison(provinceId('Serien'), [1, 4]);
  for (const {
    person: { id },
  } of mieresCharacters) {
    for (const realm of s.realms) {
      if (realm.id === id) break;
      if (realm.domainType === 'inactive' || realm.domainType === 'special') continue;
      const fealty = id === governor && realm.id === avanil;
      const rival = (id === wizard && realm.id === governor) || (id === vos && realm.id === eloele);
      const opinion = fealty ? 15 : rival ? -30 : 0;
      init.treaties.push({
        a: realm.id,
        b: id,
        kind: fealty ? 'vassal' : 'peace',
        opinion,
        since: 1,
        reactionA: 50 + opinion,
        reactionB: 50 + opinion,
        ...(fealty ? { vassal: governor } : {}),
      });
    }
  }
  addKiergard(s);
  // The import allows directed borders. The two authored regions use paired
  // land approaches, with a separate terrain price for each direction.
  const added = new Set(s.provinces.slice(base.provinces.length).map(p => p.id));
  const byId = new Map(s.provinces.map(p => [p.id, p]));
  const extension = s.provinces.filter(p => added.has(p.id) || p.adjacent.some(id => added.has(id)));
  for (const p of extension) {
    for (const to of p.adjacent) {
      if (!added.has(p.id) && !added.has(to)) continue;
      if (!p.movement?.some(m => m.to === to) || !byId.get(to)?.movement?.some(m => m.to === p.id))
        throw Error(`Incomplete standard campaign border ${p.id} / ${to}`);
    }
  }
  const bytes = new TextEncoder().encode(
    JSON.stringify({
      contract: 'mieres-v1+kiergard-v1',
      base: base.fingerprint,
      selectionOverrides: s.selection?.overrides,
      regions: s.regions,
      realms: s.realms.slice(base.realms.length),
      // Include new approaches from Sierra provinces without duplicating the base geometry.
      provinces: extension,
      initial: init,
      routes: s.maritimeRoutes,
    }),
  );
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  s.fingerprint = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  );
  return validateScenario(s);
}
