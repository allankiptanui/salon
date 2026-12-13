import { LayoutDashboard, CalendarPlus, CalendarDays, Bell, User, Users, Scissors, ClipboardList, BarChart3, Settings, ScrollText, Clock, History, Images, Building2, Inbox, type LucideIcon } from 'lucide-react';
import type { NavIcon } from '@/lib/nav';

const MAP: Record<NavIcon, LucideIcon> = {
  home: LayoutDashboard, book: CalendarPlus, calendar: CalendarDays, bell: Bell, user: User, users: Users,
  scissors: Scissors, clipboard: ClipboardList, chart: BarChart3, settings: Settings, scroll: ScrollText, clock: Clock, history: History, image: Images,
  building: Building2, inbox: Inbox,
};
export function NavGlyph({ name, size = 18 }: { name: NavIcon; size?: number }) {
  const I = MAP[name];
  return <I size={size} strokeWidth={1.7} aria-hidden className="shrink-0" />;
}
