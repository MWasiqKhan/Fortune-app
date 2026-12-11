export const fmtDate = (d: Date | string) =>
  new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const fmtMoney = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

export const fmtNum = (n: number) => n.toLocaleString("en-US");

const JOB_LABELS: Record<string, string> = {
  "ghostwriting.outline": "Book outline",
  "ghostwriting.chapter": "Chapter",
  "ghostwriting.storyBible": "Story Bible",
  "ghostwriting.continuity": "Continuity check",
  "editing.proofread": "Proofread",
  "editing.line": "Line edit",
  "editing.developmental": "Dev. feedback",
  "marketing.kit": "Marketing kit",
  "publishing.export": "Export",
  "publishing.epubPdf": "Publishing files",
  "design.cover": "Cover artwork",
  "audiobook.chapter": "Audiobook chapter",
  "audiobook.preview": "Voice sample",
  "illustration.draft": "Illustration (draft)",
  "illustration.final": "Illustration",
  "illustration.character": "Character reference",
  "illustration.scenes": "Scene ideas",
};
export const jobLabel = (type: string) => JOB_LABELS[type] ?? type;

export const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
