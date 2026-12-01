import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { ImageUploadDropzoneComponent } from '../../../../shared/components/image-upload-dropzone/image-upload-dropzone';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project, ProjectTask } from '../../../../shared/models/project.model';
import {
  DailySiteReportRecord,
  TrilingualVoiceLang,
  WeatherCondition,
} from '../../models/daily-report.model';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';

export interface ParsedVoiceDailyLog {
  workSummary: string;
  quantitiesCompleted: string;
  weather: WeatherCondition;
  delayHours: number;
  crewSummary: string;
  materialsMentioned: string;
  originalTranscript: string;
}

@Component({
  selector: 'app-supervisor-daily-reports',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    StateFeedbackComponent,
    ImageUploadDropzoneComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-daily-reports.html',
  styleUrls: ['./supervisor-daily-reports.scss'],
})
export class SupervisorDailyReportsComponent implements OnInit {
  public readonly authService = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);

  public readonly lockedProjectId = input<string | null>(null);

  // Form Model
  public readonly selectedProjId = signal<string>('');
  public readonly reportDate = signal<string>(new Date().toISOString().split('T')[0]);
  public readonly selectedTaskId = signal<string>('');
  public readonly constructionStage = signal<string>('Ground Floor Structure');
  public readonly workSummary = signal<string>('');
  public readonly quantitiesCompleted = signal<string>('');
  public readonly weather = signal<WeatherCondition>('Clear');
  public readonly delayHours = signal<number>(0);
  public readonly blockerNotes = signal<string>('');
  public readonly safetyNotes = signal<string>('');
  public readonly photos = signal<string[]>([]);

  // Trilingual Voice-to-Log UI Bridge State
  public readonly voiceLanguages: TrilingualVoiceLang[] = ['தமிழ்', 'සිංහල', 'EN'];
  public readonly voiceLang = signal<TrilingualVoiceLang>('தமிழ்');
  public readonly voiceSpokenText = signal<string>('');
  public readonly isRecordingVoice = signal<boolean>(false);
  public readonly lastParsedVoice = signal<ParsedVoiceDailyLog | null>(null);

  // Notifications
  public readonly errorMessage = signal<string | null>(null);
  public readonly successMessage = signal<string | null>(null);
  public readonly draftSavedMessage = signal<string | null>(null);

  public readonly assignedProjects = computed<Project[]>(() => {
    return this.projectsService.projects().filter((p) => this.authService.hasProjectAccess(p.id));
  });

  public readonly effectiveProjId = computed<string>(() => {
    const locked = this.lockedProjectId();
    if (locked) return locked;
    const selected = this.selectedProjId();
    if (selected) return selected;
    return this.assignedProjects()[0]?.id || 'proj-active-001';
  });

  public readonly projectTasks = computed<ProjectTask[]>(() => {
    return this.opsService.tasks().filter((t) => t.projectId === this.effectiveProjId());
  });

  public readonly reports = computed<DailySiteReportRecord[]>(() => {
    return this.opsService.getDailyReports(this.effectiveProjId());
  });

  public readonly isOnline = computed<boolean>(() => {
    return this.opsService.isOnline();
  });

  ngOnInit(): void {
    const siteParam = this.route.snapshot.queryParamMap.get('site');
    if (siteParam) {
      this.selectedProjId.set(siteParam);
    } else if (this.assignedProjects().length > 0) {
      this.selectedProjId.set(this.assignedProjects()[0].id);
    }

    const initialProj = this.lockedProjectId() || this.selectedProjId();
    if (initialProj) {
      this.opsService.loadProjectOperations(initialProj);
    }

    this.projectsService.loadProjects().subscribe((list) => {
      const user = this.authService.currentUser();
      const assignedIds = new Set(user?.assignedProjectIds || []);
      const accessible = list.filter((p) => assignedIds.size === 0 || assignedIds.has(p.id));
      const pid = this.lockedProjectId() || this.selectedProjId() || accessible[0]?.id;
      if (pid && !this.selectedProjId()) {
        this.selectedProjId.set(pid);
      }
      if (pid) {
        this.opsService.loadProjectOperations(pid);
      }
    });

    this.checkAndRestoreDraft();
  }

  onProjectChange(projectId: string): void {
    this.selectedProjId.set(projectId);
    if (projectId) {
      this.opsService.loadProjectOperations(projectId);
    }
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.checkAndRestoreDraft();
  }

  onDateChange(date: string): void {
    this.reportDate.set(date);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.checkAndRestoreDraft();
  }

  voicePlaceholder(): string {
    const lang = this.voiceLang();
    if (lang === 'தமிழ்') {
      return 'தமிழ் voice note: இன்றைய வேலை நிலவரம் (8 தச்சர், 6 மேசன், தூண் கான்கிரீட் நிறைவு)...';
    }
    if (lang === 'සිංහල') {
      return 'සිංහල voice note: අද දවසේ වැඩ (වඩු කාර්මිකයන් 8ක්, මේසන්වරු 6ක්, කොලම් කොන්ක්‍රීට්)...';
    }
    return 'EN voice note: Speak or type daily progress update (8 carpenters, 6 masons)...';
  }

  toggleVoiceRecording(): void {
    const next = !this.isRecordingVoice();
    this.isRecordingVoice.set(next);

    if (!next) {
      // Finished recording simulation: If transcript empty, supply realistic language sample
      if (!this.voiceSpokenText().trim()) {
        const lang = this.voiceLang();
        if (lang === 'தமிழ்') {
          this.voiceSpokenText.set(
            'இன்று காலை 8:00 மணிக்கு கிரவுண்ட் ஃப்ளோர் தூண்கள் C1 முதல் C8 வரை கான்கிரீட் போடப்பட்டது. 14 பேர் வேலை செய்தனர். மழை இல்லை.',
          );
        } else if (lang === 'සිංහල') {
          this.voiceSpokenText.set(
            'අද උදෑසන 8:00 ට බිම් මහලේ කොලම් C1 සිට C8 දක්වා කොන්ක්‍රීට් දැමීම අවසන් විය. කම්කරුවන් 14ක් වැඩ කළා. වර්ෂාව නැත.',
          );
        } else {
          this.voiceSpokenText.set(
            'Poured ground floor columns C1 to C8 with ready-mix concrete batch 4. 14 workers on site. Clear weather, no delays.',
          );
        }
      }
      this.applyTrilingualVoiceLog();
    }
  }

  applyTrilingualVoiceLog(): void {
    const text = this.voiceSpokenText().trim();
    if (!text) return;

    // Simulate structured extraction decoupled from AI backend
    const parsed: ParsedVoiceDailyLog = {
      workSummary: text,
      quantitiesCompleted: '8 Columns C1-C8 (Ready-Mix Grade 30)',
      weather: text.includes('மழை') || text.includes('rain') ? 'Heavy Rain' : 'Clear',
      delayHours: text.includes('delay') || text.includes('ප්‍රමාද') ? 2 : 0,
      crewSummary: '14 Workers (4 Masons, 6 Steel Fixers, 4 Helpers)',
      materialsMentioned: 'Ready-Mix Concrete Grade 30, T16 Rebar, Formwork Plywood',
      originalTranscript: text,
    };

    this.workSummary.set(parsed.workSummary);
    this.quantitiesCompleted.set(parsed.quantitiesCompleted);
    this.weather.set(parsed.weather);
    this.delayHours.set(parsed.delayHours);
    this.lastParsedVoice.set(parsed);
  }

  onPhotosChange(urls: string[]): void {
    this.photos.set(urls);
    this.saveDraft();
  }

  saveDraft(): void {
    this.opsService.saveReportDraft(this.effectiveProjId(), this.reportDate(), {
      projectId: this.effectiveProjId(),
      reportDate: this.reportDate(),
      taskId: this.selectedTaskId() || undefined,
      constructionStage: this.constructionStage(),
      workSummary: this.workSummary(),
      quantitiesCompleted: this.quantitiesCompleted(),
      weather: this.weather(),
      delayHours: this.delayHours(),
      blockerNotes: this.blockerNotes() || undefined,
      safetyNotes: this.safetyNotes() || undefined,
      photos: this.photos(),
    });

    this.draftSavedMessage.set(this.i18n.t('supReports.msgDraftSaved'));
    setTimeout(() => {
      this.draftSavedMessage.set(null);
    }, 2500);
  }

  submitReport(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const summary = this.workSummary().trim();
    if (!summary) {
      this.errorMessage.set(this.i18n.t('supReports.errSummaryRequired'));
      return;
    }

    try {
      const supervisorName =
        this.authService.currentUser()?.fullName || 'Sunil Perera (Site Supervisor)';
      const selectedTask = this.projectTasks().find((t) => t.id === this.selectedTaskId());

      this.opsService.submitDailyReport(this.effectiveProjId(), {
        projectId: this.effectiveProjId(),
        reportDate: this.reportDate(),
        taskId: this.selectedTaskId() || undefined,
        taskTitle: selectedTask?.title,
        constructionStage: this.constructionStage(),
        weather: this.weather(),
        delayHours: Number(this.delayHours()) || 0,
        headcount: 14,
        workSummary: summary,
        quantitiesCompleted:
          this.quantitiesCompleted().trim() || this.i18n.t('supReports.defaultQtyFallback'),
        blockerNotes: this.blockerNotes().trim() || undefined,
        safetyNotes: this.safetyNotes().trim() || undefined,
        photos: this.photos(),
        voiceLogTranscript: this.voiceSpokenText().trim() || undefined,
        voiceLanguage: this.voiceLang(),
        submittedByName: supervisorName,
      });

      this.successMessage.set(
        this.i18n.t('supReports.msgSubmitSuccess', { date: this.reportDate() }),
      );
      this.resetForm();
    } catch (err: any) {
      this.errorMessage.set(err.message || this.i18n.t('supReports.errSubmitFailed'));
    }
  }

  editReturnedReport(report: DailySiteReportRecord): void {
    this.reportDate.set(report.reportDate);
    this.selectedTaskId.set(report.taskId || '');
    this.constructionStage.set(report.constructionStage || 'Ground Floor Structure');
    this.workSummary.set(report.workSummary);
    this.quantitiesCompleted.set(report.quantitiesCompleted);
    this.weather.set(report.weather);
    this.delayHours.set(report.delayHours);
    this.blockerNotes.set(report.blockerNotes || '');
    this.safetyNotes.set(report.safetyNotes || '');
    this.photos.set([...report.photos]);

    this.errorMessage.set(null);
    this.successMessage.set(
      this.i18n.t('supReports.msgLoadedReturned', { date: report.reportDate }),
    );
  }

  private resetForm(): void {
    this.workSummary.set('');
    this.quantitiesCompleted.set('');
    this.delayHours.set(0);
    this.blockerNotes.set('');
    this.safetyNotes.set('');
    this.photos.set([]);
    this.voiceSpokenText.set('');
    this.lastParsedVoice.set(null);
  }

  private checkAndRestoreDraft(): void {
    const draft = this.opsService.getReportDraft(this.effectiveProjId(), this.reportDate());
    if (draft && !this.workSummary()) {
      if (draft.workSummary) this.workSummary.set(draft.workSummary);
      if (draft.quantitiesCompleted) this.quantitiesCompleted.set(draft.quantitiesCompleted);
      if (draft.weather) this.weather.set(draft.weather);
      if (draft.delayHours !== undefined) this.delayHours.set(draft.delayHours);
      if (draft.blockerNotes) this.blockerNotes.set(draft.blockerNotes);
      if (draft.safetyNotes) this.safetyNotes.set(draft.safetyNotes);
      if (draft.photos) this.photos.set([...draft.photos]);
    }
  }
}
