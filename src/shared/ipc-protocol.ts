import type { Region, AnnotationItem, CaptureMode } from './types';

export interface OverlayInitMessage {
  type: 'init';
  screenshotDataUrl: string;
  monitorId: number;
  scaleFactor: number;
  mode: CaptureMode;
}

export interface SelectionDoneMessage {
  type: 'selection-done';
  region: Region;
  monitorId: number;
  annotations: AnnotationItem[];
}

export interface SelectionCancelMessage {
  type: 'selection-cancel';
}

export type MainToOverlayMessage = OverlayInitMessage;
export type OverlayToMainMessage = SelectionDoneMessage | SelectionCancelMessage;
