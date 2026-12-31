// Fades each page in on navigation. Opacity only, so fixed elements keep their position.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-fade">{children}</div>;
}
