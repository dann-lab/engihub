import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  ChevronRight,
  Flame,
  Gamepad2,
  Lightbulb,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { recordStudyActivity } from '../lib/streakUtils';

type GameTab = 'hub' | 'engiword' | 'unitrush' | 'circuit';

const ENGIWORD_WORDS = ['MOTOR', 'VALVE', 'CABLE', 'LASER', 'PUMPED', 'FLUID', 'POWER', 'STATOR'];

export function PlayPage() {
  const { profile, firebaseUser } = useAuth();
  const { addToast } = useToast();
  const [activeGame, setActiveGame] = useState<GameTab>('hub');

  // EngiWord state
  const [targetWord, setTargetWord] = useState('MOTOR');
  const [guesses, setGuesses] = useState<string[]>([]);
  const [currentGuess, setCurrentGuess] = useState('');
  const [gameWon, setGameWon] = useState(false);
  const [gameLost, setGameLost] = useState(false);

  // Unit Rush state
  const [rushScore, setRushScore] = useState(0);
  const [rushTime, setRushTime] = useState(30);
  const [rushActive, setRushActive] = useState(false);
  const [rushQuestion, setRushQuestion] = useState({ q: 'Convert 1500 kPa to MPa', ans: 1.5, unit: 'MPa' });
  const [rushInput, setRushInput] = useState('');

  // Circuit Builder state
  const [batteryConnected, setBatteryConnected] = useState(false);
  const [resistorConnected, setResistorConnected] = useState(false);
  const [ledConnected, setLedConnected] = useState(false);
  const circuitLit = batteryConnected && resistorConnected && ledConnected;

  useEffect(() => {
    recordStudyActivity({});
  }, []);

  // Unit Rush Timer
  useEffect(() => {
    if (!rushActive) return;
    if (rushTime <= 0) {
      setRushActive(false);
      const timerId = setTimeout(() => {
        addToast(`Unit Rush ended! Final Score: ${rushScore} XP earned!`, 'success');
      }, 0);
      return () => clearTimeout(timerId);
    }
    const timer = setInterval(() => {
      setRushTime((t) => Math.max(0, t - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [rushActive, rushTime, rushScore, addToast]);

  const handleGuessWord = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = currentGuess.toUpperCase().trim();
    if (clean.length !== 5) {
      addToast('Please enter a 5-letter engineering word', 'error');
      return;
    }
    const nextGuesses = [...guesses, clean];
    setGuesses(nextGuesses);
    setCurrentGuess('');

    if (clean === targetWord) {
      setGameWon(true);
      addToast('Correct! +50 XP earned!', 'success');
    } else if (nextGuesses.length >= 6) {
      setGameLost(true);
      addToast(`Game Over! The word was ${targetWord}`, 'info');
    }
  };

  const handleStartRush = () => {
    setRushScore(0);
    setRushTime(30);
    setRushActive(true);
    setRushInput('');
    generateNewRushQuestion();
  };

  const generateNewRushQuestion = () => {
    const questions = [
      { q: 'Convert 2500 kPa to MPa', ans: 2.5, unit: 'MPa' },
      { q: 'Convert 1.2 kW to Watts', ans: 1200, unit: 'W' },
      { q: 'Convert 60 Hz to rad/s (approx 2*pi*f, 377)', ans: 377, unit: 'rad/s' },
      { q: 'Convert 500 mA to Amperes', ans: 0.5, unit: 'A' },
      { q: 'Convert 10 Joules per second to Watts', ans: 10, unit: 'W' },
    ];
    const pick = questions[Math.floor(Math.random() * questions.length)];
    setRushQuestion(pick);
    setRushInput('');
  };

  const handleCheckRush = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(rushInput);
    if (Number.isNaN(val)) return;
    if (Math.abs(val - rushQuestion.ans) / Math.max(1, Math.abs(rushQuestion.ans)) < 0.05) {
      setRushScore((s) => s + 10);
      addToast('+10 XP Correct!', 'success');
      generateNewRushQuestion();
    } else {
      addToast('Incorrect value, try again!', 'error');
    }
  };

  const handleWhatsAppShare = () => {
    const text = encodeURIComponent(`Check out NIGINE Play! I'm crushing engineering puzzles and earning XP. Join me: https://dannisflow.netlify.app`);
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-[#E85D04] via-[#F48C06] to-[#DC2F02] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 text-xs font-medium backdrop-blur-md">
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>NIGINE Play Arcade & Challenges</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Engineering Games & XP Hub</h1>
            <p className="text-white/90 max-w-xl text-sm sm:text-base">
              Sharpen your engineering reflexes with EngiWord, Unit Rush time trials, and Circuit Builder challenges while earning XP and maintaining your daily streak!
            </p>
          </div>

          <div className="flex items-center gap-4 bg-white/15 backdrop-blur-md p-4 rounded-2xl border border-white/20">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-400 text-slate-900 flex items-center justify-center font-bold shadow-lg">
                <Trophy className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-white/80 font-medium">Your Streak</p>
                <p className="text-2xl font-extrabold flex items-center gap-1">
                  <Flame className="w-5 h-5 text-amber-300 fill-amber-300" />
                  5 Days
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-xs shadow-md transition-colors flex items-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              Share Score
            </button>
          </div>
        </div>
      </div>

      {/* Game Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
        <button
          type="button"
          onClick={() => setActiveGame('hub')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeGame === 'hub'
              ? 'bg-[#E85D04] text-white shadow-md'
              : 'bg-white dark:bg-[#161B22] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
          }`}
        >
          🎮 All Games Hub
        </button>
        <button
          type="button"
          onClick={() => setActiveGame('engiword')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeGame === 'engiword'
              ? 'bg-[#E85D04] text-white shadow-md'
              : 'bg-white dark:bg-[#161B22] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
          }`}
        >
          🔠 EngiWord (Daily)
        </button>
        <button
          type="button"
          onClick={() => setActiveGame('unitrush')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeGame === 'unitrush'
              ? 'bg-[#E85D04] text-white shadow-md'
              : 'bg-white dark:bg-[#161B22] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
          }`}
        >
          ⚡ Unit Rush
        </button>
        <button
          type="button"
          onClick={() => setActiveGame('circuit')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeGame === 'circuit'
              ? 'bg-[#E85D04] text-white shadow-md'
              : 'bg-white dark:bg-[#161B22] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
          }`}
        >
          💡 Circuit Builder
        </button>
      </div>

      {/* Game Content View */}
      {activeGame === 'hub' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* EngiWord Card */}
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/10 text-[#E85D04] flex items-center justify-center font-bold text-xl">
                🔠
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">EngiWord</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Guess the 5-letter engineering terminology word in 6 tries. Test your electrical, mechanical, and civil vocabulary daily.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveGame('engiword')}
              className="w-full py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              <Play className="w-4 h-4" /> Play EngiWord
            </button>
          </div>

          {/* Unit Rush Card */}
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold text-xl">
                ⚡
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Unit Rush</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Fast-paced 30-second engineering unit conversion sprint. Convert Pascals, Watts, Hertz, and Amperes under pressure!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveGame('unitrush')}
              className="w-full py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              <Play className="w-4 h-4" /> Play Unit Rush
            </button>
          </div>

          {/* Circuit Builder Card */}
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center font-bold text-xl">
                💡
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Circuit Builder</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Connect the DC power supply, current-limiting resistor, and LED diode correctly to complete the circuit and light the bulb.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveGame('circuit')}
              className="w-full py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 shadow-sm"
            >
              <Play className="w-4 h-4" /> Play Circuit Builder
            </button>
          </div>
        </div>
      )}

      {/* EngiWord Game View */}
      {activeGame === 'engiword' && (
        <div className="max-w-md mx-auto bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 text-center">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">EngiWord Daily Challenge</h2>
            <p className="text-xs text-slate-500">Guess the 5-letter engineering word</p>
          </div>

          {/* Grid of Guesses */}
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5].map((rowIdx) => {
              const guess = guesses[rowIdx] || '';
              const isCurrent = rowIdx === guesses.length && !gameWon && !gameLost;
              const displayWord = isCurrent ? currentGuess.padEnd(5, ' ') : guess.padEnd(5, ' ');
              return (
                <div key={rowIdx} className="flex justify-center gap-2">
                  {[0, 1, 2, 3, 4].map((colIdx) => {
                    const char = displayWord[colIdx] || '';
                    let bg = 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
                    if (guess) {
                      if (char === targetWord[colIdx]) {
                        bg = 'bg-emerald-500 text-white font-bold';
                      } else if (targetWord.includes(char)) {
                        bg = 'bg-amber-500 text-white font-bold';
                      } else {
                        bg = 'bg-slate-400 text-white font-bold';
                      }
                    }
                    return (
                      <div
                        key={colIdx}
                        className={`w-12 h-12 rounded-xl flex items-center justify-center text-lg font-mono font-bold border border-slate-200 dark:border-slate-700 ${bg}`}
                      >
                        {char.trim()}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {gameWon || gameLost ? (
            <div className="space-y-3">
              <div className={`p-3 rounded-xl text-sm font-bold ${gameWon ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
                {gameWon ? '🎉 Congratulations! You guessed the word!' : `Game Over! The word was ${targetWord}`}
              </div>
              <button
                type="button"
                onClick={() => {
                  setGuesses([]);
                  setCurrentGuess('');
                  setGameWon(false);
                  setGameLost(false);
                  setTargetWord(ENGIWORD_WORDS[Math.floor(Math.random() * ENGIWORD_WORDS.length)]);
                }}
                className="w-full py-2.5 rounded-xl bg-[#E85D04] text-white font-semibold text-xs shadow-md"
              >
                Play Again
              </button>
            </div>
          ) : (
            <form onSubmit={handleGuessWord} className="space-y-3">
              <input
                type="text"
                maxLength={5}
                placeholder="Enter 5-letter word..."
                value={currentGuess}
                onChange={(e) => setCurrentGuess(e.target.value.toUpperCase())}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-mono text-lg font-bold uppercase tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-[#E85D04]"
              />
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-semibold text-xs shadow-md transition-colors"
              >
                Submit Guess
              </button>
            </form>
          )}
        </div>
      )}

      {/* Unit Rush Game View */}
      {activeGame === 'unitrush' && (
        <div className="max-w-md mx-auto bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 text-center">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Unit Rush Sprint</h2>
            <div className="flex items-center gap-2 bg-amber-500/10 px-3 py-1 rounded-full text-amber-600 font-bold text-xs">
              ⏱️ {rushTime}s
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">Score: {rushScore} XP</p>
            <p className="text-lg font-bold text-slate-900 dark:text-white">{rushQuestion.q}</p>
          </div>

          {rushActive ? (
            <form onSubmit={handleCheckRush} className="space-y-3">
              <input
                type="number"
                step="any"
                placeholder={`Answer in ${rushQuestion.unit}`}
                value={rushInput}
                onChange={(e) => setRushInput(e.target.value)}
                autoFocus
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center text-lg font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#E85D04]"
              />
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-semibold text-xs shadow-md transition-colors"
              >
                Submit Answer
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={handleStartRush}
              className="w-full py-3 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-bold text-sm shadow-md transition-colors flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4" /> Start 30s Unit Rush
            </button>
          )}
        </div>
      )}

      {/* Circuit Builder Game View */}
      {activeGame === 'circuit' && (
        <div className="max-w-lg mx-auto bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 text-center">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Circuit Builder</h2>
            <p className="text-xs text-slate-500">Connect the DC source, resistor, and LED to light the bulb.</p>
          </div>

          <div className={`p-6 rounded-2xl border transition-all flex flex-col items-center justify-center gap-4 ${
            circuitLit ? 'bg-amber-500/10 border-amber-500/30' : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
          }`}>
            <div className={`w-20 h-20 rounded-full flex items-center justify-center text-3xl transition-all shadow-lg ${
              circuitLit ? 'bg-amber-400 text-slate-900 scale-110 shadow-amber-400/50 animate-pulse' : 'bg-slate-300 dark:bg-slate-800 text-slate-500'
            }`}>
              💡
            </div>
            <p className={`font-bold text-sm ${circuitLit ? 'text-amber-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}`}>
              {circuitLit ? 'Success! Circuit is closed and current is flowing.' : 'Incomplete Circuit. Connect all three components below.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setBatteryConnected(!batteryConnected)}
              className={`p-3 rounded-xl border text-xs font-semibold transition-all ${
                batteryConnected ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              🔋 DC Battery {batteryConnected ? 'Connected' : 'Disconnected'}
            </button>
            <button
              type="button"
              onClick={() => setResistorConnected(!resistorConnected)}
              className={`p-3 rounded-xl border text-xs font-semibold transition-all ${
                resistorConnected ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              ⚡ Resistor {resistorConnected ? 'Connected' : 'Disconnected'}
            </button>
            <button
              type="button"
              onClick={() => setLedConnected(!ledConnected)}
              className={`p-3 rounded-xl border text-xs font-semibold transition-all ${
                ledConnected ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              💡 LED Diode {ledConnected ? 'Connected' : 'Disconnected'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
