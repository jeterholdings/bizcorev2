"use client";
import { useState } from "react";
import { useCeoRead } from "./atd-ceo-read";
import { ReturnOperations } from "./return-operations";
import type { CeoWorkspaceView } from "@/lib/atd-workspace";
import {
  row,
  rows,
  str,
  number,
  date,
  NativeForm,
  DataTable,
  values,
  localDate,
  utcDate,
  type Field,
} from "./atd-workbench-shared";
import type { SectionProps, WorkbenchAction } from "./atd-workbench-content";
const contactFields: Field[] = [
  { name: "firstName", label: "First name", required: true },
  { name: "lastName", label: "Last name", required: true },
  { name: "email", label: "Contact email", type: "email" },
  { name: "phone", label: "Phone" },
  { name: "street1", label: "Street address" },
  { name: "street2", label: "Address line 2" },
  { name: "city", label: "City" },
  { name: "stateProvince", label: "State" },
  { name: "postalCode", label: "ZIP or postal code" },
];
export function PeopleSection({
  view,
  action,
  target,
  choose,
  kind,
  businessId,
}: { kind: "clients" | "team"; businessId: string } & SectionProps) {
  const data = row(view.data),
    items = rows(data.rows),
    [returnId, setReturnId] = useState("");
  if (target && kind === "clients")
    return (
      <>
        {items.map((client) => (
          <section key={str(client.id)}>
            <h3>{str(row(client.user).name)}</h3>
            <p>
              {str(row(client.user).email)} · {str(client.status)}
            </p>
            {rows(data.contacts).map((contact) => (
              <details key={str(contact.id)}>
                <summary>Contact details</summary>
                {view.operations.includes("ceo.client.update") ? (
                  <NativeForm
                    key={str(contact.updatedAt)}
                    title="Edit client contact details"
                    fields={contactFields}
                    initial={row(contact.details)}
                    submit="Save client details"
                    disabled={action.blocked}
                    onSubmit={(f) =>
                      action.send("ceo.client.update", str(contact.id), {
                        revision: number(contact.revision),
                        details: values(f),
                      })
                    }
                  />
                ) : (
                  <dl>
                    {contactFields.map((f) => (
                      <div key={f.name}>
                        <dt>{f.label}</dt>
                        <dd>
                          {str(row(contact.details)[f.name]) || "Not recorded"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </details>
            ))}
            {rows(client.clientIntakes).map((intake) => (
              <section className="panel padded" key={str(intake.id)}>
                <p>
                  Intake: {str(intake.status)} · Submitted{" "}
                  {date(intake.submittedAt)}
                </p>
                <DataTable
                  items={rows(intake.returnProfiles)}
                  columns={[
                    { label: "Tax year", cell: (r) => str(r.taxYear) },
                    { label: "Status", cell: (r) => str(r.status) },
                    {
                      label: "Actions",
                      cell: (r) => (
                        <button onClick={() => setReturnId(str(r.id))}>
                          Open return workspace
                        </button>
                      ),
                    },
                  ]}
                />
                {view.operations.includes("ceo.client.request.create") &&
                  rows(intake.returnProfiles).length > 0 && (
                    <NativeForm
                      title="Request information or documents"
                      fields={[
                        {
                          name: "returnId",
                          label: "Tax return",
                          required: true,
                          options: rows(intake.returnProfiles).map((r) => ({
                            value: str(r.id),
                            label: `${str(r.taxYear)} · ${str(r.status)}`,
                          })),
                        },
                        {
                          name: "kind",
                          label: "Request type",
                          required: true,
                          options: [
                            { value: "INFORMATION", label: "Information" },
                            { value: "DOCUMENTS", label: "Documents" },
                          ],
                        },
                        {
                          name: "title",
                          label: "Title",
                          required: true,
                          max: 160,
                        },
                        {
                          name: "detail",
                          label: "Instructions",
                          type: "textarea",
                          max: 4000,
                        },
                        {
                          name: "items",
                          label: "Requested items (one per line)",
                          type: "textarea",
                          required: true,
                          max: 9000,
                        },
                        {
                          name: "dueAt",
                          label: "Due date",
                          type: "datetime-local",
                        },
                      ]}
                      submit="Send client request"
                      disabled={action.blocked}
                      onSubmit={async (v) => {
                        const f = values(v);
                        await action.send(
                          "ceo.client.request.create",
                          f.returnId,
                          {
                            kind: f.kind,
                            title: f.title,
                            detail: f.detail,
                            items: f.items
                              .split("\n")
                              .map((v) => v.trim())
                              .filter(Boolean),
                            dueAt: f.dueAt ? utcDate(f.dueAt) : null,
                          },
                        );
                      }}
                    />
                  )}
              </section>
            ))}
          </section>
        ))}
        {returnId && (
          <section className="panel padded">
            <button onClick={() => setReturnId("")}>
              Close return workspace
            </button>
            <ReturnOperations
              key={`${businessId}:${returnId}`}
              businessId={businessId}
              returnId={returnId}
            />
          </section>
        )}
      </>
    );
  if (target && kind === "team")
    return (
      <>
        {items.map((member) => (
          <section key={str(member.id)}>
            <h3>{str(row(member.user).name)}</h3>
            <p>
              {str(row(member.user).email)} · {str(member.role)} ·{" "}
              {str(member.status)}
            </p>
            <p>Team: {str(row(member.team).name) || "Unassigned"}</p>
            <h4>Onboarding</h4>
            <dl>
              {Object.entries(row(member.taxDoctorOnboarding)).map(
                ([key, value]) => (
                  <div key={key}>
                    <dt>
                      {(
                        {
                          completedAt: "Completed",
                          accountCompletedAt: "Account setup",
                          icaCompletedAt: "ICA agreement",
                          taxSlayerSetupAt: "Tax software setup",
                          paymentCompletedAt: "Payment setup",
                        } as Record<string, string>
                      )[key] ?? key}
                    </dt>
                    <dd>{date(value)}</dd>
                  </div>
                ),
              )}
            </dl>
            {view.operations.includes("team.access") &&
              ["ACTIVE", "SUSPENDED"].includes(str(member.status)) && (
                <button
                  disabled={action.blocked}
                  onClick={() =>
                    void action.send("team.access", str(member.id), {
                      status:
                        member.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                    })
                  }
                >
                  {member.status === "ACTIVE"
                    ? "Suspend staff access"
                    : "Restore staff access"}
                </button>
              )}
            {view.operations.includes("team.assign") && (
              <NativeForm
                title="Assign staff team"
                fields={[
                  {
                    name: "teamId",
                    label: "Team",
                    type: "select",
                    options: rows(data.teams).map((t) => ({
                      value: str(t.id),
                      label: str(t.name),
                    })),
                  },
                ]}
                initial={{ teamId: member.teamId }}
                submit="Save team assignment"
                disabled={action.blocked}
                onSubmit={(f) =>
                  action.send("team.assign", str(member.id), {
                    teamId: str(f.get("teamId")) || null,
                  })
                }
              />
            )}
          </section>
        ))}
      </>
    );
  return (
    <>
      {kind === "team" && view.operations.includes("team.invite") && (
        <details>
          <summary>Add team member</summary>
          <NativeForm
            title="Invite a Tax Doctor or Tax Aide"
            fields={[
              { name: "name", label: "Name", required: true },
              { name: "email", label: "Email", type: "email", required: true },
              {
                name: "role",
                label: "ATD role",
                type: "select",
                required: true,
                options: [
                  { value: "TAX_AIDE", label: "Tax Aide" },
                  { value: "TAX_DOCTOR", label: "Tax Doctor" },
                ],
              },
              {
                name: "compensationPercent",
                label: "Tax Doctor compensation (%)",
                type: "number",
                min: 0.01,
                max: 100,
                step: "0.01",
              },
              {
                name: "teamLeaderMembershipId",
                label: "Team leader",
                type: "select",
                options: items
                  .filter((m) => ["CEO", "TAX_LEAD"].includes(str(m.role)))
                  .map((m) => ({
                    value: str(m.id),
                    label: str(row(m.user).name),
                  })),
              },
            ]}
            submit="Send staff invitation"
            disabled={action.blocked}
            onSubmit={(f) => {
              const data = values(f);
              if (data.role === "TAX_DOCTOR" && !data.compensationPercent)
                throw Error("Enter the Tax Doctor compensation percentage.");
              return action.send("team.invite", view.identity.tenantId, {
                name: data.name,
                email: data.email,
                role: data.role,
                ...(data.compensationPercent
                  ? { compensationPercent: Number(data.compensationPercent) }
                  : {}),
                ...(data.teamLeaderMembershipId
                  ? { teamLeaderMembershipId: data.teamLeaderMembershipId }
                  : {}),
              });
            }}
          />
        </details>
      )}
      <DataTable
        items={items}
        columns={[
          {
            label: "Name",
            cell: (r) => (
              <button onClick={() => choose(str(r.id))}>
                {str(row(r.user).name)}
              </button>
            ),
          },
          { label: "Email", cell: (r) => str(row(r.user).email) },
          {
            label: kind === "team" ? "Role" : "Status",
            cell: (r) => str(kind === "team" ? r.role : r.status),
          },
          ...(kind === "team"
            ? [
                {
                  label: "Status",
                  cell: (r: ReturnType<typeof row>) => str(r.status),
                },
                {
                  label: "Team",
                  cell: (r: ReturnType<typeof row>) => str(row(r.team).name),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
export function PreferenceSection({ view, action }: SectionProps) {
  const data = row(view.data);
  return (
    <>
      <p>ATD email account: {str(data.email)}</p>
      <p>
        Transactional messages required for your account and tax work stay
        enabled. These controls apply to ATD, separately from BizCore email
        settings.
      </p>
      {view.operations.includes("ceo.preference.save") ? (
        <NativeForm
          key={str(view.generatedAt)}
          title="ATD email preferences"
          fields={[
            {
              name: "subscribed",
              label: "Receive optional ATD marketing emails",
              type: "checkbox",
            },
          ]}
          initial={{ subscribed: data.subscribed }}
          submit="Save ATD email preferences"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.preference.save", view.identity.membershipId, {
              subscribed: f.has("subscribed"),
              expectedSubscribed: Boolean(data.subscribed),
            })
          }
        />
      ) : (
        <p>
          Optional marketing emails:{" "}
          {data.subscribed ? "Subscribed" : "Unsubscribed"}
        </p>
      )}
    </>
  );
}
const appointmentFields: Field[] = [
  { name: "title", label: "Appointment title", required: true },
  {
    name: "appointmentAt",
    label: "Appointment date and time (your local time)",
    type: "datetime-local",
    required: true,
  },
  { name: "note", label: "Notes", type: "textarea" },
];
function ScheduleAppointment({
  businessId,
  view,
  action,
}: {
  businessId: string;
  view: CeoWorkspaceView;
  action: WorkbenchAction;
}) {
  const [search, setSearch] = useState(""),
    [client, setClient] = useState("");
  const state = useCeoRead<CeoWorkspaceView>(
    businessId,
    `ceo-workspace?resource=ceo-appointment-clients&q=${encodeURIComponent(search)}`,
  );
  const intakes = rows(row(state.data?.data).rows),
    selected = intakes.find((r) => r.id === client);
  return (
    <section>
      <h4>Schedule a client appointment</h4>
      <label>
        Find client{" "}
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setClient("");
          }}
        />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <label>
        Client intake{" "}
        <select value={client} onChange={(e) => setClient(e.target.value)}>
          <option value="">Choose a client</option>
          {intakes.map((i) => (
            <option key={str(i.id)} value={str(i.id)}>
              {str(i.firstName)} {str(i.lastName)}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <NativeForm
          key={client}
          title="Appointment details"
          fields={[
            ...appointmentFields,
            {
              name: "returnProfileId",
              label: "Related tax year (optional)",
              type: "select",
              options: rows(selected.returnProfiles).map((r) => ({
                value: str(r.id),
                label: str(r.taxYear),
              })),
            },
          ]}
          submit="Create appointment"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.appointment.create", client, {
              title: str(f.get("title")),
              note: str(f.get("note")),
              appointmentAt: utcDate(f.get("appointmentAt")),
              ...(f.get("returnProfileId")
                ? { returnProfileId: str(f.get("returnProfileId")) }
                : {}),
            })
          }
        />
      )}
    </section>
  );
}
export function AppointmentSection(
  props: SectionProps & { businessId: string },
) {
  const { view, action, businessId } = props,
    data = row(view.data),
    [edit, setEdit] = useState("");
  const selected = rows(data.rows).find((r) => r.id === edit);
  return (
    <>
      {view.operations.includes("ceo.appointment.create") && (
        <details>
          <summary>Schedule appointment</summary>
          <ScheduleAppointment
            businessId={businessId}
            view={view}
            action={action}
          />
        </details>
      )}
      <DataTable
        items={rows(data.rows)}
        columns={[
          { label: "Appointment", cell: (r) => str(r.title) },
          { label: "Scheduled", cell: (r) => date(r.scheduledAt) },
          { label: "Notes", cell: (r) => str(r.note) },
          {
            label: "Status",
            cell: (r) =>
              r.completedAt
                ? "Completed"
                : r.cancelledAt
                  ? "Cancelled"
                  : "Scheduled",
          },
          {
            label: "Actions",
            cell: (r) => (
              <div className="row">
                {view.operations.includes("ceo.appointment.update") && (
                  <button onClick={() => setEdit(str(r.id))}>
                    Edit appointment
                  </button>
                )}
                {view.operations.includes("ceo.appointment.cancel") && (
                  <button
                    disabled={action.blocked}
                    onClick={() =>
                      void action.send("ceo.appointment.cancel", str(r.id), {
                        updatedAt: r.updatedAt,
                      })
                    }
                  >
                    Cancel appointment
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      {selected && (
        <NativeForm
          key={`${str(selected.id)}:${str(selected.updatedAt)}`}
          title="Edit appointment"
          fields={appointmentFields}
          initial={{
            ...selected,
            appointmentAt: localDate(selected.scheduledAt),
          }}
          submit="Save appointment"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.appointment.update", str(selected.id), {
              updatedAt: selected.updatedAt,
              title: str(f.get("title")),
              note: str(f.get("note")),
              appointmentAt: utcDate(f.get("appointmentAt")),
            })
          }
        />
      )}
    </>
  );
}
