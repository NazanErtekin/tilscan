import { notFound } from "next/navigation";
import Preview from "./preview";

// Only for `pnpm dev`: plays the payment screens with sample numbers until real payments
// are connected. Remove this folder then.
export default function PaymentPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Preview />;
}
