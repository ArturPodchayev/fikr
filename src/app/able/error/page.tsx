import { Suspense } from "react";
import { AbleResult } from "../result";

export const metadata = { title: "Able ID — fikr.uz", robots: { index: false } };

export default function AbleErrorPage() {
  return (
    <Suspense>
      <AbleResult kind="error" />
    </Suspense>
  );
}
