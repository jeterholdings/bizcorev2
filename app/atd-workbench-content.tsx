"use client";
import { useState } from "react";
import type { CeoWorkspaceView, WorkspaceOperation } from "@/lib/atd-workspace";
import {
  row,
  rows,
  str,
  number,
  date,
  NativeForm,
  DataTable,
  Media,
  values,
  type Field,
} from "./atd-workbench-shared";
export type WorkbenchAction = {
  blocked: boolean;
  send: (
    op: WorkspaceOperation,
    target: string,
    input: unknown,
  ) => Promise<Record<string, unknown> | null>;
};
export type SectionProps = {
  view: CeoWorkspaceView;
  action: WorkbenchAction;
  target: string;
  choose: (id: string) => void;
};
const personFields: Field[] = [
  { name: "name", label: "Name", required: true },
  { name: "email", label: "Email", type: "email", required: true },
];
export function InvitationSection({ view, action }: SectionProps) {
  const data = row(view.data),
    can = (op: string) => view.operations.includes(op);
  return (
    <>
      {can("ceo.client.invite") && (
        <NativeForm
          title="Invite a client"
          fields={personFields}
          submit="Send client invitation"
          disabled={action.blocked}
          onSubmit={(f) =>
            action.send("ceo.client.invite", view.identity.tenantId, values(f))
          }
        />
      )}
      <DataTable
        items={rows(data.rows)}
        columns={[
          { label: "Client", cell: (r) => str(r.name) },
          { label: "Email", cell: (r) => str(r.email) },
          { label: "Status", cell: (r) => str(r.status) },
          { label: "Expires", cell: (r) => date(r.expiresAt) },
          {
            label: "Actions",
            cell: (r) => (
              <div className="row">
                {["PENDING", "EXPIRED"].includes(str(r.status)) &&
                  can("ceo.client.invitation.resend") && (
                    <button
                      disabled={action.blocked}
                      onClick={() =>
                        void action.send(
                          "ceo.client.invitation.resend",
                          str(r.id),
                          {},
                        )
                      }
                    >
                      Resend invitation
                    </button>
                  )}
                {str(r.status) === "PENDING" &&
                  can("ceo.client.invitation.revoke") && (
                    <button
                      disabled={action.blocked}
                      onClick={() =>
                        void action.send(
                          "ceo.client.invitation.revoke",
                          str(r.id),
                          {},
                        )
                      }
                    >
                      Revoke invitation
                    </button>
                  )}
              </div>
            ),
          },
        ]}
      />
    </>
  );
}
const resourceFields: Field[] = [
  { name: "title", label: "Title", required: true },
  {
    name: "section",
    label: "Library",
    type: "select",
    required: true,
    options: [
      { value: "guides", label: "Staff guides" },
      { value: "training", label: "Training" },
      { value: "marketing", label: "Marketing resources" },
    ],
  },
  { name: "category", label: "Course or category", required: true },
  { name: "chapter", label: "Chapter" },
  { name: "position", label: "Order", type: "number", min: 0 },
  {
    name: "kind",
    label: "Content format",
    type: "select",
    required: true,
    options: [
      { value: "DOCUMENT", label: "Document or presentation" },
      { value: "VIDEO", label: "Video" },
      { value: "PRESENTATION", label: "Presentation" },
    ],
  },
  { name: "url", label: "Content link" },
  { name: "description", label: "Description", type: "textarea" },
  {
    name: "file",
    label: "Upload file (PDF/image up to 3 MB, MP4 up to 250 MB)",
    type: "file",
    accept: ".pdf,.png,.jpg,.jpeg,.webp,.mp4",
  },
  { name: "published", label: "Published", type: "checkbox" },
];
async function base64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("The file could not be read."));
    reader.readAsDataURL(file);
  });
}
export function ResourceEditor({
  view,
  action,
  existing,
}: {
  view: CeoWorkspaceView;
  action: WorkbenchAction;
  existing?: ReturnType<typeof row>;
}) {
  if (!view.operations.includes("ceo.resource.save")) return null;
  return (
    <NativeForm
      title={existing ? "Edit resource" : "Add a staff resource or lesson"}
      fields={resourceFields}
      initial={{ ...existing, published: existing?.published ?? true }}
      submit="Save resource"
      disabled={action.blocked}
      onSubmit={async (f) => {
        const data = values(f);
        delete data.file;
        data.published = String(f.has("published"));
        data.source = existing?.originalName && !data.url ? "file" : "link";
        const file = f.get("file");
        let upload: unknown;
        if (file instanceof File && file.size) {
          data.source = "file";
          if (/\.mp4$/i.test(file.name)) {
            if (data.section !== "training" || data.kind !== "VIDEO")
              throw Error("Choose Training and Video before uploading an MP4.");
            if (file.size > 250 * 1024 * 1024)
              throw Error("Choose an MP4 up to 250 MB.");
            const prepared = await action.send(
              "ceo.training.prepare",
              view.identity.tenantId,
              {
                name: file.name,
                sizeBytes: file.size,
                contentType: "video/mp4",
              },
            );
            if (!prepared || prepared.status !== "Confirmed") return;
            const ticket = row(prepared.upload);
            const url = str(ticket.url);
            if (!url.startsWith("https://"))
              throw Error(
                "The prepared upload is unavailable. Prepare the upload again.",
              );
            const result = await fetch(url, {
              method: "PUT",
              body: file,
              headers: { "Content-Type": "video/mp4" },
            });
            if (!result.ok)
              throw Error(
                "Video upload failed. Your resource has not been saved.",
              );
            data.videoUploadToken = str(ticket.token);
          } else {
            if (file.size > 3 * 1024 * 1024)
              throw Error(
                "Choose a PDF or image up to 3 MB, or use a content link.",
              );
            upload = {
              name: file.name,
              mime: file.type,
              base64: await base64(file),
            };
          }
        }
        if (existing) data.id = str(existing.id);
        await action.send(
          "ceo.resource.save",
          existing ? str(existing.id) : view.identity.tenantId,
          { values: data, ...(upload ? { file: upload } : {}) },
        );
      }}
    />
  );
}
export function ResourceSection(props: SectionProps) {
  const { view, target, choose } = props,
    data = row(view.data);
  const [editing, setEditing] = useState<string>(""),
    [editorOpen, setEditorOpen] = useState(false);
  if (target)
    return (
      <Media
        url={data.url}
        title={str(row(data.resource).title) || "Staff resource"}
        kind={
          str(row(data.resource).mimeType).startsWith("image/")
            ? "IMAGE"
            : str(row(data.resource).kind)
        }
      />
    );
  const items = rows(data.rows),
    selected = items.find((r) => r.id === editing);
  return (
    <>
      <details
        open={editorOpen}
        onToggle={(event) => setEditorOpen(event.currentTarget.open)}
      >
        <summary>
          {selected ? "Edit selected resource" : "Add resource"}
        </summary>
        <ResourceEditor
          key={selected ? str(selected.id) : "new"}
          {...props}
          existing={selected}
        />
      </details>
      <DataTable
        items={items}
        columns={[
          {
            label: "Title",
            cell: (r) => (
              <button onClick={() => choose(str(r.id))}>{str(r.title)}</button>
            ),
          },
          { label: "Library", cell: (r) => str(r.section) },
          { label: "Category", cell: (r) => str(r.category) },
          { label: "Published", cell: (r) => (r.published ? "Yes" : "No") },
          {
            label: "Manage",
            cell: (r) =>
              view.operations.includes("ceo.resource.save") ? (
                <button
                  onClick={() => {
                    setEditing(str(r.id));
                    setEditorOpen(true);
                  }}
                >
                  Edit resource
                </button>
              ) : (
                "View only"
              ),
          },
        ]}
      />
    </>
  );
}
export function TrainingSection({
  view,
  action,
  target,
  choose,
}: SectionProps) {
  const data = row(view.data),
    [position, setPosition] = useState(0),
    [duration, setDuration] = useState(0);
  if (target) {
    const lesson = row(data.lesson),
      progress = row(data.progress);
    return (
      <>
        <h3>{str(lesson.title)}</h3>
        <p>{str(lesson.description)}</p>
        <Media
          url={lesson.url}
          title={str(lesson.title)}
          kind={str(lesson.kind)}
          onProgress={(p, d) => {
            setPosition(p);
            setDuration(d);
          }}
        />
        <p>
          {progress.completedAt
            ? `Completed ${date(progress.completedAt)}`
            : `Saved position: ${number(progress.positionSeconds)} seconds`}
        </p>
        {view.operations.includes("ceo.training.progress") && (
          <NativeForm
            title="Your lesson progress"
            fields={[
              {
                name: "completed",
                label: "I completed this lesson",
                type: "checkbox",
              },
            ]}
            initial={{ completed: Boolean(progress.completedAt) }}
            submit="Save progress"
            disabled={action.blocked}
            onSubmit={(f) =>
              action.send("ceo.training.progress", target, {
                revision: number(progress.revision),
                positionSeconds: Math.max(
                  position,
                  number(progress.positionSeconds),
                ),
                durationSeconds: duration || number(progress.durationSeconds),
                completed: f.has("completed"),
              })
            }
          />
        )}
      </>
    );
  }
  const lessons = rows(data.lessons),
    courses = [...new Set(lessons.map((l) => str(l.category)))];
  return (
    <>
      {courses.map((course) => (
        <section className="panel padded" key={course}>
          <div className="row between">
            <h3>{course}</h3>
            {view.operations.includes("ceo.training.enroll") && (
              <button
                disabled={action.blocked}
                onClick={() =>
                  void action.send("ceo.training.enroll", course, {})
                }
              >
                Enroll in course
              </button>
            )}
          </div>
          <DataTable
            items={lessons.filter((l) => l.category === course)}
            columns={[
              {
                label: "Lesson",
                cell: (r) => (
                  <button onClick={() => choose(str(r.id))}>
                    {str(r.title)}
                  </button>
                ),
              },
              { label: "Chapter", cell: (r) => str(r.chapter) },
              {
                label: "Progress",
                cell: (r) =>
                  row(r.progress).completedAt
                    ? "Completed"
                    : r.progress
                      ? "Enrolled"
                      : "Not started",
              },
            ]}
          />
        </section>
      ))}
      {!courses.length && <p>No published courses are available.</p>}
    </>
  );
}
