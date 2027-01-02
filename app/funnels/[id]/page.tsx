import { moduleEnabled } from "@/lib/workspace-capabilities";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import type { FunnelConfig } from "@/lib/funnel-policy";
import { PublicFunnelForm } from "../public-form";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const funnel = await db.funnel.findUnique({
    where: { id },
    include: { business: true },
  });
  if (
    !funnel?.published ||
    !moduleEnabled(funnel.business.workspaceConfig, "Email Marketing")
  )
    notFound();
  const c = funnel.published as unknown as FunnelConfig;
  return (
    <main className="funnel-public">
      <section className="panel padded">
        <small>{funnel.name}</small>
        <h1>{c.headline}</h1>
        <p className="preserve">{c.copy}</p>
        <PublicFunnelForm id={id} config={c} />
      </section>
    </main>
  );
}
