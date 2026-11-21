export type WeatherCondition =
  | 'Clear'
  | 'Cloudy'
  | 'Intermittent Rain'
  | 'Heavy Rain'
  | 'Stormy';

export type ReportReviewStatus =
  | 'Draft'
  | 'Submitted'
  | 'InReview'
  | 'Returned'
  | 'Published';

export type TrilingualVoiceLang = 'தமிழ்' | 'සිංහල' | 'EN';

export interface DailyReportPhoto {
  id: string;
  url: string;
  fileName: string;
  sizeBytes: number;
}

export interface DailyReportHistoryEvent {
  id: string;
  reportId: string;
  version: number;
  action: 'Submitted' | 'InReview' | 'Returned' | 'Resubmitted' | 'Published';
  actorName: string;
  actorRole: string;
  timestamp: string;
  notes?: string;
  photoCount?: number;
}

export interface DailySiteReportRecord {
  id: string;
  projectId: string;
  reportDate: string;
  taskId?: string;
  taskTitle?: string;
  constructionStage?: string;
  weather: WeatherCondition;
  delayHours: number;
  headcount: number;
  workSummary: string;
  quantitiesCompleted: string;
  blockerNotes?: string;
  safetyNotes?: string;
  photos: string[];
  voiceLogTranscript?: string;
  voiceLanguage?: TrilingualVoiceLang;
  pmReviewStatus: ReportReviewStatus;
  pmComment?: string;
  submittedByName: string;
  submittedAt?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  publishedByName?: string;
  publishedAt?: string;
  version: number;
  history?: DailyReportHistoryEvent[];
}
