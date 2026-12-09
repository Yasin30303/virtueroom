import { getPresetLabel } from '../core/EnvironmentManager';
import type { LoadProgressInfo, TimeMode, TimePreset } from '../types/room';

const MB_DIVISOR = 1024 * 1024;

export function detectMobileMode(): boolean {
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 900;
}

function formatLocalClock(date: Date): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);

  const tzOffsetMin = -date.getTimezoneOffset();
  if (tzOffsetMin === 420) return `${time} WIB`;
  if (tzOffsetMin === 480) return `${time} WITA`;
  if (tzOffsetMin === 540) return `${time} WIT`;

  const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(date);
  const tz = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  return tz ? `${time} ${tz}` : time;
}

export class HudManager {
  private readonly startOverlay = this.requireEl<HTMLElement>('start-overlay');
  private readonly overlayKicker = this.requireEl<HTMLElement>('overlay-kicker');
  private readonly overlayTitle = this.requireEl<HTMLElement>('overlay-title');
  private readonly overlayDesc = this.requireEl<HTMLElement>('overlay-desc');
  private readonly overlayHint = this.requireEl<HTMLElement>('overlay-hint');
  private readonly loadingBlock = this.requireEl<HTMLElement>('loading-block');
  private readonly loadingStatus = this.requireEl<HTMLElement>('loading-status');
  private readonly loadingPercent = this.requireEl<HTMLElement>('loading-percent');
  private readonly loadingFill = this.requireEl<HTMLElement>('loading-fill');
  private readonly loadingProgressBar = this.requireEl<HTMLElement>('loading-progressbar');
  private readonly btnStartTour = this.requireEl<HTMLButtonElement>('btn-start-tour');
  private readonly btnOverlayReset = this.requireEl<HTMLButtonElement>('btn-overlay-reset');
  private readonly btnResetPos = this.requireEl<HTMLButtonElement>('btn-reset-pos');

  private readonly crosshairWrap = this.requireEl<HTMLElement>('crosshair-wrap');
  private readonly crosshairDot = this.requireEl<HTMLElement>('crosshair-dot');
  private readonly crosshairLabel = this.requireEl<HTMLButtonElement>('crosshair-label');
  private readonly timeStatus = this.requireEl<HTMLElement>('time-status');
  private readonly timePills = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-time-mode]'));
  private readonly toastBanner = this.requireEl<HTMLElement>('toast-banner');

  public readonly mobileJoystick = this.requireEl<HTMLElement>('mobile-joystick');
  public readonly joystickKnob = this.requireEl<HTMLElement>('joystick-knob');

  private toastTimerId: number | null = null;
  private hasStartedOnce = false;
  private mobileMode = false;

  constructor() {
    this.syncMobileMode(detectMobileMode());
  }

  public isMobileMode(): boolean {
    return this.mobileMode;
  }

  public syncMobileMode(isMobile: boolean): void {
    this.mobileMode = isMobile;
    document.body.classList.toggle('is-mobile', isMobile);
    if (!this.hasStartedOnce) {
      this.refreshHintText(false);
    }
  }

  public bindActions(handlers: {
    onStartTour: () => void;
    onResetPosition: () => void;
    onSelectTimeMode: (mode: TimeMode) => void;
    onTapPromptLabel: () => void;
  }): void {
    this.btnStartTour.addEventListener('click', handlers.onStartTour);
    this.btnOverlayReset.addEventListener('click', handlers.onResetPosition);
    this.btnResetPos.addEventListener('click', handlers.onResetPosition);
    this.crosshairLabel.addEventListener('click', (event) => {
      event.stopPropagation();
      handlers.onTapPromptLabel();
    });

    for (const pill of this.timePills) {
      pill.addEventListener('click', () => {
        const mode = pill.dataset.timeMode as TimeMode | undefined;
        if (mode) {
          handlers.onSelectTimeMode(mode);
        }
      });
    }
  }

  public setLoadProgress(info: LoadProgressInfo): void {
    const clamped = Math.min(100, Math.max(0, info.percent));
    this.loadingFill.style.width = `${clamped}%`;
    this.loadingPercent.textContent = `${clamped}%`;
    this.loadingProgressBar.setAttribute('aria-valuenow', String(clamped));

    if (info.phase === 'downloading') {
      const loadedMb = (info.loadedBytes / MB_DIVISOR).toFixed(1);
      const totalMb = (info.totalBytes / MB_DIVISOR).toFixed(1);
      this.loadingStatus.textContent = `Downloading 3D model (${loadedMb} / ${totalMb} MB)...`;
    } else if (info.phase === 'decoding') {
      this.loadingStatus.textContent = 'Decoding Draco geometry & textures...';
    } else if (info.phase === 'environment') {
      this.loadingStatus.textContent = 'Preparing 360° sky lighting...';
    } else {
      this.loadingStatus.textContent = 'Room ready to explore.';
    }
  }

  public setReady(): void {
    this.setLoadProgress({
      percent: 100,
      loadedBytes: 1,
      totalBytes: 1,
      phase: 'ready',
    });
    this.btnStartTour.disabled = false;
    this.btnStartTour.textContent = 'Start Tour';
  }

  public setLoadError(message: string): void {
    this.loadingStatus.textContent = message;
    this.loadingPercent.textContent = 'Error';
    this.btnStartTour.disabled = true;
    this.btnStartTour.textContent = 'Load Failed';
  }

  public setTourActive(active: boolean): void {
    if (active) {
      this.hasStartedOnce = true;
      this.startOverlay.classList.add('is-hidden');
      this.crosshairWrap.classList.remove('is-hidden');
      return;
    }

    this.crosshairWrap.classList.add('is-hidden');
    this.setInteractionPrompt(null);

    if (this.hasStartedOnce) {
      this.overlayKicker.textContent = '3D Virtual Tour · Paused';
      this.overlayTitle.textContent = 'Navigation Paused';
      this.overlayDesc.textContent =
        'Cursor unlocked. Switch sky atmosphere presets in the top-right corner, reset your position, or resume exploring.';
      this.loadingBlock.classList.add('is-hidden');
      this.btnStartTour.textContent = 'Resume Tour';
      this.refreshHintText(true);
      this.btnOverlayReset.classList.remove('is-hidden');
    }

    this.startOverlay.classList.remove('is-hidden');
  }

  public setInteractionPrompt(promptText: string | null): void {
    if (promptText) {
      this.crosshairDot.classList.add('is-interactive');
      this.crosshairLabel.textContent = promptText;
      this.crosshairLabel.classList.remove('is-hidden');
    } else {
      this.crosshairDot.classList.remove('is-interactive');
      this.crosshairLabel.textContent = '';
      this.crosshairLabel.classList.add('is-hidden');
    }
  }

  public updateTimeWidget(mode: TimeMode, activePreset: TimePreset): void {
    for (const pill of this.timePills) {
      const isSelected = pill.dataset.timeMode === mode;
      pill.classList.toggle('is-active', isSelected);
      pill.setAttribute('aria-pressed', String(isSelected));
    }

    const presetLabel = getPresetLabel(activePreset);
    const clock = formatLocalClock(new Date());
    if (mode === 'auto') {
      this.timeStatus.textContent = `Auto · ${presetLabel} · ${clock}`;
    } else {
      this.timeStatus.textContent = `Manual · ${presetLabel} · ${clock}`;
    }
  }

  public showToast(message: string): void {
    this.toastBanner.textContent = message;
    this.toastBanner.classList.remove('is-hidden');

    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
    }
    this.toastTimerId = window.setTimeout(() => {
      this.toastBanner.classList.add('is-hidden');
      this.toastTimerId = null;
    }, 2600);
  }

  private refreshHintText(isPaused: boolean): void {
    if (this.mobileMode) {
      this.overlayHint.textContent =
        'Use the left analog stick to move, drag the screen to look around, and tap doors or switches to interact.';
      return;
    }

    const escBadge = document.createElement('kbd');
    escBadge.textContent = 'ESC';

    if (isPaused) {
      this.overlayHint.replaceChildren(
        'Click ',
        Object.assign(document.createElement('strong'), { textContent: 'Resume Tour' }),
        ' to lock your cursor again. Press ',
        escBadge,
        ' anytime to pause navigation.'
      );
    } else {
      this.overlayHint.replaceChildren(
        'Click ',
        Object.assign(document.createElement('strong'), { textContent: 'Start Tour' }),
        ' to lock your cursor and walk around. Press ',
        escBadge,
        ' anytime to change sky mode or reset position.'
      );
    }
  }

  private requireEl<T extends HTMLElement>(id: string): T {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`UI element "#${id}" was not found in the DOM.`);
    }
    return el as T;
  }
}
