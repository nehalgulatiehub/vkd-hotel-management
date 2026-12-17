import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { usePagination } from "@/hooks/usePagination";
import { AdminPageShell, ThemedTable, ThemedTHead, ThemedTH, ThemedTD, ThemedTR, ThemedEmptyRow, filterSelectStyle } from "@/components/admin/AdminPageShell";
import { PartsDatePicker } from "@/components/ui/PartsDatePicker";
import { SERVICE_PAYMENT_TYPES } from "@/utils/paymentCategories";
import { paymentModeLabel } from "@/utils/paymentMode";
import { formatDisplayDate } from "@/utils/dateFormat";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function VolvoPayments({ transporterPayments = false }: { transporterPayments?: boolean }) {
  const [payments, setPayments] = useState<any[]>([]);
  const [transporters, setTransporters] = useState<any[]>([]);
  const [fromMonth, setFromMonth] = useState(months[new Date().getMonth()]);
  const [fromDay, setFromDay] = useState(new Date().getDate());
  const [fromYear, setFromYear] = useState(new Date().getFullYear());
  const [toMonth, setToMonth] = useState(months[new Date().getMonth()]);
  const [toDay, setToDay] = useState(new Date().getDate());
  const [toYear, setToYear] = useState(new Date().getFullYear());
  const [searchWithDate, setSearchWithDate] = useState(false);
  const [transporterFilter, setTransporterFilter] = useState("");

  useEffect(() => { fetchPayments(); fetchTransporters(); }, [transporterPayments]);

  const fetchTransporters = async () => { const { data } = await supabase.from("transporters").select("id, name").order("name"); setTransporters(data || []); };

  const fetchPayments = async () => {
    let query = supabase.from("payments")
      .select("id, amount, payment_date, payment_mode, payment_type, notes, approval_status, transporter:transporters(id, name)")
      .in("payment_type", [...SERVICE_PAYMENT_TYPES.delhiManali, ...SERVICE_PAYMENT_TYPES.manaliDelhi]);
    if (transporterPayments) {
      query = query.is("booking_id", null).not("transporter_id", "is", null);
    } else {
      query = query.not("booking_id", "is", null);
    }
    const { data, error } = await query
      .order("payment_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false, nullsFirst: false });
    if (error) toast.error("Failed to load Volvo payments");
    else setPayments(data);
  };

  const filteredPayments = payments.filter(payment => {
    if (searchWithDate) {
      const from = `${fromYear}-${String(months.indexOf(fromMonth) + 1).padStart(2, "0")}-${String(fromDay).padStart(2, "0")}`;
      const to = `${toYear}-${String(months.indexOf(toMonth) + 1).padStart(2, "0")}-${String(toDay).padStart(2, "0")}`;
      if (!payment.payment_date || payment.payment_date < from || payment.payment_date > to) return false;
    }
    return !transporterFilter || payment.transporter?.id === transporterFilter;
  });

  const totalPayments = filteredPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const { paginatedItems, currentPage, totalPages, goToPage, totalItems, startIndex, endIndex } = usePagination(filteredPayments);
  const sty = filterSelectStyle;

  const legacyLabel: React.CSSProperties = { fontWeight: "bold", color: "#000" };
  const legacyButton: React.CSSProperties = { backgroundColor: "#adadb0", border: "2px outset #4a4a4b", fontFamily: '"Courier New", Courier, monospace', fontSize: 13, fontWeight: "bold", padding: "1px 14px", color: "#000", borderRadius: 0, cursor: "pointer" };

  const filterSection = (
    <div style={{ width: "100%", fontSize: 13, fontFamily: "Arial, Helvetica, sans-serif" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "4px 0" }}>
        <span style={legacyLabel}>From :</span>
        <PartsDatePicker month={String(months.indexOf(fromMonth) + 1)} day={String(fromDay)} year={String(fromYear)} onChange={(p) => { setFromMonth(months[Number(p.month) - 1] || fromMonth); setFromDay(Number(p.day)); setFromYear(Number(p.year)); }} />
        <span style={{ marginLeft: 16, ...legacyLabel }}>To :</span>
        <PartsDatePicker month={String(months.indexOf(toMonth) + 1)} day={String(toDay)} year={String(toYear)} onChange={(p) => { setToMonth(months[Number(p.month) - 1] || toMonth); setToDay(Number(p.day)); setToYear(Number(p.year)); }} />
        <span style={{ marginLeft: 16, ...legacyLabel }}>Search with Date :</span>
        <label style={{ display: "flex", alignItems: "center", gap: 2 }}><input type="radio" checked={searchWithDate} onChange={() => setSearchWithDate(true)} /> YES</label>
        <label style={{ display: "flex", alignItems: "center", gap: 2 }}><input type="radio" checked={!searchWithDate} onChange={() => setSearchWithDate(false)} /> NO</label>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "4px 0" }}>
        <span style={legacyLabel}>Transporter :</span>
        <select value={transporterFilter} onChange={e => setTransporterFilter(e.target.value)} style={{ ...sty, minWidth: 200 }}>
          <option value="">-- Select Transporter --</option>
          {transporters.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <button onClick={fetchPayments} style={legacyButton}>Search</button>
        <span style={{ flex: 1 }} />
        <span style={{ fontWeight: "bold" }}>Total: Rs. {totalPayments.toLocaleString("en-IN")}/-</span>
      </div>
    </div>
  );

  return (
    <AdminPageShell legacyHeader title={transporterPayments ? "View Volvo Transporter Payment" : "View Volvo Payment"} filterSection={filterSection} actions={[{ label: "View All Records", onClick: () => { setTransporterFilter(""); setSearchWithDate(false); } }]} pagination={{ currentPage, totalPages, onPageChange: goToPage, totalItems, startIndex, endIndex }}>
      <ThemedTable>
        <ThemedTHead><ThemedTH>S.No</ThemedTH><ThemedTH>Transporter</ThemedTH><ThemedTH>Payment</ThemedTH><ThemedTH>Date</ThemedTH><ThemedTH>Payment Mode</ThemedTH></ThemedTHead>
        <tbody>
          {paginatedItems.length === 0 ? <ThemedEmptyRow colSpan={5} message="No volvo payments found" /> : paginatedItems.map((payment, index) => (
            <ThemedTR key={payment.id} index={index}>
              <ThemedTD>{startIndex + index}</ThemedTD>
              <ThemedTD>
                {payment.transporter?.name || "-"}
                {transporterPayments && <div>{SERVICE_PAYMENT_TYPES.delhiManali.some(type => type === payment.payment_type) ? "Delhi - Manali" : "Manali - Delhi"}</div>}
              </ThemedTD>
              <ThemedTD>Rs. {payment.amount?.toLocaleString("en-IN")}/-</ThemedTD>
              <ThemedTD>{formatDisplayDate(payment.payment_date)}</ThemedTD>
              <ThemedTD>
                <div><strong>Payment Mode :</strong> {paymentModeLabel(payment.payment_mode)}</div>
                <div><strong>Payment Detail :</strong> {payment.notes || `Rs ${payment.amount?.toLocaleString("en-IN")} paid`}</div>
                {transporterPayments && <div className="capitalize"><strong>Status :</strong> {payment.approval_status || "-"}</div>}
              </ThemedTD>
            </ThemedTR>
          ))}
        </tbody>
      </ThemedTable>
    </AdminPageShell>
  );
}
