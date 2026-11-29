export function computeScanSlice({
  videoWidth,
  videoHeight,
  canvasWidth,
  canvasHeight,
  direction = "vertical",
  scanPosition = 0,
  sliceSize = 1,
}) {
  if (
    !(videoWidth > 0 && videoHeight > 0 && canvasWidth > 0 && canvasHeight > 0)
  ) {
    return null;
  }

  // The video is scaled to "cover" the canvas, so compute scale and crop offsets.
  const videoAspectRatio = videoWidth / videoHeight;
  const canvasAspectRatio = canvasWidth / canvasHeight;

  let drawWidth;
  let drawHeight;
  let offsetX;
  let offsetY;

  if (videoAspectRatio > canvasAspectRatio) {
    // Video is wider than canvas: fit height and crop left/right
    drawHeight = canvasHeight;
    drawWidth = drawHeight * videoAspectRatio;
    offsetX = (drawWidth - canvasWidth) / 2;
    offsetY = 0;
  } else {
    // Video is taller than canvas: fit width and crop top/bottom
    drawWidth = canvasWidth;
    drawHeight = drawWidth / videoAspectRatio;
    offsetX = 0;
    offsetY = (drawHeight - canvasHeight) / 2;
  }

  const videoScale = drawWidth / videoWidth;

  if (direction === "vertical") {
    return {
      sx: (offsetX + scanPosition) / videoScale,
      sy: offsetY / videoScale,
      sWidth: sliceSize / videoScale,
      sHeight: canvasHeight / videoScale,
      dx: scanPosition,
      dy: 0,
      dWidth: sliceSize,
      dHeight: canvasHeight,
      lineStyle: {
        width: "5px",
        height: "100%",
        left: `${scanPosition}px`,
        top: "0",
      },
      limit: canvasWidth,
    };
  }

  return {
    sx: offsetX / videoScale,
    sy: (offsetY + scanPosition) / videoScale,
    sWidth: canvasWidth / videoScale,
    sHeight: sliceSize / videoScale,
    dx: 0,
    dy: scanPosition,
    dWidth: canvasWidth,
    dHeight: sliceSize,
    lineStyle: {
      width: "100%",
      height: "5px",
      left: "0",
      top: `${scanPosition}px`,
    },
    limit: canvasHeight,
  };
}

export class Scanner {
  constructor(videoElement, outputCanvas, scannerLine) {
    this.videoElement = videoElement;
    this.outputCanvas = outputCanvas;
    this.outputCtx = this.outputCanvas.getContext("2d");
    this.scannerLine = scannerLine;
    this.direction = "vertical";
    this.scanPosition = 0;
    this.isScanning = false;
  }

  setDirection(direction) {
    this.direction = direction;
    this.reset();
  }

  start(direction, dimensions) {
    this.setDirection(direction);
    this.isScanning = true;
    const width =
      dimensions?.width ??
      (typeof window !== "undefined"
        ? window.innerWidth
        : this.outputCanvas.width);
    const height =
      dimensions?.height ??
      (typeof window !== "undefined"
        ? window.innerHeight
        : this.outputCanvas.height);
    this.outputCanvas.width = width;
    this.outputCanvas.height = height;
    this.videoElement.play();
  }

  stop() {
    this.isScanning = false;
  }

  reset() {
    this.scanPosition = 0;
    this.outputCtx.clearRect(
      0,
      0,
      this.outputCanvas.width,
      this.outputCanvas.height
    );
  }

  scan() {
    if (
      !this.isScanning ||
      this.videoElement.paused ||
      this.videoElement.ended
    ) {
      return;
    }

    const slice = computeScanSlice({
      videoWidth: this.videoElement.videoWidth,
      videoHeight: this.videoElement.videoHeight,
      canvasWidth: this.outputCanvas.width,
      canvasHeight: this.outputCanvas.height,
      direction: this.direction,
      scanPosition: this.scanPosition,
    });

    if (!slice) {
      return;
    }

    this.outputCtx.drawImage(
      this.videoElement,
      slice.sx,
      slice.sy,
      slice.sWidth,
      slice.sHeight,
      slice.dx,
      slice.dy,
      slice.dWidth,
      slice.dHeight
    );

    this.scannerLine.style.width = slice.lineStyle.width;
    this.scannerLine.style.height = slice.lineStyle.height;
    this.scannerLine.style.left = slice.lineStyle.left;
    this.scannerLine.style.top = slice.lineStyle.top;

    this.scanPosition = this.scanPosition + 1;
    if (this.scanPosition >= slice.limit) {
      this.stop();
    }
  }
}
