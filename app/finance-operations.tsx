"use client";
import { DateInput } from "./date-input";
import { useState, type FormEvent } from "react";
import type { Workspace } from "@/lib/types";
import type { FinanceView, SourceFinance } from "@/lib/operations-types";
import { SidePanel } from "./side-panel";
import {
  useOperations,
  OperationsFrame,
  Empty,
  Badge,
  formatDate,
  currency,
  type OperationalCall,
} from "./operations-shared";
function Confirmation({
  row,
  call,
  busy,
  close,
}: {
  row: SourceFinance;
  call: OperationalCall;
  busy: boolean;
  close: () => void;
}) {
  const [type, setType] = useState("refund.deposit"),
    [requestId] = useState(() => crypto.randomUUID());
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    let payload: unknown;
    const cents = (key: string) => Math.round(Number(f[key]) * 100);
    if (type === "refund.deposit")
      payload = {
        returnId: row.returnId,
        deposit: {
          jurisdiction: f.jurisdiction,
          depositDate: f.date,
          grossAmountCents: cents("gross"),
          clientAmountCents: cents("client"),
          traceNumber: f.reference,
          description: f.description,
          investigation: f.investigation,
          accuracyConfirmed: f.accuracy === "on",
        },
      };
    if (type === "refund.reconciliation")
      payload = {
        returnId: row.returnId,
        actualAmountCents: cents("amount"),
        date: f.date,
        bankReference: f.reference,
        resolution: f.description,
      };
    if (type === "commission.paid")
      payload = { payoutId: f.target, paymentReference: f.reference };
    if (type === "referral.paid")
      payload = {
        payment: {
          entryId: f.target,
          reference: f.reference,
          evidence: f.description,
          paidAt: f.date,
        },
      };
    if (
      await call("command", {
        type,
        payload,
        idempotencyKey: `${requestId}:${type}`,
      })
    )
      close();
  }
  return (
    <form className="edit-form" onSubmit={submit}>
      <p>
        Record a verified transaction completed elsewhere. This queues an ATD
        confirmation; no money is transferred.
      </p>
      <label className="field">
        <span>Confirmation type</span>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="refund.deposit">Client refund deposit</option>
          <option value="refund.reconciliation">
            Company bank reconciliation
          </option>
          <option value="commission.paid">Commission payout paid</option>
          <option value="referral.paid">Company referral paid</option>
        </select>
      </label>
      {type === "refund.deposit" && (
        <>
          <label className="field">
            <span>Jurisdiction</span>
            <select name="jurisdiction">
              <option>FEDERAL</option>
              <option>STATE</option>
            </select>
          </label>
          {[
            ["gross", "Full deposit (USD)"],
            ["client", "Client authorized amount (USD)"],
          ].map(([name, label]) => (
            <label className="field" key={name}>
              <span>{label}</span>
              <input
                name={name}
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                required
              />
            </label>
          ))}
        </>
      )}
      {type === "refund.reconciliation" && (
        <label className="field">
          <span>Amount received (USD)</span>
          <input
            name="amount"
            type="number"
            min="0"
            max="1000000"
            step="0.01"
            required
          />
        </label>
      )}
      {(type === "commission.paid" || type === "referral.paid") && (
        <label className="field">
          <span>
            {type === "commission.paid"
              ? "Existing payout"
              : "Existing company referral"}
          </span>
          <select name="target" required defaultValue="">
            <option value="" disabled>
              Select a source record
            </option>
            {type === "commission.paid"
              ? row.commission?.payoutItems.map((p) => (
                  <option key={p.payoutId} value={p.payoutId}>
                    {p.payoutId} · return allocation {currency(p.amountCents)}
                  </option>
                ))
              : row.referrals
                  .filter((p) => !p.paidAt)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id} · {currency(p.amountCents)}
                    </option>
                  ))}
          </select>
          <small>
            A commission confirmation marks the entire source payout paid,
            including any other returns in that payout. Verify the full payout
            before confirming.
          </small>
        </label>
      )}
      {type !== "commission.paid" && (
        <label className="field">
          <span>Actual transaction date</span>
          <DateInput
            name="date"
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            required
          />
        </label>
      )}
      <label className="field">
        <span>Bank trace / payment reference</span>
        <input
          name="reference"
          required
          maxLength={type === "refund.deposit" ? 200 : 300}
        />
      </label>
      {type !== "commission.paid" && (
        <label className="field">
          <span>
            {type === "referral.paid"
              ? "Payment evidence"
              : "Transaction description / resolution"}
          </span>
          <textarea name="description" required maxLength={2000} />
        </label>
      )}
      {type === "refund.deposit" && (
        <>
          <label className="field">
            <span>Investigation notes (optional)</span>
            <textarea name="investigation" maxLength={4000} />
          </label>
          <label className="crm-checkbox">
            <input type="checkbox" name="accuracy" required />I verified the
            deposit and authorization amounts.
          </label>
        </>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : "Queue verified confirmation"}
      </button>
    </form>
  );
}
export function FinanceOperations({ data }: { data: Workspace }) {
  const [page, setPage] = useState(0),
    [commandPage, setCommandPage] = useState(0);
  const state = useOperations<FinanceView>(
      data.activeBusinessId,
      "finance",
      `page=${page}&commandPage=${commandPage}`,
    ),
    [selected, setSelected] = useState<FinanceView["rows"][number] | null>(
      null,
    ),
    [confirm, setConfirm] = useState(false);
  return (
    <OperationsFrame
      title="Tax finance operations"
      description="Reconcile source invoices, refund deposits, and payment confirmations without mixing their states."
      {...state}
      retry={() => void state.reload()}
      actions={
        <>
          <button
            disabled={state.busy}
            onClick={() => void state.call("sync-finance")}
          >
            Sync next pages
          </button>
          <button
            disabled={state.busy}
            onClick={() => void state.call("dispatch")}
          >
            Process queued confirmations
          </button>
        </>
      }
    >
      {state.data && (
        <>
          <div className="info">
            Last complete reconciliation pass:{" "}
            {formatDate(state.data.sync?.lastCompletedAt)}.{" "}
            {state.data.sync?.cursor
              ? "More pages remain; continue syncing."
              : "Each new pass revisits existing source records to detect changes."}{" "}
            Fee allocations and payment methods require review; the source feed
            does not identify them.
          </div>
          {state.data.sync?.lastError && (
            <div className="error">{state.data.sync.lastError}</div>
          )}
          <section className="panel">
            <div className="panel-heading">
              <h3>Accepted returns with confirmed fees</h3>
              <span>{state.data.total} imported returns</span>
            </div>
            {state.data.rows.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Return</th>
                      <th>Tax year</th>
                      <th>Expected fees</th>
                      <th>Review</th>
                      <th>Observed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <button
                            className="title-button"
                            onClick={() => {
                              setSelected(r);
                              setConfirm(false);
                            }}
                          >
                            {r.returnId}
                          </button>
                        </td>
                        <td>{r.taxYear}</td>
                        <td>{currency(r.totalCents)}</td>
                        <td>
                          <Badge>
                            {r.reviewRequired
                              ? "Source changed after reconciliation"
                              : "Allocation review required"}
                          </Badge>
                        </td>
                        <td>{formatDate(r.observedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No imported tax invoices">
                Enable finance synchronization, connect a grant with finance
                access, and sync the accepted-return feed.
              </Empty>
            )}
            <div className="toolbar">
              <button disabled={!page} onClick={() => setPage(page - 1)}>
                Previous returns
              </button>
              <span>Page {page + 1}</span>
              <button
                disabled={(page + 1) * 30 >= state.data.total}
                onClick={() => setPage(page + 1)}
              >
                Next returns
              </button>
            </div>
          </section>
          <section className="panel">
            <div className="panel-heading">
              <h3>Confirmation activity</h3>
            </div>
            {state.data.commands.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Operation / target</th>
                      <th>State</th>
                      <th>Outcome</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.data.commands.map((c) => (
                      <tr key={c.id}>
                        <td>
                          {c.type}
                          <small>{c.targetId}</small>
                        </td>
                        <td>
                          <Badge>{c.status}</Badge>
                        </td>
                        <td>
                          {c.error ||
                            c.resultReference ||
                            "Awaiting processing"}
                          {c.status === "Needs review" &&
                            data.isBusinessOwner && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void state.call("resolve-command", {
                                    id: c.id,
                                    reference: new FormData(
                                      e.currentTarget,
                                    ).get("reference"),
                                  });
                                }}
                              >
                                <input
                                  name="reference"
                                  required
                                  aria-label={`Source verification reference for ${c.id}`}
                                  placeholder="Verified source outcome reference"
                                />
                                <button disabled={state.busy}>
                                  Record externally verified outcome
                                </button>
                              </form>
                            )}
                        </td>
                        <td>{formatDate(c.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No confirmations queued">
                Record an actual deposit or payment from an imported return to
                begin.
              </Empty>
            )}
            <div className="toolbar">
              <button
                disabled={!commandPage}
                onClick={() => setCommandPage(commandPage - 1)}
              >
                Previous confirmations
              </button>
              <span>Page {commandPage + 1}</span>
              <button
                disabled={(commandPage + 1) * 30 >= state.data.commandTotal}
                onClick={() => setCommandPage(commandPage + 1)}
              >
                Next confirmations
              </button>
            </div>
          </section>
        </>
      )}
      {selected && (
        <SidePanel
          title={`Return ${selected.returnId}`}
          close={() => {
            if (!state.busy) setSelected(null);
          }}
        >
          <div className="crm-detail">
            {state.error && (
              <p className="error" role="alert">
                {state.error}
              </p>
            )}
            <h3>Itemized source fees</h3>
            {selected.payload.items.map((i) => (
              <div className="row between" key={i.label}>
                <span>{i.label}</span>
                <strong>{currency(i.amountCents)}</strong>
              </div>
            ))}
            <hr />
            <div className="row between">
              <strong>Total expected</strong>
              <strong>{currency(selected.totalCents)}</strong>
            </div>
            <p>
              This invoice is separate from a refund deposit, bank receipt, or
              commission payout.
            </p>
            {confirm ? (
              <Confirmation
                key={selected.id}
                row={selected.payload}
                call={state.call}
                busy={state.busy}
                close={() => {
                  setConfirm(false);
                  setSelected(null);
                }}
              />
            ) : (
              <button className="primary" onClick={() => setConfirm(true)}>
                Record verified transaction
              </button>
            )}
          </div>
        </SidePanel>
      )}
    </OperationsFrame>
  );
}
