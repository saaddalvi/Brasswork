import { useEffect, useState } from 'react';
import { Detail } from './Detail.jsx';
import { List } from './List.jsx';

const NO_FILTERS = { q: '', area: '', decision: '', needs_review: false, fail_or_unclear: false };

/** The part of the address after `#`, which says what is on screen. */
function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return hash;
}

export function App() {
  const [path, query] = useHash().split('?');
  // Kept here so that they are still set on returning from an application.
  const [filters, setFilters] = useState(NO_FILTERS);
  const [reviewer, setReviewer] = useState('');
  const id = path === '#/application' ? new URLSearchParams(query).get('id') : null;
  return (
    <>
      <header>
        <div>
          <h1>Brasswork intake review</h1>
          <p>The tool drafts; a person decides.</p>
        </div>
        <a href="/api/decisions.csv" download>
          Export all decisions (decisions.csv)
        </a>
      </header>
      <main>
        {id === null ? (
          <List filters={filters} onFilter={setFilters} />
        ) : (
          <Detail id={id} reviewer={reviewer} onReviewer={setReviewer} />
        )}
      </main>
    </>
  );
}
