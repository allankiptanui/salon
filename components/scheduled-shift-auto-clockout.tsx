'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

type Props = {
  shiftId: string | null;
  branchId: string | null;
  scheduledEndAt: string | null;
  breakStartedAt: string | null;
};

export function ScheduledShiftAutoClockout({ shiftId, branchId, scheduledEndAt, breakStartedAt }: Props) {
  const inFlightShift = useRef<string | null>(null);
  const breakEndedShift = useRef<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!shiftId) {
      breakEndedShift.current = null;
      return;
    }
    if (!branchId || !scheduledEndAt) return;
    let cancelled = false;
    const scheduledEndMs = new Date(scheduledEndAt).getTime();

    async function post(action: 'break_end' | 'clock_out') {
      const response = await fetch('/api/v1/salon/workforce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, branchId })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error?.message ?? `Could not record scheduled ${action.replace('_', ' ')}.`);
      }
    }

    async function closeShiftWhenDue() {
      if (cancelled || Date.now() < scheduledEndMs || inFlightShift.current === shiftId) return;
      inFlightShift.current = shiftId;
      try {
        if (breakStartedAt && breakEndedShift.current !== shiftId) {
          await post('break_end');
          breakEndedShift.current = shiftId;
        }
        await post('clock_out');
        router.refresh();
      } catch (error) {
        inFlightShift.current = null;
        console.error('[scheduled-shift-auto-clockout]', error);
      }
    }

    void closeShiftWhenDue();
    const interval = window.setInterval(() => void closeShiftWhenDue(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [shiftId, branchId, scheduledEndAt, breakStartedAt, router]);

  return null;
}
