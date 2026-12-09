const JOYSTICK_MAX_RADIUS = 38;
const JOYSTICK_DEADZONE = 0.12;
const TAP_MAX_TRAVEL_PX = 10;
const TAP_MAX_DURATION_MS = 280;

export class MobileTouchController {
  private readonly joystickEl: HTMLElement;
  private readonly knobEl: HTMLElement;
  private readonly lookSurface: HTMLElement;

  private readonly onMoveAxis: (right: number, forward: number) => void;
  private readonly onLookDelta: (deltaX: number, deltaY: number) => void;
  private readonly onTap: (clientX: number, clientY: number) => void;

  private active = false;
  private joystickPointerId: number | null = null;
  private lookPointerId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;
  private lookStartTime = 0;
  private lookTotalDrag = 0;

  constructor(options: {
    joystickEl: HTMLElement;
    knobEl: HTMLElement;
    lookSurface: HTMLElement;
    onMoveAxis: (right: number, forward: number) => void;
    onLookDelta: (deltaX: number, deltaY: number) => void;
    onTap: (clientX: number, clientY: number) => void;
  }) {
    this.joystickEl = options.joystickEl;
    this.knobEl = options.knobEl;
    this.lookSurface = options.lookSurface;
    this.onMoveAxis = options.onMoveAxis;
    this.onLookDelta = options.onLookDelta;
    this.onTap = options.onTap;

    this.joystickEl.addEventListener('pointerdown', this.handleJoystickDown);
    this.joystickEl.addEventListener('pointermove', this.handleJoystickMove);
    this.joystickEl.addEventListener('pointerup', this.handleJoystickUp);
    this.joystickEl.addEventListener('pointercancel', this.handleJoystickUp);

    this.lookSurface.addEventListener('pointerdown', this.handleLookDown);
    window.addEventListener('pointermove', this.handleLookMove);
    window.addEventListener('pointerup', this.handleLookUp);
    window.addEventListener('pointercancel', this.handleLookCancel);
    window.addEventListener('blur', this.resetAll);
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    this.joystickEl.classList.toggle('is-hidden', !isActive);
    if (!isActive) {
      this.resetAll();
    }
  }

  public dispose(): void {
    this.joystickEl.removeEventListener('pointerdown', this.handleJoystickDown);
    this.joystickEl.removeEventListener('pointermove', this.handleJoystickMove);
    this.joystickEl.removeEventListener('pointerup', this.handleJoystickUp);
    this.joystickEl.removeEventListener('pointercancel', this.handleJoystickUp);

    this.lookSurface.removeEventListener('pointerdown', this.handleLookDown);
    window.removeEventListener('pointermove', this.handleLookMove);
    window.removeEventListener('pointerup', this.handleLookUp);
    window.removeEventListener('pointercancel', this.handleLookCancel);
    window.removeEventListener('blur', this.resetAll);
  }

  private readonly resetAll = (): void => {
    this.joystickPointerId = null;
    this.lookPointerId = null;
    this.knobEl.style.transform = 'translate3d(0px, 0px, 0)';
    this.onMoveAxis(0, 0);
  };

  private readonly handleJoystickDown = (event: PointerEvent): void => {
    if (!this.active || this.joystickPointerId !== null) return;
    event.stopPropagation();
    this.joystickPointerId = event.pointerId;
    try {
      this.joystickEl.setPointerCapture(event.pointerId);
    } catch {
      // Abaikan jika browser tidak mendukung pointer capture sintetis
    }
    this.updateJoystickFromClient(event.clientX, event.clientY);
  };

  private readonly handleJoystickMove = (event: PointerEvent): void => {
    if (!this.active || event.pointerId !== this.joystickPointerId) return;
    event.stopPropagation();
    this.updateJoystickFromClient(event.clientX, event.clientY);
  };

  private readonly handleJoystickUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.joystickPointerId) return;
    event.stopPropagation();
    this.joystickPointerId = null;
    this.knobEl.style.transform = 'translate3d(0px, 0px, 0)';
    this.onMoveAxis(0, 0);
  };

  private updateJoystickFromClient(clientX: number, clientY: number): void {
    const rect = this.joystickEl.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);

    if (dist > JOYSTICK_MAX_RADIUS) {
      const scale = JOYSTICK_MAX_RADIUS / dist;
      dx *= scale;
      dy *= scale;
    }

    this.knobEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;

    const normX = dx / JOYSTICK_MAX_RADIUS;
    const normY = -dy / JOYSTICK_MAX_RADIUS; // Geser ke atas (-dy) = maju (+forward)
    const mag = Math.hypot(normX, normY);

    if (mag < JOYSTICK_DEADZONE) {
      this.onMoveAxis(0, 0);
      return;
    }

    const rescaled = Math.min(1, (mag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE));
    this.onMoveAxis((normX / mag) * rescaled, (normY / mag) * rescaled);
  }

  private readonly handleLookDown = (event: PointerEvent): void => {
    if (!this.active || this.lookPointerId !== null) return;
    if (event.pointerId === this.joystickPointerId) return;
    this.lookPointerId = event.pointerId;
    this.lookLastX = event.clientX;
    this.lookLastY = event.clientY;
    this.lookStartTime = performance.now();
    this.lookTotalDrag = 0;
  };

  private readonly handleLookMove = (event: PointerEvent): void => {
    if (!this.active || event.pointerId !== this.lookPointerId) return;
    const dx = event.clientX - this.lookLastX;
    const dy = event.clientY - this.lookLastY;
    this.lookLastX = event.clientX;
    this.lookLastY = event.clientY;
    this.lookTotalDrag += Math.hypot(dx, dy);
    this.onLookDelta(dx, dy);
  };

  private readonly handleLookUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.lookPointerId) return;
    const elapsed = performance.now() - this.lookStartTime;
    const isTap = this.lookTotalDrag <= TAP_MAX_TRAVEL_PX && elapsed <= TAP_MAX_DURATION_MS;
    this.lookPointerId = null;

    if (this.active && isTap) {
      this.onTap(event.clientX, event.clientY);
    }
  };

  private readonly handleLookCancel = (event: PointerEvent): void => {
    if (event.pointerId === this.lookPointerId) {
      this.lookPointerId = null;
    }
  };
}
