export class HandTracking {
    constructor(videoElement, canvasElement, canvasCtx) {
        this.videoElement = videoElement;
        this.canvasElement = canvasElement;
        this.canvasCtx = canvasCtx;
        this.camera = null;
        this.hands = null;
        this.canvasInitialized = false;
    }

    async start(onResultsCallback) {
        // Defensive: ensure MediaPipe is loaded
        if (typeof Hands === "undefined" || typeof Camera === "undefined") {
            console.error("MediaPipe Hands or Camera not loaded");
            return;
        }

        this.hands = new Hands({
            locateFile: (file) =>
                `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });

        this.hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        this.hands.onResults(onResultsCallback);

        this.camera = new Camera(this.videoElement, {
            onFrame: async () => {
                await this.hands.send({ image: this.videoElement });
            },
            width: 1280,
            height: 720
        });

        await this.camera.start();
    }

    drawResults(results) {
        if (!results || !results.image) return;

        // Resize canvas ONLY once when video is ready
        if (!this.canvasInitialized && this.videoElement.videoWidth > 0) {
            this.canvasElement.width = this.videoElement.videoWidth;
            this.canvasElement.height = this.videoElement.videoHeight;
            this.canvasInitialized = true;
        }

        const ctx = this.canvasCtx;
        const w = this.canvasElement.width;
        const h = this.canvasElement.height;

        ctx.save();
        ctx.clearRect(0, 0, w, h);

        // Mirror visuals (selfie view)
        ctx.save();
        ctx.translate(w, 0);
        ctx.scale(-1, 1);

        ctx.drawImage(results.image, 0, 0, w, h);

        if (results.multiHandLandmarks) {
            for (const landmarks of results.multiHandLandmarks) {
                drawConnectors(ctx, landmarks, HAND_CONNECTIONS, {
                    color: "#00d4ff",
                    lineWidth: 4
                });

                drawLandmarks(ctx, landmarks, {
                    color: "#ff0055",
                    lineWidth: 2,
                    radius: 4
                });
            }
        }

        ctx.restore(); // un-mirror for UI overlays
        ctx.restore();
    }
}
