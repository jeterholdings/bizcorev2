import { moduleEnabled } from "@/lib/workspace-capabilities";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import type { FunnelConfig } from "@/lib/funnel-policy";
import { BookingForm } from "../../public-form";
export const dynamic = "force-dynamic";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function Page({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const e = await db.funnelEnrollment.findUnique({
    where: { token },
    include: { funnel: { include: { business: true } }, booking: true },
  });
  if (
    !e ||
    !moduleEnabled(e.funnel.business.workspaceConfig, "Email Marketing") ||
    (!e.funnel.published && !e.booking)
  )
    notFound();
  const booked = await db.funnelBooking.findMany({
    where: { funnelId: e.funnelId },
    select: { slot: true },
  });
  const used = new Set(booked.map((b) => b.slot.toISOString()));
  const c = e.funnel.published as unknown as FunnelConfig | null;
  return (
    <main className="funnel-public">
      <section className="panel padded">
        <h1>Book a consultation</h1>
        <BookingForm
          token={token}
          booked={e.booking?.slot.toISOString()}
          slots={(c?.slots ?? []).filter(
            (s) => Date.parse(s) > Date.now() && !used.has(s),
          )}
        />
      </section>
    </main>
  );
}
