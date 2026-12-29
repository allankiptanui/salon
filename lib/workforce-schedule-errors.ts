export type WorkforceScheduleRpcError = {
  code?: string | null;
  message?: string | null;
};

export type WorkforceScheduleHttpError = {
  status: number;
  code: string;
  message: string;
};

/** Maps known schedule RPC failures to stable public HTTP errors. */
export function mapWorkforceScheduleRpcError(
  error: WorkforceScheduleRpcError | null
): WorkforceScheduleHttpError | null {
  const message = error?.message ?? '';
  const has = (name: string) => message.includes(name);

  if (error?.code === '23P01' || has('schedule_overlap')) {
    return {
      status: 409,
      code: 'schedule_overlap',
      message: 'This shift overlaps another scheduled shift for the same person.'
    };
  }
  if (error?.code === '23505' || has('schedule_exists')) {
    return {
      status: 409,
      code: 'schedule_exists',
      message: 'This person already has a scheduled shift for that weekday. Remove it before assigning a different branch or time.'
    };
  }
  if (has('schedule_idempotency_conflict')) {
    return {
      status: 409,
      code: 'idempotency_conflict',
      message: 'This Idempotency-Key was already used with different schedule details.'
    };
  }
  if (has('invalid_assignment') || has('branch_not_found')) {
    return {
      status: 403,
      code: 'invalid_assignment',
      message: 'The selected person must have an active manager or receptionist assignment at that branch.'
    };
  }
  if (has('salon_not_found')) {
    return {
      status: 404,
      code: 'salon_not_found',
      message: 'The salon is unavailable.'
    };
  }
  if (has('schedule_not_found')) {
    return {
      status: 404,
      code: 'schedule_not_found',
      message: 'That schedule does not exist in this salon.'
    };
  }
  if (has('forbidden')) {
    return {
      status: 403,
      code: 'forbidden',
      message: 'You are not allowed to do that.'
    };
  }
  if (has('invalid_schedule_operation') || has('invalid_schedule_details')) {
    return {
      status: 400,
      code: 'invalid_schedule',
      message: 'The schedule operation details are invalid.'
    };
  }
  return null;
}
