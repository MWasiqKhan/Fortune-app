/* eslint-disable @next/next/no-img-element -- covers are served from our own file route, any size */

// Six calm cover colours for books without a cover yet (picked by book id, so a book keeps its colour)
const COLOURS = ["#152036", "#3E5641", "#7A3B2E", "#2F4B6E", "#5B4A6B", "#8A6A2F"];
const colourFor = (id: string) => COLOURS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLOURS.length];

/**
 * Book cover thumbnail, 2:3. The real cover when the book has one, otherwise a placeholder in a solid
 * colour with the title (Fraunces) and the author (small caps).
 */
export function BookCover({
  id,
  title,
  author,
  src,
  width = 120,
  className = "",
}: {
  id: string;
  title: string;
  author?: string;
  src?: string | null;
  width?: number;
  className?: string;
}) {
  const style = { width, height: Math.round(width * 1.5), borderRadius: "4px 10px 10px 4px", boxShadow: "var(--shadow-book)" };
  if (src) return <img src={src} alt={`Cover of ${title}`} style={style} className={`shrink-0 object-cover ${className}`} />;
  const small = width < 110;
  return (
    <div
      role="img"
      aria-label={`Cover of ${title}`}
      style={{ ...style, background: colourFor(id), padding: Math.round(width * 0.09) }}
      className={`relative flex shrink-0 flex-col justify-between overflow-hidden text-on-ink ${className}`}
    >
      <span aria-hidden className="absolute inset-y-0 left-[6%] w-px bg-white/15" />
      <span className={`line-clamp-4 font-serif leading-tight font-semibold ${small ? "text-[11px]" : width < 150 ? "text-[15px]" : "text-[20px]"}`}>{title}</span>
      {author && <span className={`${small ? "text-[7px]" : "text-[9px]"} tracking-[0.12em] uppercase opacity-80`}>{author}</span>}
    </div>
  );
}
