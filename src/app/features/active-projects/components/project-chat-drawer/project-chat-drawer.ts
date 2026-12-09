/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-17 — Project Communication Drawer Component (CON-SCR-017)
 */

import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, OnDestroy, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateTime } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import {
  ChatChannel,
  ChatMessage,
} from '../../../../shared/models/communication.model';
import { CommunicationService } from '../../../../shared/services/communication.service';

@Component({
  selector: 'app-project-chat-drawer',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent, TranslatePipe],
  templateUrl: './project-chat-drawer.html',
  styleUrls: ['./project-chat-drawer.scss'],
})
export class ProjectChatDrawerComponent implements OnDestroy {
  public readonly comms = inject(CommunicationService);
  public readonly auth = inject(AuthContextService);
  private readonly i18n = inject(I18nService);
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  // Inputs
  public readonly projectId = input.required<string>();
  public readonly isOpen = input<boolean>(false);
  public readonly projectTitle = input<string>('Active Construction Site');
  public readonly ownerName = input<string>('Client Owner');

  // Outputs
  public readonly closeDrawer = output<void>();

  // State Signals
  public readonly selectedChannel = signal<ChatChannel>('OwnerContractor');
  public readonly draftText = signal<string>('');
  public readonly errorMessage = signal<string>('');
  public readonly isSending = signal<boolean>(false);
  public readonly activeError = computed(
    () => this.errorMessage() || this.comms.lastChatError?.() || '',
  );

  constructor() {
    effect(() => {
      const open = this.isOpen();
      const pid = this.projectId();
      this.clearPollTimer();
      if (open && pid) {
        this.comms.loadProjectChat?.(pid);
        this.pollTimer = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          this.comms.loadProjectChat?.(pid);
        }, 5000);
      }
    });
  }

  ngOnDestroy(): void {
    this.clearPollTimer();
  }

  private clearPollTimer(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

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
    this.dismissError();
  }

  public onClose(): void {
    this.dismissError();
    this.closeDrawer.emit();
  }

  public dismissError(): void {
    this.errorMessage.set('');
    this.comms.lastChatError?.set(null);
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

  public formatTime(iso: string): string {
    return formatDateTime(iso);
  }

  public trackByMsgId(_index: number, msg: ChatMessage): string {
    return msg.id;
  }
}
