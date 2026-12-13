// Lilland's signature: a delicate gold monogram paired with a forest-green wordmark.
export function Logo({ name = 'Lilland Salon', compact = false }: { name?: string; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width="40" height="40" viewBox="0 0 44 44" fill="none" aria-hidden="true" className="shrink-0">
        <circle cx="22" cy="22" r="19.5" fill="#fffdf8" stroke="#bf902c" strokeWidth="1.25"/>
        <circle cx="22" cy="22" r="17" stroke="#d9bd79" strokeWidth=".5"/>
        <path d="M16 10.5v22c0 1 .6 1.5 1.6 1.5h11.2" stroke="#b8831d" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M29 8.8c-.7 5-3.6 7.7-9 8.1 1.2-5.3 4.2-8 9-8.1Z" fill="#c89a36"/>
        <path d="M32.3 18.2c-4.9.6-7.8 3.5-8.5 8.4 5.2-.7 8-3.5 8.5-8.4Z" fill="#c89a36"/>
        <path d="M33.2 8.8c-1.6 2.5-1.7 4.9-.1 7.3 2.2-2.3 2.3-4.7.1-7.3Z" fill="#0a4a27"/>
      </svg>
      {!compact && <span className="font-display text-[1.2rem] font-semibold leading-none tracking-tight text-[#173923] sm:text-[1.35rem]">{name}</span>}
    </span>
  );
}
