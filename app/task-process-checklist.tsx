"use client";
import { useState } from "react";
import type { Task } from "@/lib/types";
import type { ExecutiveSave } from "./executive-goals";
export function TaskProcessChecklist({
  task,
  busy,
  error,
  save,
  evidenceDraft,
  onEvidenceChange,
}: {
  task: Task;
  busy: boolean;
  error: string;
  save: ExecutiveSave;
  evidenceDraft?: Record<string, string>;
  onEvidenceChange?: (values: Record<string, string>) => void;
}) {
  const [localEvidence, setLocalEvidence] = useState<Record<string, string>>(
    {},
  );
  const evidence = evidenceDraft ?? localEvidence;
  const steps = task.processSteps ?? [],
    locked = ["In review", "Done", "Cancelled"].includes(task.status);
  if (!steps.length) return null;
  return (
    <section className="task-process-checklist">
      <h3>Process checklist · revision {task.processRevision}</h3>
      <p>Complete the saved steps before submitting delivery for review.</p>
      {task.processContext?.instructions && (
        <p className="preserve">{task.processContext.instructions}</p>
      )}
      {task.processContext?.roles && (
        <p>Responsible roles: {task.processContext.roles}</p>
      )}
      {task.processContext?.documentation && (
        <a
          href={task.processContext.documentation}
          target="_blank"
          rel="noreferrer"
        >
          Open saved supporting document
        </a>
      )}
      {steps.map((step, index) => {
        const ready = steps.slice(0, index).every((item) => item.done),
          canUndo =
            step.done && !steps.slice(index + 1).some((item) => item.done);
        return (
          <div className="workflow-step" key={step.id}>
            <h4>
              {step.done ? "✓" : index + 1}. {step.title}
            </h4>
            {step.done && step.evidence && <p>Evidence: {step.evidence}</p>}
            {!step.done && (
              <label>
                {step.requiresEvidence
                  ? "Required evidence"
                  : "Completion notes"}{" "}
                for {step.title}
                <textarea
                  rows={2}
                  value={evidence[step.id] ?? step.evidence}
                  disabled={locked || !ready || busy}
                  onChange={(event) =>
                    onEvidenceChange
                      ? onEvidenceChange({
                          ...evidence,
                          [step.id]: event.target.value,
                        })
                      : setLocalEvidence((current) => ({
                          ...current,
                          [step.id]: event.target.value,
                        }))
                  }
                />
              </label>
            )}
            {!locked && (
              <button
                disabled={
                  busy || (!step.done && !ready) || (step.done && !canUndo)
                }
                onClick={() =>
                  save(
                    "process-check",
                    {
                      id: task.id,
                      version: task.version,
                      stepId: step.id,
                      done: !step.done,
                      evidence: evidence[step.id] ?? step.evidence,
                    },
                    step.done ? "Step reopened" : "Step completed",
                  )
                }
              >
                {step.done ? "Undo step" : "Complete step"} {index + 1}
              </button>
            )}
          </div>
        );
      })}
      {locked && (
        <p className="info">
          The checklist is locked while delivery is in review or closed.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
