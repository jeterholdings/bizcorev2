/** Translate legacy system activity labels without changing stored API state or audit history. */
export function deletionLabel(label: string) {
  return label
    .replace(/\bArchived\b/g, "Deleted")
    .replace(/\barchived\b/g, "deleted")
    .replace(/\bArchive\b/g, "Delete")
    .replace(/\barchive\b/g, "delete")
    .replace(/\barchiving\b/g, "deleting");
}
export function deletionNotification(label: string) {
  return label.replace(/: Task archived ·/g, ": Task deleted ·");
}
