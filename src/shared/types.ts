export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MonitorInfo {
  id: number;
  bounds: Region;
  scaleFactor: number;
  isPrimary: boolean;
}

export type CaptureMode = 'screenshot' | 'gif';

export interface Point {
  x: number;
  y: number;
}

export type AnnotationItem =
  | { type: 'arrow'; from: Point; to: Point; color: string; strokeWidth: number }
  | { type: 'text'; position: Point; content: string; color: string; fontSize: number };

export interface CaptureResult {
  region: Region;
  monitorId: number;
  annotations: AnnotationItem[];
  mode: CaptureMode;
}

export interface GifOptions {
  fps: number;
  maxDuration: number;
  quality: number;
  outputPath: string;
}

export interface AppConfig {
  hotkeys: {
    screenshot: string;
    gifRecord: string;
  };
  output: {
    directory: string;
    copyToClipboard: boolean;
  };
  gif: {
    fps: number;
    maxDuration: number;
    quality: number;
  };
  annotation: {
    defaultColor: string;
    arrowStrokeWidth: number;
    textFontSize: number;
  };
}
