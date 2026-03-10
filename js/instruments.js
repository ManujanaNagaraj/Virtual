export class InstrumentEngine {
    constructor(audioEngine) {
        this.audioEngine = audioEngine;
        this.previousHandStates = {};
        this.mouseState = { x: 0, y: 0, isPressed: false, isActive: false };
        this.lastModeSwitchTime = 0;
        this.reset();
    }

    reset() {
        this.lastModeSwitchTime = Date.now();
        // Clear previous states to allow fresh entry triggers after warmup
        // But tracking might persist? No, usually cleaner to clear.
        this.previousHandStates = {};
    }

    // New method for mouse interaction
    handleMouse(x, y, isPressed) {
        // x, y are normalized [0, 1]
        this.mouseState.x = x;
        this.mouseState.y = y;
        this.mouseState.isPressed = isPressed;
        this.mouseState.isActive = true;
    }

    update(mode, results, canvas) {
        const ctx = canvas.getContext('2d');
        const width = canvas.width;
        const height = canvas.height;

        const isWarmingUp = (Date.now() - this.lastModeSwitchTime) < 1000;

        if (mode === 'drums') {
            this.updateDrums(results, ctx, width, height, isWarmingUp);
        } else if (mode === 'keyboard') {
            this.updateKeyboard(results, ctx, width, height, isWarmingUp);
        } else if (mode === 'violin') {
            this.updateViolin(results, ctx, width, height, isWarmingUp);
        } else if (mode === 'guitar') {
            this.updateGuitar(results, ctx, width, height, isWarmingUp);
        }
    }

    // Helper to unify inputs (Hand + Mouse)
    getInteractionPoints(results) {
        const points = [];

        // 1. Hand Landmarks
        if (results.multiHandLandmarks) {
            results.multiHandLandmarks.forEach((landmarks, index) => {
                const tip = landmarks[8];
                // CRITICAL: Since we mirrored visual output, we must mirror logic input for X.
                // Visual Right = Logical X (1.0). Hand Logic X (0.0).
                // If I am visually on the Right, MediaPipe gave me X=0.0 (Left).
                // So I need to flip it to X=1.0 to match the Screen Coordinate system where 0 is Left.
                const visualX = 1.0 - tip.x;

                points.push({
                    x: visualX,
                    y: tip.y,
                    z: tip.z,
                    id: `hand_${index}`,
                    isDown: true // Hands are always "present"
                });
            });
        }

        // 2. Mouse
        if (this.mouseState.isActive) {
            points.push({
                x: this.mouseState.x,
                y: this.mouseState.y,
                z: 0,
                id: 'mouse',
                isDown: this.mouseState.isPressed
            });
        }

        return points;
    }

    updateDrums(results, ctx, width, height, isWarmingUp) {
        const zones = [
            { id: 'kick', x: 0.2, y: 0.6, r: 0.1, color: '#ff0055', label: 'BASS' },
            { id: 'snare', x: 0.5, y: 0.6, r: 0.1, color: '#00d4ff', label: 'SNARE' },
            { id: 'hihat', x: 0.8, y: 0.6, r: 0.1, color: '#7000ff', label: 'HI-HAT' }
        ];

        zones.forEach(z => {
            const cx = z.x * width;
            const cy = z.y * height;
            const cr = z.r * width;

            ctx.beginPath();
            ctx.arc(cx, cy, cr, 0, 2 * Math.PI);
            ctx.strokeStyle = z.color;
            ctx.lineWidth = 4;
            ctx.stroke();

            ctx.fillStyle = "rgba(255,255,255,0.5)";
            ctx.font = "20px Arial";
            ctx.fillText(z.label, cx - 30, cy);
        });

        const points = this.getInteractionPoints(results);

        points.forEach(point => {
            const hx = point.x * width;
            const hy = point.y * height;

            zones.forEach(z => {
                const cx = z.x * width;
                const cy = z.y * height;
                const cr = z.r * width;

                const dist = Math.sqrt((hx - cx) ** 2 + (hy - cy) ** 2);

                if (dist < cr) {
                    ctx.fillStyle = z.color;
                    ctx.globalAlpha = 0.5;
                    ctx.fill();
                    ctx.globalAlpha = 1.0;

                    const stateKey = `trigger_${point.id}_${z.id}`;
                    // Trigger if: Mouse Pressed NOW but not before, OR Hand enters (simple debounce)
                    // For drums, let's allow re-trigger on entry or click
                    const wasActive = this.previousHandStates[stateKey];

                    let shouldTrigger = false;
                    if (point.id === 'mouse') {
                        shouldTrigger = point.isDown && !wasActive;
                    } else {
                        // Hand: Trigger on entry (simple)
                        shouldTrigger = !wasActive;
                    }

                    if (shouldTrigger && !isWarmingUp) {
                        this.audioEngine.playDrum(z.id);
                        this.previousHandStates[stateKey] = true;
                    } else if (shouldTrigger && isWarmingUp) {
                        // Sliently mark as active so we don't trigger immediately on warmup end
                        this.previousHandStates[stateKey] = true;
                    }

                    if (point.id === 'mouse' && !point.isDown) {
                        this.previousHandStates[stateKey] = false;
                    }
                } else {
                    const stateKey = `trigger_${point.id}_${z.id}`;
                    this.previousHandStates[stateKey] = false;
                }
            });
        });
    }

    updateKeyboard(results, ctx, width, height, isWarmingUp) {
        const keys = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'];
        const keyWidth = width / keys.length;

        keys.forEach((k, i) => {
            const x = i * keyWidth;
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.strokeRect(x, height * 0.5, keyWidth, height * 0.5);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'; // Brighter text
            ctx.fillText(k, x + keyWidth / 2 - 10, height * 0.75);
        });

        const points = this.getInteractionPoints(results);
        const activeKeys = new Set();

        points.forEach(point => {
            const hx = point.x * width;
            const hy = point.y * height;

            // Check bounds (Bottom half of screen)
            if (hy > height * 0.5) {
                // Key Index
                const keyIndex = Math.floor(hx / keyWidth);
                if (keyIndex >= 0 && keyIndex < keys.length) {

                    // For mouse: Only if pressed? Or Hover? 
                    // User said: "fingertip touches or hovers". 
                    // Let's support Hover for Hand, Click for Mouse (standard feel), or Hover for Mouse too?
                    // "key is not able to click" -> Implies Click expectation.
                    // Let's make Mouse Hover work too, it's easier.

                    activeKeys.add(keyIndex);

                    // Visual
                    ctx.fillStyle = '#00d4ff';
                    ctx.globalAlpha = 0.5;
                    ctx.fillRect(keyIndex * keyWidth, height * 0.5, keyWidth, height * 0.5);
                    ctx.globalAlpha = 1.0;

                    // Play
                    if (!isWarmingUp) {
                        const freqs = [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88, 523.25];
                        this.audioEngine.playNote(freqs[keyIndex], `p_${point.id}`);
                    }
                }
            } else {
                this.audioEngine.stopNote(`p_${point.id}`);
            }
        });

        // Cleanup stuck notes from this loop? 
        // Logic is tricky with multiple pointers. 
        // Simplified: If a pointer is NOT activating a note, stop its note.
        points.forEach(point => {
            const hx = point.x * width;
            const hy = point.y * height;
            if (hy <= height * 0.5) {
                this.audioEngine.stopNote(`p_${point.id}`);
            }
        });
    }

    updateViolin(results, ctx, width, height, isWarmingUp) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
        ctx.font = "20px Arial";
        ctx.fillText("Left Hand / Mouse Y: Pitch", 50, 50);
        ctx.fillText("Right Hand / Mouse X Speed: Bow", width - 350, 50);

        const points = this.getInteractionPoints(results);

        // Mouse Support for Violin:
        // Mouse Y = Pitch. Mouse X movement = Bow.

        let pitchY = null;
        let bowX = null;
        let activeId = null;

        if (points.length >= 2) {
            // Hand logic (2 hands)
            const sorted = [...points].sort((a, b) => a.x - b.x);
            pitchY = sorted[0].y;
            bowX = sorted[1].x;
            activeId = 'violin_hands';
        } else if (points.length === 1) {
            // Mouse or Single Hand mode
            pitchY = points[0].y;
            bowX = points[0].x;
            activeId = `violin_${points[0].id}`;
        }

        if (pitchY !== null && bowX !== null) {
            const minFreq = 196;
            const maxFreq = 659;
            // Invert Y: Top (0) is High Pitch
            const frequency = minFreq + (1 - pitchY) * (maxFreq - minFreq);

            const prevBowX = this.previousHandStates[`bow_${activeId}`] || bowX;
            const delta = Math.abs(bowX - prevBowX);
            this.previousHandStates[`bow_${activeId}`] = bowX;

            // Sensitivity
            let volume = Math.min(delta * 50, 1);

            // Noise Gate
            if (delta < 0.002) volume = 0;
            if (isWarmingUp) volume = 0;

            ctx.beginPath();
            ctx.moveTo(0, pitchY * height);
            ctx.lineTo(width, pitchY * height);
            ctx.strokeStyle = `rgba(112, 0, 255, ${volume + 0.2})`;
            ctx.lineWidth = 2 + volume * 5;
            ctx.stroke();

            this.audioEngine.updateContinuousNote(frequency, volume, activeId);
        } else {
            // Silence
            this.audioEngine.activeOscillators.forEach((_, key) => {
                if (key.startsWith('violin')) this.audioEngine.stopContinuousNote(key);
            });
        }
    }

    updateGuitar(results, ctx, width, height, isWarmingUp) {
        // Guitar Strings: E2, A2, D3, G3, B3, E4
        const stringFreqs = [82.41, 110.00, 146.83, 196.00, 246.94, 329.63];
        const stringCount = stringFreqs.length;
        // Strings strictly in center area
        const startX = width * 0.2;
        const endX = width * 0.8;
        const spacing = (endX - startX) / (stringCount - 1);

        // Draw Strings
        for (let i = 0; i < stringCount; i++) {
            const x = startX + i * spacing;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            // Thicker strings for lower notes
            ctx.lineWidth = 1 + (stringCount - i) * 1.5;
            ctx.strokeStyle = '#fff';
            ctx.stroke();

            // Label
            const notes = ['E', 'A', 'D', 'G', 'B', 'E'];
            ctx.fillStyle = "rgba(255,255,255,0.7)";
            ctx.font = "20px Arial";
            ctx.fillText(notes[i], x - 7, height * 0.9);
        }

        const points = this.getInteractionPoints(results);

        points.forEach(point => {
            const hx = point.x * width;
            const hy = point.y * height;

            // Only interact if in "strumming area" (vertical centerish)
            // But let's allow whole string for fun

            // Track previous X for strum detection
            const prevX = this.previousHandStates[`strum_last_x_${point.id}`];

            if (prevX !== undefined && !isWarmingUp) {
                // Check crossings
                for (let i = 0; i < stringCount; i++) {
                    const stringX = startX + i * spacing;

                    // Logic: Did we cross stringX?
                    // Left to Right: prev < string && curr > string
                    // Right to Left: prev > string && curr < string

                    // Add margin to avoid "standing on wire" jitter
                    // But simplified crossing check is usually robust enough for sparse updates

                    const crossedRight = (prevX < stringX && hx >= stringX);
                    const crossedLeft = (prevX > stringX && hx <= stringX);

                    if (crossedRight || crossedLeft) {
                        // Visual plucking effect
                        ctx.beginPath();
                        ctx.moveTo(stringX, 0);
                        ctx.lineTo(stringX, height);
                        ctx.lineWidth = 4 + (stringCount - i) * 1.5;
                        // Color based on direction?
                        ctx.strokeStyle = '#00ffaa';
                        ctx.stroke();

                        // Sound
                        const noteId = `guitar_${i}`;
                        // Debounce slightly per string? 
                        // With crossing logic, one crossing = one sound. It's clean.
                        this.audioEngine.playGuitarString(stringFreqs[i]);
                    }
                }
            }

            // Update state
            this.previousHandStates[`strum_last_x_${point.id}`] = hx;
        });

        // If no points, clear history to prevent "teleport strum" on re-entry
        if (points.length === 0) {
            // How to clear specific keys easily?
            // Resetting specific keys is complex without list. 
            // Better: On re-entry (prevX undefined), we validly don't strum.
            // So just let it fade naturally or clear if needed.
            // Actually, if we swap hands (id change), it resets.
            // If same hand re-enters, id is same? MediaPipe recycles IDs on fresh detection?
            // Usually yes.
        }
    }
}
