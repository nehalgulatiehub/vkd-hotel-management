import type { ComponentPropsWithoutRef } from "react";
import { TableCell } from "@/components/ui/table";

type PaymentViewCellProps = ComponentPropsWithoutRef<typeof TableCell> & { label?: string };

export function PaymentViewCell({ label, children, ...props }: PaymentViewCellProps) {
  return (
    <TableCell role="cell" data-labeled={label ? "true" : undefined} {...props}>
      {label && <span className="payment-view-label" aria-hidden="true">{label}</span>}
      {label ? <div>{children}</div> : children}
    </TableCell>
  );
}
