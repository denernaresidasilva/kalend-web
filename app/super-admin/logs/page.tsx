import { CommercialLogs } from "@/components/super-admin/commercial-logs";
export default async function Page({ searchParams }: { searchParams: Promise<{ correlationId?: string }> }) {
  const { correlationId } = await searchParams;
  return <CommercialLogs initialCorrelation={typeof correlationId === "string" ? correlationId : ""} />;
}
