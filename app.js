import { HandTracking } from './js/hand_tracking.js';
import { InstrumentEngine } from './js/instruments.js';
import { AudioEngine } from './js/audio_engine.js';

const videoElement = document.querySelector('.input_video');
const canvasElement = document.querySelector('.output_canvas');
const canvasCtx = canvasElement.getContext('2d');

const startBtn = document.getElementById('start-btn');
const loadingSpinner = document.getElementById('loading-spinner');
const instrumentBtns = document.querySelectorAll('.instrument-btn');

let currentInstrument = 'drums';
let started = false;

// Initialize core systems
const audioEngine = new AudioEngine();
const instruments = new InstrumentEngine(audioEngine);
const handTracking = new HandTracking(videoElement, canvasElement, canvasCtx);

/* ---------------- MOUSE SUPPORT ---------------- */
function updateMouse(e, isPressed) {
    const rect = canvasElement.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    instruments.handleMouse(x, y, isPressed);
}

canvasElement.addEventListener('mousemove', e => {
    updateMouse(e, e.buttons === 1);
});

canvasElement.addEventListener('mousedown', e => {
    updateMouse(e, true);
});

canvasElement.addEventListener('mouseup', e => {
    updateMouse(e, false);
});

canvasElement.addEventListener('mouseleave', () => {
    instruments.handleMouse(0, 0, false);
});

/* ---------------- START SYSTEM ---------------- */
startBtn.addEventListener('click', async () => {
    if (started) return;
    started = true;

    startBtn.style.display = 'none';
    loadingSpinner.style.display = 'block';

    try {
        // Audio must be unlocked by user gesture
        await audioEngine.init();

        await handTracking.start((results) => {
            if (!started) {
                instruments.reset(); // Initial reset on first frame
            }

            loadingSpinner.style.display = 'none';

            // 1. Draw camera + landmarks
            handTracking.drawResults(results);

            // 2. Instrument logic
            instruments.update(currentInstrument, results, canvasElement);
        });

    } catch (err) {
        console.error(err);

        let msg = 'Failed to start system';
        if (err.name === 'NotReadableError' || err.message.includes('Device in use')) {
            msg = 'Camera is in use. Please close other apps (Zoom, Teams, etc) and reload.';
        } else if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            msg = 'Camera permission denied. Please allow access.';
        }

        loadingSpinner.textContent = msg;

        // Let them try again after delay
        setTimeout(() => {
            started = false;
            startBtn.style.display = 'block';
            loadingSpinner.style.display = 'none';
        }, 5000);
    }
});

/* ---------------- INSTRUMENT SWITCH ---------------- */
instrumentBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        instrumentBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // STOP ALL CURRENT AUDIO when switching
        audioEngine.activeOscillators.forEach((_, id) => {
            audioEngine.stopNote(id);
        });

        // Reset instruments state (warmup)
        instruments.reset();

        currentInstrument = btn.dataset.instrument;
        console.log('Switched to:', currentInstrument);
    });
});

console.log('App initialized');
