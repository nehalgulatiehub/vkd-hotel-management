import AdminPaymentPageLayout from "@/components/admin/AdminPaymentPageLayout";

export default function AdminVehiclePendingPayments() {
  return <AdminPaymentPageLayout title="View Additional Vehicle Pending Payment" paymentType={["vehicle", "vehicle_direct"]} approvalStatus="pending" />;
}
