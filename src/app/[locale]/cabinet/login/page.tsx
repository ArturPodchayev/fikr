import { Suspense } from "react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandLogo } from "@/components/brand-logo";
import { LoginForm } from "@/components/cabinet/login-form";
import { Link, redirect } from "@/i18n/navigation";
import { getCurrentMember } from "@/server/cabinet/auth";
import { toLocale } from "../guard";

export default function LoginPage({ params }: PageProps<"/[locale]/cabinet/login">) {
  return (
    <div className="light flex flex-1 items-center justify-center bg-background px-4 py-12 text-foreground">
      <Suspense>
        <Login params={params} />
      </Suspense>
    </div>
  );
}

async function Login({ params }: { params: PageProps<"/[locale]/cabinet/login">["params"] }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await connection();
  if (await getCurrentMember()) redirect({ href: "/cabinet", locale });

  const t = await getTranslations("cabinet.login");
  return (
    <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-2">
        <Link href="/" className="text-lg">
          <BrandLogo />
        </Link>
        <h1 className="text-xl font-bold">{t("title")}</h1>
        <p className="text-sm text-stone-600">{t("lead")}</p>
      </div>
      <LoginForm />
      <p className="text-xs text-stone-500">{t("hint")}</p>
    </div>
  );
}
