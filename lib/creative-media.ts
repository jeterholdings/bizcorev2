/** Accept web assets without allowing script/data URLs in media or original links. */
export function creativeAsset(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value.trim());
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

/** Drive share URLs return a viewer page, not bytes suitable for img/video src. */
export function drivePreviewUrl(asset: string): string | null {
  if (!asset) return null;
  const url = new URL(asset);
  if (url.hostname !== "drive.google.com" || url.protocol !== "https:")
    return null;
  const id =
    url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1] ??
    (["/open", "/uc"].includes(url.pathname)
      ? url.searchParams.get("id")
      : null);
  if (!id || !/^[\w-]+$/.test(id)) return null;
  const preview = new URL(`https://drive.google.com/file/d/${id}/preview`);
  // Some shared files require this key even when the viewer has the link.
  const resourceKey = url.searchParams.get("resourcekey");
  if (resourceKey) preview.searchParams.set("resourcekey", resourceKey);
  return preview.href;
}
