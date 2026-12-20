import type { Capability } from "./operations-policy";
import type { parseFinancePage } from "./finance-contract";
export type SourceFinance = ReturnType<typeof parseFinancePage>["rows"][number];
export type OperationalSettings = {
  taxPreview: boolean;
  financeSync: boolean;
  version: number;
};
export type OperationalStatus = {
  settings: OperationalSettings;
  capabilities: Capability[];
  owner: boolean;
};
export type TaxRow = {
  id: string;
  externalId: string;
  intakeId: string;
  clientName: string;
  taxYear: string;
  status: string;
  sourceUpdatedAt: string;
  observedAt: string;
};
export type TaxView = {
  setup?: { required: true; canManage: boolean };
  nextCursor?: string | null;
  rows: TaxRow[];
  total: number;
  page: number;
  pageSize: number;
  links: { externalId: string; localId: string }[];
  source: {
    state: string;
    lastSyncedAt: string | null;
    tenantId: string;
    limited: boolean;
  };
};
export type FinanceView = {
  page: number;
  commandPage: number;
  total: number;
  commandTotal: number;
  rows: {
    id: string;
    returnId: string;
    taxYear: string;
    totalCents: number;
    reviewRequired: boolean;
    observedAt: string;
    payload: SourceFinance;
  }[];
  commands: {
    id: string;
    type: string;
    targetId: string;
    status: string;
    error: string;
    resultReference: string;
    createdAt: string;
    attempts: number;
  }[];
  sync: {
    cursor: string | null;
    lastCompletedAt: string | null;
    lastError: string;
  } | null;
  settings: OperationalSettings;
};
export type PortalMember = {
  id: string;
  externalMemberId: string;
  name: string;
  teamId: string;
  leaderMemberId: string;
  active: boolean;
  version: number;
};
export type TeamView = {
  liveAssignments?: boolean;
  members: PortalMember[];
  requests: {
    id: string;
    type: string;
    targetId: string;
    memberId: string;
    leaderMemberId: string;
    status: string;
  }[];
  inbox: {
    id: string;
    intakeId: string;
    preferredMemberId: string;
    version?: number;
    sourceCommandId?: string | null;
    localCommandId?: string;
    status: string;
  }[];
  onboarding: {
    id: string;
    name: string;
    status: string;
    steps?: { label: string; complete: boolean }[];
  }[];
  applications: { id: string; name: string; status: string }[];
  rosterAvailable: boolean;
};
export type CommunicationView = {
  deliveries: {
    id: string;
    campaignId: string;
    email: string;
    subject: string;
    status: string;
    providerId: string | null;
    scheduledAt: string;
    sentAt: string | null;
    error: string;
  }[];
  notifications: {
    id: string;
    title: string;
    userId: string;
    createdAt: string;
    readAt: string | null;
  }[];
  logs: {
    id: string;
    channel: string;
    direction: string;
    subject: string;
    occurredAt: string;
    providerReference: string;
  }[];
  page: number;
  remoteAvailable: boolean;
};
export type DashboardView = {
  taxPreviewLimit?: number | null;
  taxError?: string;
  layout: Record<string, "full" | "half">;
  filters: { taskView: string };
  preference: { version: number; widgets: string[] } | null;
  permitted: string[];
  widgets: string[];
  tasks: {
    id: string;
    title: string;
    status: string;
    assigneeId: string;
    assigneeIds?: string[];
    statusLabel?: string;
    dueDate: string | null;
    delayReason: string;
    evidence: string;
    estimatedHours: number;
  }[];
  tax: { status: string; _count: number }[];
  finance: {
    status: string;
    _count: number;
    _sum: { expectedCents: number | null; receivedCents: number | null };
  }[];
  communication: { status: string; _count: number }[];
  freshness: string | null;
  limited: boolean;
};
export type AccessView = {
  portalAccounts?: {
    userId: string;
    enabled: boolean;
    user: { name: string; email: string };
  }[];
  connection?: { state: string; protocolVersion: number } | null;
  actorGrants?: {
    userId: string;
    sourceMembershipId: string;
    actorMappingId: string;
    scopes: string[];
    verifiedAt: string;
  }[];
  grants: { userId: string; capabilities: Capability[]; version: number }[];
  settings: OperationalSettings;
};
