"use client";
import { useState, type FormEvent } from "react";
import {
  useOperations,
  formatDate,
  currency,
  Badge,
} from "./operations-shared";
import { commandContracts } from "@/lib/operations-policy";
type Detail = {
  id: string;
  revision: number;
  status: string;
  subStatus: string | null;
  migrationTrackingMode: string | null;
  updatedAt: string;
  fee: Record<string, number | boolean | string | null> | null;
  refund: Record<string, number | null> | null;
  smartCompliance?: { state?: string; findings?: unknown[] };
  readiness: Record<string, unknown>;
  intake: {
    assignedDoctorMembershipId: string | null;
    assignedTeamId: string | null;
  };
  signaturePackages: {
    id: string;
    status: string;
    version: number;
    createdAt: string;
  }[];
  documentPlacements?: {
    folder: string;
    processingStatus: string;
    document: {
      id: string;
      originalName: string;
      status: string;
      sizeBytes: number;
    };
  }[];
  transitions: {
    id: string;
    fromStatus: string;
    toStatus: string;
    createdAt: string;
  }[];
};
type View = {
  detail: Detail;
  capabilities: string[];
  source: {
    operations: { operation: string; supported: boolean; scope: string }[];
  };
  commands: {
    id: string;
    type: string;
    status: string;
    error: string;
    resultReference: string;
    createdAt: string;
  }[];
};
const feeLabels: Record<string, string> = {
  prepareFeeCents: "Preparation",
  eFileFeeCents: "E-file",
  profitLossFeeCents: "Profit and loss",
  auditSupportFeeCents: "Audit support",
  processingFeeCents: "Processing",
  bankFeeCents: "Bank",
  paymentProcessingFeeCents: "Payment processing",
  otherFeeCents: "Other",
  documentManagementFeeCents: "Document management",
  serviceBureauFeeCents: "Service bureau",
};
export function ReturnOperations({
  businessId,
  returnId,
}: {
  businessId: string;
  returnId: string;
}) {
  const state = useOperations<View>(
      businessId,
      "return",
      `returnId=${encodeURIComponent(returnId)}`,
    ),
    [tab, setTab] = useState("Workflow"),
    [outcome, setOutcome] = useState(""),
    [uploading, setUploading] = useState(false),
    [uploadError, setUploadError] = useState("");
  const d = state.data?.detail;
  const can = (op: string) => {
    const contract = commandContracts[op as keyof typeof commandContracts];
    return (
      !historical &&
      !!contract &&
      !!state.data?.capabilities.includes(contract.capability) &&
      !!state.data.source.operations.some(
        (o) => o.operation === op && o.supported,
      )
    );
  };
  const historical =
    !!d?.migrationTrackingMode &&
    ["DOCUMENTS_ONLY", "REFUND_ONLY"].includes(d.migrationTrackingMode);
  async function command(operation: string, input: unknown) {
    if (!d || historical) return null;
    const r = await state.call<{
      status: string;
      result?: Record<string, unknown>;
      uploadUrl?: string;
    }>("remote-command", {
      commandId: crypto.randomUUID(),
      operation,
      targetId: returnId,
      expectedRevision: d.revision,
      input,
    });
    if (r) setOutcome(r.status);
    return r;
  }
  async function fees(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      values: Record<string, number | boolean | null> = {};
    for (const k of Object.keys(feeLabels))
      values[k] = Math.round(Number(f.get(k)) * 100);
    values.bankProduct = f.has("bankProduct");
    values.paymentProcessingPaidByDoctor = f.has(
      "paymentProcessingPaidByDoctor",
    );
    values.reportedCollectedCents =
      (d?.fee?.reportedCollectedCents as number | null) ?? null;
    await command("return.fees", { confirm: f.has("confirm"), values });
  }
  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      file = f.get("file") as File;
    setUploading(true);
    setUploadError("");
    try {
      const prepared = await command("document.prepare", {
        name: file.name,
        type: file.type,
        size: file.size,
        category: "TAX",
        kind: f.get("kind"),
      });
      if (prepared?.status !== "Confirmed") return;
      const documentId = String(prepared.result?.documentId ?? "");
      if (!documentId)
        throw new Error("Source did not supply the prepared document identity");
      const response = await fetch(
        `/api/operations/source-upload?returnId=${encodeURIComponent(returnId)}&documentId=${encodeURIComponent(documentId)}`,
        { headers: { "X-BizCore-Business": businessId }, cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const url = data.uploadUrl;
      const sent = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!sent.ok)
        throw new Error(
          "Upload was not accepted. Inspect the source document before trying again.",
        );
      await command("document.finalize", { documentId });
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }
  async function download(documentId: string) {
    const response = await fetch(
      `/api/operations/source-document?returnId=${encodeURIComponent(returnId)}&documentId=${encodeURIComponent(documentId)}`,
      { headers: { "X-BizCore-Business": businessId }, cache: "no-store" },
    );
    const result = await response.json();
    if (response.ok && result.url)
      window.open(result.url, "_blank", "noopener,noreferrer");
    else setUploadError(result.error ?? "Document link unavailable");
  }
  return (
    <div className="crm-detail">
      {state.loading && <p role="status">Loading authorized return details…</p>}
      {state.error && (
        <div className="error" role="alert">
          {state.error}
          <button onClick={() => void state.reload()}>Retry detail</button>
        </div>
      )}
      {state.notice && (
        <div role="status" className="info">
          {state.notice}
        </div>
      )}
      {uploadError && (
        <div role="alert" className="error">
          {uploadError}
        </div>
      )}
      {d && (
        <>
          <div className="row">
            <Badge>{d.status}</Badge>
            <span>
              Revision {d.revision} · checked {formatDate(d.updatedAt)}
            </span>
            <button
              disabled={state.busy}
              onClick={() => {
                setOutcome("");
                void state.reload();
              }}
            >
              Refresh source
            </button>
          </div>
          {historical && (
            <div className="info">
              Historical tracking record: {d.migrationTrackingMode}. Workflow
              actions are unavailable.
            </div>
          )}
          {outcome === "Needs review" && (
            <div className="error">
              The source outcome needs review. Check the command history and
              source before submitting another intent.
            </div>
          )}
          <div role="tablist" aria-label="Return details" className="tabs">
            {["Workflow", "Fees", "Documents", "Signatures", "Activity"].map(
              (t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ),
            )}
          </div>
          <fieldset
            disabled={
              state.busy ||
              uploading ||
              (outcome === "Needs review" && tab !== "Activity")
            }
            className="return-operation-fields"
          >
            {tab === "Workflow" && (
              <>
                {can("return.progress") &&
                  ["NEW_INTAKE", "IN_PREP", "REVIEW"].includes(d.status) && (
                    <form
                      className="edit-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void command("return.progress", {
                          status: f.get("status"),
                          comment: f.get("comment"),
                        });
                      }}
                    >
                      <h3>Return progress</h3>
                      <label className="field">
                        Next status
                        <select name="status" defaultValue={d.status}>
                          {[
                            "NEW_INTAKE",
                            "IN_PREP",
                            "REVIEW",
                            "NOT_PROCEEDING",
                          ].map((status) => (
                            <option key={status}>{status}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        Progress note
                        <textarea name="comment" required maxLength={2000} />
                      </label>
                      <button disabled={state.busy}>
                        Update return progress
                      </button>
                    </form>
                  )}
                <h3>Assignment</h3>
                {can("return.assign") ? (
                  <form
                    className="edit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void command("return.assign", {
                        preparerMembershipId: new FormData(e.currentTarget).get(
                          "member",
                        ),
                      });
                    }}
                  >
                    <label className="field">
                      <span>ATD preparer membership ID</span>
                      <input
                        name="member"
                        required
                        defaultValue={d.intake.assignedDoctorMembershipId ?? ""}
                      />
                    </label>
                    <button>Save assignment</button>
                  </form>
                ) : (
                  <p>Your mapped source member cannot assign this return.</p>
                )}
                <h3>Smart Compliance</h3>
                <p>
                  Source state:{" "}
                  <strong>
                    {d.smartCompliance?.state ?? "Not available for this scope"}
                  </strong>
                </p>
                {can("return.compliance") && (
                  <button
                    onClick={() =>
                      void command("return.compliance", { recheck: true })
                    }
                  >
                    Run Smart Compliance
                  </button>
                )}
                <h3>Transmission</h3>
                <p>
                  ATD verifies compliance, signatures, fees, permission, and
                  return state. This action records transmission only; it does
                  not submit to the IRS.
                </p>
                {can("return.transmit") && (
                  <form
                    className="edit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void command("return.transmit", {
                        mode: "record-transmission",
                        comment: new FormData(e.currentTarget).get("comment"),
                      });
                    }}
                  >
                    <label className="field">
                      <span>Transmission evidence / comment</span>
                      <textarea name="comment" required maxLength={2000} />
                    </label>
                    <label>
                      <input type="checkbox" required /> I verified the external
                      transmission and want to record it in ATD.
                    </label>
                    <button>Record transmission</button>
                  </form>
                )}
              </>
            )}
            {tab === "Fees" && (
              <>
                <h3>Itemized source fees</h3>
                {can("return.fees") ? (
                  <form
                    key={d.revision}
                    className="edit-form source-fee-form"
                    onSubmit={fees}
                  >
                    {Object.entries(feeLabels).map(([k, label]) => (
                      <label key={k} className="field">
                        <span>{label} ($)</span>
                        <input
                          type="number"
                          name={k}
                          min="0"
                          max="1000000"
                          step="0.01"
                          required
                          defaultValue={Number(d.fee?.[k] ?? 0) / 100}
                        />
                      </label>
                    ))}
                    <label>
                      <input
                        name="bankProduct"
                        type="checkbox"
                        defaultChecked={d.fee?.bankProduct === true}
                      />{" "}
                      Bank product
                    </label>
                    <label>
                      <input
                        name="paymentProcessingPaidByDoctor"
                        type="checkbox"
                        defaultChecked={
                          d.fee?.paymentProcessingPaidByDoctor === true
                        }
                      />{" "}
                      Payment processing paid by doctor
                    </label>
                    <label>
                      <input name="confirm" type="checkbox" /> Confirm fee
                      schedule
                    </label>
                    <button>Save source fees</button>
                  </form>
                ) : (
                  <dl>
                    {Object.entries(feeLabels).map(([k, label]) => (
                      <div key={k}>
                        <dt>{label}</dt>
                        <dd>{currency(Number(d.fee?.[k] ?? 0))}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <p>
                  Client refund deposits and company bank reconciliation are
                  recorded separately in Tax Finance.
                </p>
              </>
            )}
            {tab === "Documents" && (
              <>
                <h3>Source documents</h3>
                <p>
                  Documents remain in ATD storage. Download links are temporary
                  and checked against your mapped member.
                </p>
                {d.documentPlacements?.map((p) => (
                  <div
                    key={`${p.document.id}:${p.folder}`}
                    className="panel padded"
                  >
                    <strong>{p.document.originalName}</strong>
                    <p>
                      {p.folder} · {p.processingStatus} · {p.document.status}
                    </p>
                    <button
                      type="button"
                      onClick={() => void download(p.document.id)}
                    >
                      Open document
                    </button>
                    {can("document.review") && (
                      <button
                        onClick={() =>
                          void command("document.review", {
                            documentId: p.document.id,
                            folder: p.folder,
                            reviewed: true,
                          })
                        }
                      >
                        Mark reviewed
                      </button>
                    )}
                  </div>
                ))}
                {!d.documentPlacements?.length && (
                  <p>No document metadata in this authorized view.</p>
                )}
                {can("document.prepare") && (
                  <form className="edit-form" onSubmit={upload}>
                    <label className="field">
                      <span>Document</span>
                      <input
                        name="file"
                        type="file"
                        required
                        accept="application/pdf,image/jpeg,image/png"
                      />
                    </label>
                    <label className="field">
                      <span>Purpose</span>
                      <select name="kind">
                        <option value="supporting">Supporting document</option>
                        <option value="final-return">Final return</option>
                        <option value="signed-return">Signed return</option>
                      </select>
                    </label>
                    <button>Upload to ATD</button>
                  </form>
                )}
              </>
            )}
            {tab === "Signatures" && (
              <>
                <h3>Signature requests</h3>
                {d.signaturePackages.map((s) => (
                  <p key={s.id}>
                    {s.status} · version {s.version} · {formatDate(s.createdAt)}
                  </p>
                ))}
                {can("return.signature") && (
                  <form
                    className="edit-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void command("return.signature", {
                        documentIds: new FormData(e.currentTarget).getAll(
                          "documents",
                        ),
                      });
                    }}
                  >
                    <fieldset>
                      <legend>Select final documents for signature</legend>
                      {d.documentPlacements
                        ?.filter((p) => p.folder === "FINAL_RETURN")
                        .map((p) => (
                          <label key={p.document.id}>
                            <input
                              type="checkbox"
                              name="documents"
                              value={p.document.id}
                            />
                            {p.document.originalName}
                          </label>
                        ))}
                    </fieldset>
                    <button>Request signature</button>
                  </form>
                )}
              </>
            )}
            {tab === "Activity" && (
              <>
                <h3>Source transitions</h3>
                {d.transitions.map((t) => (
                  <p key={t.id}>
                    {t.fromStatus} → {t.toStatus} · {formatDate(t.createdAt)}
                  </p>
                ))}
                <h3>BizCore command receipts</h3>
                {state.data?.commands.map((c) => (
                  <div key={c.id}>
                    <p>
                      <strong>{c.type}</strong> · <Badge>{c.status}</Badge>
                    </p>
                    <small>
                      {c.error || c.resultReference} · {formatDate(c.createdAt)}
                    </small>
                    {["Needs review", "Sending"].includes(c.status) && (
                      <button
                        disabled={state.busy}
                        onClick={() =>
                          void state.call("reconcile-remote", { id: c.id })
                        }
                      >
                        Check source receipt
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
          </fieldset>
        </>
      )}
    </div>
  );
}
