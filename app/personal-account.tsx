"use client";
import { formatDate } from "../lib/date-format";
import { useState, useEffect, useRef } from "react";
import { usePageHeroActions } from "./page-hero";
import type { Workspace } from "../lib/types";
type Save = (
  action: string,
  body: unknown,
  message?: string,
) => Promise<unknown>;
export function PersonalProfile({
  data,
  save,
  busy,
}: {
  data: Workspace;
  save: Save;
  busy: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const heroActive = usePageHeroActions({
    primary: {
      label: "Save my profile",
      onClick: () => formRef.current?.requestSubmit(),
      disabled: busy,
    },
    secondary: {
      label: "Reset changes",
      onClick: () => formRef.current?.reset(),
    },
  });
  return (
    <section className="panel padded">
      <h2>Edit my profile</h2>
      <p>{data.user.email}</p>
      <form
        ref={formRef}
        className="personal-form"
        key={`${data.user.name}-${data.user.title}`}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void save(
            "profile",
            {
              name: form.get("name"),
              title: form.get("title"),
              originalName: data.user.name,
              originalTitle: data.user.title,
            },
            "Profile updated",
          );
        }}
      >
        <label>
          Display name
          <input
            name="name"
            required
            maxLength={120}
            defaultValue={data.user.name}
          />
        </label>
        <label>
          Job title
          <input name="title" maxLength={160} defaultValue={data.user.title} />
        </label>
        <button hidden={heroActive} disabled={busy}>
          Save my profile
        </button>
      </form>
    </section>
  );
}
export function TaskIntegrationSettings({
  data,
  save,
  busy,
}: {
  data: Workspace;
  save: Save;
  busy: boolean;
}) {
  const [token, setToken] = useState("");
  return (
    <section className="panel padded">
      <h2>Task creation integrations</h2>
      <p>
        Let ChatGPT Actions or another approved tool create tasks using your
        business access. Keys expire after 90 days and can be revoked anytime.
      </p>
      <a
        href="/api/integrations/ai-tasks/openapi"
        target="_blank"
        rel="noreferrer"
      >
        Open ChatGPT Action schema ↗
      </a>
      <form
        className="personal-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = (await save(
            "task-api-keys",
            { label: new FormData(event.currentTarget).get("label") },
            "Task integration key created",
          )) as { token?: string } | null;
          if (result?.token) setToken(result.token);
        }}
      >
        <label>
          Integration name
          <input
            name="label"
            required
            maxLength={100}
            placeholder="My ChatGPT task assistant"
          />
        </label>
        <button disabled={busy}>Create task API key</button>
      </form>
      {token && (
        <div className="info">
          <p>Copy this key now. It will not be shown again.</p>
          <input aria-label="New task API key" readOnly value={token} />
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(token);
            }}
          >
            Copy key
          </button>
          <button onClick={() => setToken("")}>Hide key</button>
        </div>
      )}
      {(data.taskApiKeys ?? []).map((key) => (
        <div className="connection-row" key={key.id}>
          <span>
            {key.label} ·{" "}
            {key.revokedAt ? "Revoked" : `Expires ${formatDate(key.expiresAt)}`}
          </span>
          {!key.revokedAt && (
            <button
              disabled={busy}
              onClick={() =>
                save(
                  "task-api-keys",
                  { id: key.id, revoke: true },
                  "Task API key revoked",
                )
              }
            >
              Revoke {key.label}
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
export function ZohoMailbox({
  data,
  settingsOnly = false,
}: {
  data: Workspace;
  settingsOnly?: boolean;
}) {
  const [status, setStatus] = useState<{
      configured: boolean;
      connection: { email: string } | null;
    } | null>(null),
    [folders, setFolders] = useState<
      { id: string; name: string; type: string }[]
    >([]),
    [folder, setFolder] = useState(""),
    [messages, setMessages] = useState<
      {
        id: string;
        folderId: string;
        subject: string;
        from: string;
        summary: string;
        receivedAt: string;
        unread: boolean;
      }[]
    >([]),
    [page, setPage] = useState(0),
    [refreshIndex, setRefreshIndex] = useState(0),
    [hasNext, setHasNext] = useState(false),
    [content, setContent] = useState(""),
    [selected, setSelected] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function call(resource: string, body?: unknown, signal?: AbortSignal) {
    const response = await fetch(`/api/zoho/${resource}`, {
      method: body ? "POST" : "GET",
      headers: {
        "X-BizCore-Business": data.activeBusinessId,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal,
    });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error ?? "Zoho request failed");
    return value;
  }
  async function refresh(signal?: AbortSignal) {
    const value = await call("status", undefined, signal);
    setStatus(value);
    if (value.connection && !settingsOnly) {
      const result = await call("folders", undefined, signal);
      setFolders(result.folders);
      setFolder(
        (previous) =>
          previous ||
          result.folders.find(
            (entry: { type: string; name: string }) =>
              entry.type.toLowerCase().includes("inbox") ||
              entry.name.toLowerCase() === "inbox",
          )?.id ||
          result.folders[0]?.id ||
          "",
      );
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal).catch((e: Error) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [data.activeBusinessId, settingsOnly]);
  useEffect(() => {
    if (!folder || settingsOnly) return;
    const controller = new AbortController();
    setBusy(true);
    setError("");
    setContent("");
    setSelected("");
    void call(
      `messages?${new URLSearchParams({ folderId: folder, page: String(page) })}`,
      undefined,
      controller.signal,
    )
      .then((result) => {
        setMessages(result.messages);
        setHasNext(result.hasNext);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [folder, page, data.activeBusinessId, settingsOnly, refreshIndex]);
  return (
    <section className="panel padded zoho-mailbox">
      <div className="row between">
        <div>
          <h2>My company inbox</h2>
          <p>
            {status?.connection
              ? status.connection.email
              : "Connect your Zoho mailbox to read company email inside BizCore."}
          </p>
        </div>
        <div className="row">
          <button
            disabled={busy}
            onClick={() => {
              setError("");
              void refresh()
                .then(() => setRefreshIndex((value) => value + 1))
                .catch((e: Error) => setError(e.message));
            }}
          >
            Refresh mailbox
          </button>
          {status?.connection ? (
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await call("disconnect", {});
                  setStatus({
                    configured: status.configured,
                    connection: null,
                  });
                  setMessages([]);
                  setFolders([]);
                  setFolder("");
                  setContent("");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Disconnect Zoho
            </button>
          ) : (
            <button
              disabled={busy || !status?.configured}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const result = await call("connect", {});
                  window.location.assign(result.url);
                } catch (e) {
                  setError((e as Error).message);
                  setBusy(false);
                }
              }}
            >
              Connect Zoho Mail
            </button>
          )}
        </div>
      </div>
      {status && !status.configured && (
        <p className="info">
          Zoho connection setup is pending. Your administrator needs to
          configure the Zoho OAuth client and callback URL.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!settingsOnly && status?.connection && (
        <>
          <label>
            Mailbox folder
            <select
              aria-label="Mailbox folder"
              value={folder}
              onChange={(event) => {
                setFolder(event.target.value);
                setPage(0);
              }}
            >
              {folders.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
          <div className="zoho-message-grid">
            <div>
              {messages.map((message) => (
                <button
                  className={`zoho-message ${selected === message.id ? "selected" : ""}`}
                  key={message.id}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    setSelected(message.id);
                    setContent("");
                    try {
                      const result = await call(
                        `message?${new URLSearchParams({ id: message.id, folderId: message.folderId })}`,
                      );
                      setContent(result.content);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <b>{message.subject}</b>
                  <small>{message.from}</small>
                  <p>{message.summary}</p>
                </button>
              ))}
              {!messages.length && !busy && <p>No messages in this folder.</p>}
            </div>
            {content && (
              <iframe
                title="Email content"
                sandbox=""
                referrerPolicy="no-referrer"
                srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'"><meta name="referrer" content="no-referrer">${content}`}
              />
            )}
          </div>
          <div className="row">
            <button
              disabled={busy || page === 0}
              onClick={() => setPage(page - 1)}
            >
              Previous emails
            </button>
            <span>Page {page + 1}</span>
            <button
              disabled={busy || !hasNext}
              onClick={() => setPage(page + 1)}
            >
              Next emails
            </button>
          </div>
        </>
      )}
    </section>
  );
}
