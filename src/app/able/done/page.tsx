import { Suspense } from "react";
import { AbleResult } from "../result";

export const metadata = { title: "Able ID — fikr.uz", robots: { index: false } };

export default function AbleDonePage() {
  return (
    <Suspense>
      <AbleResult kind="done" />
    </Suspense>
  );
}
