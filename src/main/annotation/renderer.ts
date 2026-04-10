import sharp from 'sharp';
import type { AnnotationItem } from '../../shared/types';

export async function applyAnnotations(
  imageBuffer: Buffer,
  width: number,
  height: number,
  annotations: AnnotationItem[]
): Promise<Buffer> {
  if (annotations.length === 0) {
    return imageBuffer;
  }

  // Build SVG overlay for annotations
  const svgParts: string[] = [];
  svgParts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`
  );

  for (const annotation of annotations) {
    switch (annotation.type) {
      case 'arrow':
        svgParts.push(buildArrowSvg(annotation));
        break;
      case 'text':
        svgParts.push(buildTextSvg(annotation));
        break;
    }
  }

  svgParts.push('</svg>');
  const svgBuffer = Buffer.from(svgParts.join('\n'));

  return sharp(imageBuffer)
    .composite([{ input: svgBuffer, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

function buildArrowSvg(arrow: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  color: string;
  strokeWidth: number;
}): string {
  const { from, to, color, strokeWidth } = arrow;
  const headLength = 15;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);

  const arrowLeft = {
    x: to.x - headLength * Math.cos(angle - Math.PI / 6),
    y: to.y - headLength * Math.sin(angle - Math.PI / 6),
  };
  const arrowRight = {
    x: to.x - headLength * Math.cos(angle + Math.PI / 6),
    y: to.y - headLength * Math.sin(angle + Math.PI / 6),
  };

  return `
    <line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"
          stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round"/>
    <polygon points="${to.x},${to.y} ${arrowLeft.x},${arrowLeft.y} ${arrowRight.x},${arrowRight.y}"
             fill="${color}"/>
  `;
}

function buildTextSvg(text: {
  position: { x: number; y: number };
  content: string;
  color: string;
  fontSize: number;
}): string {
  const { position, content, color, fontSize } = text;
  const escaped = content
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `
    <text x="${position.x}" y="${position.y}" font-size="${fontSize}"
          fill="${color}" font-family="Arial, Helvetica, sans-serif"
          dominant-baseline="hanging">${escaped}</text>
  `;
}
