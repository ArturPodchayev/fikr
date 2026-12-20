import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CabinetSkeleton } from "@/components/cabinet/shell";
import { memberOfCompany } from "@/server/cabinet/auth";
import { Dashboard } from "../../cabinet/page";

/**
 * Открытый кабинет компании без входа: обзор как у сотрудника. Только для
 * компаний из списка — согласились показать свой кабинет публично.
 */
const OPEN_CABINETS = ["click"];

export default function OpenCabinetPage(props: PageProps<"/[locale]/open/[slug]">) {
  return (
    <Suspense fallback={<CabinetSkeleton />}>
      <OpenCabinet {...props} />
    </Suspense>
  );
}

async function OpenCabinet({ params, searchParams }: PageProps<"/[locale]/open/[slug]">) {
  await connection();
  const { slug, locale } = await params;
  if (!OPEN_CABINETS.includes(slug)) notFound();
  const member = await memberOfCompany(slug);
  if (!member) notFound();
  return (
    <Dashboard
      params={Promise.resolve({ locale })}
      searchParams={searchParams}
      publicMember={member}
    />
  );
}
