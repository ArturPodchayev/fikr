import { Suspense } from "react";
import { connection } from "next/server";
import { setRequestLocale } from "next-intl/server";
import { ableConfig } from "@/server/identity/able-id";
import { requestNow } from "@/server/public/time";
import { getCurrentUser } from "@/server/users/auth";
import { listMyComplaints } from "@/server/users/me";
import { toLocale } from "../../cabinet/guard";
import { TmaHomeView } from "./view";

type Props = PageProps<"/[locale]/tma/home">;

/** Дом Mini App: свои отзывы с таймерами и ответами банков, профиль и настройки. */
export default function TmaHomePage(props: Props) {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home {...props} />
    </Suspense>
  );
}

function HomeSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col gap-3 bg-background px-4 pt-3" aria-hidden>
      <div className="sk h-11 rounded-[12px]" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="sk h-32 rounded-[16px]" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

async function Home({ params }: Props) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  const user = await getCurrentUser();
  if (!user) return <TmaHomeView locale={locale} user={null} complaints={[]} now={0} able={false} />;
  const [complaints, now] = await Promise.all([listMyComplaints(user.id), requestNow()]);
  return <TmaHomeView locale={locale} user={user} complaints={complaints} now={now} able={ableConfig() !== null} />;
}
