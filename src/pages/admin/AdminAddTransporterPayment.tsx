import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Link, useLocation } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { filterInputStyle, filterSelectStyle, filterButtonStyle } from "@/components/admin/AdminPageShell";
import { retryRead } from "@/integrations/supabase/retryRead";
import { CASH_IN_BANK_MODE } from "@/utils/paymentMode";

const paymentDateFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" });
type VolvoRoute = "delhi_manali" | "manali_delhi";

export default function AdminAddTransporterPayment({ volvo = false }: { volvo?: boolean }) {
  const { isAdmin, isAccount, user, loading: authLoading } = useAuthContext();
  const { pathname } = useLocation();
  const panel = pathname.startsWith("/account/") ? "/account" : "/admin";
  const [transporters, setTransporters] = useState<{ id: string; name: string }[]>([]);
  const [selectedTransporter, setSelectedTransporter] = useState("");
  const [volvoRoute, setVolvoRoute] = useState<VolvoRoute | "">("");
  const [payment, setPayment] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [chequeNo, setChequeNo] = useState("");
  const [paymentDetail, setPaymentDetail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [transporterState, setTransporterState] = useState<"loading" | "ready" | "error">("loading");
  const submitting = useRef(false);

  const canManage = isAdmin() || isAccount();
  const title = volvo ? "Add Volvo Transporter Payment" : "Add Transporter Payment";
  const managePath = volvo ? "/transporter-payments" : "/vehicle-pending";

  const fetchTransporters = async () => {
    setTransporterState("loading");
    const { data, error } = await retryRead(() => supabase.from("transporters").select("id, name").order("name"));
    if (error) {
      setTransporterState("error");
      return;
    }
    setTransporters(data);
    setTransporterState("ready");
  };

  useEffect(() => {
    if (!authLoading && canManage) void fetchTransporters();
  }, [authLoading, canManage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current || !canManage || transporterState !== "ready") return;
    if (!user) {
      toast.error("Sign in again to add a transporter payment.");
      return;
    }
    const paymentType = volvo ? volvoRoute : "vehicle_direct";
    if (!selectedTransporter || !paymentMode || !paymentType) {
      toast.error("Please fill in the required fields.");
      return;
    }
    const amount = Number(payment);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999.99) {
      toast.error("Enter a valid payment amount greater than zero.");
      return;
    }
    if (paymentMode === "cheque" && !chequeNo.trim()) {
      toast.error("Enter the cheque number.");
      return;
    }

    submitting.current = true;
    setIsSubmitting(true);
    try {
      const { error } = await supabase.from("payments").insert({
        booking_id: null,
        transporter_id: selectedTransporter,
        amount,
        payment_mode: paymentMode,
        reference_number: chequeNo.trim() || null,
        notes: paymentDetail.trim() || null,
        payment_type: paymentType,
        payment_date: paymentDateFormatter.format(new Date()),
        created_by: user.id,
        approval_status: "pending",
      });
      if (error) throw error;
      toast.success("Transporter payment added and pending approval.");
      handleReset();
    } catch (error) {
      console.error("Failed to add transporter payment:", error);
      toast.error("Couldn’t save the transporter payment. Your entries are still in the form.");
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setSelectedTransporter("");
    setVolvoRoute("");
    setPayment("");
    setPaymentMode("");
    setChequeNo("");
    setPaymentDetail("");
  };

  if (authLoading) return <div style={{ padding: 24, textAlign: "center", color: "#999", fontSize: 11 }}>Loading...</div>;
  if (!canManage) return <div style={{ padding: 24, textAlign: "center", fontSize: 11 }}>Admin access required.</div>;

  const labelStyle: React.CSSProperties = { width: 140, textAlign: "right", fontSize: 11, fontFamily: "Arial, Helvetica, sans-serif" };
  const inputStyle: React.CSSProperties = { ...filterInputStyle, border: "1px solid #999", padding: "2px 4px", width: 250 };

  return (
    <div style={{ padding: 12, fontFamily: "Arial, Helvetica, sans-serif", fontSize: 11 }}>
      <h1 style={{ fontSize: 13, fontWeight: "bold", marginBottom: 8, color: "#333" }}>{title}</h1>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 4 }}>
        <Link to={panel + managePath} style={{ color: "#c00", textDecoration: "underline", fontSize: 11 }}>
          {volvo ? "View Transporter Payment" : "Manage Transporter Payment"}
        </Link>
      </div>
      <div style={{ border: "1px solid #ccc" }}>
        <div style={{ backgroundColor: "#b44a50", color: "#fff", padding: "4px 10px", fontSize: 11, fontWeight: "bold" }}>{title}</div>
        <form onSubmit={handleSubmit} style={{ padding: 16, backgroundColor: "#fff" }}>
          <div style={{ textAlign: "right", fontSize: 10, color: "red", marginBottom: 12 }}>* - Required Fields</div>
          {volvo && (
            <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
              <label htmlFor="transporter-payment-route" style={labelStyle}>Volvo Route :</label>
              <select id="transporter-payment-route" value={volvoRoute} onChange={e => setVolvoRoute(e.target.value as VolvoRoute | "")} style={filterSelectStyle} required>
                <option value="">-- Select Route --</option>
                <option value="delhi_manali">Delhi - Manali</option>
                <option value="manali_delhi">Manali - Delhi</option>
              </select>
              <span style={{ color: "red" }}>*</span>
            </div>
          )}
          <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
            <label htmlFor="transporter-payment-payee" style={labelStyle}>Transporter :</label>
            <select id="transporter-payment-payee" value={selectedTransporter} onChange={e => setSelectedTransporter(e.target.value)} style={{ ...filterSelectStyle, border: "1px solid #999", width: 300 }} disabled={transporterState !== "ready"} required>
              <option value="">--Select--</option>
              {transporters.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <span style={{ color: "red" }}>*</span>
            {transporterState === "loading" && <span>Loading transporters…</span>}
            {transporterState === "error" && (
              <span role="alert">Couldn’t load transporters. <button type="button" className="underline" onClick={fetchTransporters}>Try again</button></span>
            )}
          </div>
          <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
            <label htmlFor="transporter-payment-amount" style={labelStyle}>Payment :</label>
            <input id="transporter-payment-amount" type="number" min="0.01" max="99999999.99" step="0.01" value={payment} onChange={e => setPayment(e.target.value)} style={inputStyle} required />
            <span style={{ color: "red" }}>*</span>
          </div>
          <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
            <label htmlFor="transporter-payment-mode" style={labelStyle}>Payment Mode :</label>
            <select id="transporter-payment-mode" value={paymentMode} onChange={e => setPaymentMode(e.target.value)} style={{ ...filterSelectStyle, border: "1px solid #999" }} required>
              <option value="">---Select Mode---</option>
              <option value="cash">Cash in Hand</option>
              <option value={CASH_IN_BANK_MODE}>Cash in Bank</option>
              <option value="upi">UPI</option>
              <option value="net banking">Net Banking</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="credit card">Credit Card</option>
              <option value="cheque">Cheque</option>
            </select>
            <span style={{ color: "red" }}>*</span>
          </div>
          <div style={{ fontSize: 10, color: "#666", marginLeft: 152, marginBottom: 8 }}>If payment mode is cheque then write cheque no</div>
          <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
            <label htmlFor="transporter-payment-reference" style={labelStyle}>{paymentMode === "cheque" ? "Cheque No. :" : "Reference No. :"}</label>
            <input id="transporter-payment-reference" type="text" value={chequeNo} onChange={e => setChequeNo(e.target.value)} style={{ ...inputStyle, width: 150 }} required={paymentMode === "cheque"} />
          </div>
          <div style={{ marginBottom: 8, display: "flex", alignItems: "flex-start", gap: 8 }}>
            <label htmlFor="transporter-payment-details" style={{ ...labelStyle, paddingTop: 4 }}>Payment Detail :</label>
            <textarea id="transporter-payment-details" value={paymentDetail} onChange={e => setPaymentDetail(e.target.value)} rows={4} style={{ ...inputStyle, width: 300, fontFamily: "Arial", fontSize: 11 }} />
          </div>
          <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 16 }}>
            <button type="submit" disabled={isSubmitting || transporterState !== "ready"} style={filterButtonStyle}>{isSubmitting ? "Saving…" : "Submit"}</button>
            <button type="button" disabled={isSubmitting} onClick={handleReset} style={filterButtonStyle}>Reset</button>
          </div>
        </form>
      </div>
    </div>
  );
}
