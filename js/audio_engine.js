export class AudioEngine {
    constructor() {
        this.ctx = null;
        this.activeOscillators = new Map();
    }

    async init() {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContext({ latencyHint: 'interactive' });

        // IMPORTANT: resume after user gesture
        if (this.ctx.state === "suspended") {
            await this.ctx.resume();
        }

        console.log("Audio Engine Initialized");
    }

    playDrum(type) {
        if (!this.ctx) return;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        const now = this.ctx.currentTime;

        if (type === "kick") {
            osc.type = "sine";
            osc.frequency.setValueAtTime(150, now);
            osc.frequency.linearRampToValueAtTime(50, now + 0.3);

            gain.gain.setValueAtTime(1, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

            osc.start(now);
            osc.stop(now + 0.45);

        } else if (type === "snare") {
            osc.type = "triangle";
            osc.frequency.setValueAtTime(180, now);

            gain.gain.setValueAtTime(0.6, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

            osc.start(now);
            osc.stop(now + 0.25);

        } else if (type === "hihat") {
            osc.type = "square";
            osc.frequency.setValueAtTime(900, now);

            gain.gain.setValueAtTime(0.3, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

            osc.start(now);
            osc.stop(now + 0.12);
        }
    }

    playNote(freq, id) {
        if (!this.ctx || this.activeOscillators.has(id)) return;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.value = 0.4;

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        this.activeOscillators.set(id, { osc, gain });
    }

    stopNote(id) {
        if (!this.activeOscillators.has(id)) return;

        const { osc, gain } = this.activeOscillators.get(id);
        gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);

        setTimeout(() => {
            osc.stop();
            osc.disconnect();
        }, 120);

        this.activeOscillators.delete(id);
    }

    updateContinuousNote(freq, volume, id) {
        if (!this.ctx) return;

        if (!this.activeOscillators.has(id)) {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = "sawtooth";
            osc.frequency.value = freq;
            gain.gain.value = volume;

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();

            this.activeOscillators.set(id, { osc, gain });
        } else {
            const { osc, gain } = this.activeOscillators.get(id);
            osc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.05);
            gain.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.05);
        }
    }

    stopContinuousNote(id) {
        this.stopNote(id);
    }

    playGuitarString(freq) {
        if (!this.ctx) return;

        const now = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        // Plucked string synthesis: Sawtooth wave + lowpass filter
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now);

        // Filter to dampen the harsh sawtooth
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(freq * 4, now);
        filter.frequency.exponentialRampToValueAtTime(freq, now + 0.5); // Filter decay

        // Envelope: Sharp attack, long decay
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.4, now + 0.02); // Attack
        gain.gain.exponentialRampToValueAtTime(0.001, now + 2.0); // Release/Decay

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        osc.stop(now + 2.5);
    }
}
