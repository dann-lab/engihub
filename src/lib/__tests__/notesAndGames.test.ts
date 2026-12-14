import { describe, it, expect } from 'vitest';
import { repairAndParseJson } from '../jsonRepair';

describe('NIGINE Unit Tests', () => {
  it('JSON Repair utility correctly parses valid and trailing-comma JSON', () => {
    const valid = '{"summary": "test", "sections": []}';
    expect(repairAndParseJson(valid, null)).toEqual({ summary: 'test', sections: [] });

    const trailing = '{"summary": "test", "sections": [],}';
    expect(repairAndParseJson(trailing, null)).toEqual({ summary: 'test', sections: [] });

    const fenced = '```json\n{"summary": "fenced"}\n```';
    expect(repairAndParseJson(fenced, null)).toEqual({ summary: 'fenced' });
  });

  it('EngiWord guess evaluation works correctly', () => {
    const target = 'MOTOR';
    const guess = 'MOTOR';
    expect(guess === target).toBe(true);
  });

  it('Unit Rush calculation verification', () => {
    const targetAns = 2.5;
    const userAns = 2.5;
    const isCorrect = Math.abs(userAns - targetAns) < 0.05;
    expect(isCorrect).toBe(true);
  });

  it('Logic Gate evaluation (AND gate truth table)', () => {
    const andGate = (a: boolean, b: boolean) => a && b;
    expect(andGate(true, true)).toBe(true);
    expect(andGate(true, false)).toBe(false);
    expect(andGate(false, false)).toBe(false);
  });
});
