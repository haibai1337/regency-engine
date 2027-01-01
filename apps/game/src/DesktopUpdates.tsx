import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import type { OriginalAssets } from './original-assets';
import { strategicMaterials } from './StrategicArt';

type Preferences = { autoCheck: boolean; autoDownload: boolean; channel: 'stable' | 'preview' };
type Status = Preferences & {
  version: string;
  hdVersion?: string;
  phase: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'current' | 'error';
  next?: string;
  notes?: string;
  bytes?: number;
  received?: number;
  previous?: string;
  message?: string;
};
type Command = 'status' | 'check' | 'download' | 'install' | 'skip' | 'restore' | 'settings';
export interface UpdateBridge {
  ready(): void;
  request(command: Command, value?: Preferences): Promise<Status>;
  subscribe(listener: (state: Status) => void): () => void;
}

/** The launcher owns the feed, downloads and preferences. Only the title menu
 * subscribes. Entering a game removes both the listener and all restart actions. */
export function useDesktopUpdates(atTitle: boolean) {
  const bridge = atTitle ? window.regency?.updates : undefined;
  const [status, setStatus] = useState<Status>();
  const [pending, setPending] = useState<Command>();
  const [dismissed, setDismissed] = useState<string>();
  const session = useRef(0);
  useEffect(() => {
    if (!bridge) return;
    bridge.ready();
    let initial = true;
    const unsubscribe = bridge.subscribe(value => {
      initial = false;
      setStatus(value);
    });
    void bridge.request('status').then(value => {
      if (initial) setStatus(value);
    }).catch(() => {}); // Play remains available if the update service is unavailable.
    return () => {
      initial = false;
      session.current++;
      unsubscribe();
      setStatus(undefined);
      setPending(undefined);
    };
  }, [bridge]);
  if (!bridge || !status) return;

  async function send(command: Command, value?: Preferences) {
    if (!bridge) return;
    const active = session.current;
    setPending(command);
    try {
      const reply = await bridge.request(command, value);
      if (session.current !== active) return;
      setStatus(reply);
      return reply;
    } catch {
      if (session.current === active)
        setStatus(last => last && { ...last, phase: 'error', message: 'Could not reach the updater. You can still play offline.' });
    } finally {
      if (session.current === active) setPending(undefined);
    }
  }
  const { autoCheck, autoDownload, channel, next, phase } = status;
  return {
    status, send, pending,
    busy: !!pending || phase === 'checking' || phase === 'downloading',
    notify: !!next && dismissed !== next && (phase === 'available' || phase === 'ready'),
    dismiss: () => setDismissed(next),
    configure: (patch: Partial<Preferences>) => void send('settings', { autoCheck, autoDownload, channel, ...patch }),
  };
}
export type DesktopUpdates = NonNullable<ReturnType<typeof useDesktopUpdates>>;

function size(bytes: number) {
  return bytes < 1_000_000 ? Math.ceil(bytes / 1000) + ' KB' : (bytes / 1_000_000).toFixed(1) + ' MB';
}

export function UpdateStatus({ updates, onLater }: { updates: DesktopUpdates; onLater?: () => void }) {
  const { status, pending, busy, send } = updates;
  const { version, next, phase, message, notes, bytes, received, previous } = status;
  const [restore, setRestore] = useState(false);
  const open = useRef(true);
  useLayoutEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  const install = async () => {
    if (phase === 'available') {
      const downloaded = await send('download');
      // Leaving this dialog during the download cancels the restart.
      if (!open.current || downloaded?.phase !== 'ready' || downloaded.next !== next) return;
    }
    await send('install');
  };
  const offered = !!next && ['available', 'downloading', 'ready'].includes(phase);
  const summary = {
    idle: 'Check for a newer version on GitHub.',
    checking: 'Checking for updates…',
    available: 'Update available',
    downloading: 'Downloading update…',
    ready: 'Ready to install',
    current: 'This version is up to date.',
    error: 'Could not complete the update. You can still play offline.',
  };
  return (
    <section className="update-status options-group" aria-label="Regency Engine updates">
      <h3>Regency Engine {version}{status.hdVersion && <> · HD {status.hdVersion}</>}</h3>
      <p role="status">{pending === 'install' || pending === 'restore' ? 'Restarting Regency Engine…' :
        message || summary[phase]}</p>
      {offered && <>
        <strong>Version {next}{!!bytes && ' · ' + size(bytes)}</strong>
        {phase === 'downloading' && <progress aria-label="Download progress" max={bytes || 1}
          value={bytes ? received ?? 0 : undefined} />}
        {notes && <p className="update-notes" tabIndex={0}>{notes}</p>}
      </>}
      {restore && previous && <p>Restart with version {previous}? Campaigns from newer versions may be incompatible.</p>}
      <div className="update-actions">
        {restore && previous ? <>
          <button disabled={busy} onClick={() => setRestore(false)}>Cancel</button>
          <button disabled={busy} onClick={() => void send('restore')}>Restore and restart</button>
        </> : <>
          {offered ? <>
            <button className="update-primary" disabled={busy} onClick={() => void install()}>
              {phase === 'ready' ? 'Install and restart' : 'Update and restart'}
            </button>
            <button disabled={busy} onClick={() => void send('skip')}>Skip version</button>
          </> : (
            <button className="update-primary" disabled={busy} onClick={() => void send('check')}>Check for updates</button>
          )}
          {onLater && <button onClick={onLater}>Remind me later</button>}
          {!onLater && previous && <button disabled={busy} onClick={() => setRestore(true)}>Restore previous version</button>}
        </>}
      </div>
    </section>
  );
}

export function UpdateNotice({ updates, pack }: { updates: DesktopUpdates; pack: OriginalAssets }) {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (updates.notify) setOpened(true);
    else if (!updates.busy && updates.status.phase !== 'error') setOpened(false);
  }, [updates.notify, updates.busy, updates.status.phase]);
  function later() {
    updates.dismiss();
    setOpened(false);
  }
  if (!opened) return null;
  return (
    <Modal title="Regency Engine update" className="options-dialog update-dialog"
      style={strategicMaterials(pack)} onClose={later}>
      <div className="options-panel"><UpdateStatus updates={updates} onLater={later} /></div>
    </Modal>
  );
}
