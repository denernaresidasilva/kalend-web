import type { Metadata } from "next";
import { cache } from "react";
import { LandingPage } from "@/components/landing/landing-page";
import { API_URL } from "@/lib/api";
import { salesDefaults, type SalesContent } from "@/lib/system-pages";
import { notFound } from "next/navigation";

const devBuild = (process.env.NEXT_PUBLIC_API_URL ?? "").includes("api-dev.");
const getSales = cache(async (): Promise<{ visible: boolean; content: SalesContent | null }> => {
  if (!API_URL) return { visible: true, content: null };
  try {
    const response = await fetch(`${API_URL}/public/system-pages/sales`, {
      cache: "no-store", signal: AbortSignal.timeout(2500),
    });
    if (response.ok) return await response.json();
  } catch { /* Avoid exposing a stale page after an outage or unpublication. */ }
  return { visible: false, content: null };
});

export async function generateMetadata(): Promise<Metadata> {
  const { visible, content } = await getSales();
  const { seoTitle: title, seoDescription: description } = content ?? salesDefaults;
  return {
    title, description,
    alternates: devBuild || !visible ? undefined : { canonical: "https://kalend.tech/lp" },
    robots: devBuild || !visible ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: { title, description, type: "website" },
  };
}

export default async function LandingRoute() {
  const { visible, content } = await getSales();
  if (!visible) notFound();
  return <LandingPage content={content} />;
}
