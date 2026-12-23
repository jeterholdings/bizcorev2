"use client";
import { useState, useEffect } from "react";
import type { CeoWorkspaceView, JsonValue } from "@/lib/atd-workspace";
import { useCeoRead } from "./atd-ceo-read";
import { useCeoAction } from "./atd-ceo-action";
import {
  row,
  rows,
  str,
  number,
  date,
  NativeForm,
  DataTable,
  values,
  type Field,
} from "./atd-workbench-shared";
import { ProfileFields, ReadFields, fieldLabel } from "./atd-profile-fields";
import type { SectionProps } from "./atd-workbench-content";
const feeNames = [
  "prepareFee",
  "eFileFee",
  "profitLossFee",
  "documentManagementFee",
  "auditSupportFee",
  "processingFee",
  "bankFee",
  "paymentProcessingFee",
  "otherFee",
  "expectedRefund",
  "depositAmount",
  "disbursementAmount",
  "eroFees",
  "federalRefund",
  "stateRefund",
];
const statuses = [
  "NEW_INTAKE",
  "IN_PREP",
  "REVIEW",
  "TRANSMITTED",
  "IRS_ACCEPTED",
  "IRS_REJECTED",
  "NOT_PROCEEDING",
];
const historicalStatuses = [
  "TRANSMITTED",
  "IRS_ACCEPTED",
  "IRS_REJECTED",
  "NOT_PROCEEDING",
];
const reviewNames = ["personal", "dependents", "documents", "financials"];
const detailsNames = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "street1",
  "street2",
  "city",
  "stateProvince",
  "postalCode",
];
function MigrationSettings({ businessId }: { businessId: string }) {
  const state = useCeoRead<CeoWorkspaceView>(
      businessId,
      "ceo-workspace?resource=ceo-migration-settings",
    ),
    action = useCeoAction(businessId, state.data, state.refresh),
    data = row(state.data?.data);
  return (
    <section className="panel padded">
      <h3>Migration sources</h3>
      {state.error && <p role="alert">{state.error}</p>}
      {action.error && <p role="alert">{action.error}</p>}
      {state.data && (
        <>
          <p>
            Google Drive: {data.driveConnected ? "Connected" : "Not connected"}
          </p>
          {str(data.connectPath).startsWith("/api/t/") && (
            <a
              href={
                new URL(str(data.connectPath), state.data.sourceOrigin).href
              }
              target="_blank"
              rel="noreferrer"
            >
              Authorize Google Drive (one-time setup) ↗
            </a>
          )}
          {state.data.operations.includes("ceo.migration.configure") && (
            <NativeForm
              title="Office source settings"
              fields={[
                {
                  name: "bankPartner",
                  label: "Bank product partner (or None)",
                  required: true,
                },
                { name: "taxSoftware", label: "Tax software", required: true },
              ]}
              initial={data}
              submit="Save source settings"
              disabled={action.blocked}
              onSubmit={(f) =>
                action.send(
                  "ceo.migration.configure",
                  state.data!.identity.tenantId,
                  values(f),
                )
              }
            />
          )}
        </>
      )}
    </section>
  );
}
function MigrationFilePreview({
  businessId,
  clientId,
  folderId,
  fileId,
  name,
}: {
  businessId: string;
  clientId: string;
  folderId: string;
  fileId: string;
  name: string;
}) {
  const key = `${businessId}:${clientId}:${folderId}:${fileId}`;
  const [state, setState] = useState({ key: "", url: "", mime: "", error: "" });
  useEffect(() => {
    const abort = new AbortController();
    let temporary = "";
    setState({ key, url: "", mime: "", error: "" });
    void (async () => {
      try {
        const query = new URLSearchParams({
          id: clientId,
          folder: folderId,
          fileId,
        });
        const response = await fetch(`/api/operations/ceo-file?${query}`, {
          headers: { "X-BizCore-Business": businessId },
          cache: "no-store",
          signal: abort.signal,
        });
        if (!response.ok)
          throw Error(
            "ATD could not load this protected document. Refresh source access and try again.",
          );
        const blob = await response.blob();
        if (abort.signal.aborted) return;
        if (
          ![
            "application/pdf",
            "image/png",
            "image/jpeg",
            "image/webp",
          ].includes(blob.type) ||
          blob.size > 25 * 1024 * 1024
        )
          throw Error("This document cannot be previewed safely.");
        temporary = URL.createObjectURL(blob);
        setState({ key, url: temporary, mime: blob.type, error: "" });
      } catch (error) {
        if (!abort.signal.aborted)
          setState({ key, url: "", mime: "", error: (error as Error).message });
      }
    })();
    return () => {
      abort.abort();
      if (temporary) URL.revokeObjectURL(temporary);
    };
  }, [key, businessId, clientId, folderId, fileId]);
  if (state.key !== key || (!state.url && !state.error))
    return <p role="status">Loading protected document…</p>;
  if (state.error) return <p role="alert">{state.error}</p>;
  return (
    <section className="atd-native-media">
      <h4>{name}</h4>
      {state.mime.startsWith("image/") ? (
        <img src={state.url} alt={name} />
      ) : (
        <iframe sandbox="" src={state.url} title={name} />
      )}
    </section>
  );
}
function DriveDocuments({
  businessId,
  clientId,
  folder,
  setFolder,
  selected,
  onChange,
  taxYears,
}: {
  businessId: string;
  clientId: string;
  folder: string;
  setFolder: (v: string) => void;
  selected: JsonValue[];
  onChange: (v: JsonValue[]) => void;
  taxYears: string[];
}) {
  const [draft, setDraft] = useState(folder),
    [preview, setPreview] = useState<ReturnType<typeof row> | null>(null);
  const state = useCeoRead<CeoWorkspaceView>(
      businessId,
      `ceo-workspace?resource=ceo-migration-documents&id=${encodeURIComponent(clientId)}&folder=${encodeURIComponent(folder)}`,
    ),
    data = row(state.data?.data);
  const destinations = [
    "profit-loss",
    "prior",
    "transcript",
    "identity",
    "income",
    "bank",
    "business",
    "supporting",
  ];
  return (
    <section>
      <h4>Source documents</h4>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setFolder(draft);
        }}
      >
        <label>
          Google Drive folder{" "}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            required
          />
        </label>
        <button>Browse source documents</button>
      </form>
      {folder && state.loading && <p role="status">Loading documents…</p>}
      {folder && state.error && <p role="alert">{state.error}</p>}
      {preview && (
        <>
          <button onClick={() => setPreview(null)}>
            Close document preview
          </button>
          <MigrationFilePreview
            key={`${businessId}:${str(preview.id)}`}
            businessId={businessId}
            clientId={clientId}
            folderId={str(preview.folderId)}
            fileId={str(preview.id)}
            name={str(preview.name)}
          />
        </>
      )}
      {folder && (
        <DataTable
          items={rows(data.files).filter((f) => !f.folder)}
          columns={[
            {
              label: "Use",
              cell: (f) => (
                <input
                  aria-label={`Include ${str(f.name)}`}
                  type="checkbox"
                  disabled={!f.available}
                  checked={selected.some((v) => row(v).fileId === f.id)}
                  onChange={(e) =>
                    onChange(
                      e.target.checked
                        ? [
                            ...selected,
                            {
                              fileId: str(f.id),
                              folderId:
                                str(f.folderId) || str(row(data.folder).id),
                              name: str(f.name),
                              destination: "",
                              taxYear: taxYears[0] ?? "",
                              mimeType: str(f.mimeType),
                            },
                          ]
                        : selected.filter((v) => row(v).fileId !== f.id),
                    )
                  }
                />
              ),
            },
            {
              label: "Document",
              cell: (f) => (
                <>
                  {str(f.name)}
                  {f.available && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreview({
                          ...f,
                          folderId: str(f.folderId) || str(row(data.folder).id),
                        })
                      }
                    >
                      Preview document
                    </button>
                  )}
                  {!f.available && <p>{str(f.unavailableReason)}</p>}
                </>
              ),
            },
            {
              label: "Classify",
              cell: (f) => {
                const doc = selected.find((v) => row(v).fileId === f.id);
                return doc ? (
                  <>
                    <label>
                      Document category{" "}
                      <select
                        value={str(row(doc).destination)}
                        onChange={(e) =>
                          onChange(
                            selected.map((v) =>
                              row(v).fileId === f.id
                                ? { ...row(v), destination: e.target.value }
                                : v,
                            ),
                          )
                        }
                      >
                        <option value="">Choose category</option>
                        {destinations.map((d) => (
                          <option key={d} value={d}>
                            {fieldLabel(d)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tax year{" "}
                      <select
                        value={str(row(doc).taxYear)}
                        onChange={(e) =>
                          onChange(
                            selected.map((v) =>
                              row(v).fileId === f.id
                                ? { ...row(v), taxYear: e.target.value }
                                : v,
                            ),
                          )
                        }
                      >
                        {taxYears.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </label>
                    {row(doc).destination === "prior" && (
                      <>
                        <label>
                          Return provenance{" "}
                          <select
                            value={str(row(doc).returnProvenance)}
                            onChange={(e) =>
                              onChange(
                                selected.map((v) =>
                                  row(v).fileId === f.id
                                    ? {
                                        ...row(v),
                                        returnProvenance: e.target.value,
                                      }
                                    : v,
                                ),
                              )
                            }
                          >
                            <option value="">Choose provenance</option>
                            <option value="ATD">Prepared by ATD</option>
                            <option value="OTHER_OFFICE">
                              Prepared by another office
                            </option>
                          </select>
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={Boolean(row(doc).confirmedSignedReturn)}
                            onChange={(e) =>
                              onChange(
                                selected.map((v) =>
                                  row(v).fileId === f.id
                                    ? {
                                        ...row(v),
                                        confirmedSignedReturn: e.target.checked,
                                      }
                                    : v,
                                ),
                              )
                            }
                          />
                          Confirmed signed return
                        </label>
                      </>
                    )}
                  </>
                ) : null;
              },
            },
          ]}
        />
      )}
    </section>
  );
}
function ExistingClientPicker({
  businessId,
  clientId,
  onSelect,
}: {
  businessId: string;
  clientId: string;
  onSelect: (v: JsonValue | null) => void;
}) {
  const [q, setQ] = useState(""),
    [selected, setSelected] = useState("");
  const state = useCeoRead<CeoWorkspaceView>(
      businessId,
      `ceo-workspace?resource=ceo-migration-matches&id=${encodeURIComponent(clientId)}&q=${encodeURIComponent(q)}`,
    ),
    data = row(state.data?.data),
    items = rows(data.rows),
    match = items.find((r) => r.id === selected);
  return (
    <details>
      <summary>
        Match an existing client instead of creating a new account
      </summary>
      <label>
        Search existing clients{" "}
        <input value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <label>
        Existing client{" "}
        <select
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            onSelect(null);
          }}
        >
          <option value="">Create a new client</option>
          {items.map((c) => (
            <option key={str(c.id)} value={str(c.id)}>
              {str(c.name)} · {str(c.email)}
            </option>
          ))}
        </select>
      </label>
      {match && (
        <>
          <DataTable
            items={rows(match.fields)}
            columns={[
              { label: "Field", cell: (r) => str(r.label) },
              { label: "Existing record", cell: (r) => str(r.current) },
              { label: "CSV", cell: (r) => str(r.csv) },
              {
                label: "Comparison",
                cell: (r) => (r.differs ? "Different" : "Matches"),
              },
            ]}
          />
          <label>
            <input
              type="checkbox"
              onChange={(e) =>
                onSelect(
                  e.target.checked
                    ? {
                        intakeId: str(match.id),
                        reviewToken: str(match.reviewToken),
                        identityConfirmed: true,
                      }
                    : null,
                )
              }
            />
            I verified the client identity and reviewed these differences.
          </label>
        </>
      )}
    </details>
  );
}
function MigrationClientEditor({
  businessId,
  view,
  onRefresh,
}: {
  businessId: string;
  view: CeoWorkspaceView;
  onRefresh: () => void;
}) {
  const data = row(view.data),
    client = row(data.selectedClient),
    saved = row(client.importDraft),
    [error, setError] = useState("");
  const refresh = onRefresh;
  const action = useCeoAction(businessId, view, refresh);
  const [taxYear, setTaxYear] = useState(
      str(saved.taxYear) || str(client.suggestedTaxYear),
    ),
    [status, setStatus] = useState(str(saved.status) || ""),
    [doctor, setDoctor] = useState(
      str(saved.doctorMembershipId) || str(client.suggestedDoctorMembershipId),
    );
  const [details, setDetails] = useState(row(saved.details ?? client.details)),
    [financials, setFinancials] = useState(
      row(saved.financials ?? client.financials),
    ),
    [profile, setProfile] = useState<JsonValue>(
      row(row(saved.profilesByYear)[taxYear] ?? client.draftProfile),
    ),
    [settlement, setSettlement] = useState<JsonValue>(
      row(
        row(saved.settlementsByYear ?? client.settlementsByYear)[taxYear] ?? {
          transactions: [],
          preparerEarned: "",
          preparerPaid: "",
          preparerPaidDate: "",
          referralRecipient: "",
          referralEarned: "",
          referralPaid: "",
          referralPaidDate: "",
          sourceReference: "",
        },
      ),
    );
  const [review, setReview] = useState<Record<string, boolean>>(
      Object.fromEntries(
        reviewNames.map((k) => [k, Boolean(row(saved.sectionReview)[k])]),
      ),
    ),
    [folder, setFolder] = useState(str(saved.folderLink)),
    [documents, setDocuments] = useState<JsonValue[]>(
      Array.isArray(saved.documents) ? saved.documents : [],
    ),
    [noDocuments, setNoDocuments] = useState(
      Boolean(saved.noDocumentsConfirmed),
    ),
    [dependents, setDependents] = useState<string[]>(
      Array.isArray(saved.dependentRowIds)
        ? saved.dependentRowIds.map(str)
        : [],
    ),
    [dependentsReviewed, setDependentsReviewed] = useState(
      Boolean(saved.dependentsReviewed),
    ),
    [existing, setExisting] = useState<JsonValue | null>(null);
  const [additional, setAdditional] = useState<ReturnType<typeof row>[]>(
    rows(saved.additionalReturns).map((ret) => ({
      ...ret,
      ...(row(saved.profilesByYear)[str(ret.taxYear)]
        ? { profile: row(saved.profilesByYear)[str(ret.taxYear)] }
        : {}),
      ...(row(saved.settlementsByYear)[str(ret.taxYear)]
        ? { settlement: row(saved.settlementsByYear)[str(ret.taxYear)] }
        : {}),
    })),
  );
  const changed = (key: string) => setReview((v) => ({ ...v, [key]: false }));
  const selectedYears = [
    taxYear,
    ...additional.map((r) => str(r.taxYear)),
  ].filter(Boolean);
  const build = () => ({
    details,
    taxYear,
    status,
    doctorMembershipId: doctor,
    financials,
    profile,
    settlement,
    additionalReturns: additional,
    documents: documents.map((v) => {
      const { name, mimeType, ...doc } = row(v);
      return doc;
    }),
    noDocumentsConfirmed: noDocuments,
    migrationReview: { ...review, needsAttention: false },
    dependentRowIds: dependents,
    dependentsReviewed,
    dependentReportFingerprint: str(row(data.dependentReport).fingerprint),
    ...(existing ? { existingClient: existing } : {}),
  });
  const submit = async () => {
    setError("");
    if (!/^20\d{2}$/.test(taxYear) || !statuses.includes(status)) {
      setError(
        "Choose the completed tax year and confirm the source filing status.",
      );
      return;
    }
    if (!reviewNames.every((k) => review[k]) || !dependentsReviewed) {
      setError("Complete each review confirmation before importing.");
      return;
    }
    if (documents.some((d) => !row(d).destination)) {
      setError("Classify each selected source document.");
      return;
    }
    await action.send("ceo.migration.import", str(client.id), build());
  };
  return (
    <section className="panel padded">
      <h3>{str(client.name)}</h3>
      <p>
        {str(client.status)} · SSN ending{" "}
        {str(client.ssnLastFour) || "Not recorded"}
      </p>
      {Array.isArray(client.warnings) && (
        <ul>
          {client.warnings.map((v, i) => (
            <li key={i}>{str(v)}</li>
          ))}
        </ul>
      )}
      {action.error && <p role="alert">{action.error}</p>}
      {action.notice && <p role="status">{action.notice}</p>}
      {action.receipt && action.receipt.status !== "Confirmed" && (
        <button disabled={action.busy} onClick={() => void action.reconcile()}>
          Check migration outcome
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {client.importedIntakeId ? (
        <>
          <p>
            This client is imported. Changes must use the recorded source return
            and revision.
          </p>
          <ImportedMigrationEditor
            view={view}
            client={client}
            action={action}
          />
          <ImportedFinancialReview
            view={view}
            client={client}
            action={action}
          />
        </>
      ) : (
        <>
          <details>
            <summary>Personal information</summary>
            {detailsNames.map((key) => (
              <label className="field" key={key}>
                {fieldLabel(key)}
                <input
                  value={str(details[key])}
                  type={key === "email" ? "email" : "text"}
                  onChange={(e) => {
                    setDetails((v) => ({ ...v, [key]: e.target.value }));
                    changed("personal");
                  }}
                />
              </label>
            ))}
            <label>
              Tax Doctor{" "}
              <select
                value={doctor}
                onChange={(e) => {
                  setDoctor(e.target.value);
                  changed("personal");
                }}
              >
                <option value="">Choose a Tax Doctor</option>
                {rows(data.doctors).map((d) => (
                  <option key={str(d.id)} value={str(d.id)}>
                    {str(d.name)}
                  </option>
                ))}
              </select>
            </label>
          </details>
          <label>
            Primary tax year{" "}
            <input
              value={taxYear}
              maxLength={4}
              onChange={(e) => {
                setTaxYear(e.target.value);
                setReview({});
              }}
            />
          </label>
          <label>
            Return status{" "}
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                changed("personal");
              }}
            >
              <option value="">Choose source filing status</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <ProfileFields
            schema={data.profileSchema}
            value={profile}
            label="Review and edit tax profile"
            onChange={(v) => {
              setProfile(v);
              changed("personal");
              changed("dependents");
            }}
          />
          <ReadFields
            value={client.financialSource}
            label="Original financial source values"
          />
          <details>
            <summary>Primary year fees and refunds (USD)</summary>
            {feeNames.map((key) => (
              <label className="field" key={key}>
                {fieldLabel(key)}
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={str(financials[key])}
                  onChange={(e) => {
                    setFinancials((v) => ({ ...v, [key]: e.target.value }));
                    changed("financials");
                  }}
                />
              </label>
            ))}
          </details>
          <ProfileFields
            schema={data.settlementSchema}
            value={settlement}
            label="Historical funding and payment evidence"
            onChange={(v) => {
              setSettlement(v);
              changed("financials");
            }}
          />
          <details>
            <summary>Additional tax years</summary>
            {additional.map((ret, i) => (
              <section key={i}>
                <label>
                  Tax year{" "}
                  <input
                    maxLength={4}
                    value={str(ret.taxYear)}
                    onChange={(e) => {
                      setAdditional((a) =>
                        a.map((v, j) =>
                          i === j ? { ...v, taxYear: e.target.value } : v,
                        ),
                      );
                      setReview({});
                    }}
                  />
                </label>
                <label>
                  Return status{" "}
                  <select
                    value={str(ret.status)}
                    onChange={(e) => {
                      setAdditional((a) =>
                        a.map((v, j) =>
                          i === j ? { ...v, status: e.target.value } : v,
                        ),
                      );
                      changed("personal");
                    }}
                  >
                    <option value="">Choose source filing status</option>
                    {statuses.map((s) => (
                      <option key={s} value={s}>
                        {s.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
                {feeNames.map((key) => (
                  <label className="field" key={key}>
                    {fieldLabel(key)} (USD)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={str(row(ret.financials)[key])}
                      onChange={(e) => {
                        setAdditional((a) =>
                          a.map((v, j) =>
                            i === j
                              ? {
                                  ...v,
                                  financials: {
                                    ...row(v.financials),
                                    [key]: e.target.value,
                                  },
                                }
                              : v,
                          ),
                        );
                        changed("financials");
                      }}
                    />
                  </label>
                ))}
                {ret.profile ? (
                  <ProfileFields
                    schema={data.profileSchema}
                    value={ret.profile}
                    label={`Tax profile for ${str(ret.taxYear)}`}
                    onChange={(profile) => {
                      setAdditional((a) =>
                        a.map((v, j) => (j === i ? { ...v, profile } : v)),
                      );
                      changed("personal");
                      changed("dependents");
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAdditional((a) =>
                        a.map((v, j) =>
                          j === i
                            ? {
                                ...v,
                                profile: {
                                  ...row(profile),
                                  years: [str(ret.taxYear)],
                                },
                              }
                            : v,
                        ),
                      );
                      changed("personal");
                      changed("dependents");
                    }}
                  >
                    Use primary profile as a starting point for this year
                  </button>
                )}
                {ret.settlement ? (
                  <ProfileFields
                    schema={data.settlementSchema}
                    value={ret.settlement}
                    label={`Settlement evidence for ${str(ret.taxYear)}`}
                    onChange={(settlement) => {
                      setAdditional((a) =>
                        a.map((v, j) => (j === i ? { ...v, settlement } : v)),
                      );
                      changed("financials");
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAdditional((a) =>
                        a.map((v, j) =>
                          j === i
                            ? {
                                ...v,
                                settlement: {
                                  transactions: [],
                                  preparerEarned: "",
                                  preparerPaid: "",
                                  preparerPaidDate: "",
                                  referralRecipient: "",
                                  referralEarned: "",
                                  referralPaid: "",
                                  referralPaidDate: "",
                                  sourceReference: "",
                                },
                              }
                            : v,
                        ),
                      );
                      changed("financials");
                    }}
                  >
                    Add this year's settlement evidence
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAdditional((a) => a.filter((_, j) => j !== i));
                    setReview({});
                  }}
                >
                  Remove tax year
                </button>
              </section>
            ))}
            <button
              type="button"
              disabled={additional.length >= 25}
              onClick={() =>
                setAdditional((a) => [
                  ...a,
                  {
                    taxYear: "",
                    status: "",
                    financials: Object.fromEntries(
                      feeNames.map((k) => [k, ""]),
                    ),
                  },
                ])
              }
            >
              Add tax year
            </button>
          </details>
          <DriveDocuments
            businessId={businessId}
            clientId={str(client.id)}
            folder={folder}
            setFolder={setFolder}
            selected={documents}
            taxYears={selectedYears}
            onChange={(v) => {
              setDocuments(v);
              changed("documents");
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={noDocuments}
              onChange={(e) => {
                setNoDocuments(e.target.checked);
                changed("documents");
              }}
            />
            I confirmed that this import has no source documents to attach.
          </label>
          <details>
            <summary>Dependent report candidates</summary>
            {rows(client.dependentCandidates).map((d) => (
              <label className="field" key={str(d.id)}>
                <input
                  type="checkbox"
                  checked={dependents.includes(str(d.id))}
                  onChange={(e) => {
                    setDependents((v) =>
                      e.target.checked
                        ? [...v, str(d.id)]
                        : v.filter((id) => id !== d.id),
                    );
                    setDependentsReviewed(false);
                    changed("dependents");
                  }}
                />
                {str(d.name) || `${str(d.firstName)} ${str(d.lastName)}`}
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={dependentsReviewed}
                onChange={(e) => setDependentsReviewed(e.target.checked)}
              />
              I reviewed the dependent report and selected the correct household
              records.
            </label>
          </details>
          <ExistingClientPicker
            businessId={businessId}
            clientId={str(client.id)}
            onSelect={(v) => {
              setExisting(v);
              changed("personal");
            }}
          />
          <section>
            <h4>Final review</h4>
            {reviewNames.map((key) => (
              <label className="field" key={key}>
                <input
                  type="checkbox"
                  checked={Boolean(review[key])}
                  onChange={(e) =>
                    setReview((v) => ({ ...v, [key]: e.target.checked }))
                  }
                />
                I reviewed {fieldLabel(key).toLowerCase()} against the source
                records.
              </label>
            ))}
          </section>
          {view.operations.includes("ceo.migration.draft") && (
            <button
              disabled={action.blocked}
              onClick={() =>
                void action.send("ceo.migration.draft", str(client.id), {
                  revision: number(client.draftRevision),
                  draft: {
                    ...saved,
                    step: "review",
                    details,
                    taxYear,
                    status,
                    additionalReturns: additional,
                    financialYearIndex: 0,
                    financials,
                    profilesByYear: {
                      ...row(saved.profilesByYear),
                      ...Object.fromEntries(
                        additional
                          .filter((ret) => ret.profile)
                          .map((ret) => [str(ret.taxYear), ret.profile]),
                      ),
                      [taxYear]: profile,
                    },
                    settlementsByYear: {
                      ...row(saved.settlementsByYear),
                      ...Object.fromEntries(
                        additional
                          .filter((ret) => ret.settlement)
                          .map((ret) => [str(ret.taxYear), ret.settlement]),
                      ),
                      [taxYear]: settlement,
                    },
                    doctorMembershipId: doctor,
                    ...(existing
                      ? { existingIntakeId: row(existing).intakeId }
                      : {}),
                    folderLink: folder,
                    documents,
                    noDocumentsConfirmed: noDocuments,
                    sectionReview: { ...review, needsAttention: false },
                    dependentRowIds: dependents,
                    dependentsReviewed,
                    reviewedCandidates: JSON.stringify(dependents),
                    dependentReportFingerprint: str(
                      row(data.dependentReport).fingerprint,
                    ),
                  },
                })
              }
            >
              Save migration draft
            </button>
          )}
          {view.operations.includes("ceo.migration.import") && (
            <button
              className="primary"
              disabled={action.blocked}
              onClick={() => void submit()}
            >
              Import reviewed client
            </button>
          )}
        </>
      )}
    </section>
  );
}
function ImportedFinancialReview({
  view,
  client,
  action,
}: {
  view: CeoWorkspaceView;
  client: ReturnType<typeof row>;
  action: ReturnType<typeof useCeoAction>;
}) {
  const [financials, setFinancials] = useState(row(client.financialsByYear)),
    [review, setReview] = useState(row(client.migrationReview)),
    [doctor, setDoctor] = useState(str(client.suggestedDoctorMembershipId));
  if (!view.operations.includes("ceo.migration.review")) return null;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await action.send("ceo.migration.review", str(client.id), {
          review: Object.fromEntries(
            [...reviewNames, "needsAttention"].map((k) => [
              k,
              Boolean(review[k]),
            ]),
          ),
          financialsByYear: financials,
          ...(doctor ? { doctorMembershipId: doctor } : {}),
        });
      }}
    >
      <h4>Review imported financials and assignment</h4>
      {Object.entries(financials).map(([year, fields]) => (
        <details key={year}>
          <summary>{year} financial values (USD)</summary>
          {feeNames.map((name) => (
            <label className="field" key={name}>
              {fieldLabel(name)}
              <input
                type="number"
                min="0"
                max="9999999.99"
                step="0.01"
                value={str(row(fields)[name])}
                disabled={action.blocked}
                onChange={(e) => {
                  setFinancials((old) => ({
                    ...old,
                    [year]: { ...row(old[year]), [name]: e.target.value },
                  }));
                  setReview((old) => ({ ...old, financials: false }));
                }}
              />
            </label>
          ))}
        </details>
      ))}
      <label className="field">
        Assigned Tax Doctor
        <select
          value={doctor}
          onChange={(e) => setDoctor(e.target.value)}
          disabled={action.blocked}
        >
          <option value="">Keep existing assignment</option>
          {rows(row(view.data).doctors).map((d) => (
            <option key={str(d.id)} value={str(d.id)}>
              {str(d.name)}
            </option>
          ))}
        </select>
      </label>
      {[...reviewNames, "needsAttention"].map((name) => (
        <label className="field" key={name}>
          <input
            type="checkbox"
            checked={Boolean(review[name])}
            disabled={action.blocked}
            onChange={(e) =>
              setReview((old) => ({ ...old, [name]: e.target.checked }))
            }
          />
          {name === "needsAttention"
            ? "Flag for attention"
            : `I reviewed ${name}`}
        </label>
      ))}
      <button className="primary" disabled={action.blocked}>
        Save imported review
      </button>
    </form>
  );
}
function ImportedMigrationEditor({
  view,
  client,
  action,
}: {
  view: CeoWorkspaceView;
  client: ReturnType<typeof row>;
  action: ReturnType<typeof useCeoAction>;
}) {
  const profiles = rows(client.returnProfiles),
    [chosen, setChosen] = useState("");
  const profile = profiles.find((p) => p.id === chosen);
  return (
    <>
      <DataTable
        items={profiles}
        columns={[
          {
            label: "Tax year",
            cell: (p) => (
              <button onClick={() => setChosen(str(p.id))}>
                {str(p.taxYear)}
              </button>
            ),
          },
          { label: "Status", cell: (p) => str(p.status) },
          {
            label: "Fees received",
            cell: (p) => str(p.feeReceivedOn) || "Not recorded",
          },
        ]}
      />
      {profile && view.operations.includes("ceo.migration.return.edit") && (
        <NativeForm
          key={`${chosen}:${number(profile.revision)}`}
          title="Correct historical filing year or status"
          fields={[
            { name: "taxYear", label: "Completed tax year", required: true },
            {
              name: "status",
              label: "Historical status",
              type: "select",
              required: true,
              options: historicalStatuses.map((s) => ({
                value: s,
                label: s.replaceAll("_", " "),
              })),
            },
            {
              name: "sourceConfirmed",
              label: "I verified this year and status against source records",
              type: "checkbox",
            },
          ]}
          initial={profile}
          submit="Save historical correction"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.migration.return.edit", str(client.id), {
              returnProfileId: chosen,
              revision: number(profile.revision),
              taxYear: str(f.get("taxYear")),
              status: str(f.get("status")),
              sourceConfirmed: f.has("sourceConfirmed"),
            })
          }
        />
      )}
      {profile && view.operations.includes("ceo.migration.fee.date") && (
        <NativeForm
          title="Record actual fee receipt date"
          fields={[
            {
              name: "receivedOn",
              label: "Date ATD received the fees (MM/DD/YYYY)",
              required: true,
            },
          ]}
          initial={{ receivedOn: profile.feeReceivedOn }}
          submit="Save fee receipt date"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.migration.fee.date", str(client.id), {
              returnProfileId: chosen,
              revision: number(profile.revision),
              receivedOn: str(f.get("receivedOn")),
            })
          }
        />
      )}
      {view.operations.includes("ceo.migration.year.change") && (
        <NativeForm
          title="Add an imported tax year"
          fields={[
            { name: "taxYear", label: "Completed tax year", required: true },
            {
              name: "status",
              label: "Historical status",
              type: "select",
              required: true,
              options: historicalStatuses.map((s) => ({
                value: s,
                label: s.replaceAll("_", " "),
              })),
            },
            {
              name: "sourceConfirmed",
              label: "I confirmed this tax year in the source records",
              type: "checkbox",
            },
          ]}
          submit="Add tax year"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.migration.year.change", str(client.id), {
              action: "add",
              taxYear: str(f.get("taxYear")),
              status: str(f.get("status")),
              sourceConfirmed: f.has("sourceConfirmed"),
            })
          }
        />
      )}
      {profile && view.operations.includes("ceo.migration.year.change") && (
        <NativeForm
          title="Remove an incorrectly imported tax year"
          fields={[
            {
              name: "sourceConfirmed",
              label:
                "I verified this tax year should be removed from the imported record",
              type: "checkbox",
            },
          ]}
          submit="Remove selected tax year"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.migration.year.change", str(client.id), {
              action: "remove",
              returnProfileId: chosen,
              revision: number(profile.revision),
              sourceConfirmed: f.has("sourceConfirmed"),
            })
          }
        />
      )}
      <ReadFields value={client.draftProfile} label="Imported tax profile" />
      <ReadFields value={client.financials} label="Recorded financial values" />
    </>
  );
}
export function MigrationReview({
  businessId,
  batchId,
}: {
  businessId: string;
  batchId: string;
}) {
  const [target, setTarget] = useState("");
  const state = useCeoRead<CeoWorkspaceView>(
    businessId,
    `ceo-workspace?resource=ceo-migration-review&batchId=${encodeURIComponent(batchId)}${target ? `&id=${encodeURIComponent(target)}` : ""}`,
  );
  // A single confirmed command refreshes this batch without crossing business boundaries.
  const data = row(state.data?.data);
  return (
    <section className="panel padded">
      <div className="row between">
        <h3>Migration batch review</h3>
        <button onClick={state.refresh}>Refresh batch</button>
      </div>
      {state.loading && <p role="status">Loading migration review…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {state.data && (
        <>
          <DataTable
            items={rows(data.clients)}
            columns={[
              {
                label: "Client",
                cell: (r) => (
                  <button onClick={() => setTarget(str(r.id))}>
                    {str(r.name)}
                  </button>
                ),
              },
              { label: "Email", cell: (r) => str(r.email) },
              { label: "Status", cell: (r) => str(r.status) },
            ]}
          />
          {row(data.selectedClient).id && (
            <MigrationClientEditor
              key={`${str(row(data.selectedClient).id)}:${number(row(data.selectedClient).draftRevision)}:${str(state.data.generatedAt)}`}
              businessId={businessId}
              view={state.data}
              onRefresh={state.refresh}
            />
          )}
        </>
      )}
    </section>
  );
}
function MigrationProgress({
  businessId,
  clientId,
}: {
  businessId: string;
  clientId: string;
}) {
  const state = useCeoRead<CeoWorkspaceView>(
    businessId,
    `ceo-workspace?resource=ceo-migration-progress&clientId=${encodeURIComponent(clientId)}`,
  );
  return (
    <section className="panel padded">
      <h4>Source processing progress</h4>
      <button onClick={state.refresh}>Refresh processing progress</button>
      {state.loading && <p role="status">Loading progress…</p>}
      {state.error && <p role="alert">{state.error}</p>}
      {state.data && (
        <ReadFields
          value={row(state.data.data).progress}
          label="Processing details"
        />
      )}
    </section>
  );
}
export function MigrationSection(props: SectionProps & { businessId: string }) {
  const { view, action, businessId } = props,
    data = row(view.data),
    [batch, setBatch] = useState(""),
    [progressId, setProgressId] = useState("");
  return (
    <>
      <MigrationSettings businessId={businessId} />
      {view.operations.includes("ceo.migration.stage") && (
        <NativeForm
          title="Stage a client CSV for review"
          fields={[
            {
              name: "csv",
              label: "Client CSV (up to 900 KB)",
              type: "file",
              accept: ".csv",
              required: true,
            },
            { name: "taxYear", label: "Completed tax year", required: true },
            {
              name: "dependentsCsv",
              label: "Dependent report (optional CSV)",
              type: "file",
              accept: ".csv",
            },
            {
              name: "additionalCsv",
              label: "Additional year report (optional CSV)",
              type: "file",
              accept: ".csv",
            },
            { name: "additionalYear", label: "Additional report tax year" },
          ]}
          submit="Stage CSV"
          disabled={action.blocked}
          onSubmit={async (f) => {
            const file = f.get("csv");
            if (!(file instanceof File) || file.size > 900000)
              throw Error("Choose a CSV up to 900 KB.");
            const dependent = f.get("dependentsCsv"),
              additional = f.get("additionalCsv");
            const files = [file, dependent, additional].filter(
              (v): v is File => v instanceof File && v.size > 0,
            );
            if (files.reduce((size, item) => size + item.size, 0) > 900000)
              throw Error("Keep combined CSV uploads within 900 KB.");
            if (
              additional instanceof File &&
              additional.size > 0 &&
              !/^20\d{2}$/.test(str(f.get("additionalYear")))
            )
              throw Error("Enter the additional report's completed tax year.");
            const result = await action.send(
              "ceo.migration.stage",
              view.identity.tenantId,
              {
                fileName: file.name,
                text: await file.text(),
                taxYear: str(f.get("taxYear")),
                dependentFiles:
                  dependent instanceof File && dependent.size
                    ? [
                        {
                          fileName: dependent.name,
                          text: await dependent.text(),
                        },
                      ]
                    : [],
                additionalReports:
                  additional instanceof File && additional.size
                    ? [
                        {
                          fileName: additional.name,
                          text: await additional.text(),
                          taxYear: str(f.get("additionalYear")),
                        },
                      ]
                    : [],
              },
            );
            const id = str(row(result?.result).batchId);
            if (id) setBatch(id);
          }}
        />
      )}
      <h3>Migration batches</h3>
      <DataTable
        items={rows(data.batches)}
        columns={[
          {
            label: "Batch",
            cell: (r) => (
              <button onClick={() => setBatch(str(r.id))}>
                Review batch from {date(r.updatedAt)}
              </button>
            ),
          },
          { label: "Clients", cell: (r) => number(r.total) },
          { label: "Imported", cell: (r) => number(r.imported) },
          {
            label: "Counts",
            cell: (r) => <ReadFields value={r.counts} label="Batch counts" />,
          },
        ]}
      />
      <h3>Migration history</h3>
      <DataTable
        items={rows(data.rows)}
        columns={[
          { label: "Status", cell: (r) => str(r.status) },
          { label: "Updated", cell: (r) => date(r.updatedAt) },
          { label: "Documents", cell: (r) => number(r.documentCount) },
          {
            label: "Review",
            cell: (r) => (
              <div className="row">
                {r.csvReview && (
                  <button onClick={() => setBatch(str(r.batchId))}>
                    Open client batch
                  </button>
                )}
                <button onClick={() => setProgressId(str(r.id))}>
                  View processing progress
                </button>
              </div>
            ),
          },
        ]}
      />
      {progressId && (
        <MigrationProgress
          key={`${businessId}:${progressId}`}
          businessId={businessId}
          clientId={progressId}
        />
      )}
      {batch && (
        <MigrationReview
          key={`${businessId}:${batch}`}
          businessId={businessId}
          batchId={batch}
        />
      )}
    </>
  );
}
