'use client';
import dynamic from 'next/dynamic';

// The app reads the clock, localStorage and the Supabase session, so it renders in the browser only.
const App = dynamic(() => import('./App'), {
  ssr: false,
  loading: () => (
    <header className="top band">
      <div className="wrap">
        <div className="brand">
          <h1>
            The Poll <span>Pool</span>
          </h1>
          <p>Loading the pool…</p>
        </div>
      </div>
    </header>
  ),
});

export default function ClientApp() {
  return <App />;
}
