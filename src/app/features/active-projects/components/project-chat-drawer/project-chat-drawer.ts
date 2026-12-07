/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — Project Communication Drawer Component (CON-SCR-017)
 */

import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateTime } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import {
  ChatChannel,
  ChatMessage,
  ChatReadLang,
} from '../../../../shared/models/communication.model';
import { CommunicationService } from '../../../../shared/services/communication.service';

@Component({
  selector: 'app-project-chat-drawer',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent, TranslatePipe],
  templateUrl: './project-chat-drawer.html',
  styleUrls: ['./project-chat-drawer.scss'],
})
export class ProjectChatDrawerComponent {
  public readonly comms = inject(CommunicationService);
  public readonly auth = inject(AuthContextService);
  private readonly i18n = inject(I18nService);

  // Inputs
  public readonly projectId = input.required<string>();
  public readonly isOpen = input<boolean>(false);
  public readonly projectTitle = input<string>('Active Construction Site');
  public readonly ownerName = input<string>('Client Owner');

  // Outputs
  public readonly closeDrawer = output<void>();

  // State Signals
  public readonly selectedChannel = signal<ChatChannel>('OwnerContractor');
  public readonly readLang = signal<ChatReadLang>('Original');
  public readonly draftText = signal<string>('');
  public readonly errorMessage = signal<string>('');
  public readonly isRecordingVoice = signal<boolean>(false);
  public readonly isSending = signal<boolean>(false);

  public readonly readLangs: ChatReadLang[] = ['Original', 'EN', 'தமிழ்', 'සිංහල'];

  // Role computed
  public readonly isPm = computed(() => this.auth.isPM());
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());

  // Active channel enforcing permissions
  public readonly activeChannel = computed<ChatChannel>(() => {
    // Site supervisor can NEVER view or access OwnerContractor
    if (!this.isPm()) {
      return 'InternalTeam';
    }
    return this.selectedChannel();
  });

  // Filtered message history
  public readonly messages = computed<ChatMessage[]>(() => {
    const pid = this.projectId();
    const chan = this.activeChannel();
    return this.comms.getProjectMessages(pid, chan);
  });

  public selectChannel(channel: ChatChannel): void {
    if (channel === 'OwnerContractor' && !this.isPm()) {
      return;
    }
    this.selectedChannel.set(channel);
    this.errorMessage.set('');
  }

  public setReadLang(lang: ChatReadLang): void {
    this.readLang.set(lang);
    if (lang === 'Original') return;
    const pid = this.projectId();
    for (const msg of this.messages()) {
      this.comms.translateMessageWithAi?.(pid, msg, lang);
    }
  }

  public onClose(): void {
    this.errorMessage.set('');
    this.closeDrawer.emit();
  }

  public toggleVoice(): void {
    const nextState = !this.isRecordingVoice();
    this.isRecordingVoice.set(nextState);

    if (!nextState) {
      // Stopped voice recording - populate sample transcription if empty
      if (!this.draftText().trim()) {
        const sampleVoice =
          this.activeChannel() === 'OwnerContractor'
            ? 'Ground floor columns reinforcement inspection passed by structural consultant.'
            : 'Muster completed with 18 workers. Ready-mix truck arrives at 14:00.';
        this.draftText.set(sampleVoice);
      }
    }
  }

  public formalizeDraft(): void {
    const text = this.draftText().trim();
    if (!text) {
      this.errorMessage.set(this.i18n.t('workspace.errFormalizeEmpty'));
      return;
    }

    this.errorMessage.set('');
    const formalized = this.comms.formalizeDraft(text, this.activeChannel());
    // Invariant: Human review required; does NOT auto-send
    this.draftText.set(formalized);
    this.comms.formalizeDraftWithAi?.(this.projectId(), text, this.activeChannel(), (aiFormalized) => {
      this.draftText.set(aiFormalized);
    });
  }

  public onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  public sendMessage(): void {
    this.errorMessage.set('');
    const text = this.draftText().trim();
    if (!text) {
      this.errorMessage.set(this.i18n.t('workspace.errMessageEmpty'));
      return;
    }

    this.isSending.set(true);

    const result = this.comms.sendMessage({
      projectId: this.projectId(),
      channel: this.activeChannel(),
      text,
    });

    this.isSending.set(false);

    if (result.ok) {
      this.draftText.set('');
    } else {
      this.errorMessage.set(result.error || this.i18n.t('workspace.errSendFailed'));
    }
  }

  public getTranslation(msg: ChatMessage): string {
    return this.comms.translateMessage(msg, this.readLang());
  }

  public formatTime(iso: string): string {
    return formatDateTime(iso);
  }

  public trackByMsgId(_index: number, msg: ChatMessage): string {
    return msg.id;
  }
}
