export type NativeAtdDestination = { feature: string; target?: string };
export function nativeAtdDestination(
  href: string,
  origin = "https://www.americastaxdr.com",
): NativeAtdDestination | null {
  try {
    const u = new URL(href, origin);
    if (
      u.origin !== new URL(origin).origin ||
      !["http:", "https:"].includes(u.protocol)
    )
      return null;
    const path = u.pathname.replace(/^\/t\/[^/]+/, "");
    if (path.startsWith("/clients/"))
      return {
        feature: "clients",
        target: decodeURIComponent(path.split("/")[2]),
      };
    if (path === "/clients") return { feature: "clients" };
    if (path.startsWith("/team/"))
      return {
        feature: "team",
        target: decodeURIComponent(path.split("/")[2]),
      };
    if (path === "/team") return { feature: "team" };
    if (path === "/messages")
      return u.searchParams.get("care")
        ? { feature: "care", target: u.searchParams.get("care")! }
        : { feature: "messages" };
    if (path.startsWith("/migration")) return { feature: "migration" };
    if (path.startsWith("/audit-logs")) return { feature: "audit" };
    if (
      path.startsWith("/resources") ||
      path.startsWith("/staff-resources") ||
      path.startsWith("/guides")
    )
      return { feature: "resources" };
    if (
      path.startsWith("/tdu") ||
      path.startsWith("/training") ||
      path.startsWith("/university")
    )
      return { feature: "training" };
    if (path.startsWith("/connect")) return { feature: "connect" };
    if (path.includes("client-invitations")) return { feature: "invitations" };
    if (path.startsWith("/appointments")) return { feature: "appointments" };
    if (u.hash.includes("email-preferences")) return { feature: "preferences" };
    return null;
  } catch {
    return null;
  }
}
