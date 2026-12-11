// ============================================
// TwReplyExport Pro v3.0 — Book Export Engine
// Exports compiled Books (from Web Articles, X
// Articles, or Threads) to:
//   - EPUB E-Book (.epub) with embedded images
//   - Book-Formatted Word (.docx) with cover,
//     page breaks, figures, & bibliography
//   - Offline Interactive HTML Book (.html)
//   - Markdown Book Bundle (.zip: chapters + images + refs)
//   - Standalone Markdown Book (.md)
//   - Structured Book JSON (.json)
// ============================================

(function (root) {
  const bookImageCache = new Map();

  const BookExport = {
    async fetchBookImages(book, options = {}) {
      const onProgress = options.onProgress || (() => {});
      const forDocx = Boolean(options.forDocx);
      const urls = collectBookImageUrls(book);
      const total = urls.length;
      const results = new Map();
      if (total === 0) return results;

      let completed = 0;
      let cursor = 0;
      const CONCURRENCY = 4;

      const worker = async () => {
        while (cursor < urls.length) {
          const url = urls[cursor++];
          try {
            const asset = await fetchBookImage(url, forDocx);
            if (asset) results.set(url, asset);
          } catch (err) {
            console.warn('TwReplyExport Pro (Book): Image fetch failed:', url, err.message);
          } finally {
            completed++;
            onProgress(completed, total);
          }
        }
      };

      const workers = [];
      for (let i = 0; i < Math.min(CONCURRENCY, urls.length); i++) {
        workers.push(worker());
      }
      await Promise.all(workers);
      return results;
    },

    /**
     * 1. Build Book-Formatted Word (.docx) with Title Page, Preface, TOC,
     *    Page-Broken Chapters, Embedded Figures, and Bibliography.
     */
    async toBookDOCX(book, options = {}) {
      const { DocxBuilder } = root.ZipDocx;
      const embedImages = options.embedImages !== false;
      const imageMap = embedImages
        ? await this.fetchBookImages(book, { forDocx: true, onProgress: options.onProgress })
        : new Map();

      const m = book.meta;
      const doc = new DocxBuilder({ title: m.title, authorName: m.author });

      // --- COVER / TITLE PAGE ---
      doc.addChapterKicker((m.publisher || 'DIGITAL BOOK EDITION').toUpperCase());
      doc.addTitle(m.title);
      if (m.subtitle) {
        doc.addParagraph(m.subtitle, { size: 26, italic: true, color: '475569', spaceBefore: 40, spaceAfter: 140 });
      }
      doc.addParagraph(`By ${m.author}`, { bold: true, size: 24, color: '0F172A', spaceBefore: 60, spaceAfter: 60 });
      if (m.publishedAt) {
        doc.addParagraph(`Originally Published: ${formatDate(m.publishedAt)}`, { size: 19, color: '64748B', spaceBefore: 0, spaceAfter: 40 });
      }
      doc.addParagraph(`${m.edition || 'First Digital Edition'}  •  Compiled ${formatDate(m.compiledAt)}`, {
        size: 18, color: '64748B', spaceBefore: 0, spaceAfter: 160
      });

      if (m.coverImageUrl && imageMap.has(m.coverImageUrl)) {
        const coverAsset = imageMap.get(m.coverImageUrl);
        doc.addImage(coverAsset.bytes, coverAsset.mimeType, m.title);
      }

      doc.addPageBreak();

      // --- COLOPHON, STATS & PREFACE ---
      doc.addHeading('About This Edition', 1);
      doc.addTable(
        ['Chapters', 'Words', 'Reading Time', 'Figures', 'References'],
        [[String(m.chapterCount), String(m.wordCount), `~${m.readingTimeMin} min`, String(m.figureCount), String(m.referenceCount)]]
      );

      if (m.sourceUrls && m.sourceUrls.length > 0) {
        for (const src of m.sourceUrls) {
          doc.addLinkParagraph(src.title || 'Source', src.url);
        }
      } else if (m.sourceUrl) {
        doc.addLinkParagraph('Original Source', m.sourceUrl);
      }

      if (m.preface) {
        doc.addHeading(book.summary?.aiEnhanced ? 'Preface (AI-Edited)' : 'Preface', 2);
        doc.addCalloutBox('', m.preface, '1D4ED8', 'F8FAFC');
      }

      if (book.summary?.keyTakeaways?.length > 0) {
        doc.addHeading('Key Takeaways', 2);
        for (const kp of book.summary.keyTakeaways) {
          doc.addBullet(kp);
        }
      }

      if (book.topics?.keywords?.length > 0) {
        doc.addParagraph(`Index Keywords: ${book.topics.keywords.join('  •  ')}`, {
          italic: true, color: '475569', size: 18, spaceBefore: 80, spaceAfter: 120
        });
      }

      // --- TABLE OF CONTENTS ---
      doc.addHeading('Table of Contents', 2);
      for (const ch of book.chapters) {
        doc.addParagraph(`Chapter ${ch.index}: ${ch.title}  (${ch.readingTimeMin} min read)`, {
          bold: true, size: 20, color: '1E293B', indentLeft: 200, spaceBefore: 30, spaceAfter: 40
        });
      }
      if (book.figures.length > 0) {
        doc.addParagraph(`Appendix A: List of Figures (${book.figures.length})`, {
          size: 20, color: '475569', indentLeft: 200, spaceBefore: 30, spaceAfter: 40
        });
      }
      if (book.references.length > 0) {
        doc.addParagraph(`Appendix B: References & Bibliography (${book.references.length})`, {
          size: 20, color: '475569', indentLeft: 200, spaceBefore: 30, spaceAfter: 40
        });
      }

      // --- CHAPTERS ---
      for (const ch of book.chapters) {
        doc.addPageBreak();
        doc.addChapterKicker(`CHAPTER ${ch.index}`);
        doc.addHeading(ch.title, 1);

        if (ch.author || ch.sourceUrl) {
          const chMeta = [ch.author ? `By ${ch.author}` : '', `${ch.wordCount} words`, `~${ch.readingTimeMin} min`].filter(Boolean).join('  •  ');
          doc.addParagraph(chMeta, { color: '64748B', size: 18, spaceBefore: 0, spaceAfter: 60 });
        }

        if (ch.summary && book.chapters.length > 1) {
          doc.addCalloutBox('Chapter Overview', ch.summary, '0EA5E9', 'F0F9FF');
        }

        for (const b of ch.blocks) {
          const citSuffix = b.citations?.length ? ` [${b.citations.join(', ')}]` : '';

          switch (b.type) {
            case 'heading': {
              const lvl = Math.min(3, Math.max(2, b.level || 2));
              doc.addHeading(b.text, lvl);
              break;
            }
            case 'paragraph': {
              doc.addParagraph(`${b.text}${citSuffix}`, { size: 21, color: '1E293B', spaceBefore: 40, spaceAfter: 110 });
              break;
            }
            case 'blockquote': {
              doc.addCalloutBox('', `${b.text}${citSuffix}`, '64748B', 'F8FAFC');
              break;
            }
            case 'code': {
              if (b.language) {
                doc.addParagraph(`Code (${b.language}):`, { bold: true, size: 17, color: '475569', spaceBefore: 60, spaceAfter: 20 });
              }
              doc.addCodeBlock(b.text);
              break;
            }
            case 'list': {
              (b.items || []).forEach((item, idx) => {
                const prefix = b.ordered ? `${idx + 1}. ` : '•  ';
                doc.addParagraph(`${prefix}${item}`, { size: 20, indentLeft: 320, spaceBefore: 25, spaceAfter: 55 });
              });
              break;
            }
            case 'image': {
              const cap = b.figureNumber
                ? `Figure ${b.figureNumber}${b.caption ? ': ' + b.caption : ''}`
                : (b.caption || '');
              const asset = imageMap.get(b.url);
              if (asset && asset.bytes) {
                doc.addImage(asset.bytes, asset.mimeType, cap, b.width, b.height);
              } else {
                doc.addLinkParagraph(cap || 'Figure', b.url);
              }
              break;
            }
            case 'table': {
              if (b.headers?.length && b.rows?.length) {
                doc.addTable(b.headers, b.rows);
              }
              break;
            }
            case 'hr': {
              doc.addDivider();
              break;
            }
          }
        }
      }

      // --- APPENDIX A: LIST OF FIGURES ---
      if (book.figures.length > 0) {
        doc.addPageBreak();
        doc.addChapterKicker('APPENDIX A');
        doc.addHeading(`List of Figures (${book.figures.length})`, 1);
        const figRows = book.figures.map((f) => [
          `Fig. ${f.number}`,
          `Ch. ${f.chapterIndex}`,
          f.caption || f.alt || 'Illustration',
          f.url
        ]);
        doc.addTable(['Figure', 'Chapter', 'Caption', 'Source URL'], figRows);
      }

      // --- APPENDIX B: REFERENCES & BIBLIOGRAPHY ---
      if (book.references.length > 0) {
        doc.addPageBreak();
        doc.addChapterKicker('APPENDIX B');
        doc.addHeading(`References & Bibliography (${book.references.length})`, 1);
        const refRows = book.references.map((r) => [
          `[${r.number}]`,
          r.title,
          r.domain || '-',
          r.citedInChapters.map((c) => `Ch.${c}`).join(', '),
          r.url || '-'
        ]);
        doc.addTable(['Ref', 'Title / Citation', 'Domain', 'Cited In', 'URL'], refRows);
      }

      return doc.build();
    },

    /**
     * 2. Build Valid EPUB 3.0 + EPUB 2 E-Book (.epub) with Embedded Images & References.
     *    Opens in Apple Books, Kindle, Calibre, Kobo, Google Play Books.
     */
    async toBookEPUB(book, options = {}) {
      const { MiniZip } = root.ZipDocx;
      const embedImages = options.embedImages !== false;
      const imageMap = embedImages
        ? await this.fetchBookImages(book, { forDocx: false, onProgress: options.onProgress })
        : new Map();

      const zip = new MiniZip();
      const m = book.meta;
      const bookUuid = `urn:uuid:twreplybook-${Date.now().toString(36)}`;

      // EPUB OCF requirement: 'mimetype' MUST be first, uncompressed, no UTF-8 extra flags
      zip.addFile('mimetype', 'application/epub+zip', { noUtf8Flag: true });

      zip.addFile(
        'META-INF/container.xml',
        `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
      );

      // Book CSS
      const epubCss = `
body { font-family: Georgia, "Times New Roman", serif; line-height: 1.65; color: #1a1a1a; margin: 1.2em; }
h1, h2, h3, h4 { font-family: "Helvetica Neue", Arial, sans-serif; color: #0f172a; line-height: 1.25; }
.kicker { font-family: Arial, sans-serif; font-size: 0.78em; letter-spacing: 0.14em; color: #1d4ed8; font-weight: bold; text-transform: uppercase; margin-bottom: 0.3em; }
.cover-box { text-align: center; padding: 2em 0.5em; }
.cover-img { max-width: 90%; max-height: 55vh; border-radius: 6px; margin: 1.2em auto; }
.subtitle { font-style: italic; color: #475569; font-size: 1.15em; }
.callout { background: #f1f5f9; border-left: 4px solid #1d4ed8; padding: 0.8em 1em; margin: 1em 0; }
blockquote { background: #f8fafc; border-left: 3px solid #64748b; padding: 0.7em 1em; margin: 1em 0; font-style: italic; color: #334155; }
pre { background: #f1f5f9; padding: 0.8em; border-radius: 4px; font-family: monospace; font-size: 0.85em; white-space: pre-wrap; word-break: break-word; }
figure { margin: 1.3em 0; text-align: center; page-break-inside: avoid; }
figure img { max-width: 100%; height: auto; border-radius: 4px; }
figcaption { font-size: 0.85em; color: #475569; font-style: italic; margin-top: 0.4em; }
table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 0.9em; }
th, td { border: 1px solid #cbd5e1; padding: 0.45em 0.6em; text-align: left; }
th { background: #e2e8f0; }
.cite { font-size: 0.75em; vertical-align: super; color: #1d4ed8; text-decoration: none; }
.ref-item { margin-bottom: 0.75em; font-size: 0.92em; word-break: break-word; }
`;
      zip.addFile('OEBPS/styles.css', epubCss);

      // Register & embed images in OEBPS/images/
      const localImgMap = new Map(); // remoteUrl -> { href, id, mediaType }
      let imgCounter = 1;
      for (const [url, asset] of imageMap.entries()) {
        const ext = asset.ext || 'jpg';
        const href = `images/img_${String(imgCounter).padStart(3, '0')}.${ext}`;
        const mediaType = asset.mimeType || (ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : 'image/jpeg');
        localImgMap.set(url, { href, id: `img_${imgCounter}`, mediaType });
        zip.addFile(`OEBPS/${href}`, asset.bytes);
        imgCounter++;
      }

      const xhtmlWrap = (title, body) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>${escXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
${body}
</body>
</html>`;

      const manifestItems = [
        `<item id="css" href="styles.css" media-type="text/css"/>`,
        `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
        `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`
      ];
      for (const info of localImgMap.values()) {
        const isCoverImg = m.coverImageUrl && localImgMap.get(m.coverImageUrl)?.id === info.id;
        manifestItems.push(
          `<item id="${info.id}" href="${info.href}" media-type="${info.mediaType}"${isCoverImg ? ' properties="cover-image"' : ''}/>`
        );
      }

      const spineIds = [];
      const tocEntries = [];

      // 1. Cover Page
      const coverImgInfo = m.coverImageUrl ? localImgMap.get(m.coverImageUrl) : null;
      const coverBody = `
        <div class="cover-box">
          <div class="kicker">${escXml(m.publisher || 'Digital Book Edition')}</div>
          <h1>${escXml(m.title)}</h1>
          ${m.subtitle ? `<p class="subtitle">${escXml(m.subtitle)}</p>` : ''}
          ${coverImgInfo ? `<img class="cover-img" src="${coverImgInfo.href}" alt="${escXml(m.title)}"/>` : ''}
          <p><strong>${escXml(m.author)}</strong></p>
          <p style="font-size:0.85em;color:#64748b;">${escXml(m.edition || '')}${m.publishedAt ? ' · ' + escXml(formatDate(m.publishedAt)) : ''}</p>
        </div>`;
      zip.addFile('OEBPS/cover.xhtml', xhtmlWrap(m.title, coverBody));
      manifestItems.push(`<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`);
      spineIds.push('cover');
      tocEntries.push({ id: 'cover', href: 'cover.xhtml', title: 'Cover' });

      // 2. Frontmatter (Preface & Takeaways)
      const frontBody = `
        <h1>Preface &amp; Overview</h1>
        <div class="callout">${escXml(m.preface)}</div>
        <p><strong>Chapters:</strong> ${m.chapterCount} · <strong>Words:</strong> ${m.wordCount} (~${m.readingTimeMin} min read) · <strong>Figures:</strong> ${m.figureCount} · <strong>References:</strong> ${m.referenceCount}</p>
        ${book.summary?.keyTakeaways?.length ? `<h2>Key Takeaways</h2><ul>${book.summary.keyTakeaways.map((k) => `<li>${escXml(k)}</li>`).join('')}</ul>` : ''}
        ${m.sourceUrls?.length ? `<h2>Sources</h2><ul>${m.sourceUrls.map((s) => `<li><a href="${escXml(s.url)}">${escXml(s.title || s.url)}</a></li>`).join('')}</ul>` : ''}
      `;
      zip.addFile('OEBPS/frontmatter.xhtml', xhtmlWrap('Preface & Overview', frontBody));
      manifestItems.push(`<item id="frontmatter" href="frontmatter.xhtml" media-type="application/xhtml+xml"/>`);
      spineIds.push('frontmatter');
      tocEntries.push({ id: 'frontmatter', href: 'frontmatter.xhtml', title: 'Preface & Overview' });

      // 3. Chapters
      for (const ch of book.chapters) {
        const chFile = `ch_${String(ch.index).padStart(2, '0')}.xhtml`;
        const chId = `ch_${ch.index}`;
        const parts = [
          `<div class="kicker">Chapter ${ch.index}</div>`,
          `<h1>${escXml(ch.title)}</h1>`
        ];
        if (ch.summary && book.chapters.length > 1) {
          parts.push(`<div class="callout"><strong>Chapter Overview:</strong> ${escXml(ch.summary)}</div>`);
        }

        for (const b of ch.blocks) {
          const citHtml = b.citations?.length
            ? ' ' + b.citations.map((n) => `<a class="cite" href="references.xhtml#ref-${n}">[${n}]</a>`).join('')
            : '';

          switch (b.type) {
            case 'heading': {
              const lvl = Math.min(4, Math.max(2, b.level || 2));
              parts.push(`<h${lvl}>${escXml(b.text)}</h${lvl}>`);
              break;
            }
            case 'paragraph':
              parts.push(`<p>${escXml(b.text)}${citHtml}</p>`);
              break;
            case 'blockquote':
              parts.push(`<blockquote>${escXml(b.text)}${citHtml}</blockquote>`);
              break;
            case 'code':
              parts.push(`<pre><code>${escXml(b.text)}</code></pre>`);
              break;
            case 'list': {
              const tag = b.ordered ? 'ol' : 'ul';
              parts.push(`<${tag}>${(b.items || []).map((it) => `<li>${escXml(it)}</li>`).join('')}</${tag}>`);
              break;
            }
            case 'image': {
              const imgInfo = localImgMap.get(b.url);
              const cap = b.figureNumber ? `Figure ${b.figureNumber}${b.caption ? ': ' + b.caption : ''}` : (b.caption || '');
              if (imgInfo) {
                parts.push(`<figure><img src="${imgInfo.href}" alt="${escXml(b.alt || cap)}"/>${cap ? `<figcaption>${escXml(cap)}</figcaption>` : ''}</figure>`);
              } else {
                parts.push(`<p><em>[${escXml(cap || 'Figure')}: ${escXml(b.url)}]</em></p>`);
              }
              break;
            }
            case 'table':
              if (b.headers?.length && b.rows?.length) {
                parts.push(`<table><thead><tr>${b.headers.map((h) => `<th>${escXml(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${escXml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
              }
              break;
            case 'hr':
              parts.push('<hr/>');
              break;
          }
        }

        zip.addFile(`OEBPS/${chFile}`, xhtmlWrap(`Chapter ${ch.index}: ${ch.title}`, parts.join('\n')));
        manifestItems.push(`<item id="${chId}" href="${chFile}" media-type="application/xhtml+xml"/>`);
        spineIds.push(chId);
        tocEntries.push({ id: chId, href: chFile, title: `Chapter ${ch.index}: ${ch.title}` });
      }

      // 4. Figures Appendix
      if (book.figures.length > 0) {
        const figItems = book.figures.map((f) => {
          const info = localImgMap.get(f.url);
          return `<div class="ref-item"><strong>Figure ${escXml(f.number)}</strong> (Ch. ${f.chapterIndex}): ${escXml(f.caption || f.alt)}${info ? `<br/><img src="${info.href}" style="max-width:280px;margin-top:6px;" alt=""/>` : ''}</div>`;
        }).join('\n');
        zip.addFile('OEBPS/figures.xhtml', xhtmlWrap('List of Figures', `<h1>List of Figures</h1>\n${figItems}`));
        manifestItems.push(`<item id="figures" href="figures.xhtml" media-type="application/xhtml+xml"/>`);
        spineIds.push('figures');
        tocEntries.push({ id: 'figures', href: 'figures.xhtml', title: `List of Figures (${book.figures.length})` });
      }

      // 5. References Appendix
      if (book.references.length > 0) {
        const refItems = book.references.map((r) => `
          <div class="ref-item" id="ref-${r.number}">
            <strong>[${r.number}]</strong> ${escXml(r.title)}
            ${r.domain ? ` <em>(${escXml(r.domain)})</em>` : ''}
            — Cited in Ch. ${r.citedInChapters.join(', ')}
            ${r.url ? `<br/><a href="${escXml(r.url)}">${escXml(r.url)}</a>` : ''}
          </div>`).join('\n');
        zip.addFile('OEBPS/references.xhtml', xhtmlWrap('References & Bibliography', `<h1>References &amp; Bibliography</h1>\n${refItems}`));
        manifestItems.push(`<item id="references" href="references.xhtml" media-type="application/xhtml+xml"/>`);
        spineIds.push('references');
        tocEntries.push({ id: 'references', href: 'references.xhtml', title: `References (${book.references.length})` });
      }

      // 6. nav.xhtml (EPUB 3) & toc.ncx (EPUB 2)
      const navBody = `
        <nav epub:type="toc" id="toc">
          <h1>Table of Contents</h1>
          <ol>${tocEntries.map((t) => `<li><a href="${t.href}">${escXml(t.title)}</a></li>`).join('\n')}</ol>
        </nav>`;
      zip.addFile('OEBPS/nav.xhtml', xhtmlWrap('Table of Contents', navBody));

      const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookUuid}"/>
    <meta name="dtb:depth" content="1"/>
  </head>
  <docTitle><text>${escXml(m.title)}</text></docTitle>
  <navMap>
    ${tocEntries.map((t, i) => `<navPoint id="${t.id}" playOrder="${i + 1}"><navLabel><text>${escXml(t.title)}</text></navLabel><content src="${t.href}"/></navPoint>`).join('\n    ')}
  </navMap>
</ncx>`;
      zip.addFile('OEBPS/toc.ncx', ncx);

      // 7. content.opf
      const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">${bookUuid}</dc:identifier>
    <dc:title>${escXml(m.title)}</dc:title>
    <dc:creator>${escXml(m.author)}</dc:creator>
    <dc:publisher>${escXml(m.publisher || 'TwReplyExport Pro')}</dc:publisher>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineIds.map((id) => `<itemref idref="${id}"/>`).join('\n    ')}
  </spine>
</package>`;
      zip.addFile('OEBPS/content.opf', opf);

      return zip.generateUint8Array();
    },

    /**
     * 3. Build Organized Markdown Book (single file or relative local image map).
     */
    toBookMarkdown(book, options = {}) {
      const localImagePaths = options.localImagePaths || null;
      const resolveImg = (url) => (localImagePaths && localImagePaths.has(url) ? localImagePaths.get(url) : url);
      const m = book.meta;
      const lines = [];

      // YAML Frontmatter
      lines.push('---');
      lines.push(`title: "${escapeYaml(m.title)}"`);
      if (m.subtitle) lines.push(`subtitle: "${escapeYaml(m.subtitle)}"`);
      lines.push(`author: "${escapeYaml(m.author)}"`);
      lines.push(`publisher: "${escapeYaml(m.publisher)}"`);
      lines.push(`edition: "${escapeYaml(m.edition)}"`);
      lines.push(`chapters: ${m.chapterCount}`);
      lines.push(`figures: ${m.figureCount}`);
      lines.push(`references: ${m.referenceCount}`);
      lines.push(`reading_time: "${m.readingTimeMin} min"`);
      if (m.sourceUrl) lines.push(`source: "${escapeYaml(m.sourceUrl)}"`);
      if (book.topics?.keywords?.length) {
        lines.push(`tags: [${book.topics.keywords.map((k) => `"${escapeYaml(k)}"`).join(', ')}]`);
      }
      lines.push('---');
      lines.push('');

      // Cover & Title
      lines.push(`# ${m.title}`);
      if (m.subtitle) lines.push(`### *${m.subtitle}*`);
      lines.push('');
      lines.push(`> **Author:** ${m.author}  `);
      lines.push(`> **Edition:** ${m.edition} · **Chapters:** ${m.chapterCount} · **Reading Time:** ~${m.readingTimeMin} min (${m.wordCount} words)  `);
      if (m.sourceUrl) lines.push(`> **Source:** ${m.sourceUrl}`);
      lines.push('');

      if (m.coverImageUrl) {
        lines.push(`![${m.title}](${resolveImg(m.coverImageUrl)})`);
        lines.push('');
      }

      // Preface & Takeaways
      lines.push('## Preface & Overview');
      lines.push('');
      lines.push(m.preface || '');
      lines.push('');
      if (book.summary?.keyTakeaways?.length) {
        lines.push('### Key Takeaways');
        lines.push('');
        for (const kp of book.summary.keyTakeaways) lines.push(`- ${kp}`);
        lines.push('');
      }

      // Table of Contents
      lines.push('## Table of Contents');
      lines.push('');
      for (const ch of book.chapters) {
        lines.push(`- **Chapter ${ch.index}: ${ch.title}** (*~${ch.readingTimeMin} min*)`);
      }
      if (book.figures.length > 0) lines.push(`- **Appendix A: List of Figures (${book.figures.length})**`);
      if (book.references.length > 0) lines.push(`- **Appendix B: References & Bibliography (${book.references.length})**`);
      lines.push('');
      lines.push('---');
      lines.push('');

      // Chapters
      for (const ch of book.chapters) {
        lines.push(`## Chapter ${ch.index}: ${ch.title}`);
        lines.push('');
        if (ch.summary && book.chapters.length > 1) {
          lines.push(`> **Chapter Overview:** ${ch.summary}`);
          lines.push('');
        }
        lines.push(...renderChapterBlocksMarkdown(ch.blocks, resolveImg));
        lines.push('---');
        lines.push('');
      }

      // Figures Appendix
      if (book.figures.length > 0) {
        lines.push('## Appendix A: List of Figures');
        lines.push('');
        for (const f of book.figures) {
          lines.push(`- **Figure ${f.number}** *(Chapter ${f.chapterIndex})*: ${f.caption || f.alt} — [Image](${resolveImg(f.url)})`);
        }
        lines.push('');
      }

      // References Appendix
      if (book.references.length > 0) {
        lines.push('## Appendix B: References & Bibliography');
        lines.push('');
        for (const r of book.references) {
          lines.push(`${r.number}. **${r.title}** (${r.domain}) — *Cited in Chapter ${r.citedInChapters.join(', ')}*${r.url ? ` — ${r.url}` : ''}`);
        }
        lines.push('');
      }

      return lines.join('\n');
    },

    /**
     * 4. Build Multi-File Markdown Book Bundle (.zip: BOOK_README.md + chapters/ + images/ + REFERENCES.md).
     */
    async toBookMarkdownZip(book, options = {}) {
      const { MiniZip } = root.ZipDocx;
      const imageMap = await this.fetchBookImages(book, { forDocx: false, onProgress: options.onProgress });
      const zip = new MiniZip();

      const localFromRoot = new Map();
      const localFromChapters = new Map();
      let idx = 1;
      for (const [url, asset] of imageMap.entries()) {
        const ext = asset.ext || 'jpg';
        const relPath = `images/fig_${String(idx++).padStart(3, '0')}.${ext}`;
        localFromRoot.set(url, `./${relPath}`);
        localFromChapters.set(url, `../${relPath}`);
        zip.addFile(relPath, asset.bytes);
      }

      // Individual chapter markdown files
      const tocLines = [];
      for (const ch of book.chapters) {
        const chFile = `chapters/${String(ch.index).padStart(2, '0')}_${slugify(ch.title)}.md`;
        const chLines = [
          `# Chapter ${ch.index}: ${ch.title}`,
          '',
          ch.summary ? `> **Overview:** ${ch.summary}\n` : '',
          ...renderChapterBlocksMarkdown(ch.blocks, (u) => localFromChapters.get(u) || u),
          '',
          `---`,
          `[← Back to Book Index](../BOOK_README.md) · [References →](../REFERENCES.md)`
        ];
        zip.addFile(chFile, chLines.join('\n'));
        tocLines.push(`- [Chapter ${ch.index}: ${ch.title}](./${chFile}) (*~${ch.readingTimeMin} min*)`);
      }

      // REFERENCES.md
      const refLines = [
        `# References & Bibliography`,
        '',
        ...book.references.map((r) => `${r.number}. **${r.title}** (${r.domain}) — *Cited in Ch. ${r.citedInChapters.join(', ')}*${r.url ? `\n   ${r.url}` : ''}`)
      ];
      zip.addFile('REFERENCES.md', refLines.join('\n'));

      // FIGURES.md
      const figLines = [
        `# List of Figures (${book.figures.length})`,
        '',
        ...book.figures.map((f) => `### Figure ${f.number} (Chapter ${f.chapterIndex})\n![${(f.caption || '').replace(/[\[\]]/g, '')}](${localFromRoot.get(f.url) || f.url})\n*${f.caption || f.alt}*\n`)
      ];
      zip.addFile('FIGURES.md', figLines.join('\n'));

      // BOOK_README.md
      const m = book.meta;
      const readmeLines = [
        `# ${m.title}`,
        m.subtitle ? `### *${m.subtitle}*` : '',
        '',
        `> **Author:** ${m.author} · **Edition:** ${m.edition} · **${m.wordCount} words (~${m.readingTimeMin} min)**`,
        '',
        m.coverImageUrl ? `![Cover](${localFromRoot.get(m.coverImageUrl) || m.coverImageUrl})\n` : '',
        `## Preface`,
        m.preface || '',
        '',
        `## Chapters`,
        ...tocLines,
        `- [List of Figures (${book.figures.length})](./FIGURES.md)`,
        `- [References & Bibliography (${book.references.length})](./REFERENCES.md)`
      ];
      zip.addFile('BOOK_README.md', readmeLines.join('\n'));

      // COMPLETE_BOOK.md & book_data.json
      zip.addFile('COMPLETE_BOOK.md', this.toBookMarkdown(book, { localImagePaths: localFromRoot }));
      zip.addFile('book_data.json', JSON.stringify(book, null, 2));

      return zip.generateUint8Array();
    },

    /**
     * 5. Build Self-Contained Offline Interactive HTML Book with Base64 Images,
     *    Paper Themes (Sepia / Light / Dark), Font Switcher, Citations & Print-to-PDF.
     */
    async toBookHTML(book, options = {}) {
      const embedImages = options.embedImages !== false;
      const imageMap = embedImages
        ? await this.fetchBookImages(book, { forDocx: false, onProgress: options.onProgress })
        : new Map();
      const resolveImg = (url) => (imageMap.get(url)?.dataUrl || url);
      const m = book.meta;

      const tocNavHtml = [
        `<li><a href="#preface">Preface &amp; Overview</a></li>`,
        ...book.chapters.map((ch) => `<li><a href="#ch-${ch.index}">Ch. ${ch.index}: ${escXml(ch.title)}</a></li>`),
        ...(book.figures.length ? [`<li><a href="#figures">List of Figures (${book.figures.length})</a></li>`] : []),
        ...(book.references.length ? [`<li><a href="#references">Bibliography (${book.references.length})</a></li>`] : [])
      ].join('');

      const chaptersHtml = book.chapters.map((ch) => {
        const blocksHtml = ch.blocks.map((b) => {
          const citSup = b.citations?.length
            ? ' ' + b.citations.map((n) => `<a class="cite-link" href="#ref-${n}">[${n}]</a>`).join('')
            : '';
          switch (b.type) {
            case 'heading': {
              const lvl = Math.min(4, Math.max(2, b.level || 2));
              return `<h${lvl}>${escXml(b.text)}</h${lvl}>`;
            }
            case 'paragraph':
              return `<p>${escXml(b.text)}${citSup}</p>`;
            case 'blockquote':
              return `<blockquote>${escXml(b.text)}${citSup}</blockquote>`;
            case 'code':
              return `<pre><code>${escXml(b.text)}</code></pre>`;
            case 'list': {
              const tag = b.ordered ? 'ol' : 'ul';
              return `<${tag}>${(b.items || []).map((i) => `<li>${escXml(i)}</li>`).join('')}</${tag}>`;
            }
            case 'image': {
              const cap = b.figureNumber ? `Figure ${b.figureNumber}${b.caption ? ': ' + b.caption : ''}` : (b.caption || '');
              return `<figure class="book-fig"><img src="${escXml(resolveImg(b.url))}" alt="${escXml(b.alt || cap)}" onclick="openLb(this.src, this.alt)" loading="lazy">${cap ? `<figcaption>${escXml(cap)}</figcaption>` : ''}</figure>`;
            }
            case 'table':
              if (!b.headers?.length || !b.rows?.length) return '';
              return `<table><thead><tr>${b.headers.map((h) => `<th>${escXml(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${escXml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
            case 'hr':
              return '<hr class="scene-break">';
            default:
              return '';
          }
        }).join('\n');

        return `
          <section class="chapter" id="ch-${ch.index}">
            <div class="chapter-kicker">Chapter ${ch.index}</div>
            <h2 class="chapter-title">${escXml(ch.title)}</h2>
            <div class="chapter-meta">${ch.author ? `By ${escXml(ch.author)} · ` : ''}${ch.wordCount} words · ~${ch.readingTimeMin} min read</div>
            ${ch.summary && book.chapters.length > 1 ? `<div class="chapter-abstract"><strong>Overview:</strong> ${escXml(ch.summary)}</div>` : ''}
            ${blocksHtml}
          </section>`;
      }).join('\n');

      const figuresHtml = book.figures.length ? `
        <section class="chapter" id="figures">
          <div class="chapter-kicker">Appendix A</div>
          <h2 class="chapter-title">List of Figures (${book.figures.length})</h2>
          <div class="fig-grid">
            ${book.figures.map((f) => `
              <figure class="fig-tile">
                <img src="${escXml(resolveImg(f.url))}" alt="Figure ${escXml(f.number)}: ${escXml(f.caption || f.alt)}" onclick="openLb(this.src, this.alt)">
                <figcaption><strong>Fig. ${escXml(f.number)}</strong> (Ch. ${f.chapterIndex}) — ${escXml(f.caption || f.alt)}</figcaption>
              </figure>`).join('')}
          </div>
        </section>` : '';

      const refsHtml = book.references.length ? `
        <section class="chapter" id="references">
          <div class="chapter-kicker">Appendix B</div>
          <h2 class="chapter-title">References &amp; Bibliography (${book.references.length})</h2>
          <ol class="ref-list">
            ${book.references.map((r) => `
              <li id="ref-${r.number}">
                <strong>${escXml(r.title)}</strong> <span class="ref-domain">(${escXml(r.domain)})</span>
                <span class="ref-cited">· Cited in Ch. ${r.citedInChapters.join(', ')}</span>
                ${r.url ? `<div class="ref-url"><a href="${escXml(r.url)}" target="_blank" rel="noopener">${escXml(r.url)}</a></div>` : ''}
              </li>`).join('')}
          </ol>
        </section>` : '';

      return `<!DOCTYPE html>
<html lang="en" data-paper="sepia" data-font="classic">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escXml(m.title)} — Book Edition</title>
<style>
  :root { --bg: #f6f1e7; --page: #fdfaf3; --text: #2c241b; --muted: #726454; --border: #e5dccb; --accent: #8c3f19; --code-bg: #f1eadc; }
  [data-paper="light"] { --bg: #f1f5f9; --page: #ffffff; --text: #0f172a; --muted: #64748b; --border: #e2e8f0; --accent: #1d4ed8; --code-bg: #f8fafc; }
  [data-paper="dark"] { --bg: #0e131b; --page: #151d28; --text: #e6edf5; --muted: #94a3b8; --border: #263244; --accent: #38bdf8; --code-bg: #1c2736; }
  [data-font="classic"] { --body-font: Georgia, "Palatino Linotype", "Book Antiqua", serif; }
  [data-font="editorial"] { --body-font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: var(--body-font); line-height: 1.75; }
  .toolbar { position: sticky; top: 0; z-index: 40; background: var(--page); border-bottom: 1px solid var(--border); padding: 10px 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; font-family: system-ui, sans-serif; flex-wrap: wrap; }
  .toolbar-title { font-weight: 700; font-size: 13.5px; color: var(--accent); }
  .toolbar-controls { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .tb-btn { padding: 5px 10px; border: 1px solid var(--border); background: var(--bg); color: var(--text); border-radius: 7px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .tb-btn:hover { border-color: var(--accent); color: var(--accent); }
  .shell { max-width: 1120px; margin: 24px auto; padding: 0 20px 70px; display: grid; grid-template-columns: 240px 1fr; gap: 26px; align-items: start; }
  .toc-rail { position: sticky; top: 72px; background: var(--page); border: 1px solid var(--border); border-radius: 12px; padding: 16px; font-family: system-ui, sans-serif; max-height: 82vh; overflow-y: auto; }
  .toc-rail h4 { font-size: 11px; text-transform: uppercase; letter-spacing: 0.7px; color: var(--muted); margin-bottom: 10px; }
  .toc-rail ul { list-style: none; }
  .toc-rail li { margin-bottom: 7px; font-size: 12.5px; line-height: 1.35; }
  .toc-rail a { color: var(--text); text-decoration: none; }
  .toc-rail a:hover { color: var(--accent); }
  .book-page { background: var(--page); border: 1px solid var(--border); border-radius: 14px; padding: 48px 56px; box-shadow: 0 12px 35px rgba(0,0,0,0.06); }
  .cover { text-align: center; padding-bottom: 36px; border-bottom: 2px solid var(--border); margin-bottom: 36px; }
  .cover-kicker { font-family: system-ui, sans-serif; font-size: 11px; font-weight: 800; letter-spacing: 1.6px; text-transform: uppercase; color: var(--accent); margin-bottom: 10px; }
  .cover h1 { font-size: 32px; line-height: 1.2; margin-bottom: 12px; }
  .cover-sub { font-size: 17px; font-style: italic; color: var(--muted); margin-bottom: 18px; }
  .cover-author { font-size: 16px; font-weight: 700; margin-bottom: 6px; }
  .cover-meta { font-family: system-ui, sans-serif; font-size: 12.5px; color: var(--muted); }
  .cover-img { max-width: 100%; max-height: 380px; border-radius: 10px; margin: 22px auto 0; display: block; border: 1px solid var(--border); }
  .preface-box { background: var(--code-bg); border-left: 4px solid var(--accent); padding: 18px 22px; border-radius: 8px; margin: 18px 0 28px; }
  .chapter { padding-top: 32px; border-top: 1px solid var(--border); margin-top: 36px; }
  .chapter-kicker { font-family: system-ui, sans-serif; font-size: 11px; font-weight: 800; letter-spacing: 1.4px; text-transform: uppercase; color: var(--accent); margin-bottom: 6px; }
  .chapter-title { font-size: 25px; line-height: 1.25; margin-bottom: 6px; }
  .chapter-meta { font-family: system-ui, sans-serif; font-size: 12px; color: var(--muted); margin-bottom: 16px; }
  .chapter-abstract { background: var(--code-bg); padding: 12px 16px; border-radius: 8px; margin-bottom: 18px; font-size: 0.94em; }
  .chapter h2, .chapter h3, .chapter h4 { margin: 24px 0 10px; line-height: 1.3; }
  .chapter p { margin-bottom: 15px; font-size: var(--fs, 17px); }
  .chapter blockquote { border-left: 3px solid var(--accent); background: var(--code-bg); padding: 12px 18px; margin: 16px 0; font-style: italic; border-radius: 0 8px 8px 0; }
  .chapter pre { background: var(--code-bg); padding: 14px 16px; border-radius: 8px; overflow-x: auto; font-size: 13.5px; margin: 16px 0; border: 1px solid var(--border); }
  .chapter ul, .chapter ol { padding-left: 24px; margin-bottom: 16px; }
  .chapter li { margin-bottom: 6px; font-size: var(--fs, 17px); }
  .book-fig { margin: 22px 0; text-align: center; }
  .book-fig img { max-width: 100%; max-height: 520px; border-radius: 8px; border: 1px solid var(--border); cursor: zoom-in; }
  .book-fig figcaption { font-size: 13px; color: var(--muted); font-style: italic; margin-top: 6px; }
  table { width: 100%; border-collapse: collapse; margin: 18px 0; font-family: system-ui, sans-serif; font-size: 13.5px; }
  th, td { border: 1px solid var(--border); padding: 9px 11px; text-align: left; }
  th { background: var(--code-bg); }
  .cite-link { font-size: 0.75em; vertical-align: super; color: var(--accent); text-decoration: none; font-weight: 700; }
  .scene-break { border: none; border-top: 1px solid var(--border); margin: 26px auto; width: 40%; }
  .fig-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 14px; margin-top: 16px; }
  .fig-tile { border: 1px solid var(--border); border-radius: 8px; overflow: hidden; background: var(--code-bg); }
  .fig-tile img { width: 100%; height: 150px; object-fit: cover; display: block; cursor: zoom-in; }
  .fig-tile figcaption { padding: 8px 10px; font-size: 12px; color: var(--muted); }
  .ref-list { padding-left: 22px; font-family: system-ui, sans-serif; font-size: 13.5px; }
  .ref-list li { margin-bottom: 12px; }
  .ref-list li:target { background: var(--code-bg); padding: 6px; border-radius: 6px; border-left: 3px solid var(--accent); }
  .ref-domain, .ref-cited { color: var(--muted); font-size: 12px; }
  .ref-url a { color: var(--accent); word-break: break-all; font-size: 12px; }
  .lb { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.88); z-index: 100; align-items: center; justify-content: center; flex-direction: column; padding: 24px; }
  .lb.open { display: flex; }
  .lb img { max-width: 92vw; max-height: 84vh; border-radius: 8px; }
  .lb-cap { color: #f1f5f9; margin-top: 10px; font-size: 13px; }
  @media (max-width: 820px) { .shell { grid-template-columns: 1fr; } .toc-rail { position: static; } .book-page { padding: 26px 20px; } }
  @media print {
    @page { margin: 0.75in; }
    .toolbar, .toc-rail, .lb { display: none !important; }
    body { background: #fff; color: #000; }
    .shell { display: block; margin: 0; padding: 0; }
    .book-page { border: none; box-shadow: none; padding: 0; }
    .chapter { break-before: page; border-top: none; margin-top: 0; padding-top: 0; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-title">📖 ${escXml(m.title)}</div>
    <div class="toolbar-controls">
      <button class="tb-btn" onclick="setPaper('sepia')">Sepia</button>
      <button class="tb-btn" onclick="setPaper('light')">Light</button>
      <button class="tb-btn" onclick="setPaper('dark')">Dark</button>
      <button class="tb-btn" onclick="toggleFont()">Aa Serif/Sans</button>
      <button class="tb-btn" onclick="changeSize(-1)">A-</button>
      <button class="tb-btn" onclick="changeSize(1)">A+</button>
      <button class="tb-btn" onclick="window.print()">🖨️ Print Book PDF</button>
    </div>
  </div>
  <div class="shell">
    <aside class="toc-rail">
      <h4>Contents</h4>
      <ul>${tocNavHtml}</ul>
    </aside>
    <article class="book-page">
      <header class="cover">
        <div class="cover-kicker">${escXml(m.publisher || 'Digital Book Edition')}</div>
        <h1>${escXml(m.title)}</h1>
        ${m.subtitle ? `<p class="cover-sub">${escXml(m.subtitle)}</p>` : ''}
        <div class="cover-author">By ${escXml(m.author)}</div>
        <div class="cover-meta">${escXml(m.edition)} · ${m.chapterCount} Chapters · ${m.figureCount} Figures · ${m.referenceCount} References · ~${m.readingTimeMin} min read</div>
        ${m.coverImageUrl ? `<img class="cover-img" src="${escXml(resolveImg(m.coverImageUrl))}" alt="${escXml(m.title)}" onclick="openLb(this.src, this.alt)">` : ''}
      </header>
      <section id="preface">
        <div class="chapter-kicker">Frontmatter</div>
        <h2 class="chapter-title">Preface &amp; Key Takeaways</h2>
        <div class="preface-box">${escXml(m.preface)}</div>
        ${book.summary?.keyTakeaways?.length ? `<ul>${book.summary.keyTakeaways.map((k) => `<li>${escXml(k)}</li>`).join('')}</ul>` : ''}
      </section>
      ${chaptersHtml}
      ${figuresHtml}
      ${refsHtml}
    </article>
  </div>
  <div class="lb" id="lb" onclick="this.classList.remove('open')">
    <img id="lbImg" src="" alt="">
    <div class="lb-cap" id="lbCap"></div>
  </div>
<script>
  let fs = 17;
  function setPaper(p) { document.documentElement.setAttribute('data-paper', p); }
  function toggleFont() {
    const h = document.documentElement;
    h.setAttribute('data-font', h.getAttribute('data-font') === 'classic' ? 'editorial' : 'classic');
  }
  function changeSize(d) { fs = Math.min(23, Math.max(13, fs + d)); document.documentElement.style.setProperty('--fs', fs + 'px'); }
  function openLb(src, cap) { document.getElementById('lbImg').src = src; document.getElementById('lbCap').textContent = cap || ''; document.getElementById('lb').classList.add('open'); }
</script>
</body>
</html>`;
    },

    /**
     * Unified Book Export Dispatcher
     */
    async exportBook(book, format, options = {}) {
      const slug = slugify(book.meta.title || 'compiled_book');
      const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const baseName = `${slug}_book_${dateStamp}`;
      const download = root.ExportUtils.downloadFile.bind(root.ExportUtils);

      switch (format) {
        case 'epub': {
          const bytes = await this.toBookEPUB(book, options);
          download(bytes, `${baseName}.epub`, 'application/epub+zip');
          return `${baseName}.epub`;
        }
        case 'docx': {
          const bytes = await this.toBookDOCX(book, options);
          download(bytes, `${baseName}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
          return `${baseName}.docx`;
        }
        case 'md-zip': {
          const bytes = await this.toBookMarkdownZip(book, options);
          download(bytes, `${baseName}_markdown_book.zip`, 'application/zip');
          return `${baseName}_markdown_book.zip`;
        }
        case 'md': {
          if (options.embedImages) {
            const bytes = await this.toBookMarkdownZip(book, options);
            download(bytes, `${baseName}_markdown_book.zip`, 'application/zip');
            return `${baseName}_markdown_book.zip`;
          }
          const md = this.toBookMarkdown(book, options);
          download(md, `${baseName}.md`, 'text/markdown');
          return `${baseName}.md`;
        }
        case 'html': {
          const html = await this.toBookHTML(book, options);
          download(html, `${baseName}.html`, 'text/html');
          return `${baseName}.html`;
        }
        case 'json': {
          download(JSON.stringify(book, null, 2), `${baseName}.json`, 'application/json');
          return `${baseName}.json`;
        }
        default:
          throw new Error(`Unsupported book export format: ${format}`);
      }
    }
  };

  // --- Shared Helpers ---
  function renderChapterBlocksMarkdown(blocks, resolveImg) {
    const out = [];
    for (const b of blocks) {
      const cit = b.citations?.length ? ` ${b.citations.map((n) => `[${n}]`).join('')}` : '';
      switch (b.type) {
        case 'heading':
          out.push(`${'#'.repeat(Math.min(5, Math.max(3, (b.level || 2) + 1)))} ${b.text}`, '');
          break;
        case 'paragraph':
          out.push(`${b.text}${cit}`, '');
          break;
        case 'blockquote':
          for (const line of b.text.split('\n')) out.push(`> ${line}`);
          if (cit) out.push(`> *Citations:${cit}*`);
          out.push('');
          break;
        case 'code':
          out.push('```' + (b.language || ''), b.text, '```', '');
          break;
        case 'list':
          (b.items || []).forEach((it, idx) => {
            out.push(`${b.ordered ? `${idx + 1}.` : '-'} ${it}`);
          });
          out.push('');
          break;
        case 'image': {
          const cap = b.figureNumber ? `Figure ${b.figureNumber}${b.caption ? ': ' + b.caption : ''}` : (b.caption || 'Figure');
          out.push(`![${cap.replace(/[\[\]]/g, '')}](${resolveImg(b.url)})`);
          out.push(`*${cap}*`, '');
          break;
        }
        case 'table':
          if (b.headers?.length && b.rows?.length) {
            out.push(`| ${b.headers.map((h) => h.replace(/\|/g, '\\|')).join(' | ')} |`);
            out.push(`| ${b.headers.map(() => '---').join(' | ')} |`);
            for (const r of b.rows) {
              out.push(`| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
            }
            out.push('');
          }
          break;
        case 'hr':
          out.push('---', '');
          break;
      }
    }
    return out;
  }

  function collectBookImageUrls(book) {
    const set = new Set();
    if (book.meta?.coverImageUrl) set.add(book.meta.coverImageUrl);
    for (const ch of book.chapters || []) {
      for (const b of ch.blocks || []) {
        if (b.type === 'image' && b.url) set.add(b.url);
      }
    }
    return Array.from(set);
  }

  async function fetchBookImage(url, ensureDocxSafe) {
    const cacheKey = `${url}::${ensureDocxSafe ? 'docx' : 'raw'}`;
    if (bookImageCache.has(cacheKey)) return bookImageCache.get(cacheKey);

    let fetchUrl = url;
    try {
      const u = new URL(url);
      if (u.hostname.includes('pbs.twimg.com') && u.pathname.includes('/media/') && ensureDocxSafe) {
        if (u.searchParams.get('format') === 'webp') u.searchParams.set('format', 'jpg');
        fetchUrl = u.toString();
      }
    } catch {}

    let blob;
    try {
      const resp = await fetch(fetchUrl, { credentials: 'omit' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      blob = await resp.blob();
    } catch (directErr) {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        const bgResp = await new Promise((resolve) => {
          chrome.runtime.sendMessage({ action: 'fetchImageAsBase64', url: fetchUrl }, resolve);
        });
        if (!bgResp || !bgResp.ok) throw directErr;
        const binResp = await fetch(bgResp.dataUrl);
        blob = await binResp.blob();
      } else {
        throw directErr;
      }
    }

    let mimeType = blob.type || 'image/jpeg';
    if (ensureDocxSafe && (mimeType.includes('webp') || mimeType.includes('avif') || mimeType.includes('svg'))) {
      blob = await convertToPng(blob);
      mimeType = 'image/png';
    }

    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const dataUrl = uint8ToDataUrl(bytes, mimeType);
    const ext = mimeType.includes('png') ? 'png' : mimeType.includes('gif') ? 'gif' : mimeType.includes('webp') ? 'webp' : 'jpg';

    const asset = { bytes, mimeType, dataUrl, ext };
    bookImageCache.set(cacheKey, asset);
    return asset;
  }

  async function convertToPng(blob) {
    if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return blob;
    try {
      const bmp = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      canvas.getContext('2d').drawImage(bmp, 0, 0);
      return await new Promise((resolve) => canvas.toBlob((b) => resolve(b || blob), 'image/png'));
    } catch {
      return blob;
    }
  }

  function uint8ToDataUrl(bytes, mimeType) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return `data:${mimeType};base64,${btoa(binary)}`;
  }

  function escXml(str) {
    return String(str || '')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeYaml(str) {
    return String(str || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
  }

  function slugify(str) {
    return String(str || 'book').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'book';
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return iso;
    }
  }

  if (root.ExportUtils) {
    Object.assign(root.ExportUtils, {
      fetchBookImages: BookExport.fetchBookImages.bind(BookExport),
      toBookDOCX: BookExport.toBookDOCX.bind(BookExport),
      toBookEPUB: BookExport.toBookEPUB.bind(BookExport),
      toBookMarkdown: BookExport.toBookMarkdown.bind(BookExport),
      toBookMarkdownZip: BookExport.toBookMarkdownZip.bind(BookExport),
      toBookHTML: BookExport.toBookHTML.bind(BookExport),
      exportBook: BookExport.exportBook.bind(BookExport)
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BookExport;
  } else {
    root.BookExport = BookExport;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
