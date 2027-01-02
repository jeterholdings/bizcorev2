export type Lead = {
  id: string;
  stage: string;
  outcome: string;
  version: number;
  convertedAt: string | null;
  convertedById: string | null;
  serviceCaseId: string | null;
};
import type { ScheduleEntry } from "./schedule";
export type Contact = {
  tags?: string[];
  id: string;
  businessId: string;
  name: string;
  email: string;
  phone: string;
  stage: string;
  marketingOptIn: boolean;
  taxcoreAudience: boolean;
  source: string;
  ownerId: string;
  followUpAt: string | null;
  notes: string;
  version: number;
  archived: boolean;
  communications: Communication[];
  lead?: Lead | null;
};
export type Communication = {
  id: string;
  contactId: string;
  channel: string;
  subject: string;
  body: string;
  direction: string;
  occurredAt: string;
  providerReference: string;
  actorId: string;
};
export type WorkflowStep = {
  id: string;
  title: string;
  requiresEvidence: boolean;
};
export type WorkflowTemplate = {
  id: string;
  businessId: string;
  title: string;
  steps: WorkflowStep[];
  archived: boolean;
  version: number;
};
export type ServiceCase = {
  id: string;
  contactId: string;
  title: string;
  ownerId: string;
  steps: WorkflowStep[];
  progress: Record<
    string,
    { done: boolean; notes: string; at: string; by: string }
  >;
  status: string;
  version: number;
  attachments: { id: string; stepId: string; name: string; size: number }[];
};
export type Invoice = {
  id: string;
  businessId: string;
  externalReference: string;
  clientName: string;
  items: { label: string; amountCents: number; allocation: string }[];
  expectedCents: number;
  commissionCents: number;
  paymentMethod: string;
  status: string;
  receivedCents: number;
  offsetCents: number;
  depositDate: string | null;
  trackingReference: string;
  commissionReference: string;
  commissionPaidAt: string | null;
  version: number;
};
export type OutboxEvent = {
  id: string;
  topic: string;
  entityId: string;
  payload: Record<string, unknown>;
  status: string;
  createdAt: string;
  deliveredAt: string | null;
  lastError: string;
};
export type Attendance = {
  id: string;
  userId: string;
  startedAt: string;
  endedAt: string | null;
  note: string;
};
export type WeeklyReport = {
  id: string;
  authorId: string;
  weekStart: string;
  summary: string;
  snapshot: {
    id: string;
    title: string;
    ownerId: string;
    center: string;
    status: string;
    dueDate: string;
    evidence: string;
    delayReason: string;
  }[];
  createdAt: string;
};
export type EmailDelivery = {
  id: string;
  campaignId: string;
  email: string;
  subject: string;
  body: string;
  status: string;
  providerId: string | null;
  sentAt: string | null;
  scheduledAt: string;
  error: string;
};
export type RevisionData = {
  emailDeliveries: EmailDelivery[];
  emailConfigured: boolean;
  scheduleSeries: ScheduleEntry[];
  contacts: Contact[];
  workflowTemplates: WorkflowTemplate[];
  serviceCases: ServiceCase[];
  invoices: Invoice[];
  outbox: OutboxEvent[];
  attendance: Attendance[];
  weeklyReports: WeeklyReport[];
};
