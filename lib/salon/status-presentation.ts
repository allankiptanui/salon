export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

type StatusPresentation = { label: string; tone: StatusTone };

const PRESENTATION: Record<string, StatusPresentation> = {
  pending: { label: 'Pending', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  arrived: { label: 'Arrived', tone: 'info' },
  waiting: { label: 'Waiting', tone: 'warning' },
  called: { label: 'Called', tone: 'info' },
  offered: { label: 'Offered', tone: 'warning' },
  in_service: { label: 'In service', tone: 'info' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  no_show: { label: 'No-show', tone: 'danger' },
  paid: { label: 'Paid', tone: 'success' },
  succeeded: { label: 'Succeeded', tone: 'success' },
  deposit_paid: { label: 'Deposit paid', tone: 'success' },
  unpaid: { label: 'Unpaid', tone: 'neutral' },
  partial: { label: 'Partially paid', tone: 'warning' },
  partially_paid: { label: 'Partially paid', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'neutral' },
  refund_pending: { label: 'Refund pending', tone: 'warning' },
  refund_requested: { label: 'Refund pending', tone: 'warning' },
  failed: { label: 'Failed', tone: 'danger' },
  initiating: { label: 'Initiating', tone: 'warning' },
  expired: { label: 'Expired', tone: 'neutral' },
  waived: { label: 'Waived', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'danger' },
  active: { label: 'Active', tone: 'success' },
  inactive: { label: 'Inactive', tone: 'neutral' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  converted: { label: 'Converted', tone: 'success' },
  left: { label: 'Left queue', tone: 'neutral' }
};

export function statusPresentation(status: string): StatusPresentation {
  return PRESENTATION[status] ?? {
    label: status.replace(/_/g, ' '),
    tone: 'neutral'
  };
}
