"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bebas_Neue, Cinzel, Cormorant_Garamond, Lora, Montserrat, Playfair_Display } from "next/font/google";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";

const playfair = Playfair_Display({ subsets: ["latin"], weight: ["400", "700", "900"] });
const cinzel = Cinzel({ subsets: ["latin"], weight: ["400", "700"] });
const montserrat = Montserrat({ subsets: ["latin"], weight: ["400", "800"] });
const bebas = Bebas_Neue({ subsets: ["latin"], weight: "400" });
const cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "700"] });
const lora = Lora({ subsets: ["latin"], weight: ["400", "700"] });

const FONTS = [
  { id: "playfair", label: "Playfair (elegant)", family: playfair.style.fontFamily, weight: 900 },
  { id: "cinzel", label: "Cinzel (epic / fantasy)", family: cinzel.style.fontFamily, weight: 700 },
  { id: "montserrat", label: "Montserrat (modern)", family: montserrat.style.fontFamily, weight: 800 },
  { id: "bebas", label: "Bebas (bold thriller)", family: bebas.style.fontFamily, weight: 400 },
  { id: "cormorant", label: "Cormorant (literary)", family: cormorant.style.fontFamily, weight: 700 },
  { id: "lora", label: "Lora (warm)", family: lora.style.fontFamily, weight: 700 },
];

// KDP's recommended ebook cover size (1:1.6)
const W = 1600;
const H = 2560;

type Art = { id: string; url: string; source: string; mode?: string };
type Back = { coverColor: string; coverTextColor: string; backCoverText: string; blurb: string };

/** Longest "what should be on it?" text (the server allows the same). */
const EXTRA_MAX = 400;

/** In the cover title, "|" means "start a new line here" (e.g. "Where the|Tide Turns"). */
const LINE_BREAK = "|";
const plainTitle = (t: string) =>
  t
    .split(LINE_BREAK)
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ");

/** Wrap text to the width. Manual breaks ("|") always start a new line. */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  for (const part of text.split(LINE_BREAK)) {
    const words = part.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
  }
  return lines;
}

export function CoverStudio(props: {
  bookId: string;
  book: { title: string; subtitle: string; author: string };
  art: Art[];
  currentCoverUrl: string | null;
  styles: { id: string; label: string }[];
  aiCost: number;
  back: Back;
}) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [art, setArt] = useState(props.art);
  const [artId, setArtId] = useState<string | null>(props.art[0]?.id ?? null);
  // AI "complete covers" already contain the title, so don't write it a second time
  const [overlay, setOverlay] = useState(props.art[0]?.mode !== "full");
  const [aiMode, setAiMode] = useState<"full" | "art">("full");
  const selectArt = (id: string | null) => {
    setArtId(id);
    setOverlay(art.find((a) => a.id === id)?.mode !== "full");
  };
  const [loaded, setLoaded] = useState<{ id: string; img: HTMLImageElement } | null>(null);
  const img = artId && loaded?.id === artId ? loaded.img : null;

  const [title, setTitle] = useState(props.book.title);
  const [subtitle, setSubtitle] = useState(props.book.subtitle);
  const [author, setAuthor] = useState(props.book.author);
  const [fontId, setFontId] = useState("playfair");
  const [textColor, setTextColor] = useState("#ffffff");
  const [bgColor, setBgColor] = useState("#14213d");
  const [position, setPosition] = useState<"top" | "middle" | "bottom">("top");
  const [titleSize, setTitleSize] = useState(190);
  const [shade, setShade] = useState(0.45);
  const [uppercase, setUppercase] = useState(false);

  const [style, setStyle] = useState(props.styles[0].id);
  const [extra, setExtra] = useState("");
  const [mood, setMood] = useState("");
  const [palette, setPalette] = useState("");
  const [customPrompt, setCustomPrompt] = useState(""); // "Advanced" — empty = automatic prompt
  const [promptLoading, setPromptLoading] = useState(false);
  const [busy, setBusy] = useState<"" | "ai" | "upload" | "save" | "back">("");
  const [error, setError] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);

  /** Back cover colour = average colour of the bottom quarter of the front cover; text black or white for contrast. */
  function matchCoverColours() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const y0 = Math.floor(canvas.height * 0.75);
    const { data } = ctx.getImageData(0, y0, canvas.width, canvas.height - y0);
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 16) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
    const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, "0");
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / n / 255;
    setBack((prev) => ({ ...prev, coverColor: `#${hex(r)}${hex(g)}${hex(b)}`, coverTextColor: luminance > 0.55 ? "#1a1a1a" : "#ffffff" }));
  }
  function insertLineBreak() {
    const el = titleRef.current;
    const at = el?.selectionStart ?? title.length;
    const end = el?.selectionEnd ?? at;
    const before = title.slice(0, at).trimEnd();
    setTitle(before + LINE_BREAK + title.slice(end).trimStart());
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length + 1, before.length + 1);
    });
  }
  // Errors shown right next to the button that caused them
  const [aiError, setAiError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [notice, setNotice] = useState("");
  const [back, setBack] = useState(props.back);

  // Load the selected artwork
  useEffect(() => {
    const a = art.find((x) => x.id === artId);
    if (!a) return;
    const image = new Image();
    image.crossOrigin = "anonymous"; // files on Vercel Blob come from another domain; keep the canvas saveable
    image.onload = () => setLoaded({ id: a.id, img: image });
    image.src = a.url;
  }, [artId, art]);

  const draw = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const font = FONTS.find((f) => f.id === fontId)!;
    await document.fonts.load(`${font.weight} 100px ${font.family}`).catch(() => {});

    // Background: artwork (cover-fit) or plain colour
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, W, H);
    if (img) {
      const scale = Math.max(W / img.width, H / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    }
    if (!overlay) return;

    // Soft shading behind the text so it is readable on any picture
    const shadeAt = (y0: number, y1: number, fromTop: boolean) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(fromTop ? 0 : 1, `rgba(0,0,0,${shade})`);
      g.addColorStop(fromTop ? 1 : 0, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
    };
    if (shade > 0) {
      if (position === "top") shadeAt(0, H * 0.45, true);
      if (position === "middle") {
        ctx.fillStyle = `rgba(0,0,0,${shade * 0.6})`;
        ctx.fillRect(0, H * 0.3, W, H * 0.32);
      }
      if (position === "bottom") shadeAt(H * 0.45, H, false);
      shadeAt(position === "bottom" ? 0 : H * 0.8, position === "bottom" ? H * 0.2 : H, position === "bottom");
    }

    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 4;

    // Title — shrink until it fits in 3 lines (or the author's own line breaks, max 4)
    const t = uppercase ? title.toUpperCase() : title;
    const maxLines = Math.min(4, Math.max(3, t.split(LINE_BREAK).filter((x) => x.trim()).length));
    let size = titleSize;
    let lines: string[] = [];
    for (; size > 60; size -= 6) {
      ctx.font = `${font.weight} ${size}px ${font.family}`;
      lines = wrap(ctx, t, W * 0.84);
      if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= W * 0.88)) break;
    }
    const lineH = size * 1.08;
    const subSize = Math.round(size * 0.36);
    const blockH = lines.length * lineH + (subtitle ? subSize * 1.8 : 0);
    let y = position === "top" ? H * 0.08 : position === "middle" ? H * 0.46 - blockH / 2 : H * 0.8 - blockH;
    for (const l of lines) {
      ctx.fillText(l, W / 2, y);
      y += lineH;
    }
    if (subtitle) {
      ctx.font = `italic 400 ${subSize}px ${font.family}`;
      ctx.fillText(subtitle, W / 2, y + subSize * 0.5, W * 0.85);
    }

    // Author name
    const authorSize = Math.round(Math.min(110, titleSize * 0.5));
    ctx.font = `${font.weight} ${authorSize}px ${font.family}`;
    const a = uppercase ? author.toUpperCase() : author;
    ctx.fillText(a, W / 2, position === "bottom" ? H * 0.06 : H * 0.9 - authorSize, W * 0.85);
    ctx.shadowColor = "transparent";
  }, [img, overlay, title, subtitle, author, fontId, textColor, bgColor, position, titleSize, shade, uppercase]);

  useEffect(() => {
    void draw();
  }, [draw]);

  /** "Advanced": build the prompt on the server (free) so the author can read and edit it. */
  async function showPrompt() {
    setPromptLoading(true);
    setAiError("");
    try {
      const { prompt } = await api<{ prompt: string }>(`/api/books/${props.bookId}/cover/prompt`, {
        style,
        extra,
        mode: aiMode,
        title: plainTitle(title),
        subtitle,
        author,
        mood,
        palette,
      });
      setCustomPrompt(prompt);
    } catch (e) {
      setAiError((e as Error).message);
    } finally {
      setPromptLoading(false);
    }
  }

  async function generateAI() {
    setBusy("ai");
    setAiError("");
    setNotice("");
    try {
      const { files } = await api<{ files: { id: string; url: string; mode: string }[] }>(`/api/books/${props.bookId}/cover/art`, {
        style,
        extra,
        mode: aiMode,
        title: plainTitle(title),
        subtitle,
        author,
        mood,
        palette,
        prompt: customPrompt,
      });
      setArt((prev) => [...files.map((f) => ({ ...f, source: "ai" })), ...prev]);
      setArtId(files[0].id);
      setOverlay(aiMode !== "full");
      setNotice(files.length > 1 ? `${files.length} designs ready — click each one under "Your pictures" to compare, then save your favourite.` : "Design ready.");
      router.refresh();
    } catch (e) {
      setAiError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function upload(file: File) {
    setBusy("upload");
    setUploadError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(`/api/books/${props.bookId}/cover/upload`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setArt((prev) => [{ ...data.file, source: "upload" }, ...prev]);
      setArtId(data.file.id);
      setOverlay(true);
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function saveCover() {
    setBusy("save");
    setError("");
    setNotice("");
    try {
      await draw();
      const blob = await new Promise<Blob | null>((r) => canvasRef.current!.toBlob(r, "image/jpeg", 0.92));
      if (!blob) throw new Error("Could not create the image");
      const form = new FormData();
      form.set("file", new File([blob], "cover.jpg", { type: "image/jpeg" }));
      const res = await fetch(`/api/books/${props.bookId}/cover`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setNotice("Cover saved — it will be used in your ebook, paperback and audiobook.");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function saveBack() {
    setBusy("back");
    setError("");
    try {
      await api(`/api/books/${props.bookId}`, { settings: { coverColor: back.coverColor, coverTextColor: back.coverTextColor, backCoverText: back.backCoverText } }, "PATCH");
      setNotice("Back cover saved");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6 lg:order-2">
        <div className="card p-4 lg:sticky lg:top-6">
          <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-[6px] shadow-book" style={{ aspectRatio: "1 / 1.6" }} />
          <button className="btn-gold mt-3 w-full" onClick={saveCover} disabled={busy !== ""}>
            {busy === "save" ? "Saving…" : "Save this cover (free)"}
          </button>
          {props.currentCoverUrl && <p className="mt-2 text-center text-xs text-ink-soft">A cover is already saved — saving again replaces it.</p>}
          {notice && (
            <div className="mt-2 rounded-lg bg-success-bg p-2 text-center text-sm text-success">
              {notice}{" "}
              {notice.startsWith("Cover saved") && <Link href={`/books/${props.bookId}/publish`} className="font-semibold underline">Next: publishing files →</Link>}
            </div>
          )}
          <div className="mt-2"><ErrorNote message={error} /></div>
        </div>
      </div>

      <div className="space-y-6 lg:order-1">
        <section className="card space-y-3">
          <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">1</span>
            Title & author
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label">Title</label>
              <div className="flex gap-2">
                <input ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} className="input flex-1" />
                <button type="button" className="btn-outline px-3 text-xs whitespace-nowrap" onClick={insertLineBreak} title="Start a new line here">
                  ↵ Line break
                </button>
              </div>
              <p className="mt-1 text-xs text-ink-soft">
                Type <b>|</b> (or click ↵) where a new line should start, e.g. <i>Where the|Tide Turns</i>. This only changes the cover, not your book title.
              </p>
            </div>
            <div>
              <label className="label">Subtitle (optional)</label>
              <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className="input" />
            </div>
            <div>
              <label className="label">Author name</label>
              <input value={author} onChange={(e) => setAuthor(e.target.value)} className="input" />
            </div>
          </div>
        </section>

        <section className="card space-y-4">
          <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">2</span>
            Cover picture
          </h2>

          <div className="rounded-xl border-2 border-gold/40 bg-gold-soft/30 p-3">
            <p className="text-sm font-semibold">Design with AI · {props.aiCost} credits</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className={`cursor-pointer rounded-lg border p-2 text-sm ${aiMode === "full" ? "border-gold bg-white" : "border-line"}`}>
                <input type="radio" className="mr-1" checked={aiMode === "full"} onChange={() => setAiMode("full")} />
                <b>Complete cover</b>
                <span className="block text-xs text-ink-soft">AI designs everything, incl. your title & name</span>
              </label>
              <label className={`cursor-pointer rounded-lg border p-2 text-sm ${aiMode === "art" ? "border-gold bg-white" : "border-line"}`}>
                <input type="radio" className="mr-1" checked={aiMode === "art"} onChange={() => setAiMode("art")} />
                <b>Picture only</b>
                <span className="block text-xs text-ink-soft">You add the text with our editor (spelling always perfect)</span>
              </label>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <select value={style} onChange={(e) => setStyle(e.target.value)} className="input">
                {props.styles.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
            <div className="mt-2">
              <label className="label" htmlFor="cover-extra">What should be on it? (optional)</label>
              <textarea
                id="cover-extra"
                value={extra}
                onChange={(e) => setExtra(e.target.value.slice(0, EXTRA_MAX))}
                maxLength={EXTRA_MAX}
                rows={3}
                className="input"
                placeholder="e.g. a lighthouse at dusk, a girl with a red umbrella on the pier, soft golden light"
              />
              <p className={`mt-1 text-right text-xs ${extra.length >= EXTRA_MAX ? "text-danger" : "text-ink-soft"}`}>
                {extra.length}/{EXTRA_MAX}
              </p>
            </div>
            <details className="mt-1 rounded-lg border border-line bg-white p-2 text-sm">
              <summary className="cursor-pointer font-semibold">Advanced: mood, colours & the exact prompt</summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <input value={mood} onChange={(e) => setMood(e.target.value)} maxLength={200} className="input" placeholder="Mood & light, e.g. hopeful, golden hour" />
                <input value={palette} onChange={(e) => setPalette(e.target.value)} maxLength={200} className="input" placeholder="Colours, e.g. teal, coral and cream" />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={showPrompt} disabled={busy !== "" || promptLoading}>
                  {promptLoading ? "Building prompt…" : customPrompt ? "Rebuild prompt" : "Show the prompt (free)"}
                </button>
                {customPrompt && (
                  <button type="button" className="text-xs underline" onClick={() => setCustomPrompt("")}>
                    Use the automatic prompt instead
                  </button>
                )}
              </div>
              {customPrompt && (
                <>
                  <textarea value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value.slice(0, 4000))} rows={8} className="input mt-2 font-mono text-xs" />
                  <p className="mt-1 text-xs text-ink-soft">This exact prompt is used when you click Design. {aiMode === "art" && "Lettering stays forbidden for “Picture only”."}</p>
                </>
              )}
            </details>
            <button className="btn-gold mt-2 w-full sm:w-auto" onClick={generateAI} disabled={busy !== ""}>
              {busy === "ai" ? "Designing… this can take up to a minute" : aiMode === "full" ? "Design my cover (2 options)" : "Paint the picture (2 options)"}
            </button>
            {aiError && (
              <div className="mt-2">
                <ErrorNote message={aiError} />
              </div>
            )}
            {aiMode === "full" && (
              <p className="mt-1 text-xs text-ink-soft">
                You get 2 designs. AI lettering is not always perfect — pick one where the title and name are spelled right, or use &quot;Picture only&quot;
                for guaranteed spelling.
              </p>
            )}
          </div>

          {art.length > 0 && (
            <div>
              <p className="label">Your pictures — click one to use it</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                <button
                  onClick={() => selectArt(null)}
                  className={`aspect-[2/3] rounded-lg border-2 text-xs ${artId === null ? "border-gold" : "border-line"}`}
                  style={{ background: bgColor, color: "#fff" }}
                >
                  Plain
                </button>
                {art.map((a) => (
                  <button key={a.id} onClick={() => selectArt(a.id)} className={`overflow-hidden rounded-lg border-2 ${artId === a.id ? "border-gold" : "border-line"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={a.url} alt="" className="aspect-[2/3] w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-line p-3">
            <p className="text-sm font-semibold">Or upload your own picture (free)</p>
            <p className="mt-1 rounded-[10px] bg-info-bg px-3 py-2 text-[13px] text-info">Use a picture with <b>no text on it</b> — we add your title and name in step 3.</p>
            <p className="mt-1 text-xs text-ink-soft">PNG, JPG or WEBP, max 4 MB. Portrait pictures work best. Only use images you have the rights to.</p>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="mt-2 block w-full text-sm"
              disabled={busy !== ""}
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            />
            {busy === "upload" && <p className="mt-1 text-xs text-ink-soft">Uploading…</p>}
            {uploadError && (
              <div className="mt-2">
                <ErrorNote message={uploadError} />
              </div>
            )}
          </div>
          {!img && (
            <div className="flex items-center gap-2">
              <label className="label mb-0">Background colour</label>
              <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
            </div>
          )}
        </section>

        <section className="card space-y-4">
          <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">3</span>
            Text on the cover
          </h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} />
            Write the title & author on top with our editor
          </label>
          {!overlay && <p className="text-xs text-ink-soft">Off — the picture is used as it is (best for AI &quot;complete covers&quot; that already show the title).</p>}
          {overlay && <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Font</label>
              <select value={fontId} onChange={(e) => setFontId(e.target.value)} className="input">
                {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Title position</label>
              <select value={position} onChange={(e) => setPosition(e.target.value as typeof position)} className="input">
                <option value="top">Top</option>
                <option value="middle">Middle</option>
                <option value="bottom">Bottom</option>
              </select>
            </div>
            <div>
              <label className="label">Title size</label>
              <input type="range" min={110} max={280} value={titleSize} onChange={(e) => setTitleSize(Number(e.target.value))} className="w-full" />
            </div>
            <div>
              <label className="label">Shade behind text</label>
              <input type="range" min={0} max={0.85} step={0.05} value={shade} onChange={(e) => setShade(Number(e.target.value))} className="w-full" />
            </div>
            <div className="flex items-center gap-2">
              <label className="label mb-0">Text colour</label>
              <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={uppercase} onChange={(e) => setUppercase(e.target.checked)} /> CAPITAL LETTERS
            </label>
          </div>}
        </section>

        <section className="card space-y-3">
          <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">4</span>
            Paperback back cover
          </h2>
          <p className="muted">The printed paperback also has a back and a spine. The front is the cover above.</p>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm">
              Background <input type="color" value={back.coverColor} onChange={(e) => setBack({ ...back, coverColor: e.target.value })} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              Text <input type="color" value={back.coverTextColor} onChange={(e) => setBack({ ...back, coverTextColor: e.target.value })} />
            </label>
            <button type="button" className="btn-secondary btn-sm" onClick={matchCoverColours}>
              Match colours to my cover
            </button>
          </div>
          <div>
            <label className="label">Back cover text</label>
            <textarea
              value={back.backCoverText}
              onChange={(e) => setBack({ ...back, backCoverText: e.target.value })}
              rows={5}
              className="input"
              placeholder={back.blurb || "Leave empty to use the blurb from your marketing kit."}
            />
            <p className="mt-1 text-xs text-ink-soft">Empty = the blurb from your marketing kit is used.</p>
          </div>
          <button className="btn-outline" onClick={saveBack} disabled={busy !== ""}>
            {busy === "back" ? "Saving…" : "Save back cover"}
          </button>
        </section>
      </div>
    </div>
  );
}
