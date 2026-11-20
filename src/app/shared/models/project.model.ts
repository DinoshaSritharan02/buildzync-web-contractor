export type ProjectStatus =
  | 'DRAFT'
  | 'TENDER'
  | 'AGREEMENT'
  | 'ACTIVE'
  | 'HANDOVER'
  | 'COMPLETED';

export interface Project {
  id: string;
  name: string;
  clientName: string;
  clientContactEmail: string;
  district: string;
  location: string;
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
  | 'NotStarted'
  | 'InProgress'
  | 'Blocked'
  | 'ReportedComplete'
  | 'Completed'
  | 'Published'
  | 'Accepted'
  | 'Flagged';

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
  dueDate: string;
  evidencePhotos?: string[];
  instructionText?: string;
  supervisorCompletionNotes?: string;
  ownerIssueNote?: string;
  isRectificationTask?: boolean;
  parentTaskId?: string;
  publishedToOwner?: boolean;
  blockerCategory?: 'Material Delay' | 'Weather Interruption' | 'Drawing Clarification' | 'Labour Shortage' | 'Safety Concern';
  blockerReason?: string;
  acknowledgedAt?: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  orderIndex: number;
  phaseName?: string;
  targetCompletionDate: string;
  percentComplete?: number;
  status: 'Pending' | 'InProgress' | 'Completed' | 'QualityAccepted';
  tasks: ProjectTask[];
}
