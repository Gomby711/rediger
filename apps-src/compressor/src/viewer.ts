export interface ViewerTransform {
  scale: number;
  x: number;
  y: number;
}

const MIN_SCALE = 0.05;
const MAX_SCALE = 16;

/**
 * Drives the pan/zoom "stage" (the element that holds the before/after
 * canvases) and the draggable vertical divider between them, matching
 * Squoosh's compare view.
 */
export class Viewer {
  private transform: ViewerTransform = { scale: 1, x: 0, y: 0 };
  private isPanning = false;
  private panStart = { x: 0, y: 0 };
  private transformStart = { x: 0, y: 0 };
  private dividerPct = 50;
  private draggingDivider = false;
  private parallaxTilt = "";
  private fitRetryTimer = 0;

  // Multi-touch pinch state
  private activePointers = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartScale = 1;
  private pinchStartMid = { x: 0, y: 0 };
  private pinchStartTransform = { x: 0, y: 0 };

  private viewport: HTMLElement;
  private stage: HTMLElement;
  private divider: HTMLElement;
  private afterLayer: HTMLElement;
  private onZoomChange: (scalePercent: number) => void;

  constructor(
    viewport: HTMLElement,
    stage: HTMLElement,
    divider: HTMLElement,
    afterLayer: HTMLElement,
    onZoomChange: (scalePercent: number) => void,
  ) {
    this.viewport = viewport;
    this.stage = stage;
    this.divider = divider;
    this.afterLayer = afterLayer;
    this.onZoomChange = onZoomChange;
    this.viewport.style.cursor = "grab";
    this.bindEvents();
    this.applyTransform();
    this.applyDivider();
  }

  resetView() {
    this.transform = { scale: 1, x: 0, y: 0 };
    this.dividerPct = 50;
    this.applyTransform();
    this.applyDivider();
  }

  fitToViewport() {
    // If the element has been removed from the DOM (e.g. new image opened), stop retrying.
    if (!this.viewport.isConnected) { clearTimeout(this.fitRetryTimer); return; }
    const vw = this.viewport.clientWidth;
    const vh = this.viewport.clientHeight;
    const iw = (this.afterLayer as HTMLCanvasElement).width || this.afterLayer.clientWidth;
    const ih = (this.afterLayer as HTMLCanvasElement).height || this.afterLayer.clientHeight;
    if (!iw || !ih || !vw || !vh) {
      // Layout not settled yet (common on mobile after a fresh innerHTML set).
      // Schedule one retry so the image is always fitted when dimensions appear.
      clearTimeout(this.fitRetryTimer);
      this.fitRetryTimer = window.setTimeout(() => this.fitToViewport(), 80);
      return;
    }
    clearTimeout(this.fitRetryTimer);
    this.fitRetryTimer = 0;
    const scale = Math.min(vw / iw, vh / ih);
    this.transform = {
      scale,
      x: (vw - iw * scale) / 2,
      y: (vh - ih * scale) / 2,
    };
    this.applyTransform();
    this.onZoomChange(Math.round(scale * 100));
  }

  setScalePercent(pct: number) {
    const rect = this.viewport.getBoundingClientRect();
    this.zoomAt(pct / 100, rect.width / 2, rect.height / 2);
  }

  setDividerPosition(pixelOffsetFromStageLeft: number) {
    const stageRect = this.stage.getBoundingClientRect();
    if (stageRect.width === 0) return;
    const pct = (pixelOffsetFromStageLeft / stageRect.width) * 100;
    this.dividerPct = Math.min(90, Math.max(10, pct));
    this.applyDivider();
  }

  private bindEvents() {
    this.viewport.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
    this.viewport.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    this.viewport.addEventListener("pointermove", (e) => this.onPointerMove(e));
    this.viewport.addEventListener("pointerup", (e) => this.onPointerUp(e));
    this.viewport.addEventListener("pointercancel", (e) => this.onPointerUp(e));

    this.divider.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      this.draggingDivider = true;
      this.divider.setPointerCapture(e.pointerId);
    });
    this.divider.addEventListener("pointermove", (e) => {
      if (!this.draggingDivider) return;
      const rect = this.viewport.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      this.dividerPct = Math.min(100, Math.max(0, pct));
      this.applyDivider();
    });
    this.divider.addEventListener("pointerup", () => {
      this.draggingDivider = false;
    });
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    const rect = this.viewport.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;
    const zoomFactor = Math.exp(-e.deltaY * 0.0015);
    const targetScale = this.transform.scale * zoomFactor;
    this.zoomAt(targetScale, cursorX, cursorY);
  }

  private zoomAt(targetScale: number, cursorX: number, cursorY: number) {
    const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, targetScale));
    const oldScale = this.transform.scale;

    // Stage-local point currently under the cursor, then re-solve x/y so
    // that same point lands back under the cursor at the new scale.
    const stagePx = (cursorX - this.transform.x) / oldScale;
    const stagePy = (cursorY - this.transform.y) / oldScale;

    this.transform.x = cursorX - stagePx * newScale;
    this.transform.y = cursorY - stagePy * newScale;
    this.transform.scale = newScale;

    this.applyTransform();
    this.onZoomChange(Math.round(this.transform.scale * 100));
  }

  private onPointerDown(e: PointerEvent) {
    this.viewport.setPointerCapture(e.pointerId);
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 2) {
      this.isPanning = false;
      this.startPinch();
    } else {
      this.isPanning = true;
      this.panStart = { x: e.clientX, y: e.clientY };
      this.transformStart = { x: this.transform.x, y: this.transform.y };
      this.viewport.style.cursor = "grabbing";
    }
  }

  private startPinch() {
    const [p1, p2] = [...this.activePointers.values()];
    this.pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
    this.pinchStartScale = this.transform.scale;
    this.pinchStartMid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    this.pinchStartTransform = { x: this.transform.x, y: this.transform.y };
  }

  private onPointerMove(e: PointerEvent) {
    if (!this.activePointers.has(e.pointerId)) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.activePointers.size === 2) {
      const [p1, p2] = [...this.activePointers.values()];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.pinchStartScale * (dist / this.pinchStartDist)));
      const rect = this.viewport.getBoundingClientRect();
      const stagePx = (this.pinchStartMid.x - rect.left - this.pinchStartTransform.x) / this.pinchStartScale;
      const stagePy = (this.pinchStartMid.y - rect.top - this.pinchStartTransform.y) / this.pinchStartScale;
      this.transform.x = (midX - rect.left) - stagePx * newScale;
      this.transform.y = (midY - rect.top) - stagePy * newScale;
      this.transform.scale = newScale;
      this.applyTransform();
      this.onZoomChange(Math.round(newScale * 100));
    } else if (this.isPanning) {
      this.transform.x = this.transformStart.x + (e.clientX - this.panStart.x);
      this.transform.y = this.transformStart.y + (e.clientY - this.panStart.y);
      this.applyTransform();
    }
  }

  private onPointerUp(e: PointerEvent) {
    this.activePointers.delete(e.pointerId);

    if (this.activePointers.size === 1) {
      // Dropped from 2 to 1 finger — restart pan from the remaining pointer
      const [remaining] = [...this.activePointers.entries()];
      this.isPanning = true;
      this.panStart = { x: remaining[1].x, y: remaining[1].y };
      this.transformStart = { x: this.transform.x, y: this.transform.y };
    } else if (this.activePointers.size === 0) {
      this.isPanning = false;
      this.viewport.style.cursor = "grab";
    }
  }

  setParallaxTilt(rotateX: number, rotateY: number) {
    this.parallaxTilt = `rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) `;
    this.applyTransform();
  }

  clearParallaxTilt() {
    this.parallaxTilt = "";
    this.applyTransform();
  }

  private applyTransform() {
    this.stage.style.transform = `${this.parallaxTilt}translate(${this.transform.x}px, ${this.transform.y}px) scale(${this.transform.scale})`;
    this.applyDivider();
  }

  private applyDivider() {
    // dividerPct is % of viewport width — the visual position of the divider line.
    this.divider.style.left = `${this.dividerPct}%`;

    const iw = (this.afterLayer as HTMLCanvasElement).width || this.afterLayer.clientWidth;
    const vw = this.viewport.clientWidth;
    if (iw > 0 && vw > 0 && this.transform.scale > 0) {
      // Stage is position:absolute top:0 left:0, so canvas left in viewport = tx.
      // Convert the viewport-px divider position to canvas-local %
      // so the clip path exactly follows the divider line.
      const dividerViewportPx = this.dividerPct / 100 * vw;
      const canvasLeftInViewport = this.transform.x;
      const canvasRenderedWidth = iw * this.transform.scale;
      const clipPct = (dividerViewportPx - canvasLeftInViewport) / canvasRenderedWidth * 100;
      this.afterLayer.style.clipPath = `inset(0 0 0 ${Math.max(0, Math.min(100, clipPct))}%)`;
    } else {
      this.afterLayer.style.clipPath = `inset(0 0 0 ${this.dividerPct}%)`;
    }
  }
}
