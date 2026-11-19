import { Milestone, Project, ProjectTask } from '../models/project.model';

export const MOCK_ACTIVE_PROJECT: Project = {
  id: 'proj-active-001',
  name: 'Colombo Horizon Luxury Residence',
  clientName: 'Nimal Jayawardena',
  clientContactEmail: 'nimal.j@example.com',
  district: 'Colombo',
  location: 'Colombo 07, Cinnamon Gardens',
  status: 'ACTIVE',
  contractValueMinorUnits: '4500000000', // LKR 45,000,000.00
  currency: 'LKR',
  startDate: '2026-02-01',
  targetCompletionDate: '2026-12-31',
  progressPercentage: 35,
  organisationId: 'org-cont-001',
  coverImageUrl: '/assets/images/Project 4tos/2058710d-574f-48eb-b61c-d06277e5a9fe.webp',
};

export const MOCK_TASKS: ProjectTask[] = [
  {
    id: 'task-001',
    projectId: 'proj-active-001',
    milestoneId: 'ms-001',
    title: 'Reinforced Concrete Columns & Beams',
    description: 'Ground floor structural frame casting and curing',
    reportedPercentage: 100,
    publishedPercentage: 100,
    acceptedPercentage: 100,
    status: 'Accepted',
    assignedSupervisorId: 'usr-sup-001',
    dueDate: '2026-03-15',
    evidencePhotos: [
      '/assets/images/Project 4tos/524489aa-fd31-42cd-b7cf-21da04549d66.webp',
      '/assets/images/Project 4tos/d7150b31-311b-4bd7-90a2-d58c609403f2.webp',
    ],
  },
  {
    id: 'task-002',
    projectId: 'proj-active-001',
    milestoneId: 'ms-002',
    title: 'First Floor Brickwork & Partitioning',
    description: 'Clay brick masonry walls with lintels',
    reportedPercentage: 80,
    publishedPercentage: 70,
    acceptedPercentage: 60,
    status: 'Published',
    assignedSupervisorId: 'usr-sup-001',
    dueDate: '2026-04-30',
    evidencePhotos: [
      '/assets/images/Project 4tos/e3a4e3b6-7fff-424b-997d-914a04f3930c.webp',
      '/assets/images/Project 4tos/download.png',
    ],
  },
  {
    id: 'task-003',
    projectId: 'proj-active-001',
    milestoneId: 'ms-002',
    title: 'Conduit & MEP Rough-in',
    description: 'Electrical and plumbing piping embedded in masonry',
    reportedPercentage: 40,
    publishedPercentage: 0,
    acceptedPercentage: 0,
    status: 'InProgress',
    assignedSupervisorId: 'usr-sup-001',
    dueDate: '2026-05-15',
    evidencePhotos: ['/assets/images/Project 4tos/2058710d-574f-48eb-b61c-d06277e5a9fe.webp'],
  },
];

export const MOCK_MILESTONES: Milestone[] = [
  {
    id: 'ms-001',
    projectId: 'proj-active-001',
    title: 'Substructure & Foundation Completion',
    orderIndex: 1,
    targetCompletionDate: '2026-03-31',
    status: 'QualityAccepted',
    tasks: [MOCK_TASKS[0]],
  },
  {
    id: 'ms-002',
    projectId: 'proj-active-001',
    title: 'Superstructure & Masonry',
    orderIndex: 2,
    targetCompletionDate: '2026-06-30',
    status: 'InProgress',
    tasks: [MOCK_TASKS[1], MOCK_TASKS[2]],
  },
];
