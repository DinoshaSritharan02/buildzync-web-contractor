import { DestroyRef, Injectable, inject } from '@angular/core';
import { AuthContextService } from '../auth/auth-context.service';
import { API_CONFIG } from '../http/api-config';

export interface RealtimeSyncPayload {
  topic?: string;
  projectId?: string | null;
  method?: string;
  path?: string;
  occurredAtUtc?: string;
}

interface WatcherEntry {
  topics: Set<string> | null;
  callback: () => void;
}

/**
 * State-managed real-time synchronization coordinator for Contractor & Supervisor portals.
 * - Maintains a single shared Server-Sent Events (SSE) stream to /v1/realtime/events
 * - Immediately dispatches targeted silent diff-merge refreshes on server mutations (<200ms)
 * - Falls back to gentle background polling only if SSE is temporarily disconnected
 * - Triggers an instant silent check when returning to the browser tab
 */
@Injectable({ providedIn: 'root' })
export class LiveSyncService {
  private readonly authContext = inject(AuthContextService);
  private readonly apiConfig = inject(API_CONFIG);

  private readonly watchers = new Set<WatcherEntry>();
  private eventSource: EventSource | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sseConnected = false;
  private connectedToken: string | null = null;

  watch(
    callback: () => void,
    fallbackIntervalMs = 20000,
    destroyRef?: DestroyRef,
    topics?: readonly string[],
  ): () => void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {};
    }

    let lastTriggeredAt = Date.now();
    const safeTrigger = (minGapMs = 500): void => {
      if (document.hidden || !this.authContext.isAuthenticated()) return;
      const now = Date.now();
      if (now - lastTriggeredAt < minGapMs) return;
      lastTriggeredAt = now;
      callback();
    };

    const entry: WatcherEntry = {
      topics: topics && topics.length > 0 ? new Set(topics.map((t) => t.toLowerCase())) : null,
      callback: () => safeTrigger(400),
    };
    this.watchers.add(entry);
    this.ensureSseConnection();

    // Gentle fallback poll ONLY when SSE is not connected (avoids wasted traffic while SSE is live)
    const fallbackMs = Math.max(fallbackIntervalMs, 15000);
    const timer = setInterval(() => {
      this.ensureSseConnection();
      if (!this.sseConnected) {
        safeTrigger(2000);
      }
    }, fallbackMs);

    const onVisibility = (): void => {
      if (!document.hidden) {
        this.ensureSseConnection();
        safeTrigger(1500);
      }
    };
    const onFocus = (): void => {
      this.ensureSseConnection();
      safeTrigger(1500);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    const stop = (): void => {
      this.watchers.delete(entry);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      if (this.watchers.size === 0) {
        this.closeSse();
      }
    };

    destroyRef?.onDestroy(stop);
    return stop;
  }

  private ensureSseConnection(): void {
    if (typeof EventSource === 'undefined' || this.watchers.size === 0) return;
    const token = this.authContext.accessToken();
    if (!token) {
      this.closeSse();
      return;
    }

    if (this.eventSource && this.connectedToken === token && this.eventSource.readyState !== EventSource.CLOSED) {
      return;
    }

    this.closeSse();
    const trimmedBase = this.apiConfig.baseUrl.replace(/\/+$/, '');
    const url = `${trimmedBase}/realtime/events?access_token=${encodeURIComponent(token)}`;
    this.connectedToken = token;

    try {
      const es = new EventSource(url);
      this.eventSource = es;

      es.onopen = () => {
        this.sseConnected = true;
      };

      es.addEventListener('sync', (ev: MessageEvent) => {
        this.sseConnected = true;
        let payload: RealtimeSyncPayload = {};
        try {
          payload = JSON.parse(String(ev.data || '{}')) as RealtimeSyncPayload;
        } catch {
          // Ignore malformed event payload
        }
        const topic = (payload.topic || '').toLowerCase();
        for (const watcher of this.watchers) {
          if (!watcher.topics || !topic || watcher.topics.has(topic)) {
            watcher.callback();
          }
        }
      });

      es.onerror = () => {
        this.sseConnected = false;
        this.closeSse();
        if (this.watchers.size > 0 && !this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.ensureSseConnection();
          }, 5000);
        }
      };
    } catch {
      this.sseConnected = false;
    }
  }

  private closeSse(): void {
    this.sseConnected = false;
    this.connectedToken = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {
        // Ignore close errors
      }
      this.eventSource = null;
    }
  }
}
