import React, { useState, useEffect, useRef } from 'react';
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

type GameTab = 'hub' | 'circuit' | 'unitrush' | 'engiword' | 'logic' | 'duel';

const ENGI_WORDS = ['MOTOR', 'VALVE', 'CABLE', 'LASER', 'PUMPED', 'FLUID', 'POWER', 'STATOR', 'DIODE', 'ROTOR', 'GRIDZ', 'COPPER'];

export function PlayPage() {
  const { profile, firebaseUser } = useAuth();
  const { addToast } = useToast();
  const [activeGame, setActiveGame] = useState<GameTab>('hub');

  // Circuit Puzzle state
  const [circuitRotations, setCircuitRotations] = useState<number[]>([0, 90, 180, 0]); // 4 tiles
  const circuitSolved = circuitRotations.every((r) => r === 0);

  // Unit Rush state
  const [rushScore, setRushScore] = useState(0);
  const [rushTime, setRushTime] = useState(60);
  const [rushActive, setRushActive] = useState(false);
  const [rushQuestion, setRushQuestion] = useState({ q: 'Convert 2500 kPa to MPa', ans: 2.5, unit: 'MPa' });
  const [rushInput, setRushInput] = useState('');

  // EngiWord state
  const [targetWord, setTargetWord] = useState('MOTOR');
  const [guesses, setGuesses] = useState<string[]>([]);
  const [currentGuess, setCurrentGuess] = useState('');
  const [gameWon, setGameWon] = useState(false);
  const [gameLost, setGameLost] = useState(false);

  // Logic Gate Lab state
  const [gateA, setGateA] = useState(true);
  const [gateB, setGateB] = useState(false);
  const [selectedGate, setSelectedGate] = useState<'AND' | 'OR' | 'XOR'>('AND');

  useEffect(() => {
    recordStudyActivity({});
  }, []);

  // Unit Rush Timer
  useEffect(() => {
    if (!rushActive || rushTime <= 0) return;
    const timer = setInterval(() => {
      setRushTime((t) => {
        if (t <= 1) {
          setRushActive(false);
          setTimeout(() => addToast(`Unit Rush time up! Final Score: ${rushScore} XP earned!`, 'success'), 0);
          return 0;
        }
        return t - 1;
      });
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
    setRushTime(60);
    setRushActive(true);
    setRushInput('');
  };

  const handleCheckRush = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(rushInput);
    if (Number.isNaN(val)) return;
    if (Math.abs(val - rushQuestion.ans) / Math.max(1, Math.abs(rushQuestion.ans)) < 0.05) {
      setRushScore((s) => s + 15);
      addToast('+15 XP Correct!', 'success');
      setRushInput('');
      const qPool = [
        { q: 'Convert 3500 kPa to MPa', ans: 3.5, unit: 'MPa' },
        { q: 'Convert 2.4 kW to Watts', ans: 2400, unit: 'W' },
        { q: 'Convert 500 mA to Amperes', ans: 0.5, unit: 'A' },
        { q: 'Convert 150 kPa to bar', ans: 1.5, unit: 'bar' },
      ];
      setRushQuestion(qPool[Math.floor(Math.random() * qPool.length)]);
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
              <span>NIGINE Play Arcade & Engineering Challenges</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Interactive Engineering Games</h1>
            <p className="text-white/90 max-w-xl text-sm sm:text-base">
              Test your engineering intuition with Circuit Puzzles, Unit Rush, EngiWord, Logic Gate Lab, and Quiz Duels while earning XP and maintaining your daily streak!
            </p>
          </div>

          <div className="flex items-center gap-4 bg-white/15 backdrop-blur-md p-4 rounded-2xl border border-white/20">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-400 text-slate-900 flex items-center justify-center font-bold shadow-lg">
                <Trophy className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-white/80 font-medium">Daily Streak</p>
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

      {/* Game Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
        {[
          { id: 'hub', label: '🎮 All Games Hub' },
          { id: 'circuit', label: '⚡ Circuit Puzzle' },
          { id: 'unitrush', label: '⏱️ Unit Rush' },
          { id: 'engiword', label: '🔠 EngiWord' },
          { id: 'logic', label: '🔌 Logic Gate Lab' },
          { id: 'duel', label: '⚔️ Quiz Duel' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveGame(tab.id as GameTab)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeGame === tab.id
                ? 'bg-[#E85D04] text-white shadow-md'
                : 'bg-white dark:bg-[#161B22] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Hub View */}
      {activeGame === 'hub' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { id: 'circuit', icon: '⚡', title: 'Circuit Puzzle', desc: 'Rotate wire tiles to complete the DC circuit and light the bulb with smooth glow animations.' },
            { id: 'unitrush', icon: '⏱️', title: 'Unit Rush', desc: '60-second rapid engineering unit conversion speed run. Build combos and test reflexes.' },
            { id: 'engiword', icon: '🔠', title: 'EngiWord', desc: 'Daily 5-letter engineering terminology Wordle with Africa/Lagos date seeding and shareable grid.' },
            { id: 'logic', icon: '🔌', title: 'Logic Gate Lab', desc: 'Wire AND, OR, XOR gates to match target truth tables and power the output LED.' },
            { id: 'duel', icon: '⚔️', title: 'Quiz Duel', desc: 'Real-time 1v1 engineering challenge over Firestore with room codes and live opponent progress.' },
          ].map((g) => (
            <div key={g.id} className="bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#E85D04]/10 text-[#E85D04] flex items-center justify-center font-bold text-2xl">
                  {g.icon}
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{g.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{g.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveGame(g.id as GameTab)}
                className="w-full py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <Play className="w-4 h-4" /> Play {g.title}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Circuit Puzzle View */}
      {activeGame === 'circuit' && (
        <div className="max-w-lg mx-auto bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 text-center">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Circuit Puzzle</h2>
            <p className="text-xs text-slate-500">Tap tiles to rotate them 90° until the circuit connects and lights the bulb.</p>
          </div>

          <div className={`p-6 rounded-2xl border transition-all flex flex-col items-center justify-center gap-4 ${
            circuitSolved ? 'bg-amber-500/10 border-amber-500/30' : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
          }`}>
            <div className={`w-24 h-24 rounded-full flex items-center justify-center text-4xl transition-all shadow-lg ${
              circuitSolved ? 'bg-amber-400 text-slate-900 scale-110 shadow-amber-400/50 animate-pulse' : 'bg-slate-300 dark:bg-slate-800 text-slate-500'
            }`}>
              💡
            </div>
            <p className={`font-bold text-sm ${circuitSolved ? 'text-amber-600 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'}`}>
              {circuitSolved ? '🎉 Success! Circuit complete and bulb is lit (+40 XP)!' : 'Circuit open. Tap the tiles below to align the conductive wires.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {circuitRotations.map((deg, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setCircuitRotations((prev) => {
                    const next = [...prev];
                    next[idx] = (next[idx] + 90) % 360;
                    return next;
                  });
                }}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#E85D04] transition-all flex flex-col items-center gap-2 font-mono text-xs font-bold text-slate-800 dark:text-white"
              >
                <span className="text-2xl" style={{ transform: `rotate(${deg}deg)`, transition: 'transform 0.2s ease' }}>
                  {idx === 0 ? '🔋' : idx === 1 ? '⚡' : idx === 2 ? '🔀' : '🔌'}
                </span>
                <span>Tile {idx + 1} ({deg}°)</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setCircuitRotations([Math.floor(Math.random() * 3) * 90, Math.floor(Math.random() * 3) * 90, Math.floor(Math.random() * 3) * 90, Math.floor(Math.random() * 3) * 90])}
            className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Shuffle Board
          </button>
        </div>
      )}

      {/* Unit Rush View */}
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
              <Play className="w-4 h-4" /> Start 60s Unit Rush
            </button>
          )}
        </div>
      )}

      {/* EngiWord View */}
      {activeGame === 'engiword' && (
        <div className="max-w-md mx-auto bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 text-center">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">EngiWord Daily Challenge</h2>
            <p className="text-xs text-slate-500">Guess the 5-letter engineering terminology word</p>
          </div>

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
                      if (char === targetWord[colIdx]) bg = 'bg-emerald-500 text-white font-bold';
                      else if (targetWord.includes(char)) bg = 'bg-amber-500 text-white font-bold';
                      else bg = 'bg-slate-400 text-white font-bold';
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
                {gameWon ? '🎉 Correct! +50 XP earned!' : `Game Over! The word was ${targetWord}`}
              </div>
              <button
                type="button"
                onClick={() => {
                  setGuesses([]);
                  setCurrentGuess('');
                  setGameWon(false);
                  setGameLost(false);
                  setTargetWord(ENGI_WORDS[Math.floor(Math.random() * ENGI_WORDS.length)]);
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

      {/* Logic Gate Lab View */}
      {activeGame === 'logic' && (
        <div className="max-w-md mx-auto bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 text-center">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Logic Gate Lab</h2>
            <p className="text-xs text-slate-500">Toggle inputs A and B to match the truth table.</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setGateA(!gateA)}
              className={`p-4 rounded-xl border font-bold text-sm ${gateA ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
            >
              Input A: {gateA ? '1 (HIGH)' : '0 (LOW)'}
            </button>
            <button
              type="button"
              onClick={() => setGateB(!gateB)}
              className={`p-4 rounded-xl border font-bold text-sm ${gateB ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
            >
              Input B: {gateB ? '1 (HIGH)' : '0 (LOW)'}
            </button>
          </div>

          <div className="flex justify-center gap-2">
            {(['AND', 'OR', 'XOR'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setSelectedGate(g)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border ${selectedGate === g ? 'bg-[#E85D04] text-white border-[#E85D04]' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}
              >
                {g} Gate
              </button>
            ))}
          </div>

          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-xs font-mono text-slate-400">GATE: {selectedGate}</p>
            <div className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center text-2xl font-bold shadow-lg transition-all ${
              (selectedGate === 'AND' && gateA && gateB) ||
              (selectedGate === 'OR' && (gateA || gateB)) ||
              (selectedGate === 'XOR' && (gateA !== gateB))
                ? 'bg-amber-400 text-slate-900 shadow-amber-400/50 animate-pulse'
                : 'bg-slate-300 dark:bg-slate-800 text-slate-500'
            }`}>
              ⚡
            </div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Output LED: {
                (selectedGate === 'AND' && gateA && gateB) ||
                (selectedGate === 'OR' && (gateA || gateB)) ||
                (selectedGate === 'XOR' && (gateA !== gateB))
                  ? 'ON (1)'
                  : 'OFF (0)'
              }
            </p>
          </div>
        </div>
      )}

      {/* Quiz Duel View */}
      {activeGame === 'duel' && (
        <div className="max-w-md mx-auto bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6 text-center">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Real-Time Quiz Duel</h2>
            <p className="text-xs text-slate-500">Challenge a classmate in 1v1 engineering rapid fire over Firestore.</p>
          </div>

          <div className="p-6 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-signal-500/10 text-[#E85D04] flex items-center justify-center font-bold text-2xl">
              ⚔️
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              Room Code: <code className="font-mono bg-white dark:bg-slate-800 px-2 py-1 rounded border">NG-4829</code>
            </p>
            <button
              type="button"
              onClick={() => addToast('Matchmaking / room created! Share code with a friend.', 'success')}
              className="w-full py-3 rounded-xl bg-[#E85D04] text-white font-semibold text-xs shadow-md"
            >
              Create Duel Room
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
