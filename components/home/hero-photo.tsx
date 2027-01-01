import Image from 'next/image';

// The hero picture. It fades in once, then moves only with the pointer (see .hero-art and .hero-photo in globals.css).
export function HeroPhoto({ src, alt, chips }: { src: string; alt: string; chips: { name: string; price: string }[] }) {
  return (
    <div className="hero-art relative mx-auto aspect-[4/5] w-full max-w-sm md:max-w-md">
      <div className="depth-1 absolute inset-0 overflow-hidden rounded-t-[999px] rounded-b-3xl border border-line bg-champagne shadow-lifted">
        <Image src={src} alt={alt} fill priority sizes="(min-width:768px) 40vw, 90vw" className="hero-photo object-cover" />
      </div>
      <ul className="depth-3 absolute -left-2 bottom-6 space-y-2">
        {chips.map((c, i) => (
          <li key={c.name} className="animate-rise rounded-2xl border border-line bg-card/95 px-4 py-2 text-sm shadow-lifted" style={{ animationDelay: `${600 + i * 180}ms` }}>
            <span className="block font-medium">{c.name}</span><span className="text-brand">{c.price}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
