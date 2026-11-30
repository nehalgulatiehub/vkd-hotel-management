export const isApprovedPayment = (status: string | null | undefined) =>
  (status || "").trim().toLowerCase() === "approved";
