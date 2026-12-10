/**
 * Clean-up for AI marketing texts. Pure functions — used when a kit is created AND when it is shown,
 * so older kits are fixed too.
 */

/** The placeholder the AI writes where the store link goes. Replaced with the book's link on display. */
export const LINK_PLACEHOLDER = "{{BOOK_LINK}}";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Plain-text outputs must not show markdown like *Jungle Story* or **bold**. */
export function stripMarkdown(s: string) {
  return s
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1 ($2)") // [text](url)
    .replace(/^\s{0,3}#{1,6}\s+/gm, "") // headings
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/(^|[\s("'“])\*([^*\n]+)\*(?=[\s).,!?:;'"”]|$)/g, "$1$2")
    .replace(/(^|[\s("'“])_([^_\n]+)_(?=[\s).,!?:;'"”]|$)/g, "$1$2")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/^\s*[*-]\s+/gm, "• ");
}

/** KDP description: allowed HTML only — turn stray markdown bold/italic into <b>/<i>. */
export function markdownToKdpHtml(s: string) {
  return s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(>])\*([^*\n]+)\*(?=[\s).,!?:;<]|$)/g, "$1<i>$2</i>");
}

/**
 * Fill placeholders the AI sometimes leaves ("[Author Name]", "[Book Title]", "[link]") and make the
 * title's capitalization match the saved title exactly ("Jungle story" vs "Jungle Story").
 */
export function personalize(s: string, book: { title: string; authorName: string }) {
  let out = s
    .replace(/\[(?:the\s+)?(?:book\s+|amazon\s+|buy\s+|store\s+)?(?:link|url)[^\]]*\]/gi, LINK_PLACEHOLDER)
    .replace(/\{\{\s*(?:book_?link|link)\s*\}\}/gi, LINK_PLACEHOLDER)
    .replace(/\[(?:book\s+)?title\]/gi, book.title);
  if (book.authorName.trim()) out = out.replace(/\[(?:the\s+)?(?:author(?:'s)?(?:\s+name)?|your\s+name|name)\]/gi, book.authorName.trim());
  if (book.title.trim()) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(book.title.trim())}(?![\\p{L}\\p{N}])`, "giu"), book.title.trim());
  return out;
}

/** What the user copies: the link placeholder replaced with the real link (if set). */
export const withLink = (s: string, link: string) => (link.trim() ? s.split(LINK_PLACEHOLDER).join(link.trim()) : s);

/** X / Twitter counts every link as 23 characters. Keep posts under 280. */
export function fitTweet(text: string) {
  const len = (t: string) => t.split(LINK_PLACEHOLDER).join("x".repeat(23)).length;
  if (len(text) <= 280) return text;
  const withoutLink = text.split(LINK_PLACEHOLDER).join("").trim();
  const room = 280 - 24 - 1;
  let cut = withoutLink.slice(0, room);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  cut = lastStop > room * 0.5 ? cut.slice(0, lastStop + 1) : `${cut.slice(0, room - 1).trimEnd()}…`;
  return `${cut} ${LINK_PLACEHOLDER}`;
}

const MINOR = new Set(["a", "an", "the", "and", "but", "or", "nor", "for", "so", "yet", "at", "by", "in", "of", "off", "on", "to", "up", "as", "via", "with", "from", "into"]);

/** "jungle story" → "Jungle Story". Words with capitals inside (iPhone, NASA) are kept. Only ever SUGGESTED. */
export function titleCase(title: string) {
  const words = title.trim().split(/(\s+)/);
  const real = words.filter((w) => w.trim()).length;
  let i = 0;
  return words
    .map((w) => {
      if (!w.trim()) return w;
      const pos = i++;
      if (/[A-Z]/.test(w.slice(1)) || /\d/.test(w)) return w;
      const lower = w.toLowerCase();
      if (pos > 0 && pos < real - 1 && MINOR.has(lower.replace(/[^a-z]/g, ""))) return lower;
      return lower.replace(/\p{L}/u, (c) => c.toUpperCase());
    })
    .join("");
}
