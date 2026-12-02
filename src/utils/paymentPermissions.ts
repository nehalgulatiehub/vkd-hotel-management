export function canManagePayment(
  payment: { created_by: string | null; approval_status: string | null },
  userId: string | undefined,
  isAdmin: boolean,
) {
  return !!userId && (isAdmin || (payment.approval_status === "pending" && payment.created_by === userId));
}
