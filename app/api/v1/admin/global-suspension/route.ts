import { patchPlatformGlobalSuspension } from '@/lib/platform-global-suspension';

// Compatibility route retained for old clients. Authorization is now platform
// owner + MFA, and the database operation is atomic and platform-audited.
export async function PATCH(request: Request) {
  return patchPlatformGlobalSuspension(request);
}
