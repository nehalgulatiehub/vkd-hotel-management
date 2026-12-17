import AdminPaymentPageLayout from "@/components/admin/AdminPaymentPageLayout";

export default function AdminVehicleApprovedPayments() {
  return <AdminPaymentPageLayout title="View Additional Vehicle Approved Payment" paymentType={["vehicle", "vehicle_direct"]} approvalStatus="approved" />;
}
