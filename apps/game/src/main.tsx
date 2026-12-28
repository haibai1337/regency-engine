import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useState } from 'react';
import { App } from './App';
import './styles.css';
import './birthright15.css';
import './sierra-controls.css';
const root = document.getElementById('root');
if (!root) throw new Error('Application root missing');
const BattlefieldReview = import.meta.env.DEV ? lazy(() => import('./BattlefieldReview')) : null;
const AdventureReview = import.meta.env.DEV ? lazy(() => import('./AdventureReview')) : null;

declare global {
  interface Window { __adventureRegression?: boolean }
}
function Entry() {
  const [review, setReview] = useState(
    import.meta.env.DEV && new URLSearchParams(location.search).get('review') === 'battlefield',
  );
  const [observer, setObserver] = useState(
    import.meta.env.DEV && !!window.__adventureRegression && new URLSearchParams(location.search).get('review') === 'adventure-observer',
  );
  const [malentor, setMalentor] = useState(
    import.meta.env.DEV && !!window.__adventureRegression && new URLSearchParams(location.search).get('review') === 'adventure-malentor',
  );
  const [adventure, setAdventure] = useState(
    import.meta.env.DEV && !!window.__adventureRegression && ['adventure', 'adventure-encounter'].includes(new URLSearchParams(location.search).get('review') ?? ''),
  );
  const closeAdventure = () => {
    const url = new URL(location.href);
    url.searchParams.delete('review');
    history.replaceState(null, '', url);
    setAdventure(false);
    setObserver(false);
    setMalentor(false);
  };

  if (adventure)
    return <App adventure onCloseAdventure={closeAdventure} />;
  if (malentor && AdventureReview)
    return <Suspense fallback={<p>Opening Malentor’s Tower…</p>}>
      <AdventureReview scene="DOOM_MW" onClose={closeAdventure} />
    </Suspense>;
  if (observer && AdventureReview)
    return (
      <Suspense fallback={<p>Opening Ruidewash Keep…</p>}>
        <AdventureReview
          onClose={closeAdventure}
        />
      </Suspense>
    );
  if (review && BattlefieldReview)
    return (
      <Suspense fallback={<p>Opening battlefield review…</p>}>
        <BattlefieldReview
          onClose={() => {
            const url = new URL(location.href);
            url.searchParams.delete('review');
            history.replaceState(null, '', url);
            setReview(false);
          }}
        />
      </Suspense>
    );
  return <App />;
}
createRoot(root).render(<Entry />);
