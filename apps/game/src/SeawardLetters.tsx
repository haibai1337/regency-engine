import { useLayoutEffect, useRef, useState } from 'react';
import { seaward } from '../../../packages/core/adventure-expeditions';
import { partyMembers } from '../../../packages/core/adventure-participant-state';
import type { Crossing } from '../../../packages/core/seaward';
import type { Birthright15Campaign } from '../../../packages/core/schema';
import './seaward.css';

export function seawardReturn(run: Birthright15Campaign['adventureRun15']) {
  const receipt = run?.receipts.find(
    (r) =>
      r.status === 'returned' &&
      r.session.version === seaward.version &&
      (r.result as { completed?: boolean }).completed,
  );
  if (receipt?.status !== 'returned') return;
  const party = partyMembers(receipt.session.participant);
  return {
    crossing: (receipt.result as { crossing: Crossing }).crossing,
    shares: receipt.settlement.shares.map((share) => ({
      ...share,
      name: party.find((member) => member.id === share.id)!.name,
    })),
  };
}

type SeaPost = NonNullable<ReturnType<typeof seawardReturn>>;

function VoyageReward({ shares }: Pick<SeaPost, 'shares'>) {
  const total = shares.reduce((n, a) => n + a.questXP + a.goldXP + a.killXP, 0);
  const gold = shares.reduce((n, a) => n + a.gp, 0);
  const banked = shares.reduce((n, a) => n + a.banked, 0);
  return (
    <details className="sea-reward">
      <summary>
        Party reward · {total.toLocaleString('en-US')} XP · {gold} gp
      </summary>
      <table aria-label="Rewards by adventurer">
        <thead>
          <tr>
            <th>Adventurer</th>
            <th>Quest XP</th>
            <th>Combat XP</th>
            <th>Gold XP</th>
            <th>gp</th>
          </tr>
        </thead>
        <tbody>
          {shares.map((a) => (
            <tr key={a.id}>
              <th scope="row">{a.name}</th>
              <td>{a.questXP.toLocaleString('en-US')}</td>
              <td>{a.killXP.toLocaleString('en-US')}</td>
              <td>{a.goldXP}</td>
              <td>{a.gp}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        {banked
          ? banked + ' gp transferred from party purses to the treasury.'
          : 'Each full 50 gp in a personal purse goes to the treasury.'}
      </small>
    </details>
  );
}

export function MerraLetter() {
  return (
    <>
      <p>Your Grace,</p>
      <p>
        Yesterday they paid me relief for the loss of my husband. At dawn today I heard him knocking
        on the underside of the wharf. He asked me to lower his boots. He said it was bitter cold
        down there.
      </p>
      <p>In the dark I picked two left ones from the shop. One came straight back.</p>
      <p>There was a receipt inside.</p>
      <p>
        <i>Merra, cobbler of Seaward</i>
      </p>
      <blockquote>“Twelve pairs of hands. Toll collected in advance.”</blockquote>
      <p>
        Your clerk recognises the trade mark of your Court, copied from a waybill. Someone is
        bringing people in under your name.
      </p>
    </>
  );
}

function Workshop({ home }: { home: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    let active = true,
      release: (() => void) | undefined;
    void import('../../../packages/rendering/seaward-view')
      .then(({ workshop }) => {
        if (active && canvas.current) release = workshop(canvas.current, home);
      })
      .catch(() => {
        if (canvas.current) canvas.current.hidden = true;
      });
    return () => {
      active = false;
      release?.();
    };
  }, [home]);
  return (
    <canvas
      aria-hidden="true"
      ref={canvas}
      style={{ width: '100%', aspectRatio: 3, marginTop: 10 }}
    />
  );
}
export function SeawardLetter({ post, close }: { post?: SeaPost; close: () => void }) {
  const crossing = post?.crossing;
  const panel = useRef<HTMLDialogElement>(null);
  const [last, turn] = useState(false);
  useLayoutEffect(() => {
    const d = panel.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className="sea-letter"
      ref={panel}
      aria-label="Correspondence from Seaward"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <article key={Number(last)}>
        <header>{last ? 'Seaward  ·  Cobblers’ Wharf' : 'Court correspondence  ·  Mieres'}</header>
        {last && crossing !== 'shadow' && <Workshop home={crossing === 'boat'} />}
        {!crossing ? (
          <>
            <h2>{seaward.title}</h2>
            <MerraLetter />
            <strong>{seaward.guide}</strong>
          </>
        ) : !last ? (
          <>
            <h2>By the homeward packet</h2>
            {crossing === 'boat' ? (
              <>
                <p>Your Grace,</p>
                <p>
                  All twelve went ashore alive. The customs chest went down, taking the dies and
                  every name with it. An officer asked Oren Vey where his next cargo was to come
                  from. He asked to see the charge in writing.
                </p>
                <p>They let him go before supper.</p>
              </>
            ) : (
              <>
                <p>Your Grace,</p>
                <p>
                  The Prince’s envoys opened the chest in my presence. They have seized the dies,
                  intercepted all sixty orders and taken Oren Vey into custody. The ink held.
                </p>
                <p>
                  {crossing === 'chest'
                    ? 'We put a line down the gap in the wharf. Twelve separate hands tugged it. We have yet to bring a single one of them up.'
                    : 'The twelve crossed on the shadow. The watch counted them twice on the quay and made the number twelve both times.'}
                </p>
              </>
            )}
            <p>
              Governor Vaumel’s office refers our enquiries to Avanil. The Prince’s secretary refers
              them to the Governor. I cannot tell you what either man knew.
            </p>
            <p>
              <i>Your clerk at Seaward</i>
            </p>
            {post && <VoyageReward shares={post.shares} />}
          </>
        ) : crossing === 'shadow' ? (
          <>
            <p>Your Grace, thank you. Tom came home.</p>
            <p>This morning another one came.</p>
            <p>Both remember that I sent them two left boots.</p>
          </>
        ) : crossing === 'boat' ? (
          <>
            <p>
              Tom sits on the threshold of the cobbler’s shop. Merra kneels before him and eases the
              right boot onto his foot. She presses the leather with both thumbs.
            </p>
            <p>“Where does it pinch?”</p>
            <p>
              On the door next to theirs, a fresh notice flaps against the wood. Their neighbour’s
              relief payment is ready for collection.
            </p>
          </>
        ) : (
          <>
            <p>
              Merra sets a nail in the boards. She takes it out again and moves it the breadth of
              her hand. The two sides of the rope ladder must hang level.
            </p>
            <p>
              When she has nailed it fast to the wharf, she lies down on her stomach and hangs a
              pair of boots from the lowest rung.
            </p>
          </>
        )}
      </article>
      <button onClick={() => (crossing && !last ? turn(true) : close())}>
        {!crossing ? 'Close letter' : !last ? 'Turn the page' : 'Close'}
      </button>
    </dialog>
  );
}
