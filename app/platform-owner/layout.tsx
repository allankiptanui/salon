import { PlatformOwnerShell } from '@/components/platform-owner/platform-owner-shell';

// Each page and server action retains its own requirePlatformOwner() gate.
// This layout provides navigation and presentation only; it is not an authorization boundary.
export default function PlatformOwnerLayout({ children }: { children: React.ReactNode }) {
  return <PlatformOwnerShell>{children}</PlatformOwnerShell>;
}
