import { getPublicSite } from '@/lib/site';
import { SiteHeader } from '@/components/site/header';
import { SiteFooter } from '@/components/site/footer';

// Public pages are cached and refreshed every 5 minutes, so a busy launch day does not hammer the database.
export const revalidate = 300;

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const { settings, stylists, photos } = await getPublicSite(1);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-ink-fg">Skip to content</a>
      <SiteHeader name={settings.salonName} hasTeam={stylists.length > 0} hasGallery={photos.length > 0} />
      <main id="main">{children}</main>
      <SiteFooter s={settings} />
    </>
  );
}
