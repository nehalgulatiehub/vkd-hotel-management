import { useAuthContext } from "@/contexts/AuthContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PaymentModeOptions } from "@/components/payment/PaymentModeOptions";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { format } from "date-fns";
import { useEffect, useId, useState, type FormEvent } from "react";
import { UserViewPaymentDialog } from "@/components/booking/UserViewPaymentDialog";
import { PAYMENT_LABELS, type PaymentTypeOption } from "@/hooks/usePaymentDialog";

interface PaymentDialogsProps {
  showViewPaymentDialog: boolean;
  setShowViewPaymentDialog: (show: boolean) => void;
  showPaymentDialog: boolean;
  setShowPaymentDialog: (show: boolean) => void;
  selectedBooking: any;
  bookingPayments: any[];
  paymentAmount: string;
  setPaymentAmount: (amount: string) => void;
  paymentMode: string;
  setPaymentMode: (mode: string) => void;
  paymentReference: string;
  setPaymentReference: (ref: string) => void;
  paymentCityId?: string;
  setPaymentCityId?: (id: string) => void;
  cities?: { id: string; name: string }[];
  isSubmittingPayment: boolean;
  onSubmitPayment: (paymentType: string, otherNote: string) => Promise<string | null>;
  paymentTypeOptions: PaymentTypeOption[];
  onEditPayment?: (payment: any) => void;
  onDeletePayment?: (paymentId: string) => void;
}

export function PaymentDialogs({
  showViewPaymentDialog,
  setShowViewPaymentDialog,
  showPaymentDialog,
  setShowPaymentDialog,
  selectedBooking,
  bookingPayments,
  paymentAmount,
  setPaymentAmount,
  paymentMode,
  setPaymentMode,
  paymentReference,
  setPaymentReference,
  paymentCityId,
  setPaymentCityId,
  cities = [],
  isSubmittingPayment,
  onSubmitPayment,
  paymentTypeOptions,
  onEditPayment,
  onDeletePayment,
}: PaymentDialogsProps) {
  const { isAdmin, loading: authLoading } = useAuthContext();
  const canManagePayments = !authLoading && isAdmin();
  const [editingPayment, setEditingPayment] = useState<any>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editMode, setEditMode] = useState("");
  const [editReference, setEditReference] = useState("");
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentType, setPaymentType] = useState("");
  const [otherNote, setOtherNote] = useState("");
  const formId = useId();
  const paymentOption = paymentTypeOptions.find(option => option.value === paymentType) ?? paymentTypeOptions[0];
  const availablePaymentTypes = new Set<string>(paymentTypeOptions.map(option => option.value));
  const serviceTotals = paymentOption?.totals;
  const totalsLabel = paymentOption?.value === "final" || paymentOption?.value === "other" || paymentOption?.value === "booking"
    ? "Booking"
    : paymentOption?.label.replace(/ Payment$/, "");

  useEffect(() => {
    setPaymentError(null);
    setPaymentType("");
    setOtherNote("");
  }, [showPaymentDialog]);

  const handleAddSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmittingPayment) return;
    setPaymentError(null);
    setPaymentError(await onSubmitPayment(paymentOption?.value ?? "", otherNote));
  };

  const handleEditClick = (payment: any) => {
    if (!canManagePayments) return;
    setEditingPayment(payment);
    setEditAmount(payment.amount?.toString() || "");
    setEditMode(payment.payment_mode || "");
    setEditReference(payment.reference_number || "");
    setShowEditDialog(true);
  };

  const handleEditSave = () => {
    if (!canManagePayments) return;
    if (onEditPayment && editingPayment) {
      onEditPayment({
        ...editingPayment,
        amount: parseFloat(editAmount),
        payment_mode: editMode,
        reference_number: editReference,
      });
    }
    setShowEditDialog(false);
    setEditingPayment(null);
  };

  const handleDeleteClick = (paymentId: string) => {
    if (!canManagePayments) return;
    if (window.confirm("Are you sure you want to delete this payment?")) {
      onDeletePayment?.(paymentId);
    }
  };

  return (
    <>
      <UserViewPaymentDialog
        open={showViewPaymentDialog}
        onOpenChange={setShowViewPaymentDialog}
        bookingId={selectedBooking?.id || null}
      />

      {/* Edit Payment Dialog */}
      <Dialog open={showEditDialog && canManagePayments} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Payment</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Amount *</Label>
              <Input type="number" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} placeholder="Enter amount" />
            </div>
            <div>
              <Label>Payment Mode *</Label>
              <Select value={editMode} onValueChange={setEditMode}>
                <SelectTrigger><SelectValue placeholder="Select mode" /></SelectTrigger>
                <SelectContent>
                  <PaymentModeOptions />
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Reference Number</Label>
              <Input value={editReference} onChange={(e) => setEditReference(e.target.value)} placeholder="Transaction/Cheque number" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowEditDialog(false)}>Cancel</Button>
              <Button onClick={handleEditSave}>Save Changes</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showPaymentDialog} onOpenChange={open => {
        if (!isSubmittingPayment) setShowPaymentDialog(open);
      }}>
        <DialogContent className="flex max-w-md flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Add Payment - {selectedBooking?.booking_number}</DialogTitle>
            <DialogDescription className="sr-only">Record a payment for this booking for approval.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddSubmit} noValidate className="flex min-h-0 flex-col">
            <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
              <div>
                <Label>Booking Number</Label>
                <Input value={selectedBooking?.booking_number || ""} disabled />
              </div>
              <div>
                <Label>Customer Name</Label>
                <Input value={selectedBooking?.customer_name || ""} disabled />
              </div>
              {serviceTotals && (
                <div className="space-y-2">
                  <div>
                    <Label>{totalsLabel} Total Amount</Label>
                    <Input value={`Rs. ${serviceTotals.total.toLocaleString("en-IN")}/-`} disabled />
                  </div>
                  <div>
                    <Label>{totalsLabel} Received Amount</Label>
                    <Input value={`Rs. ${serviceTotals.paid.toLocaleString("en-IN")}/-`} disabled />
                  </div>
                  <div>
                    <Label>{totalsLabel} Due Amount</Label>
                    <Input value={`Rs. ${serviceTotals.due.toLocaleString("en-IN")}/-`} disabled className="text-destructive font-semibold" />
                  </div>
                </div>
              )}
              <div>
                <Label htmlFor={`${formId}-amount`}>Amount *</Label>
                <Input id={`${formId}-amount`} type="number" min="0.01" step="0.01" required value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} placeholder="Enter amount" disabled={isSubmittingPayment} />
              </div>
              <div>
                <Label htmlFor={`${formId}-mode`}>Payment Mode *</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode} disabled={isSubmittingPayment}>
                  <SelectTrigger id={`${formId}-mode`} aria-required="true"><SelectValue placeholder="Select mode" /></SelectTrigger>
                  <SelectContent>
                    <PaymentModeOptions />
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor={`${formId}-reference`}>Reference Number</Label>
                <Input id={`${formId}-reference`} value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="Transaction/Cheque number" disabled={isSubmittingPayment} />
              </div>
              <div>
                <Label htmlFor={`${formId}-city`}>Place (City)</Label>
                <Select value={paymentCityId || ""} onValueChange={(v) => setPaymentCityId?.(v)} disabled={isSubmittingPayment}>
                  <SelectTrigger id={`${formId}-city`}><SelectValue placeholder="Select city where payment was collected" /></SelectTrigger>
                  <SelectContent className="bg-white z-50">
                    {cities.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor={`${formId}-type`}>Payment Type</Label>
                <Select value={paymentOption?.value ?? ""} onValueChange={setPaymentType} disabled={isSubmittingPayment}>
                  <SelectTrigger id={`${formId}-type`} aria-describedby={`${formId}-type-help`}>
                    <SelectValue placeholder="Select payment type" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PAYMENT_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value} disabled={!availablePaymentTypes.has(value)}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p id={`${formId}-type-help`} className="mt-1 text-xs text-muted-foreground">
                  Available choices depend on the services on this booking.
                </p>
              </div>
              {paymentOption?.value === "other" && (
                <div>
                  <Label htmlFor={`${formId}-other`}>Payment description *</Label>
                  <Input id={`${formId}-other`} value={otherNote} onChange={event => setOtherNote(event.target.value)} maxLength={200} required disabled={isSubmittingPayment} />
                </div>
              )}
            </div>
            <div className="shrink-0 space-y-2 border-t pt-3">
              {paymentError && <p role="alert" className="text-xs text-destructive">{paymentError}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setShowPaymentDialog(false)} disabled={isSubmittingPayment}>Cancel</Button>
                <Button type="submit" disabled={isSubmittingPayment}>{isSubmittingPayment ? "Adding..." : "Add Payment"}</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
