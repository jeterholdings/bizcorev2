import { screen, within, fireEvent } from "@testing-library/react";

/** Follow the visible executive navigation instead of the removed view selector. */
export async function openWorkspace(page: string) {
  const nav = within(
    screen.getByRole("navigation", { name: "Main navigation" }),
  );
  if (["Overview", "Management Overview"].includes(page)) {
    fireEvent.click(nav.getByRole("button", { name: "Home" }));
    await screen.findByRole("heading", { name: "Your business, at a glance." });
    return;
  }
  if (["Clients", "Leads", "Communication Log"].includes(page)) {
    fireEvent.click(nav.getByRole("button", { name: "Customers" }));
    if (page === "Clients") return;
    const details = [...document.querySelectorAll("details")].find(
      (element) =>
        element.querySelector("summary")?.textContent ===
        "Customers views & tools",
    )!;
    details.open = true;
    fireEvent.click(within(details).getByRole("button", { name: page }));
    return;
  }
  if (page === "Company Communications") {
    fireEvent.click(nav.getByRole("button", { name: "Inbox" }));
    const details = [...document.querySelectorAll("details")].find(
      (element) =>
        element.querySelector("summary")?.textContent ===
        "Business communication tools",
    )!;
    details.open = true;
    fireEvent.click(
      within(details).getByRole("button", { name: "Company email activity" }),
    );
    return;
  }
  const center = ["Tax Clients", "Team Portals", "Service Workflows"].includes(
    page,
  )
    ? "Operations"
    : ["Tax Finance", "Invoices & Reconciliation", "Finance Register"].includes(
          page,
        )
      ? "Finance"
      : ["Payroll & Compensation", "Talent Management", "Workforce"].includes(
            page,
          )
        ? "People / HR"
        : page === "Tasks & Workload"
          ? "Technology"
          : "Marketing";
  fireEvent.click(nav.getByRole("button", { name: center }));
  await screen.findByRole("heading", {
    name: `${center === "People / HR" ? "HR" : center} overview`,
  });
  if (page === "Tasks & Workload") {
    fireEvent.click(screen.getByRole("button", { name: /^Open work/ }));
    return;
  }
  const details = [...document.querySelectorAll("details")].find(
    (element) =>
      element.querySelector("summary")?.textContent ===
      `Inspect ${center === "People / HR" ? "HR" : center} records & tools`,
  )!;
  details.open = true;
  fireEvent.click(within(details).getByRole("button", { name: page }));
}
