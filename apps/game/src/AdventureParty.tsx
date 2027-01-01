import { useState, useEffect, useRef } from 'react';
import { CharacterPortrait } from './CharacterPortrait';
import { loadInventoryArt } from './inventory-art';
import { inventoryIcon } from './inventory-data';
import { spellTarget15, sceneSpells15 } from '../../../packages/core/personal-magic15';
import { spellSave15,magicResistance15 } from '../../../packages/core/adventure-magic15';
import { type OriginalAssets, loadOriginalAssets, assetUrl } from './original-assets';
import { avatarNumber, type Adventurer } from '../../../packages/core/adventure-participant-state';
import { adventureGear } from '../../../packages/core/adventure-gear';
import type { AdventureView } from '../../../packages/rendering/adventure-view';
import { heroAttack } from '../../../packages/core/adventure-party';
import { personalBonuses15, itemSlot15,itemUse15,nativeItem15,packName15,offensiveItem15 } from '../../../packages/core/personal-items15';
import type { AdventureParty } from '../../../packages/core/adventure-party';
import type { PartyCommand } from '../../../packages/core/adventure-party-command';
import { adventureKeys as keys } from '../../../packages/rendering/adventure-keys';
import './adventure-party.css';

function PowerIcon({id}:{id?:number}){
  const [src,set]=useState<string>();
  useEffect(()=>{
    if(!id)return;
    let live=true;
    void Promise.all([loadOriginalAssets(),loadInventoryArt()]).then(([pack,art])=>{
      const item=art.items.find(row=>row.itemId===id);
      if(live&&item)set(assetUrl(pack,inventoryIcon(item,false))??undefined);
    }).catch(()=>{ /* The action remains available without the private art. */ });
    return ()=>{live=false;};
  },[id]);
  return src?<img src={src} width={22} height={22} style={{verticalAlign:'middle',objectFit:'contain'}} alt="" />:null;
}
export function HeroPortrait({ hero }: { hero: Adventurer }) {
  const [original, set] = useState<OriginalAssets>();
  useEffect(() => {
    let live = true;
    void loadOriginalAssets().then((pack) => {
      if (live) set(pack);
    });
    return () => {
      live = false;
    };
  }, []);
  return original ? (
    <CharacterPortrait
      pack={original}
      character={{
        id: hero.id,
        name: hero.name,
        portrait: hero.values.portrait,
        avatarId: avatarNumber(hero),
      }}
      className="adv-face"
    />
  ) : null;
}
export function equipmentName(hero: Adventurer,items=hero.values.inventory) {
  const gear = adventureGear(hero.id, avatarNumber(hero));
  const worn=(slot:string,base:string)=>{const copy=items.find(i=>i.slot===slot);return copy?packName15(copy):base};
  return worn('weapon',hero.values.stowedWeapon?'Unarmed':gear.weaponName)+' · '+worn('armor',hero.values.stowedArmor?'Unarmored':gear.armorName);
}
export const career = (hero: Adventurer) =>
  hero.values.classes.map((c) => c.classId.replace('scion:', '') + ' ' + c.level).join(' · ');
type Metrics = ReturnType<AdventureView['metrics']>;
type Props = { metrics: Metrics; party: AdventureParty; view: AdventureView; disabled: boolean };
const names = {
  stay: 'Stay',
  follow: 'Follow',
  guard: 'Protect',
  hold: 'Hold',
  regroup: 'Regroup',
  attack: 'Attack',
  move: 'Move',
};
const quickModes = ['follow', 'stay', 'guard', 'attack', 'hold'] as const;
const hints = {
  follow: 'Follow the leader and fight within reach',
  stay: 'Wait here without attacking',
  guard: 'Protect the leader and intercept attackers',
  attack: 'Choose an enemy in the scene',
  hold: 'Defend this position and fight within reach',
};
// Small, single-colour emblems that stay legible on the textured command strip.
const emblems = {
  follow: (
    <path
      fill="currentColor"
      d="M7 2c-3 0-5 5-4 9l5.5 1C11 9 11 2 7 2ZM3 12.5l5 1-.5 3c-3 1-5-1-4.5-4Zm14-6c3 0 5 5 4 9l-5.5 1C13 13 13 6.5 17 6.5ZM21 17l-5 1 .5 3c3 1 5-1 4.5-4Z"
    />
  ),
  stay: (
    <path
      fill="currentColor"
      d="M7 21c-1-3-3-5-5-8-1-2 1-3 2-2l3 3V5a1.2 1.2 0 0 1 2.4 0v6h1V3a1.2 1.2 0 0 1 2.4 0v8h1V4.5a1.2 1.2 0 0 1 2.4 0V12h1V7a1.2 1.2 0 0 1 2.4 0v7c0 3-2 5-3 7Z"
    />
  ),
  guard: (
    <path
      fill="currentColor"
      fillRule="evenodd"
      d="M12 1 3 5v6q0 7 9 12 9-5 9-12V5Zm0 3v16q6-4 6-9V7Z"
    />
  ),
  attack: (
    <path
      fill="currentColor"
      d="m2 2 5 1 6 6-3 3-7-6Zm20 0-1 5L8 18l1 2-2 1-1-2-3 3-2-2 3-3-2-1 1-2 3 1L17 3Zm-7 11 3 2 3-1 1 2-2 1 3 3-2 2-3-3-1 2-2-1 1-2-3-3Z"
    />
  ),
  hold: (
    <path
      fill="currentColor"
      d="M3 3h4v4h3V3h4v4h3V3h4v7l-3 2 1 7h2v3H3v-3h2l1-7-3-2Zm8 11v5h2v-5Z"
      fillRule="evenodd"
    />
  ),
  book: (
    <>
      <path
        d="M2 5q5-2 10 2 5-4 10-2v14q-5-2-10 2-5-4-10-2Zm10 2v14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        fill="currentColor"
        d="m7 7 1 4 2 1-2 1-1 4-1-4-2-1 2-1Zm8 3 5-2v2l-5 2Zm0 4 5-2v2l-5 2Z"
      />
    </>
  ),
};
function Emblem({ mode }: { mode: keyof typeof emblems }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="19" height="19">
      {emblems[mode]}
    </svg>
  );
}
export function PartyBar({ metrics, party, view, disabled }: Props) {
  const [picked, set] = useState<number[]>([]);
  const [book, openBook] = useState<number>();
  const menu = useRef<HTMLDivElement>(null);
  const visibleBook = book !== undefined && party.members[book]?.hp && !disabled ? book : undefined;
  useEffect(() => {
    if (visibleBook === undefined) {
      openBook(undefined);
      return;
    }
    const dismiss = (e: PointerEvent) => {
      if (
        e.target instanceof Element &&
        !menu.current?.contains(e.target) &&
        !e.target.closest('.adv-book-key')
      )
        openBook(undefined);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        openBook(undefined);
        view.focusScene();
      }
    };
    document.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [visibleBook, view]);
  const all = party.members.flatMap((m, i) => (m.hp && i !== party.active ? [i] : []));
  const followers = all.filter((i) => party.members[i]!.order.mode === 'follow');
  const selected = picked.filter((i) => all.includes(i));
  const slots = selected.length ? selected : all;
  const order = (mode: 'follow' | 'stay' | 'guard' | 'hold' | 'regroup') =>
    view.direct({ kind: 'order', slots: mode === 'regroup' ? all : slots, order: { mode } });
  const toggle = (i: number) =>
    set(selected.includes(i) ? selected.filter((v) => v !== i) : [...selected, i]);
  return (
    <section className="adv-party" aria-label="Adventure party">
      <div className="adv-members">
        {party.members.map((h, i) => {
          const active = i === party.active;
          const recipients = active ? followers : [i];
          const scope = active ? 'Followers only (' + followers.length + ')' : h.sheet.name;
          const v = h.sheet.values;
          const magic =
            h.spells.length > 0 ||
            v.preparedSpells.length > 0 ||
            v.spellbook.length > 0 ||
            v.knownSpells.length > 0 ||
            (v.innateCasterLevel ?? 0) > 0 ||
            v.classes.some((c) =>
              ['wizard', 'cleric', 'bard', 'druid', 'sorcerer', 'paladin', 'ranger'].includes(
                c.classId,
              ),
            );
          const charges = h.spells.reduce((n, x) => n + x.remaining, 0);
          return (
            <div
              key={h.sheet.id}
              className={
                'adv-member' +
                (active ? ' leading' : selected.includes(i) ? ' ordered' : '') +
                (h.hp ? '' : ' fallen')
              }
            >
              <button
                className="adv-control"
                aria-pressed={active}
                disabled={disabled || !h.hp}
                title={h.sheet.name + ' · ' + career(h.sheet) + ' · ' + equipmentName(h.sheet,h.pack)}
                onClick={() => {
                  view.direct({ kind: 'control', slot: i });
                  set([]);
                }}
              >
                <HeroPortrait hero={h.sheet} />
                <span>
                  <strong>
                    {i + 1} · {h.sheet.name}
                  </strong>
                  <span className="adv-life">
                    <i style={{ width: (100 * h.hp) / h.sheet.maximumHP + '%' }} />
                    <b>
                      {h.hp} / {h.sheet.maximumHP}
                    </b>
                  </span>
                  <small>
                    {!h.hp ? 'Fallen' : active ? 'Leading' : names[h.order.mode]}
                    {h.hp > 0 &&
                      (h.message &&
                      (h.message === 'Path blocked' ||
                        h.message === 'One-way passage' ||
                        h.action !== 'S')
                        ? ' · ' + h.message
                        : h.target !== undefined
                          ? ' · Fighting'
                          : h.defending
                            ? ' · Defending'
                            : '')}
                    {h.spells.length ? ' · ✦ ' + charges : ''}
                  </small>
                </span>
              </button>
              {!active && h.hp > 0 && (
                <input
                  type="checkbox"
                  title="Include in orders"
                  aria-label={'Select ' + h.sheet.name + ' for orders'}
                  checked={selected.includes(i)}
                  onChange={() => toggle(i)}
                />
              )}
              {(party.members.length > 1 || magic) && (
                <div
                  className="adv-quick"
                  role="group"
                  aria-label={'Quick commands · ' + h.sheet.name}
                >
                  {party.members.length > 1 &&
                    quickModes.map((mode) => (
                      <button
                        type="button"
                        key={mode}
                        data-order={mode}
                        aria-label={names[mode] + ' · ' + scope}
                        title={names[mode] + ' · ' + scope + ' — ' + hints[mode]}
                        aria-pressed={active ? undefined : h.order.mode === mode}
                        disabled={disabled || !h.hp || !recipients.length}
                        onClick={() => {
                          if (mode === 'attack')
                            view.aim({
                              kind: 'attack',
                              slots: recipients,
                              followersOf: active ? i : undefined,
                            });
                          else view.direct({ kind: 'order', slots: recipients, order: { mode } });
                        }}
                      >
                        <Emblem mode={mode} />
                      </button>
                    ))}
                  {magic && (
                    <button
                      type="button"
                      className="adv-book-key"
                      title={'Cast a spell · ' + h.sheet.name + ' · ' + charges + ' ready'}
                      aria-label={'Spells · ' + h.sheet.name}
                      aria-expanded={visibleBook === i}
                      disabled={disabled || !h.hp}
                      onClick={() => {
                        view.cancelAim();
                        openBook(visibleBook === i ? undefined : i);
                      }}
                    >
                      <Emblem mode="book" />
                    </button>
                  )}
                  {visibleBook === i && (
                    <div
                      className="adv-grimoire"
                      ref={menu}
                      role="group"
                      aria-label={'Spells for ' + h.sheet.name}
                    >
                      <header>
                        <strong>{h.sheet.name}</strong>
                        <button aria-label="Close spellbook" onClick={() => {openBook(undefined); view.focusScene()}}>
                          ×
                        </button>
                      </header>
                      {!h.spells.length && (
                        <p>
                          {v.preparedSpells.length
                            ? 'No prepared spell is supported in this adventure.'
                            : 'No spells prepared. Open Character & spells before departure.'}
                        </p>
                      )}
                      <SpellChoices
                        party={party}
                        view={view}
                        caster={i}
                        disabled={disabled}
                        close={() => openBook(undefined)}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {all.length > 0 && (
        <div className="adv-direct">
          <button onClick={() => set([])} aria-pressed={!selected.length}>
            {selected.length ? 'All (' + all.length + ')' : 'All companions'}
          </button>
          {(['follow', 'stay', 'guard', 'hold'] as const).map((mode) => (
            <button
              key={mode}
              disabled={disabled}
              onClick={() => order(mode)}
              title={
                {
                  follow: 'Follow me and fight within reach',
                  stay: 'Stay here without attacking',
                  guard: 'Protect the leader and intercept attackers',
                  hold: 'Hold position and fight within reach',
                }[mode]
              }
            >
              {names[mode]}
            </button>
          ))}
          <button disabled={disabled} onClick={() => view.aim({ kind: 'move', slots })}>
            Move to…
          </button>
          <button disabled={disabled} onClick={() => view.aim({ kind: 'attack', slots })}>
            Attack…
          </button>
          <button disabled={disabled} onClick={() => order('regroup')}>
            Regroup ({keys.regroup})
          </button>
        </div>
      )}
      {party.members[party.active]!.pack.some(i=>i.quick)&&<nav className="adv-shortcuts" aria-label="Quick slots">
        {Array.from({length:6},(_,n)=>{
          const hero=party.members[party.active]!,copy=hero.pack.findIndex(i=>i.quick===n+1),item=hero.pack[copy],id=item?.originalItemId??0;
          return <button key={n} title={item?packName15(item):'Empty'} disabled={disabled||!item||(!itemSlot15(id)&&!item.charges)}
            onClick={()=>{if(!item)return;
              if(itemUse15(id)&&item.charges){
                if(id===38)view.chooseDestination?.({kind:'activate',thing:4096+copy,target:party.active});
                else if(offensiveItem15(id))view.aim({kind:'activate',id:4096+copy});
                else view.direct({kind:'activate',thing:4096+copy,target:id===82?party.members.findIndex(m=>!m.hp):party.active});
              }else view.direct({kind:'pack',copy,operation:'wear'});
            }}>{n+1} {item?packName15(item):'—'} {item?.charges??''}</button>
        })}
      </nav>}
      {metrics.aiming && (
        <strong className="adv-aim">
          {metrics.aiming === 'move' ? 'Click a floor destination' : 'Click an enemy'} · Esc to
          cancel
        </strong>
      )}
    </section>
  );
}
function SpellChoices({
  party,
  view,
  caster,
  disabled,
  close,
}: Pick<Props, 'party' | 'view' | 'disabled'> & { caster: number; close?: () => void }) {
  const h = party.members[caster]!;
  return (
    <>
      {h.spells.map((sp, i) => {
        const mode=spellTarget15(sp.name);
        const original=sceneSpells15.find(r=>r.name===sp.name&&r.classId===sp.classId)??sceneSpells15.find(r=>r.name===sp.name);
        const revive = sp.name === 'resurrection', healing=revive||sp.name.startsWith('cure')||sp.name==='heal';
        const eligible = party.members.flatMap((m, j) =>
          !!m.hp !== revive && (m.hp<m.sheet.maximumHP||!healing||sp.name==='heal'&&m.effects.some(e=>['poison','paralysis','blindness','shaken'].includes(e.name))) ? [j] : [],
        );
        return (
          <div key={i}>
            <span>
              <PowerIcon id={original?.itemId}/> {sp.name} × {sp.remaining} <small>{sp.classId} {sp.rank} · CL {sp.level+Number(sp.classId==='cleric'&&h.effects.some(e=>e.name==='candle of invocation'))*2}</small>
            </span>{' '}
            {sp.remaining > 0 &&
              (mode!=='enemy'&&mode!=='ally'?(
                <button disabled={disabled} onClick={()=>{
                  close?.();
                  const command={kind:'cast' as const,spell:i,caster,target:caster};
                  if(mode==='map')view.chooseDestination?.(command);
                  else view.direct(command);
                }}>{mode==='map'?'Choose on map…':mode==='door'?'Open lock':'Cast'}</button>
              ):sp.enemy ? (
                <button
                  disabled={disabled}
                  onClick={() => {
                    close?.();
                    view.aim({ kind: 'cast', id: i, caster });
                  }}
                >
                  Target enemy…
                </button>
              ) : eligible.length ? (
                eligible.map((j) => (
                  <button
                    key={j}
                    disabled={disabled}
                    onClick={() => {
                      close?.();
                      view.direct({ kind: 'cast', spell: i, caster, target: j });
                    }}
                  >
                    {revive ? 'Revive' : healing?'Heal':'Cast on'} {party.members[j]!.sheet.name.split(' ')[0]}
                  </button>
                ))
              ) : (
                <small>{revive ? 'No fallen allies' : 'Everyone is healthy'}</small>
              ))}
          </div>
        );
      })}
    </>
  );
}
export function PartyPack({ metrics, party, view, disabled, type }: Props & { type?: number }) {
  const h = party.members[party.active]!;
  const use = (c: PartyCommand) => view.direct(c);
  const target = (id: number, enemy: boolean, revive: boolean) =>
    enemy ? (
      <button disabled={disabled} onClick={() => view.aim({ kind: 'activate', id })}>
        Target enemy…
      </button>
    ) : (
      party.members.map(
        (m, i) =>
          !!m.hp !== revive && (
            <button
              key={i}
              disabled={disabled || m.hp === m.sheet.maximumHP}
              onClick={() => use({ kind: 'activate', thing: id, target: i })}
            >
              {revive ? 'Revive' : 'Heal'} {m.sheet.name.split(' ')[0]}
            </button>
          ),
      )
    );
  const bonus=personalBonuses15({...h.sheet.values,inventory:h.pack});
  const activate=(thing:number,id:number)=>id===38?
    <button disabled={disabled} onClick={()=>view.chooseDestination?.({kind:'activate',thing,target:party.active})}>Choose on map…</button>:
    offensiveItem15(id)?target(thing,true,false):
    [26,68,69,82,88].includes(id)?target(thing,false,id===82):
    <button disabled={disabled} onClick={()=>use({kind:'activate',thing,target:party.active})}>Use</button>;
  if (type === undefined)
    return (
      <section className="adv-pack">
        <strong>{equipmentName(h.sheet,h.pack)}</strong>
        <p>
          {career(h.sheet)} · AC {metrics.armor} · Attack {heroAttack(h) >= 0 ? '+' : ''}
          {heroAttack(h)} · Spell saves {spellSave15(h)>=0?'+':''}{spellSave15(h)} · Magic resistance {magicResistance15(h)}%
          {h.sheet.values.classes.filter(c=>bonus.level(c.classId)).map(c=>' · '+c.classId+' +'+bonus.level(c.classId))}
          {Object.entries(bonus.abilities).filter(([key,n])=>n!==h.sheet.values.abilities[key as keyof typeof bonus.abilities]).map(([key,n])=>' · '+key+' '+n)}
          {h.readings?.flatMap(row=>row.spells).map(sp=>' · Studied '+sp.id)}
          {h.effects.map(e=>' · '+e.name+(e.strength?' '+e.strength:'')+' '+Math.ceil((e.until-(metrics.state?.tick??0))/20)+'s')}
        </p>
        <SpellChoices party={party} view={view} disabled={disabled} caster={party.active} />
        {h.pack.map((item,copy)=>({item,copy})).filter(({item})=>item.instanceId).sort((a,b)=>(a.item.quick??7)-(b.item.quick??7)).map(({item,copy})=>{
          const id=item.originalItemId!;
          return <details key={item.instanceId}>
            <summary><PowerIcon id={id}/> {item.quick?'['+item.quick+'] ':''}{packName15(item)}{item.slot?' · equipped':''}{item.charges===null?'':' × '+item.charges}</summary>
            {itemUse15(id)&&!!item.charges&&activate(4096+copy,id)}
            {item.charges!==0&&itemSlot15(id)&&![104,105,117].includes(id)&&<button disabled={disabled} onClick={()=>use({kind:'pack',operation:'wear',copy})}>{item.slot?'Remove':'Equip'}</button>}
            {!item.slot&&(item.charges!==0||id===123)&&party.members.map((m,i)=>m!==h&&m.hp>0?<button key={i} disabled={disabled} onClick={()=>use({kind:'pack',operation:'give',copy,slot:i})}>Give to {m.sheet.name.split(' ')[0]}</button>:null)}
            {!item.slot&&(item.charges!==0||id===123)&&<button disabled={disabled} onClick={()=>{if(window.confirm('Leave '+packName15(item)+' behind permanently?'))use({kind:'pack',operation:'drop',copy})}}>Drop</button>}
          </details>;
        })}
      </section>
    );
  const copies = metrics.pack.filter((i) => i.type === type);
  if(type===214&&metrics.dungeon&&!h.potions)return null;
  return <>{copies.map(item=>
    <div key={item.thing} className="adv-share">
      <PowerIcon id={nativeItem15[type]}/>
      {item.charges !== undefined && <small>{item.charges} charges</small>}
      {item.equip && item.charges!==0 && (
        <button disabled={disabled} onClick={() => use({ kind: 'equip', thing: item.thing })}>
          {item.equipped ? 'Remove' : 'Wear'}
        </button>
      )}
      {!!item.charges&&![214,211,213,286].includes(item.type)&&activate(item.thing,nativeItem15[item.type]!)}
      {item.charges!==0&&party.members.map(
        (m, i) =>
          m !== h &&
          m.hp > 0 && (
            <button
              key={i}
              disabled={disabled || item.equipped || (type === 347 && h.fireRing)}
              onClick={() => use({ kind: 'give', thing: item.thing, slot: i })}
            >
              Give to {m.sheet.name.split(' ')[0]}
            </button>
          ),
      )}
    </div>
  )}</>;
}
