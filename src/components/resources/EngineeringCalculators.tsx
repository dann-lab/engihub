import React, { useMemo, useState } from 'react';
import { Calculator, Cpu, GraduationCap, Plus, Sun, Trash2, Wrench } from 'lucide-react';

type CalcTab = 'solar' | 'ohms' | 'beam' | 'cgpa';

interface CourseRow {
  id: string;
  code: string;
  units: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
}

const GRADE_POINTS: Record<CourseRow['grade'], number> = {
  A: 5,
  B: 4,
  C: 3,
  D: 2,
  E: 1,
  F: 0,
};

export function EngineeringCalculators() {
  const [tab, setTab] = useState<CalcTab>('solar');

  // 1. Solar PV & Inverter Sizing (Nigerian context)
  const [dailyWh, setDailyWh] = useState(4800);
  const [peakLoadW, setPeakLoadW] = useState(1400);
  const [sunHours, setSunHours] = useState(5.0);
  const [systemV, setSystemV] = useState<12 | 24 | 48>(24);
  const [autonomyDays, setAutonomyDays] = useState(1.2);
  const [dod, setDod] = useState(0.8);

  const solarResult = useMemo(() => {
    const safeSun = Math.max(2, sunHours);
    const panelWatts = Math.ceil((dailyWh / (safeSun * 0.78)) / 50) * 50;
    const batteryWh = (dailyWh * autonomyDays) / Math.max(0.4, dod);
    const batteryAh = Math.ceil(batteryWh / systemV);
    const inverterKva = Number(((peakLoadW * 1.35) / 800).toFixed(2));
    const maxDcCurrent = Math.round((peakLoadW * 1.15) / systemV);
    const cableMm2 = maxDcCurrent > 120 ? '50 mm²' : maxDcCurrent > 70 ? '35 mm²' : maxDcCurrent > 40 ? '16 mm²' : '10 mm²';
    return { panelWatts, batteryAh, inverterKva, maxDcCurrent, cableMm2 };
  }, [dailyWh, peakLoadW, sunHours, systemV, autonomyDays, dod]);

  // 2. Ohm's Law & AC Power
  const [voltage, setVoltage] = useState(230);
  const [resistance, setResistance] = useState(18);
  const [pf, setPf] = useState(0.85);

  const ohmsResult = useMemo(() => {
    const safeR = Math.max(0.01, resistance);
    const current = voltage / safeR;
    const apparentVA = voltage * current;
    const realW = apparentVA * Math.min(1, Math.max(0.1, pf));
    return {
      current: current.toFixed(2),
      realW: realW.toFixed(1),
      apparentVA: apparentVA.toFixed(1),
      reactiveVAR: Math.sqrt(Math.max(0, apparentVA * apparentVA - realW * realW)).toFixed(1),
    };
  }, [voltage, resistance, pf]);

  // 3. Simply Supported Beam (UDL)
  const [spanL, setSpanL] = useState(6);
  const [udlW, setUdlW] = useState(18);
  const [pointP, setPointP] = useState(10);

  const beamResult = useMemo(() => {
    const reaction = (udlW * spanL) / 2 + pointP / 2;
    const maxMoment = (udlW * spanL * spanL) / 8 + (pointP * spanL) / 4;
    return {
      reaction: reaction.toFixed(2),
      maxShear: reaction.toFixed(2),
      maxMoment: maxMoment.toFixed(2),
    };
  }, [spanL, udlW, pointP]);

  // 4. Nigerian 5.0 CGPA Calculator
  const [courses, setCourses] = useState<CourseRow[]>([
    { id: '1', code: 'EEG 301', units: 3, grade: 'A' },
    { id: '2', code: 'MTH 301', units: 3, grade: 'B' },
    { id: '3', code: 'MEG 305', units: 2, grade: 'A' },
    { id: '4', code: 'CPE 311', units: 3, grade: 'B' },
  ]);

  const cgpaResult = useMemo(() => {
    const totalUnits = courses.reduce((sum, c) => sum + Math.max(0, Number(c.units) || 0), 0);
    const totalPoints = courses.reduce(
      (sum, c) => sum + Math.max(0, Number(c.units) || 0) * GRADE_POINTS[c.grade],
      0
    );
    const gpa = totalUnits > 0 ? totalPoints / totalUnits : 0;
    const honours =
      gpa >= 4.5
        ? 'First Class Honours'
        : gpa >= 3.5
        ? 'Second Class Upper (2:1)'
        : gpa >= 2.4
        ? 'Second Class Lower (2:2)'
        : gpa >= 1.5
        ? 'Third Class'
        : 'Pass / Probation';
    return { totalUnits, totalPoints, gpa: gpa.toFixed(2), honours };
  }, [courses]);

  const addCourse = () =>
    setCourses((prev) => [
      ...prev,
      { id: `${Date.now()}`, code: `ENG ${300 + prev.length}`, units: 3, grade: 'B' },
    ]);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden">
      <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#10151C]">
        {[
          { id: 'solar', label: 'Solar & Inverter Sizing', icon: Sun },
          { id: 'ohms', label: 'Ohm’s Law & AC Power', icon: Cpu },
          { id: 'beam', label: 'Beam Bending & Shear', icon: Wrench },
          { id: 'cgpa', label: '5.0 CGPA Calculator', icon: GraduationCap },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as CalcTab)}
              className={`flex items-center gap-2 px-4 py-3.5 text-xs sm:text-sm font-medium border-b-2 transition-colors ${
                active
                  ? 'border-[#E85D04] text-[#E85D04] bg-white dark:bg-[#151B23]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="p-5 sm:p-8">
        {tab === 'solar' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 space-y-4">
              <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                Nigerian Rooftop Solar &amp; Battery Bank Sizer
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Accounts for 78% real-world system efficiency (dust, tropical panel heat derating, inverter losses).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Daily Energy Load (Wh)
                  <input
                    type="number"
                    min={100}
                    value={dailyWh}
                    onChange={(e) => setDailyWh(Number(e.target.value) || 0)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Peak Simultaneous Load (W)
                  <input
                    type="number"
                    min={100}
                    value={peakLoadW}
                    onChange={(e) => setPeakLoadW(Number(e.target.value) || 0)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Peak Sun Hours (NG avg 4.5–5.8h)
                  <input
                    type="number"
                    step="0.1"
                    min={2}
                    max={8}
                    value={sunHours}
                    onChange={(e) => setSunHours(Number(e.target.value) || 4.5)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  DC Bus Voltage
                  <select
                    value={systemV}
                    onChange={(e) => setSystemV(Number(e.target.value) as 12 | 24 | 48)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2 font-mono text-sm"
                  >
                    <option value={12}>12V DC</option>
                    <option value={24}>24V DC</option>
                    <option value={48}>48V DC</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Days of Autonomy
                  <input
                    type="number"
                    step="0.2"
                    min={0.5}
                    max={4}
                    value={autonomyDays}
                    onChange={(e) => setAutonomyDays(Number(e.target.value) || 1)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Battery Chemistry (DoD)
                  <select
                    value={dod}
                    onChange={(e) => setDod(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2 font-mono text-sm"
                  >
                    <option value={0.8}>LiFePO4 (80% DoD)</option>
                    <option value={0.5}>Tubular / AGM Lead-Acid (50% DoD)</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-6 grid grid-cols-2 gap-5 content-start">
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Minimum Solar Array</p>
                <p className="font-display font-bold text-2xl sm:text-3xl text-[#E85D04] tabular-nums mt-1">
                  {solarResult.panelWatts} Wp
                </p>
              </div>
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Battery Bank ({systemV}V)</p>
                <p className="font-display font-bold text-2xl sm:text-3xl text-slate-950 dark:text-white tabular-nums mt-1">
                  {solarResult.batteryAh} Ah
                </p>
              </div>
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Recommended Inverter</p>
                <p className="font-display font-bold text-2xl text-slate-950 dark:text-white tabular-nums mt-1">
                  ≥ {solarResult.inverterKva} kVA
                </p>
              </div>
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">DC Battery Cable</p>
                <p className="font-display font-bold text-2xl text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                  {solarResult.cableMm2}
                </p>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                  Peak DC draw ~{solarResult.maxDcCurrent} A
                </p>
              </div>
            </div>
          </div>
        )}

        {tab === 'ohms' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 space-y-4">
              <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                Ohm’s Law &amp; Single-Phase AC Power
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Voltage V (Volts)
                  <input
                    type="number"
                    value={voltage}
                    onChange={(e) => setVoltage(Number(e.target.value) || 0)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Impedance Z (Ω)
                  <input
                    type="number"
                    step="0.1"
                    min={0.1}
                    value={resistance}
                    onChange={(e) => setResistance(Number(e.target.value) || 0.1)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Power Factor (cos φ)
                  <input
                    type="number"
                    step="0.01"
                    min={0.1}
                    max={1}
                    value={pf}
                    onChange={(e) => setPf(Number(e.target.value) || 0.8)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-6 grid grid-cols-2 gap-5">
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Current (I = V/Z)</p>
                <p className="font-display font-bold text-2xl sm:text-3xl text-[#E85D04] tabular-nums mt-1">
                  {ohmsResult.current} A
                </p>
              </div>
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Real Power (P)</p>
                <p className="font-display font-bold text-2xl sm:text-3xl text-slate-950 dark:text-white tabular-nums mt-1">
                  {ohmsResult.realW} W
                </p>
              </div>
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Apparent Power (S)</p>
                <p className="font-display font-bold text-xl text-slate-950 dark:text-white tabular-nums mt-1">
                  {ohmsResult.apparentVA} VA
                </p>
              </div>
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Reactive Power (Q)</p>
                <p className="font-display font-bold text-xl text-slate-950 dark:text-white tabular-nums mt-1">
                  {ohmsResult.reactiveVAR} VAR
                </p>
              </div>
            </div>
          </div>
        )}

        {tab === 'beam' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 space-y-4">
              <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                Simply Supported Beam (UDL + Midspan Point Load)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Span L (m)
                  <input
                    type="number"
                    step="0.1"
                    min={0.5}
                    value={spanL}
                    onChange={(e) => setSpanL(Number(e.target.value) || 1)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  UDL w (kN/m)
                  <input
                    type="number"
                    min={0}
                    value={udlW}
                    onChange={(e) => setUdlW(Number(e.target.value) || 0)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Center Load P (kN)
                  <input
                    type="number"
                    min={0}
                    value={pointP}
                    onChange={(e) => setPointP(Number(e.target.value) || 0)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-sm"
                  />
                </label>
              </div>
              <p className="text-xs font-mono text-slate-500">
                M_max = wL²/8 + PL/4 · R_A = R_B = wL/2 + P/2
              </p>
            </div>

            <div className="lg:col-span-6 rounded-xl bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-6 grid grid-cols-2 gap-5">
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Max Bending Moment</p>
                <p className="font-display font-bold text-2xl sm:text-3xl text-[#E85D04] tabular-nums mt-1">
                  {beamResult.maxMoment} kNm
                </p>
              </div>
              <div>
                <p className="text-xs font-mono text-slate-500 uppercase">Support Reaction (R_A = R_B)</p>
                <p className="font-display font-bold text-2xl sm:text-3xl text-slate-950 dark:text-white tabular-nums mt-1">
                  {beamResult.reaction} kN
                </p>
              </div>
            </div>
          </div>
        )}

        {tab === 'cgpa' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                  Nigerian University 5.0 Scale GPA Calculator
                </h3>
                <button
                  type="button"
                  onClick={addCourse}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:border-[#E85D04] hover:text-[#E85D04] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Course
                </button>
              </div>

              <div className="space-y-2">
                {courses.map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={row.code}
                      aria-label="Course code"
                      onChange={(e) =>
                        setCourses((prev) =>
                          prev.map((c) => (c.id === row.id ? { ...c, code: e.target.value } : c))
                        )
                      }
                      className="col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-xs sm:text-sm"
                    />
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={row.units}
                      aria-label="Course units"
                      onChange={(e) =>
                        setCourses((prev) =>
                          prev.map((c) => (c.id === row.id ? { ...c, units: Number(e.target.value) || 0 } : c))
                        )
                      }
                      className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono text-xs sm:text-sm"
                    />
                    <select
                      value={row.grade}
                      aria-label="Grade"
                      onChange={(e) =>
                        setCourses((prev) =>
                          prev.map((c) =>
                            c.id === row.id ? { ...c, grade: e.target.value as CourseRow['grade'] } : c
                          )
                        )
                      }
                      className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-2 font-mono text-xs sm:text-sm"
                    >
                      {(['A', 'B', 'C', 'D', 'E', 'F'] as const).map((g) => (
                        <option key={g} value={g}>
                          {g} ({GRADE_POINTS[g]})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`Remove ${row.code}`}
                      onClick={() => setCourses((prev) => prev.filter((c) => c.id !== row.id))}
                      className="col-span-1 flex justify-center text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono uppercase text-slate-500">Calculated GPA</p>
                <p className="font-display font-extrabold text-5xl text-[#E85D04] tabular-nums mt-2">
                  {cgpaResult.gpa}
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mt-2">
                  {cgpaResult.honours}
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-mono text-slate-500">
                <span>Total Units: {cgpaResult.totalUnits}</span>
                <span>Quality Points: {cgpaResult.totalPoints}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
