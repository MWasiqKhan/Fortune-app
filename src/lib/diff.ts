/**
 * Simple word-level diff for the Editing studio: "-" removed (red), "+" added (green), "=" unchanged.
 * Paragraphs are matched first, then words inside changed paragraphs, so it stays fast for long chapters.
 */
export type DiffPart = { t: "=" | "+" | "-"; s: string };

/** Longest-common-subsequence diff of two token lists. */
function lcsDiff(a: string[], b: string[]): DiffPart[] {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffPart[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ t: "=", s: a[i++] });
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: "-", s: a[i++] });
    else out.push({ t: "+", s: b[j++] });
  }
  while (i < n) out.push({ t: "-", s: a[i++] });
  while (j < m) out.push({ t: "+", s: b[j++] });
  return out;
}

const words = (s: string) => s.split(/(\s+)/).filter(Boolean);

/** Merge neighbours of the same kind so the output has few, readable pieces. */
function merge(parts: DiffPart[]) {
  const out: DiffPart[] = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (last && last.t === p.t) last.s += p.s;
    else out.push({ ...p });
  }
  return out;
}

export function diffWords(before: string, after: string): DiffPart[] {
  const pa = before.trim().split(/\n\s*\n/);
  const pb = after.trim().split(/\n\s*\n/);
  const out: DiffPart[] = [];
  let del: string[] = [];
  let add: string[] = [];
  const flush = () => {
    // Changed paragraphs are compared pair by pair (1st removed ↔ 1st added …); extra ones are whole blocks.
    const pairs = Math.min(del.length, add.length);
    for (let k = 0; k < Math.max(del.length, add.length); k++) {
      if (k < pairs) {
        const a = words(del[k]);
        const b = words(add[k]);
        // Too big to compare word by word in the browser → removed block + added block
        out.push(...(a.length * b.length > 1_000_000 ? [{ t: "-" as const, s: del[k] }, { t: "+" as const, s: add[k] }] : lcsDiff(a, b)));
      } else if (k < del.length) out.push({ t: "-", s: del[k] });
      else out.push({ t: "+", s: add[k] });
      out.push({ t: "=", s: "\n\n" });
    }
    del = [];
    add = [];
  };
  for (const part of lcsDiff(pa, pb)) {
    if (part.t === "-") del.push(part.s);
    else if (part.t === "+") add.push(part.s);
    else {
      flush();
      out.push({ t: "=", s: `${part.s}\n\n` });
    }
  }
  flush();
  return merge(out.filter((p) => p.s));
}
