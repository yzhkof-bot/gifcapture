import { screen } from 'electron';
import type { MonitorInfo } from '../../shared/types';

export function getAllMonitors(): MonitorInfo[] {
  const displays = screen.getAllDisplays();
  const primary = screen.getPrimaryDisplay();

  return displays.map((d) => ({
    id: d.id,
    bounds: {
      x: d.bounds.x,
      y: d.bounds.y,
      width: d.bounds.width,
      height: d.bounds.height,
    },
    scaleFactor: d.scaleFactor,
    isPrimary: d.id === primary.id,
  }));
}

export function getMonitorAtPoint(x: number, y: number): MonitorInfo | undefined {
  return getAllMonitors().find((m) => {
    const { bounds } = m;
    return (
      x >= bounds.x &&
      x < bounds.x + bounds.width &&
      y >= bounds.y &&
      y < bounds.y + bounds.height
    );
  });
}

export function screenToPixel(
  screenX: number,
  screenY: number,
  monitor: MonitorInfo
): { x: number; y: number } {
  return {
    x: Math.round((screenX - monitor.bounds.x) * monitor.scaleFactor),
    y: Math.round((screenY - monitor.bounds.y) * monitor.scaleFactor),
  };
}
