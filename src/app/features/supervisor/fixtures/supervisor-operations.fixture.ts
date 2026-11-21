import {
  MorningMusterRecord,
  SiteWorker,
  WorkerAttendanceRecord,
} from '../models/attendance.model';
import { DailySiteReportRecord } from '../models/daily-report.model';

export const MOCK_SITE_WORKERS: SiteWorker[] = [
  {
    id: 'w-01',
    projectId: 'proj-active-001',
    fullName: 'K. G. Sarath Kumara',
    trade: 'Bar Bender & Steel Fixer',
    phone: '+94 77 123 4567',
  },
  {
    id: 'w-02',
    projectId: 'proj-active-001',
    fullName: 'N. M. Gamini Bandara',
    trade: 'Mason & Bricklayer',
    phone: '+94 71 234 5678',
  },
  {
    id: 'w-03',
    projectId: 'proj-active-001',
    fullName: 'P. Ravindran',
    trade: 'Carpenter & Formwork',
    phone: '+94 76 345 6789',
  },
  {
    id: 'w-04',
    projectId: 'proj-active-001',
    fullName: 'M. S. Mohamed Fazil',
    trade: 'Electrician & Conduit',
    phone: '+94 75 456 7890',
  },
  {
    id: 'w-05',
    projectId: 'proj-active-001',
    fullName: 'T. Suresh Kumar',
    trade: 'Plumber & Pipe Fitter',
    phone: '+94 77 567 8901',
  },
  {
    id: 'w-06',
    projectId: 'proj-active-001',
    fullName: 'A. B. Chandrasiri',
    trade: 'General Helper',
    phone: '+94 72 678 9012',
  },
];

export const MOCK_ATTENDANCE_RECORDS: WorkerAttendanceRecord[] = [
  {
    id: 'att-rec-01',
    workerId: 'w-01',
    workerName: 'K. G. Sarath Kumara',
    trade: 'Bar Bender & Steel Fixer',
    projectId: 'proj-active-001',
    date: new Date().toISOString().split('T')[0],
    status: 'Present',
    hoursWorked: 8,
    recordedByName: 'Sunil Perera (Supervisor)',
    recordedAt: '07:45 AM',
  },
  {
    id: 'att-rec-02',
    workerId: 'w-02',
    workerName: 'N. M. Gamini Bandara',
    trade: 'Mason & Bricklayer',
    projectId: 'proj-active-001',
    date: new Date().toISOString().split('T')[0],
    status: 'Present',
    hoursWorked: 8,
    recordedByName: 'Sunil Perera (Supervisor)',
    recordedAt: '07:46 AM',
  },
  {
    id: 'att-rec-03',
    workerId: 'w-03',
    workerName: 'P. Ravindran',
    trade: 'Carpenter & Formwork',
    projectId: 'proj-active-001',
    date: new Date().toISOString().split('T')[0],
    status: 'HalfDay',
    hoursWorked: 4,
    recordedByName: 'Sunil Perera (Supervisor)',
    recordedAt: '07:48 AM',
  },
];

export const MOCK_MUSTER_RECORDS: MorningMusterRecord[] = [
  {
    id: 'mus-001',
    projectId: 'proj-active-001',
    date: new Date().toISOString().split('T')[0],
    photoUrl: '/assets/images/Project 4tos/4794e242-2b21-4fa1-b1e0-6a759e66ff72.webp',
    photoFileName: 'muster-2026-today.webp',
    photoSize: 1024 * 850,
    status: 'PendingVerification',
    notes: 'Morning toolbox briefing completed at 07:15 AM. 18 workers present on site.',
    submittedAt: '07:30 AM',
  },
];

export const MOCK_DAILY_REPORTS: DailySiteReportRecord[] = [
  {
    id: 'dr-001',
    projectId: 'proj-active-001',
    reportDate: new Date().toISOString().split('T')[0],
    taskId: 'tsk-001',
    taskTitle: 'Ground Floor Column Reinforcement & Pouring',
    constructionStage: 'Ground Floor Structure',
    weather: 'Clear',
    delayHours: 0,
    headcount: 18,
    workSummary:
      'Completed reinforcement tying and bar spacer placement for columns C1 to C8. Formwork aligned and braced.',
    quantitiesCompleted: '8 Columns (C1-C8)',
    blockerNotes: '',
    safetyNotes: 'Morning toolbox meeting held on working at heights and harness tie-off. Zero incidents.',
    photos: [
      '/assets/images/Project 4tos/2058710d-574f-48eb-b61c-d06277e5a9fe.webp',
      '/assets/images/Project 4tos/8e6fb1bf-a3d8-4be0-8646-4dd8f789eeb2.webp',
    ],
    pmReviewStatus: 'Submitted',
    submittedByName: 'Sunil Perera (Site Supervisor)',
    submittedAt: '05:15 PM',
    version: 1,
  },
  {
    id: 'dr-002',
    projectId: 'proj-active-001',
    reportDate: '2026-03-24',
    taskId: 'tsk-002',
    taskTitle: 'First Floor Formwork Staging',
    constructionStage: 'First Floor Slab',
    weather: 'Heavy Rain',
    delayHours: 2.5,
    headcount: 16,
    workSummary:
      'Staging erection suspended from 11:30 AM to 02:00 PM due to heavy monsoon downpour. Resumed afternoon.',
    quantitiesCompleted: '120 sq.m Staging',
    blockerNotes: 'Heavy rain created slippery deck conditions; work paused under safety protocols.',
    safetyNotes: 'Work paused during downpour. Scaffold tags verified before restart.',
    photos: [
      '/assets/images/Project 4tos/39a66ca0-9883-42e1-881c-8b81ee289f89.webp',
    ],
    pmReviewStatus: 'Returned',
    pmComment:
      'Please attach additional photo showing propping under beam junction B-14 before re-submitting.',
    submittedByName: 'Sunil Perera (Site Supervisor)',
    submittedAt: '05:45 PM',
    version: 1,
  },
];

