import "server-only";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { toParagraphs, type BookContent } from "./content";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const page = (title: string, body: string, bodyClass = "") => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><meta charset="UTF-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="styles.css"/></head>
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
${body}
</body>
</html>`;

const CSS = `body { font-family: Georgia, serif; line-height: 1.5; margin: 0 5%; }
h1 { text-align: center; font-size: 1.6em; margin: 2em 0 0.3em; page-break-before: always; }
h2 { text-align: center; font-size: 1.3em; margin: 2em 0 1em; }
.chapter-no { text-align: center; font-size: 0.8em; letter-spacing: 0.2em; margin-top: 3em; color: #555; }
p { text-indent: 1.5em; margin: 0; text-align: justify; }
p.first, p.noindent { text-indent: 0; }
p.break { text-align: center; text-indent: 0; margin: 1em 0; }
.center { text-align: center; text-indent: 0; }
.titlepage h1 { margin-top: 30%; font-size: 2em; page-break-before: avoid; }
.titlepage .subtitle { font-style: italic; font-size: 1.2em; }
.titlepage .author { margin-top: 3em; font-size: 1.2em; }
.small p { font-size: 0.8em; text-indent: 0; margin-bottom: 0.8em; }
.dedication { margin-top: 30%; font-style: italic; text-align: center; text-indent: 0; }
nav ol { list-style: none; padding: 0; }
nav li { margin: 0.4em 0; }
.cover { margin: 0; padding: 0; text-align: center; }
.cover img { max-width: 100%; max-height: 100%; }
.illus { text-align: center; margin: 1em 0 1.5em; }
.illus img { max-width: 100%; max-height: 40vh; }
.illus-full { text-align: center; page-break-after: always; margin: 0; }
.illus-full img { max-width: 100%; max-height: 95vh; }
.picture-text { text-align: center; font-size: 1.4em; line-height: 1.6; margin: 3em 1em; }
.picture-text p { text-indent: 0; margin: 0 0 0.8em; }`;

function proseHtml(text: string) {
  let first = true;
  return toParagraphs(text)
    .map((p) => {
      if (p.kind === "break") {
        first = true;
        return `<p class="break">* * *</p>`;
      }
      const html = `<p${first ? ` class="first"` : ""}>${esc(p.text)}</p>`;
      first = false;
      return html;
    })
    .join("\n");
}

/** EPUB 3 ebook (works with Amazon KDP, Apple Books, Google Play Books, Kobo…). */
export async function buildEpub(book: BookContent): Promise<Uint8Array> {
  const s = book.settings;
  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
  );

  type Item = { id: string; href: string; type: string; props?: string; inSpine: boolean; navTitle?: string };
  const items: Item[] = [];
  const add = (id: string, href: string, content: string | Uint8Array, type: string, inSpine: boolean, navTitle?: string, props?: string) => {
    zip.file(`OEBPS/${href}`, content);
    items.push({ id, href, type, inSpine, navTitle, props });
  };

  zip.file("OEBPS/styles.css", CSS);
  items.push({ id: "css", href: "styles.css", type: "text/css", inSpine: false });

  if (book.cover) {
    const ext = book.cover.mime === "image/png" ? "png" : "jpg";
    add("cover-image", `images/cover.${ext}`, book.cover.data, book.cover.mime, false, undefined, "cover-image");
    add("cover", "cover.xhtml", page("Cover", `<div class="cover"><img src="images/cover.${ext}" alt="${esc(book.title)}"/></div>`, "cover"), "application/xhtml+xml", true);
  }

  add(
    "title",
    "title.xhtml",
    page(
      book.title,
      `<div class="titlepage"><h1>${esc(book.title)}</h1>${book.subtitle ? `<p class="center subtitle">${esc(book.subtitle)}</p>` : ""}<p class="center author">${esc(book.author)}</p></div>`,
    ),
    "application/xhtml+xml",
    true,
    "Title Page",
  );
  add(
    "copyright",
    "copyright.xhtml",
    page(
      "Copyright",
      `<div class="small"><p>Copyright © ${s.copyrightYear} ${esc(book.author)}. All rights reserved.</p><p>No part of this book may be reproduced in any form without written permission from the author, except for brief quotations in reviews.</p>${s.isbn ? `<p>ISBN: ${esc(s.isbn)}</p>` : ""}${s.publisherName ? `<p>Published by ${esc(s.publisherName)}</p>` : ""}</div>`,
    ),
    "application/xhtml+xml",
    true,
  );
  if (s.dedication.trim()) add("dedication", "dedication.xhtml", page("Dedication", `<p class="dedication">${esc(s.dedication.trim())}</p>`), "application/xhtml+xml", true);
  if (s.epigraph.trim()) add("epigraph", "epigraph.xhtml", page("Epigraph", `<p class="dedication">${esc(s.epigraph.trim())}</p>`), "application/xhtml+xml", true);

  // Navigation (table of contents) — placed after the front matter
  const navIndex = items.length;
  book.chapters.forEach((ch) => {
    // Illustrations: image files + where they go (full page before the chapter, or under the title)
    const img = (p: (typeof ch.pictures)[number], i: number) => {
      const ext = p.mime === "image/png" ? "png" : "jpg";
      const href = `images/ch${ch.number}-${i + 1}.${ext}`;
      zip.file(`OEBPS/${href}`, p.data);
      items.push({ id: `img-ch${ch.number}-${i + 1}`, href, type: p.mime, inSpine: false });
      return `<div class="${p.placement === "full_page_before" ? "illus-full" : "illus"}"><img src="${href}" alt=""/></div>`;
    };
    const tags = ch.pictures.map((p, i) => ({ placement: p.placement, html: img(p, i) }));
    const before = tags.filter((t) => t.placement === "full_page_before").map((t) => t.html).join("\n");
    const under = tags.filter((t) => t.placement === "after_title").map((t) => t.html).join("\n");
    add(
      `ch${ch.number}`,
      `chapter-${ch.number}.xhtml`,
      // Picture book page: the picture, then the page text (no "CHAPTER" heading)
      book.picture
        ? page(`Page ${ch.number}`, `${before}${under}\n<div class="picture-text">${proseHtml(ch.content)}</div>`)
        : page(
            ch.title,
            `${before}<p class="chapter-no">CHAPTER ${ch.number}</p>\n<h1 style="page-break-before: avoid; margin-top: 0.3em">${esc(ch.title)}</h1>\n${under}\n${proseHtml(ch.content)}`,
          ),
      "application/xhtml+xml",
      true,
      book.picture ? `Page ${ch.number}` : `${ch.number}. ${ch.title}`,
    );
  });
  if (s.acknowledgements.trim()) add("ack", "acknowledgements.xhtml", page("Acknowledgements", `<h2>Acknowledgements</h2>\n${proseHtml(s.acknowledgements)}`), "application/xhtml+xml", true, "Acknowledgements");
  if (s.aboutAuthor.trim()) add("about", "about.xhtml", page("About the Author", `<h2>About the Author</h2>\n${proseHtml(s.aboutAuthor)}`), "application/xhtml+xml", true, "About the Author");

  const navEntries = items.filter((i) => i.navTitle);
  const navBody = `<nav epub:type="toc" id="toc"><h2>Contents</h2><ol>${navEntries.map((i) => `<li><a href="${i.href}">${esc(i.navTitle!)}</a></li>`).join("")}</ol></nav>`;
  zip.file("OEBPS/nav.xhtml", page("Contents", navBody));
  items.splice(navIndex, 0, { id: "nav", href: "nav.xhtml", type: "application/xhtml+xml", props: "nav", inSpine: s.includeToc && !book.picture });

  // EPUB 2 table of contents, for older readers
  zip.file(
    "OEBPS/toc.ncx",
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:uuid:${book.id}"/></head>
<docTitle><text>${esc(book.title)}</text></docTitle><navMap>${navEntries
      .map((i, n) => `<navPoint id="np${n + 1}" playOrder="${n + 1}"><navLabel><text>${esc(i.navTitle!)}</text></navLabel><content src="${i.href}"/></navPoint>`)
      .join("")}</navMap></ncx>`,
  );
  items.push({ id: "ncx", href: "toc.ncx", type: "application/x-dtbncx+xml", inSpine: false });

  const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="en">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:${randomUUID()}</dc:identifier>
    <dc:title>${esc(book.title)}</dc:title>
    <dc:creator>${esc(book.author)}</dc:creator>
    <dc:language>en</dc:language>
    <dc:rights>Copyright © ${s.copyrightYear} ${esc(book.author)}</dc:rights>
    ${s.publisherName ? `<dc:publisher>${esc(s.publisherName)}</dc:publisher>` : ""}
    <meta property="dcterms:modified">${modified}</meta>
    ${book.cover ? `<meta name="cover" content="cover-image"/>` : ""}
  </metadata>
  <manifest>
    ${items.map((i) => `<item id="${i.id}" href="${i.href}" media-type="${i.type}"${i.props ? ` properties="${i.props}"` : ""}/>`).join("\n    ")}
  </manifest>
  <spine toc="ncx">
    ${items.filter((i) => i.inSpine).map((i) => `<itemref idref="${i.id}"/>`).join("\n    ")}
  </spine>
</package>`,
  );

  return new Uint8Array(await zip.generateAsync({ type: "uint8array", mimeType: "application/epub+zip", compression: "DEFLATE" }));
}
