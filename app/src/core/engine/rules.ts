// Luật nhân: hỗ trợ dạng cũ của QT (`{0}的手=tay của {0}`) và dạng token
// (`<n:1-4>倍 = gấp {0} lần`, nhóm `(a|b)`, `(a|b)?`).
import { isHanAt } from '../text';
import { isDigitChar, isNumChar } from './numbers';

export type TokKind = 'n' | 'y' | 'L' | 'ne' | 'pn' | 'vp' | 'hv';
const KINDS = new Set<string>(['n', 'y', 'L', 'ne', 'pn', 'vp', 'hv']);

type El =
  | { t: 0; s: string }
  | { t: 1; alts: string[]; opt: boolean }
  | { t: 2; kinds: TokKind[]; min: number; max: number };

export interface Rule {
  src: string;
  els: El[];
  tpl: string;
  order: number;
}
export interface Capture {
  kind: TokKind;
  s: number;
  e: number;
}
export interface RuleMatch {
  rule: Rule;
  end: number;
  caps: Capture[];
}
export interface RuleCtx {
  /** Các độ dài khớp từ điển tại pos, từ dài tới ngắn. */
  dictLens(kind: 'ne' | 'pn' | 'vp', text: string, pos: number, min: number, max: number): number[];
}

export const LABELS: Record<string, string> = {
  章: 'chương', 卷: 'quyển', 集: 'tập', 节: 'tiết', 節: 'tiết', 幕: 'màn', 回: 'hồi', 折: 'chiết',
};

function parseLhs(lhs: string): El[] | null {
  const els: El[] = [];
  let lit = '';
  const flush = () => {
    if (lit) els.push({ t: 0, s: lit });
    lit = '';
  };
  let i = 0;
  while (i < lhs.length) {
    const c = lhs[i];
    if (c === '<') {
      const j = lhs.indexOf('>', i);
      if (j > i) {
        const [kpart, rpart] = lhs.slice(i + 1, j).split(':');
        const kinds = kpart.split('|').flatMap((k) => (k === 'w' ? ['ne', 'pn', 'vp'] : [k]));
        if (kinds.length && kinds.every((k) => KINDS.has(k))) {
          const single = kinds[0] === 'hv' || kinds[0] === 'L';
          let min = 1;
          let max = single ? 1 : kinds[0] === 'n' || kinds[0] === 'y' ? 20 : 30;
          if (rpart) {
            const m = /^(\d+)(?:-(\d+))?$/.exec(rpart);
            if (!m) return null;
            min = Number(m[1]);
            max = m[2] ? Number(m[2]) : min;
          }
          flush();
          els.push({ t: 2, kinds: kinds as TokKind[], min, max });
          i = j + 1;
          continue;
        }
      }
    } else if (c === '{') {
      const m = /^\{\d+\}/.exec(lhs.slice(i));
      if (m) {
        flush();
        els.push({ t: 2, kinds: ['ne', 'pn'], min: 1, max: 30 });
        i += m[0].length;
        continue;
      }
    } else if (c === '(') {
      const j = lhs.indexOf(')', i);
      if (j > i) {
        const alts = lhs.slice(i + 1, j).split('|').filter(Boolean);
        if (alts.length) {
          const opt = lhs[j + 1] === '?';
          flush();
          els.push({ t: 1, alts, opt });
          i = j + (opt ? 2 : 1);
          continue;
        }
      }
    }
    lit += c;
    i++;
  }
  flush();
  // Phải có ít nhất một ký tự thường làm neo.
  if (!els.some((e) => e.t === 0 || (e.t === 1 && !e.opt))) return null;
  return els;
}

export function compileRules(text: string): Rule[] {
  const rules: Rule[] = [];
  let order = 0;
  for (let line of text.split('\n')) {
    line = line.replace(/\r$/, '').replace(/^﻿/, '');
    if (!line.trim() || line[0] === '#' || line.startsWith('//')) continue;
    let idx = line.indexOf(' = ');
    let lhs: string;
    let rhs: string;
    if (idx > 0) {
      lhs = line.slice(0, idx).trim();
      rhs = line.slice(idx + 3).trim();
    } else {
      idx = line.indexOf('=');
      if (idx <= 0) continue;
      lhs = line.slice(0, idx).trim();
      rhs = line.slice(idx + 1).trim();
    }
    const els = parseLhs(lhs);
    if (!els) continue;
    rules.push({ src: line, els, tpl: rhs, order: order++ });
  }
  return rules;
}

export interface RuleIndex {
  byFirst: Map<string, Rule[]>;
  numStart: Rule[];
  generic: Rule[];
}

export function indexRules(rules: Rule[]): RuleIndex {
  const idx: RuleIndex = { byFirst: new Map(), numStart: [], generic: [] };
  const add = (ch: string, r: Rule) => {
    const list = idx.byFirst.get(ch);
    if (list) list.push(r);
    else idx.byFirst.set(ch, [r]);
  };
  for (const r of rules) {
    const first = r.els[0];
    if (first.t === 0) add(first.s[0], r);
    else if (first.t === 1 && !first.opt) for (const ch of new Set(first.alts.map((a) => a[0]))) add(ch, r);
    else if (first.t === 2 && first.kinds.every((k) => k === 'n' || k === 'y')) idx.numStart.push(r);
    else idx.generic.push(r);
  }
  return idx;
}

function runLen(text: string, pos: number, test: (ch: string) => boolean): number {
  let j = pos;
  while (j < text.length && test(text[j])) j++;
  return j - pos;
}

export function matchRule(rule: Rule, text: string, start: number, ctx: RuleCtx): RuleMatch | null {
  const els = rule.els;
  const caps: Capture[] = [];
  const m = (ei: number, pos: number): number => {
    if (ei === els.length) return pos;
    const el = els[ei];
    if (el.t === 0) return text.startsWith(el.s, pos) ? m(ei + 1, pos + el.s.length) : -1;
    if (el.t === 1) {
      for (const alt of el.alts) {
        if (text.startsWith(alt, pos)) {
          const r = m(ei + 1, pos + alt.length);
          if (r >= 0) return r;
        }
      }
      return el.opt ? m(ei + 1, pos) : -1;
    }
    for (const kind of el.kinds) {
      if (kind === 'n' || kind === 'y') {
        // Không nuốt một phần của chuỗi số dài hơn.
        if (pos > 0 && isNumChar(text[pos - 1]) && (ei === 0 || els[ei - 1].t !== 0)) continue;
        const run = runLen(text, pos, isNumChar);
        if (kind === 'y' && runLen(text, pos, isDigitChar) !== run) continue;
        if (run < el.min || run > el.max) continue;
        caps.push({ kind, s: pos, e: pos + run });
        const r = m(ei + 1, pos + run);
        if (r >= 0) return r;
        caps.pop();
      } else if (kind === 'L') {
        if (pos < text.length && text[pos] in LABELS) {
          caps.push({ kind, s: pos, e: pos + 1 });
          const r = m(ei + 1, pos + 1);
          if (r >= 0) return r;
          caps.pop();
        }
      } else if (kind === 'hv') {
        if (isHanAt(text, pos)) {
          const len = text.codePointAt(pos)! > 0xffff ? 2 : 1;
          caps.push({ kind, s: pos, e: pos + len });
          const r = m(ei + 1, pos + len);
          if (r >= 0) return r;
          caps.pop();
        }
      } else {
        for (const len of ctx.dictLens(kind, text, pos, el.min, el.max)) {
          caps.push({ kind, s: pos, e: pos + len });
          const r = m(ei + 1, pos + len);
          if (r >= 0) return r;
          caps.pop();
        }
      }
    }
    return -1;
  };
  const end = m(0, start);
  return end > start ? { rule, end, caps: caps.slice() } : null;
}

/** Luật khớp dài nhất tại vị trí start (trùng độ dài thì luật đứng trước thắng). */
export function bestRule(idx: RuleIndex, text: string, start: number, ctx: RuleCtx): RuleMatch | null {
  const ch = text[start];
  let best: RuleMatch | null = null;
  const tryList = (list: Rule[] | undefined) => {
    if (!list) return;
    for (const r of list) {
      const mm = matchRule(r, text, start, ctx);
      if (mm && (!best || mm.end > best.end || (mm.end === best.end && r.order < best.rule.order))) best = mm;
    }
  };
  tryList(idx.byFirst.get(ch));
  if (isNumChar(ch)) tryList(idx.numStart);
  if (idx.generic.length) tryList(idx.generic);
  return best;
}

export function renderRule(match: RuleMatch, fmt: (cap: Capture) => string): string {
  return match.rule.tpl.replace(/\{(\d+)\}/g, (_, d) => {
    const cap = match.caps[Number(d)];
    return cap ? fmt(cap) : '';
  });
}
