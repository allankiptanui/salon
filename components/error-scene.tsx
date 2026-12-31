import styles from './error-scene.module.css';

const scenes = {
  missing: { bg: '#35143b', accent: '#ffb48a', big: '404', title: 'This chair is empty',
    body: 'We couldn’t find that page. The link may be old, or it was moved.',
    art: <><g className={styles.move}><rect x="80" y="40" width="140" height="110" rx="40" fill="#fff" /><path d="M60 130v45h180v-45M90 175h120" /></g><path d="M150 175v60M100 255h100M110 235h80" /></> },
  broken: { bg: '#6d1a2b', accent: '#ffc2c7', big: 'Oops', title: 'That didn’t work',
    body: 'Something went wrong while loading this page. Try again.',
    art: <><g className={styles.move}><path d="M35 110l105 12-8 38-105-16zM45 147v55M70 151v55M95 155v55M120 158v55" fill="#fff" /><path d="M165 135l100-30 10 36-100 34zM180 172l8 52M207 164l8 52M234 156l8 52" fill="#fff" /></g><path className={styles.spark} d="M150 70V40M180 80l20-24M120 80l-20-24" /></> },
  offline: { bg: '#152a5c', accent: '#9fd8ff', big: 'Zzz', title: 'You’re offline',
    body: 'Check your connection, then try again. Look at your bookings to see whether your last change was saved.',
    art: <><g className={styles.move}><circle cx="120" cy="110" r="65" fill="#fff" /><path d="M180 85h75v55h-72M100 172l-10 70h45l12-68" /><circle cx="120" cy="110" r="24" /></g><path className={styles.spark} d="M225 225l40 40M265 225l-40 40" /></> }
};

export function ErrorScene({ kind, code, children }: { kind: keyof typeof scenes; code?: string; children: React.ReactNode }) {
  const s = scenes[kind];
  return (
    <main className={styles.page} style={{ background: s.bg }}>
      <div className={styles.copy}>
        <p aria-hidden="true" className={styles.big} style={{ color: s.accent }}>{s.big}</p>
        <h1>{s.title}</h1>
        <p>{s.body}</p>
        <div className={styles.actions}>{children}</div>
        {code && <p style={{ fontSize: 14 }}>Reference: {code}</p>}
      </div>
      <div className={styles.art} style={{ background: s.accent }}>
        <svg viewBox="0 0 300 300" width="100%" fill="none" stroke="#201a24" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{s.art}</svg>
      </div>
    </main>
  );
}
