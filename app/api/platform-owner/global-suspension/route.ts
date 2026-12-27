import { patchPlatformGlobalSuspension } from '@/lib/platform-global-suspension';

export async function PATCH(request: Request) {
  return patchPlatformGlobalSuspension(request);
}
