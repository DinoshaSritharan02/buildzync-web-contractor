export type ProjectStatus =
  | 'DRAFT'
  | 'TENDER'
  | 'AGREEMENT'
  | 'ACTIVE'
  | 'HANDOVER'
  | 'COMPLETED';

export interface CreateContractorProjectMilestoneInput {
  title: string;
  plannedAmountMinorUnits: number;
  targetDate: string;
}

export interface CreateContractorProjectInput {
  title: string;
  projectType: string;
  location: string;
  district: string;
  startDate: string;
  expectedCompletionDate: string;
  approvedContractMinorUnits: number;
  retentionPct: number;
  defectLiabilityMonths: number;
  paymentTermsText?: string;
  ownerEmail?: string;
  ownerName?: string;
  ownerPhone?: string;
  milestones: CreateContractorProjectMilestoneInput[];
}

export interface Project {
  id: string;
  projectCode?: string;
  name: string;
  clientName: string;
  clientContactEmail: string;
  district: string;
  location: string;
  originType?: 'OwnerProject' | 'ContractorOriginated';
  privateOwnerLinkStatus?: string | null;
  inviteCode?: string | null;
  invitedOwnerEmail?: string | null;
  status: ProjectStatus;
  contractValueMinorUnits: string; // LKR minor units (cents)
  currency: 'LKR';
  startDate: string;
  targetCompletionDate: string;
  progressPercentage: number;
  organisationId: string;
  coverImageUrl?: string;
}

export type TaskStatus =
  | 'Pending'
  | 'NotStarted'
  | 'InProgress'
  | 'Blocked'
  | 'ReportedComplete'
  | 'Completed'
  | 'Published'
  | 'Accepted'
  | 'Flagged'
  | 'FlaggedIssue'
  | 'ReinspectionRequired';

export interface TaskEvidenceDocument {
  url: string;
  fileName: string;
  mimeType: string;
  fileAssetId?: string | null;
}

export interface TaskEvidenceHistoryEvent {
  id: string;
  taskId: string;
  version: number;
  action: 'Submitted' | 'Returned' | 'Resubmitted' | 'Published';
  actorName: string;
  actorRole: string;
  timestamp: string;
  notes?: string;
  photoUrls: string[];
  documents?: TaskEvidenceDocument[];
}

export type TaskPmReviewStatus =
  | 'NotSubmitted'
  | 'AwaitingReview'
  | 'InReview'
  | 'Returned'
  | 'Published';

export interface ProjectTask {
  id: string;
  projectId: string;
  milestoneId: string;
  title: string;
  description: string;
  reportedPercentage: number;
  publishedPercentage: number;
  acceptedPercentage: number;
  status: TaskStatus;
  assignedSupervisorId?: string;
  assigneeName?: string;
  assigneeEmail?: string;
  assigneePhone?: string;
  assigneeAvatarUrl?: string;
  assigneeRole?: string;
  assigneeStatus?: string;
  assigneeLastLoginAt?: string | null;
  dueDate: string;
  evidencePhotos?: string[];
  photoUrls?: string[];
  evidenceDocuments?: TaskEvidenceDocument[];
  instructionText?: string;
  supervisorCompletionNotes?: string;
  ownerIssueNote?: string;
  isRectificationTask?: boolean;
  parentTaskId?: string;
  publishedToOwner?: boolean;
  blockerCategory?: 'Material Delay' | 'Weather Interruption' | 'Drawing Clarification' | 'Labour Shortage' | 'Safety Concern';
  blockerReason?: string;
  acknowledgedAt?: string;

  // M5-08 Supervisor Task Evidence & PM Review Lifecycle
  completedAt?: string;
  completedByName?: string;
  pmReviewStatus?: TaskPmReviewStatus;
  pmReturnReason?: string;
  pmReturnedAt?: string;
  pmPublishedAt?: string;
  version?: number;
  evidenceHistory?: TaskEvidenceHistoryEvent[];
  aiVisualCheck?: {
    jobId?: string;
    outputId?: string;
    readinessScore: number;
    summary: string;
    stageContextAlignment?: string;
    checkItems: { category: string; observation: string; passed: boolean }[];
    disclaimer: string;
    createdAt?: string;
  } | null;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  orderIndex: number;
  phaseName?: string;
  targetCompletionDate: string;
  percentComplete?: number;
  status: 'Pending' | 'Planned' | 'InProgress' | 'Completed' | 'QualityAccepted';
  tasks: ProjectTask[];
}

export interface SupervisorSiteSummary {
  assignedSitesCount: number;
  openTasksCount: number;
  todayAttendanceCheckedIn: number;
  todayAttendanceTotal: number;
  gateDeliveriesPending: number;
}
