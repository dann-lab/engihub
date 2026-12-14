/**
 * Advanced Engineering Text-to-Speech (TTS) preprocessing & playback utility.
 * Converts mathematical symbols, Greek letters, and engineering units into natural speech,
 * handles sentence chunking, and supports Media Session controls.
 */

export function preprocessEngineeringSpeech(text: string): string {
  if (!text) return '';

  return text
    // Strip markdown code fences & math delimiters
    .replace(/```[\s\S]*?```/g, ' code block snippet. ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' formula. ')
    .replace(/\$([^$]+)\$/g, '$1')
    // Greek letters & symbols
    .replace(/\\alpha/g, 'alpha')
    .replace(/\\beta/g, 'beta')
    .replace(/\\gamma/g, 'gamma')
    .replace(/\\delta/g, 'delta')
    .replace(/\\theta/g, 'theta')
    .replace(/\\lambda/g, 'lambda')
    .replace(/\\sigma/g, 'sigma')
    .replace(/\\omega/g, 'omega')
    .replace(/\\pi/g, 'pi')
    .replace(/\\int/g, 'integral')
    .replace(/\\sum/g, 'summation')
    .replace(/\\approx/g, 'is approximately equal to')
    .replace(/\\neq/g, 'is not equal to')
    .replace(/\\le/g, 'is less than or equal to')
    .replace(/\\ge/g, 'is greater than or equal to')
    // Engineering units & abbreviations
    .replace(/kΩ/g, 'kilo-ohms')
    .replace(/MΩ/g, 'mega-ohms')
    .replace(/Ω/g, 'ohms')
    .replace(/kV/g, 'kilo-volts')
    .replace(/mV/g, 'millivolts')
    .replace(/mA/g, 'milliamps')
    .replace(/kA/g, 'kiloamps')
    .replace(/kN/g, 'kilo-newtons')
    .replace(/MN/g, 'mega-newtons')
    .replace(/kPa/g, 'kilo-pascals')
    .replace(/MPa/g, 'mega-pascals')
    .replace(/GPa/g, 'giga-pascals')
    .replace(/kW/g, 'kilo-watts')
    .replace(/MW/g, 'mega-watts')
    .replace(/Hz/g, 'hertz')
    .replace(/kHz/g, 'kilohertz')
    .replace(/MHz/g, 'megahertz')
    .replace(/GHz/g, 'gigahertz')
    .replace(/rpm/g, 'revolutions per minute')
    .replace(/degC/g, 'degrees Celsius')
    .replace(/°C/g, 'degrees Celsius')
    // Formatting cleanup
    .replace(/#{1,6}\s+/g, '')
    .replace(/[*_`#]/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
}

export function chunkIntoSentences(text: string): string[] {
  const clean = preprocessEngineeringSpeech(text);
  // Split by sentence boundaries (. ! ? \n)
  const raw = clean.split(/(?<=[.!?])\s+|\n+/);
  return raw.map((s) => s.trim()).filter((s) => s.length > 0);
}

export class EngineeringSpeechPlayer {
  private utterance: SpeechSynthesisUtterance | null = null;
  private synth = window.speechSynthesis;
  private sentences: string[] = [];
  private currentIndex = 0;
  private isPlaying = false;
  private rate = 1.0;
  private onStateChange?: (state: { isPlaying: boolean; currentIndex: number }) => void;

  constructor(
    text: string,
    options?: {
      rate?: number;
      onStateChange?: (state: { isPlaying: boolean; currentIndex: number }) => void;
    }
  ) {
    this.sentences = chunkIntoSentences(text);
    this.rate = options?.rate || 1.0;
    this.onStateChange = options?.onStateChange;

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => this.resume());
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('stop', () => this.stop());
    }
  }

  public play() {
    if (!('speechSynthesis' in window)) return;
    this.synth.cancel();
    this.currentIndex = 0;
    this.isPlaying = true;
    this.speakCurrent();
  }

  public pause() {
    if (this.synth.speaking) {
      this.synth.pause();
      this.isPlaying = false;
      this.onStateChange?.({ isPlaying: false, currentIndex: this.currentIndex });
    }
  }

  public resume() {
    if (this.synth.paused) {
      this.synth.resume();
      this.isPlaying = true;
      this.onStateChange?.({ isPlaying: true, currentIndex: this.currentIndex });
    } else if (!this.isPlaying && this.sentences.length > 0) {
      this.speakCurrent();
    }
  }

  public stop() {
    this.synth.cancel();
    this.isPlaying = false;
    this.currentIndex = 0;
    this.onStateChange?.({ isPlaying: false, currentIndex: 0 });
  }

  private speakCurrent() {
    if (this.currentIndex >= this.sentences.length) {
      this.stop();
      return;
    }

    const sentence = this.sentences[this.currentIndex];
    this.utterance = new SpeechSynthesisUtterance(sentence);
    this.utterance.rate = this.rate;
    this.utterance.pitch = 1.0;

    const voices = this.synth.getVoices();
    const voice = voices.find((v) => v.lang.includes('en-NG') || v.lang.includes('en-GB') || v.lang.includes('en-US'));
    if (voice) this.utterance.voice = voice;

    this.utterance.onend = () => {
      this.currentIndex++;
      if (this.isPlaying && this.currentIndex < this.sentences.length) {
        this.speakCurrent();
      } else {
        this.stop();
      }
    };

    this.utterance.onerror = () => {
      this.stop();
    };

    this.isPlaying = true;
    this.synth.speak(this.utterance);
    this.onStateChange?.({ isPlaying: true, currentIndex: this.currentIndex });
  }
}
