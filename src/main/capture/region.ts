import type { Region } from '../../shared/types';

export function normalizeRegion(
  startX: number,
  startY: number,
  endX: number,
  endY: number
): Region {
  return {
    x: Math.min(startX, endX),
    y: Math.min(startY, endY),
    width: Math.abs(endX - startX),
    height: Math.abs(endY - startY),
  };
}

export function scaleRegion(region: Region, scaleFactor: number): Region {
  return {
    x: Math.round(region.x * scaleFactor),
    y: Math.round(region.y * scaleFactor),
    width: Math.round(region.width * scaleFactor),
    height: Math.round(region.height * scaleFactor),
  };
}

export function isValidRegion(region: Region): boolean {
  return region.width > 0 && region.height > 0;
}
