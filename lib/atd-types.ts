export type AtdPerson = {
  id: string;
  name: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  steps?: { label: string; complete: boolean }[];
};
export type AtdSnapshot = {
  version: 1;
  totals: {
    clients: number;
    onboarding: number;
    onboardingComplete: number;
    applications: number;
  };
  clientMetrics: { inProgress: number; registeredClients: number };
  clients: AtdPerson[];
  onboarding: AtdPerson[];
  applications: AtdPerson[];
  returnActivity: {
    id: string;
    name: string;
    status: string;
    updatedAt: string;
    returns: {
      id: string;
      taxYear: number;
      status: string;
      updatedAt: string;
    }[];
  }[];
};
export type AtdView = {
  businessId: string;
  businessName: string;
  connection: {
    tenantId: string;
    remoteBusinessId: string;
    origin: string;
    state: string;
    lastCheckedAt: string | null;
    lastSyncedAt: string | null;
    lastError: string;
  } | null;
  data: AtdSnapshot | null;
  configuration: {
    origin: string;
    localBusinessId: string;
    expectedTenantId: string;
    expectedRemoteBusinessId: string;
    allowed: boolean;
  };
};
