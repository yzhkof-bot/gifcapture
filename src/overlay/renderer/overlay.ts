interface Point { x: number; y: number; }
interface Region { x: number; y: number; width: number; height: number; }
interface ArrowAnnotation { type: 'arrow'; from: Point; to: Point; color: string; strokeWidth: number; }
interface TextAnnotation { type: 'text'; position: Point; content: string; color: string; fontSize: number; }
type AnnotationItem = ArrowAnnotation | TextAnnotation;

declare const gifcapture: {
  onScreenshotData: (cb: (data: any) => void) => void;
  sendSelectionDone: (result: any) => void;
  sendSelectionCancel: () => void;
};

(function () {
  const canvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const sizeLabel = document.getElementById('size-label')!;
  const toolbar = document.getElementById('annotation-toolbar')!;
  const textInput = document.getElementById('text-input') as HTMLInputElement;

  let screenshot: HTMLImageElement | null = null;
  let monitorId = 0;
  let scaleFactor = 1;
  let mode: 'screenshot' | 'gif' = 'screenshot';

  // Selection state
  let selecting = false;
  let selectionDone = false;
  let startX = 0;
  let startY = 0;
  let endX = 0;
  let endY = 0;

  // Annotation state
  let annotationMode: 'none' | 'arrow' | 'text' = 'none';
  let currentColor = '#ff0000';
  let annotations: AnnotationItem[] = [];
  let drawingArrow = false;
  let arrowStart: Point = { x: 0, y: 0 };
  let arrowEnd: Point = { x: 0, y: 0 };

  // Mouse position for crosshair
  let mouseX = 0;
  let mouseY = 0;

  function initCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    ctx.scale(dpr, dpr);
  }

  function getSelection(): Region {
    const x = Math.min(startX, endX);
    const y = Math.min(startY, endY);
    return {
      x,
      y,
      width: Math.abs(endX - startX),
      height: Math.abs(endY - startY),
    };
  }

  function render() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    ctx.clearRect(0, 0, w, h);

    // Draw screenshot
    if (screenshot) {
      ctx.drawImage(screenshot, 0, 0, w, h);
    }

    // Draw dark overlay
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 0, w, h);

    if (selecting || selectionDone) {
      const sel = getSelection();

      if (sel.width > 0 && sel.height > 0) {
        // Clear the selected region to show bright original
        ctx.save();
        ctx.beginPath();
        ctx.rect(sel.x, sel.y, sel.width, sel.height);
        ctx.clip();
        if (screenshot) {
          ctx.drawImage(screenshot, 0, 0, w, h);
        }
        ctx.restore();

        // Draw selection border
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(sel.x + 0.5, sel.y + 0.5, sel.width - 1, sel.height - 1);
        ctx.setLineDash([]);

        // Size label
        const label = `${Math.round(sel.width * scaleFactor)} × ${Math.round(sel.height * scaleFactor)}`;
        sizeLabel.textContent = label;
        sizeLabel.style.display = 'block';
        sizeLabel.style.left = sel.x + 'px';
        sizeLabel.style.top = Math.max(0, sel.y - 24) + 'px';
      }
    } else {
      sizeLabel.style.display = 'none';
    }

    // Draw crosshair when not in selection done state
    if (!selectionDone) {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      // Horizontal line
      ctx.beginPath();
      ctx.moveTo(0, mouseY);
      ctx.lineTo(w, mouseY);
      ctx.stroke();
      // Vertical line
      ctx.beginPath();
      ctx.moveTo(mouseX, 0);
      ctx.lineTo(mouseX, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw annotations
    for (const ann of annotations) {
      if (ann.type === 'arrow') {
        drawArrow(ann.from, ann.to, ann.color, ann.strokeWidth);
      }
      // Text annotations are shown via the text element, already committed ones drawn here
      if (ann.type === 'text') {
        drawTextAnnotation(ann);
      }
    }

    // Draw in-progress arrow
    if (drawingArrow) {
      drawArrow(arrowStart, arrowEnd, currentColor, 3);
    }

    requestAnimationFrame(render);
  }

  function drawArrow(from: Point, to: Point, color: string, strokeWidth: number) {
    const headLength = 15;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);

    ctx.strokeStyle = color;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();

    // Arrowhead
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(to.x, to.y);
    ctx.lineTo(
      to.x - headLength * Math.cos(angle - Math.PI / 6),
      to.y - headLength * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      to.x - headLength * Math.cos(angle + Math.PI / 6),
      to.y - headLength * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  }

  function drawTextAnnotation(ann: TextAnnotation) {
    ctx.fillStyle = ann.color;
    ctx.font = `${ann.fontSize}px Arial, Helvetica, sans-serif`;
    ctx.fillText(ann.content, ann.position.x, ann.position.y + ann.fontSize);
  }

  function showToolbar() {
    const sel = getSelection();
    toolbar.style.display = 'flex';
    toolbar.style.left = sel.x + 'px';
    toolbar.style.top = sel.y + sel.height + 8 + 'px';
    document.body.style.cursor = 'default';
  }

  function confirmCapture() {
    const sel = getSelection();
    // Map annotations to be relative to the selection region
    const relativeAnnotations = annotations.map((ann): AnnotationItem => {
      if (ann.type === 'arrow') {
        return {
          ...ann,
          from: { x: ann.from.x - sel.x, y: ann.from.y - sel.y },
          to: { x: ann.to.x - sel.x, y: ann.to.y - sel.y },
        };
      } else {
        return {
          ...ann,
          position: { x: ann.position.x - sel.x, y: ann.position.y - sel.y },
        };
      }
    });

    gifcapture.sendSelectionDone({
      region: {
        x: Math.round(sel.x * scaleFactor),
        y: Math.round(sel.y * scaleFactor),
        width: Math.round(sel.width * scaleFactor),
        height: Math.round(sel.height * scaleFactor),
      },
      monitorId,
      annotations: relativeAnnotations.map((a) => {
        // Scale annotations to physical pixels
        if (a.type === 'arrow') {
          return {
            ...a,
            from: { x: Math.round(a.from.x * scaleFactor), y: Math.round(a.from.y * scaleFactor) },
            to: { x: Math.round(a.to.x * scaleFactor), y: Math.round(a.to.y * scaleFactor) },
          };
        } else {
          return {
            ...a,
            position: {
              x: Math.round(a.position.x * scaleFactor),
              y: Math.round(a.position.y * scaleFactor),
            },
            fontSize: Math.round(a.fontSize * scaleFactor),
          };
        }
      }),
      mode,
    });
  }

  // Mouse events for selection
  canvas.addEventListener('mousedown', (e) => {
    if (selectionDone) {
      // In annotation mode
      if (annotationMode === 'arrow') {
        drawingArrow = true;
        arrowStart = { x: e.clientX, y: e.clientY };
        arrowEnd = { x: e.clientX, y: e.clientY };
      } else if (annotationMode === 'text') {
        textInput.style.display = 'block';
        textInput.style.left = e.clientX + 'px';
        textInput.style.top = e.clientY + 'px';
        textInput.style.color = currentColor;
        textInput.value = '';
        textInput.focus();
      }
      return;
    }

    selecting = true;
    startX = e.clientX;
    startY = e.clientY;
    endX = e.clientX;
    endY = e.clientY;
  });

  canvas.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;

    if (selecting) {
      endX = e.clientX;
      endY = e.clientY;
    }

    if (drawingArrow) {
      arrowEnd = { x: e.clientX, y: e.clientY };
    }
  });

  canvas.addEventListener('mouseup', (e) => {
    if (drawingArrow) {
      drawingArrow = false;
      arrowEnd = { x: e.clientX, y: e.clientY };
      if (Math.abs(arrowEnd.x - arrowStart.x) > 5 || Math.abs(arrowEnd.y - arrowStart.y) > 5) {
        annotations.push({
          type: 'arrow',
          from: arrowStart,
          to: arrowEnd,
          color: currentColor,
          strokeWidth: 3,
        });
      }
      return;
    }

    if (!selecting) return;

    selecting = false;
    endX = e.clientX;
    endY = e.clientY;

    const sel = getSelection();
    if (sel.width < 5 || sel.height < 5) {
      // Too small, reset
      selectionDone = false;
      return;
    }

    selectionDone = true;

    if (mode === 'gif') {
      // For GIF mode, immediately confirm (no annotation)
      confirmCapture();
    } else {
      // For screenshot mode, show annotation toolbar
      showToolbar();
    }
  });

  // Text input handling
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const text = textInput.value.trim();
      if (text) {
        annotations.push({
          type: 'text',
          position: {
            x: parseInt(textInput.style.left),
            y: parseInt(textInput.style.top),
          },
          content: text,
          color: currentColor,
          fontSize: 16,
        });
      }
      textInput.style.display = 'none';
      textInput.value = '';
    }
    if (e.key === 'Escape') {
      textInput.style.display = 'none';
      textInput.value = '';
    }
  });

  // Toolbar buttons
  document.getElementById('btn-arrow')!.addEventListener('click', () => {
    annotationMode = 'arrow';
    document.getElementById('btn-arrow')!.classList.add('active');
    document.getElementById('btn-text')!.classList.remove('active');
    document.body.style.cursor = 'crosshair';
  });

  document.getElementById('btn-text')!.addEventListener('click', () => {
    annotationMode = 'text';
    document.getElementById('btn-text')!.classList.add('active');
    document.getElementById('btn-arrow')!.classList.remove('active');
    document.body.style.cursor = 'text';
  });

  document.getElementById('color-red')!.addEventListener('click', () => {
    currentColor = '#ff0000';
  });
  document.getElementById('color-yellow')!.addEventListener('click', () => {
    currentColor = '#ffff00';
  });
  document.getElementById('color-green')!.addEventListener('click', () => {
    currentColor = '#00ff00';
  });

  document.getElementById('btn-confirm')!.addEventListener('click', () => {
    confirmCapture();
  });

  document.getElementById('btn-cancel')!.addEventListener('click', () => {
    gifcapture.sendSelectionCancel();
  });

  // Escape to cancel
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      gifcapture.sendSelectionCancel();
    }
  });

  // Initialize
  gifcapture.onScreenshotData((data) => {
    monitorId = data.monitorId;
    scaleFactor = data.scaleFactor;
    mode = data.mode;

    const img = new Image();
    img.onload = () => {
      screenshot = img;
    };
    img.src = data.screenshotDataUrl;
  });

  initCanvas();
  render();

  window.addEventListener('resize', initCanvas);
})();
