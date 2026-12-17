import { notFound } from "next/navigation";
import { Providers } from "@/components/ctx";
import { isLocale } from "@/i18n/dict";

export function generateStaticParams() { return [{ locale: "en" }, { locale: "th" }]; }

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <Providers locale={locale}>{children}</Providers>;
}
