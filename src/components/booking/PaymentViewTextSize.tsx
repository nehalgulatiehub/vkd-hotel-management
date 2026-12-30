import { useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MIN_TEXT_SIZE = 100;
const MAX_TEXT_SIZE = 150;
const STEP = 10;

export function PaymentViewTextSize({ children, className }: { children: ReactNode; className?: string }) {
  const [size, setSize] = useState(MIN_TEXT_SIZE);

  return (
    <div className={cn("min-w-0", className)} style={{ "--payment-text-size": `${size / 100}rem` } as CSSProperties}>
      <div role="group" aria-label="Payment text size" className="payment-text-size hidden items-center justify-end gap-2 border-b bg-background px-3 py-1.5 max-md:flex print:hidden">
        <span className="mr-auto text-sm font-medium">Text size</span>
        <Button type="button" size="sm" variant="outline" aria-label="Decrease payment text size" disabled={size <= MIN_TEXT_SIZE} onClick={() => setSize(current => Math.max(MIN_TEXT_SIZE, current - STEP))}>A−</Button>
        <output className="w-10 text-center text-sm tabular-nums">{size}%</output>
        <Button type="button" size="sm" variant="outline" aria-label="Increase payment text size" disabled={size >= MAX_TEXT_SIZE} onClick={() => setSize(current => Math.min(MAX_TEXT_SIZE, current + STEP))}>A+</Button>
      </div>
      {children}
    </div>
  );
}
