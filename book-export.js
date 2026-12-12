// ============================================
// TwReplyExport Pro v3.1 — Authentic Book Export Engine
// Standard Book Typography (Times New Roman default),
// Founder-only Author Portrait on Title Page, real
// literary front-matter, page numbers, justified prose,
// clean book plates & numbered bibliography.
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
     * 1. Authentic Typeset Word Book (.docx)
     *    - Default Font: Times New Roman (configurable via book.meta.fontFamily)
     *    - Page 1: Literary Title Page with Founder Portrait & Cover Art (no page number)
     *    - Page 2: Quiet Traditional Edition / Colophon & Preface
     *    - Page 3: Clean Contents Page
     *    - Chapters: Centered Chapter Openers, Justified Serif Prose with First-Line Indents,
     *      Clean Book Plates, Indented Italic Quotes, Centered Page Numbers
     *    - Back Matter: Notes & References Bibliography
     */
    async toBookDOCX(book, options = {}) {
      const { DocxBuilder } = root.ZipDocx;
      const embedImages = options.embedImages !== false;
      const imageMap = embedImages
        ? await this.fetchBookImages(book, { forDocx: true, onProgress: options.onProgress })
        : new Map();

      const m = book.meta;
      const fontFamily = options.fontFamily || m.fontFamily || 'Times New Roman';
      const isTechnical = (options.bookStyle || m.bookStyle) === 'technical';

      const doc = new DocxBuilder({
        title: m.title,
        authorName: m.author,
        bookMode: true,
        fontFamily
      });

      // --- PAGE 1: AUTHENTIC BOOK TITLE PAGE ---
      const hasBothPortraitAndCover = Boolean(
        m.authorAvatarUrl && imageMap.has(m.authorAvatarUrl) &&
        m.coverImageUrl && imageMap.has(m.coverImageUrl) &&
        m.authorAvatarUrl !== m.coverImageUrl
      );

      doc.addParagraph(m.title, {
        bold: true,
        size: 52, // 26pt
        color: '000000',
        align: 'center',
        spaceBefore: hasBothPortraitAndCover ? 400 : 1200,
        spaceAfter: m.subtitle ? 120 : 200,
        lineSpacing: 280
      });

      if (m.subtitle) {
        doc.addParagraph(m.subtitle, {
          italic: true,
          size: 26, // 13pt
          color: '333333',
          align: 'center',
          spaceBefore: 0,
          spaceAfter: 200,
          lineSpacing: 300
        });
      }

      doc.addBookRule();

      // Article Founder Portrait (ONLY the article author's image!)
      if (m.authorAvatarUrl && imageMap.has(m.authorAvatarUrl)) {
        const avatarAsset = imageMap.get(m.authorAvatarUrl);
        doc.addImage(avatarAsset.bytes, avatarAsset.mimeType, '', 400, 400, {
          exactBoxInches: 1.15,
          spaceBefore: 160,
          spaceAfter: 100
        });
      }

      doc.addParagraph(m.author || 'Unknown Author', {
        bold: true,
        size: 28, // 14pt
        color: '000000',
        align: 'center',
        spaceBefore: 60,
        spaceAfter: m.authorHandle ? 30 : 180
      });

      if (m.authorHandle && !String(m.author || '').includes(m.authorHandle)) {
        doc.addParagraph(m.authorHandle, {
          italic: true,
          size: 21,
          color: '555555',
          align: 'center',
          spaceBefore: 0,
          spaceAfter: 180
        });
      }

      // Optional Cover Illustration on Title Page (distinct from author portrait)
      if (m.coverImageUrl && imageMap.has(m.coverImageUrl) && m.coverImageUrl !== m.authorAvatarUrl) {
        const coverAsset = imageMap.get(m.coverImageUrl);
        doc.addImage(coverAsset.bytes, coverAsset.mimeType, '', 0, 0, {
          maxWidthInches: 4.8,
          maxHeightInches: 2.9,
          spaceBefore: 140,
          spaceAfter: 220
        });
      }

      const imprintBits = [
        m.edition || 'First Digital Edition',
        m.publishedAt ? formatDate(m.publishedAt) : ''
      ].filter(Boolean).join('  •  ');

      doc.addParagraph(imprintBits, {
        smallCaps: true,
        size: 19,
        color: '555555',
        align: 'center',
        spaceBefore: 240,
        spaceAfter: 40
      });

      doc.addPageBreak();

      // --- PAGE 2: TRADITIONAL EDITION / COLOPHON & PREFACE ---
      doc.addParagraph('EDITION NOTES', {
        smallCaps: true,
        charSpacing: 50,
        size: 20,
        color: '444444',
        spaceBefore: 400,
        spaceAfter: 140
      });

      doc.addParagraph(
        `${m.title}${m.author ? `, by ${m.author}` : ''}. Compiled into a readable digital book edition on ${formatDate(m.compiledAt)} (${m.wordCount.toLocaleString()} words, approx. ${m.readingTimeMin} min read).`,
        { size: 20, color: '333333', spaceBefore: 0, spaceAfter: 120, lineSpacing: 300 }
      );

      if (m.sourceUrls && m.sourceUrls.length > 0) {
        for (const src of m.sourceUrls) {
          doc.addLinkParagraph('Original Source', src.url);
        }
      } else if (m.sourceUrl) {
        doc.addLinkParagraph('Original Source', m.sourceUrl);
      }

      if (book.summary?.aiEnhanced && m.preface) {
        doc.addBookSectionHeading('Preface', 2);
        doc.addParagraph(m.preface, { align: 'both', spaceBefore: 60, spaceAfter: 140 });
      } else if (m.preface && options.includeDefaultPreface) {
        doc.addBookSectionHeading('Preface', 2);
        doc.addParagraph(m.preface, { align: 'both', spaceBefore: 60, spaceAfter: 140 });
      }

      if (book.summary?.aiEnhanced && book.summary?.keyTakeaways?.length > 0) {
        doc.addBookSectionHeading('Key Themes', 3);
        for (const kp of book.summary.keyTakeaways) {
          doc.addBullet(kp, { size: 22, color: '111111' });
        }
      }

      // --- TABLE OF CONTENTS (on Page 3 when multi-chapter, or clean section) ---
      if (book.chapters.length > 1 || book.references.length > 0) {
        doc.addPageBreak();
        doc.addParagraph('CONTENTS', {
          smallCaps: true,
          charSpacing: 70,
          bold: true,
          size: 28,
          color: '000000',
          align: 'center',
          spaceBefore: 600,
          spaceAfter: 240
        });
        doc.addBookRule();

        for (const ch of book.chapters) {
          const roman = toRoman(ch.index);
          doc.addParagraph(`${roman}.   ${ch.title}`, {
            size: 23,
            color: '111111',
            indentLeft: 360,
            spaceBefore: 60,
            spaceAfter: 80,
            lineSpacing: 320
          });
        }
        if (isTechnical && book.figures.length > 0) {
          doc.addParagraph(`List of Figures (${book.figures.length})`, {
            italic: true,
            size: 21,
            color: '444444',
            indentLeft: 360,
            spaceBefore: 120,
            spaceAfter: 60
          });
        }
        if (book.references.length > 0) {
          doc.addParagraph(`Notes & References`, {
            italic: true,
            size: 21,
            color: '444444',
            indentLeft: 360,
            spaceBefore: 80,
            spaceAfter: 60
          });
        }
      }

      // --- BODY CHAPTERS ---
      for (const ch of book.chapters) {
        doc.addPageBreak();
        const chLabel = book.chapters.length > 1 ? `CHAPTER ${toRoman(ch.index)}` : 'BOOK EDITION';
        doc.addBookChapterHeader(chLabel, ch.title);

        if (book.summary?.aiEnhanced && ch.summary && book.chapters.length > 1) {
          doc.addBookQuote(ch.summary);
        }

        let isFirstParaAfterHeading = true;

        for (const b of ch.blocks) {
          const citSuffix = b.citations?.length ? ` [${b.citations.join(', ')}]` : '';

          switch (b.type) {
            case 'heading': {
              const lvl = Math.min(3, Math.max(2, b.level || 2));
              doc.addBookSectionHeading(b.text, lvl);
              isFirstParaAfterHeading = true;
              break;
            }
            case 'paragraph': {
              doc.addParagraph(`${b.text}${citSuffix}`, {
                size: 24, // 12pt Times New Roman
                color: '111111',
                align: 'both',
                firstLine: isFirstParaAfterHeading ? 0 : 420, // Classic printed-book paragraph indent!
                spaceBefore: 0,
                spaceAfter: 110,
                lineSpacing: 348
              });
              isFirstParaAfterHeading = false;
              break;
            }
            case 'blockquote': {
              doc.addBookQuote(`${b.text}${citSuffix}`);
              isFirstParaAfterHeading = true;
              break;
            }
            case 'code': {
              doc.addCodeBlock(b.text);
              isFirstParaAfterHeading = true;
              break;
            }
            case 'list': {
              (b.items || []).forEach((item, idx) => {
                const prefix = b.ordered ? `${idx + 1}.  ` : '•   ';
                doc.addParagraph(`${prefix}${item}`, {
                  size: 23,
                  color: '111111',
                  indentLeft: 440,
                  spaceBefore: 30,
                  spaceAfter: 70,
                  lineSpacing: 330
                });
              });
              isFirstParaAfterHeading = true;
              break;
            }
            case 'image': {
              const cleanCap = cleanDisplayCaption(b.caption || b.alt);
              const captionText = isTechnical
                ? (b.figureNumber ? `Figure ${b.figureNumber}${cleanCap ? ': ' + cleanCap : ''}` : cleanCap)
                : cleanCap;
              const asset = imageMap.get(b.url);
              if (asset && asset.bytes) {
                doc.addImage(asset.bytes, asset.mimeType, captionText, b.width, b.height, {
                  maxWidthInches: 5.5,
                  maxHeightInches: 4.1
                });
              } else {
                doc.addLinkParagraph(captionText || 'Illustration', b.url);
              }
              isFirstParaAfterHeading = true;
              break;
            }
            case 'table': {
              if (b.headers?.length && b.rows?.length) {
                doc.addTable(b.headers, b.rows);
                isFirstParaAfterHeading = true;
              }
              break;
            }
            case 'hr': {
              doc.addSceneBreak();
              isFirstParaAfterHeading = true;
              break;
            }
          }
        }
      }

      // --- OPTIONAL LIST OF FIGURES (Technical Mode Only) ---
      if (isTechnical && book.figures.length > 0) {
        doc.addPageBreak();
        doc.addBookChapterHeader('APPENDIX A', 'List of Figures');
        for (const f of book.figures) {
          doc.addParagraph(`Figure ${f.number} (Chapter ${toRoman(f.chapterIndex)}) — ${cleanDisplayCaption(f.caption || f.alt) || 'Illustration'}`, {
            size: 21, color: '222222', indentLeft: 240, spaceBefore: 30, spaceAfter: 60
          });
        }
      }

      // --- BACK MATTER: NOTES & REFERENCES ---
      if (book.references.length > 0) {
        doc.addPageBreak();
        doc.addBookChapterHeader('BACK MATTER', 'Notes & References');
        for (const r of book.references) {
          const chRef = r.citedInChapters?.length
            ? ` (Ch. ${r.citedInChapters.map(toRoman).join(', ')})`
            : '';
          const entryText = `[${r.number}]  ${r.title}${r.domain ? ` — ${r.domain}` : ''}${chRef}${r.url ? `\n${r.url}` : ''}`;
          doc.addParagraph(entryText, {
            size: 20,
            color: '222222',
            indentLeft: 320,
            spaceBefore: 40,
            spaceAfter: 90,
            lineSpacing: 290
          });
        }
      }

      return doc.build();
    },

    /**
     * 2. Authentic Typeset EPUB 3.0 + EPUB 2 E-Book (.epub)
     */
    async toBookEPUB(book, options = {}) {
      const { MiniZip } = root.ZipDocx;
      const embedImages = options.embedImages !== false;
      const imageMap = embedImages
        ? await this.fetchBookImages(book, { forDocx: false, onProgress: options.onProgress })
        : new Map();

      const zip = new MiniZip();
      const m = book.meta;
      const fontStack = buildCssFontStack(options.fontFamily || m.fontFamily || 'Times New Roman');
      const isTechnical = (options.bookStyle || m.bookStyle) === 'technical';
      const bookUuid = `urn:uuid:twreplybook-${Date.now().toString(36)}`;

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

      const epubCss = `
body { font-family: ${fontStack}; line-height: 1.65; color: #111111; margin: 1.2em; }
h1, h2, h3, h4 { font-family: ${fontStack}; color: #000000; line-height: 1.25; }
.kicker { font-size: 0.8em; letter-spacing: 0.16em; color: #444444; font-variant: small-caps; text-transform: uppercase; text-align: center; margin-top: 2em; margin-bottom: 0.4em; }
.ch-title { text-align: center; font-size: 1.7em; margin: 0 0 0.5em; }
.rule { text-align: center; color: #666666; margin: 0.6em 0 1.8em; }
.cover-box { text-align: center; padding: 2em 0.6em; }
.founder-avatar { width: 92px; height: 92px; border-radius: 50%; object-fit: cover; margin: 1em auto 0.5em; border: 1px solid #cccccc; display: block; }
.cover-img { max-width: 92%; max-height: 46vh; margin: 1.2em auto; display: block; }
.subtitle { font-style: italic; color: #333333; font-size: 1.12em; }
p { text-align: justify; margin: 0 0 0.7em; }
p.cont { text-indent: 1.5em; }
blockquote { border-left: 2px solid #777777; padding: 0.4em 1em; margin: 1.1em 1.2em; font-style: italic; color: #222222; }
pre { background: #f6f6f6; padding: 0.8em; border: 1px solid #dddddd; font-family: monospace; font-size: 0.84em; white-space: pre-wrap; word-break: break-word; }
figure { margin: 1.4em 0; text-align: center; page-break-inside: avoid; }
figure img { max-width: 100%; height: auto; }
figcaption { font-size: 0.86em; color: #444444; font-style: italic; margin-top: 0.4em; }
table { width: 100%; border-collapse: collapse; margin: 1em 0; font-size: 0.9em; }
th, td { border: 1px solid #cccccc; padding: 0.45em 0.6em; text-align: left; }
th { background: #f2f2f2; }
.cite { font-size: 0.74em; vertical-align: super; color: #222222; text-decoration: none; }
.scene-break { text-align: center; margin: 1.5em 0; letter-spacing: 0.4em; color: #444444; }
.ref-item { margin-bottom: 0.75em; font-size: 0.92em; word-break: break-word; text-align: left; }
`;
      zip.addFile('OEBPS/styles.css', epubCss);

      const localImgMap = new Map();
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

      // 1. Title Page with Founder Portrait
      const avatarInfo = m.authorAvatarUrl ? localImgMap.get(m.authorAvatarUrl) : null;
      const coverImgInfo = m.coverImageUrl && m.coverImageUrl !== m.authorAvatarUrl ? localImgMap.get(m.coverImageUrl) : null;
      const coverBody = `
        <div class="cover-box">
          <h1>${escXml(m.title)}</h1>
          ${m.subtitle ? `<p class="subtitle" style="text-align:center;">${escXml(m.subtitle)}</p>` : ''}
          <div class="rule">——————</div>
          ${avatarInfo ? `<img class="founder-avatar" src="${avatarInfo.href}" alt="${escXml(m.author)}"/>` : ''}
          <p style="text-align:center;"><strong>${escXml(m.author)}</strong>${m.authorHandle && !m.author.includes(m.authorHandle) ? `<br/><em>${escXml(m.authorHandle)}</em>` : ''}</p>
          ${coverImgInfo ? `<img class="cover-img" src="${coverImgInfo.href}" alt="${escXml(m.title)}"/>` : ''}
          <p style="text-align:center;font-size:0.85em;color:#555555;margin-top:2em;">${escXml(m.edition || 'First Digital Edition')}${m.publishedAt ? ' · ' + escXml(formatDate(m.publishedAt)) : ''}</p>
        </div>`;
      zip.addFile('OEBPS/cover.xhtml', xhtmlWrap(m.title, coverBody));
      manifestItems.push(`<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`);
      spineIds.push('cover');
      tocEntries.push({ id: 'cover', href: 'cover.xhtml', title: 'Title Page' });

      // 2. Edition Notes / Colophon
      const frontBody = `
        <div class="kicker">Edition Notes</div>
        <p>${escXml(m.title)}, by ${escXml(m.author)}. Compiled ${escXml(formatDate(m.compiledAt))} (${m.wordCount.toLocaleString()} words, ~${m.readingTimeMin} min read).</p>
        ${m.sourceUrls?.length ? `<ul>${m.sourceUrls.map((s) => `<li><a href="${escXml(s.url)}">${escXml(s.title || s.url)}</a></li>`).join('')}</ul>` : ''}
        ${book.summary?.aiEnhanced && m.preface ? `<h2>Preface</h2><p>${escXml(m.preface)}</p>` : ''}
      `;
      zip.addFile('OEBPS/frontmatter.xhtml', xhtmlWrap('Edition Notes', frontBody));
      manifestItems.push(`<item id="frontmatter" href="frontmatter.xhtml" media-type="application/xhtml+xml"/>`);
      spineIds.push('frontmatter');
      tocEntries.push({ id: 'frontmatter', href: 'frontmatter.xhtml', title: 'Edition Notes' });

      // 3. Chapters
      for (const ch of book.chapters) {
        const chFile = `ch_${String(ch.index).padStart(2, '0')}.xhtml`;
        const chId = `ch_${ch.index}`;
        const parts = [
          `<div class="kicker">${book.chapters.length > 1 ? `Chapter ${toRoman(ch.index)}` : 'Book Edition'}</div>`,
          `<h1 class="ch-title">${escXml(ch.title)}</h1>`,
          `<div class="rule">——————</div>`
        ];

        let isFirstPara = true;
        for (const b of ch.blocks) {
          const citHtml = b.citations?.length
            ? ' ' + b.citations.map((n) => `<a class="cite" href="references.xhtml#ref-${n}">[${n}]</a>`).join('')
            : '';

          switch (b.type) {
            case 'heading': {
              const lvl = Math.min(4, Math.max(2, b.level || 2));
              parts.push(`<h${lvl}>${escXml(b.text)}</h${lvl}>`);
              isFirstPara = true;
              break;
            }
            case 'paragraph':
              parts.push(`<p${isFirstPara ? '' : ' class="cont"'}>${escXml(b.text)}${citHtml}</p>`);
              isFirstPara = false;
              break;
            case 'blockquote':
              parts.push(`<blockquote>${escXml(b.text)}${citHtml}</blockquote>`);
              isFirstPara = true;
              break;
            case 'code':
              parts.push(`<pre><code>${escXml(b.text)}</code></pre>`);
              isFirstPara = true;
              break;
            case 'list': {
              const tag = b.ordered ? 'ol' : 'ul';
              parts.push(`<${tag}>${(b.items || []).map((it) => `<li>${escXml(it)}</li>`).join('')}</${tag}>`);
              isFirstPara = true;
              break;
            }
            case 'image': {
              const imgInfo = localImgMap.get(b.url);
              const cleanCap = cleanDisplayCaption(b.caption || b.alt);
              const cap = isTechnical
                ? (b.figureNumber ? `Figure ${b.figureNumber}${cleanCap ? ': ' + cleanCap : ''}` : cleanCap)
                : cleanCap;
              if (imgInfo) {
                parts.push(`<figure><img src="${imgInfo.href}" alt="${escXml(cap || 'Illustration')}"/>${cap ? `<figcaption>${escXml(cap)}</figcaption>` : ''}</figure>`);
              } else {
                parts.push(`<p><em>[${escXml(cap || 'Illustration')}: ${escXml(b.url)}]</em></p>`);
              }
              isFirstPara = true;
              break;
            }
            case 'table':
              if (b.headers?.length && b.rows?.length) {
                parts.push(`<table><thead><tr>${b.headers.map((h) => `<th>${escXml(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${escXml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
                isFirstPara = true;
              }
              break;
            case 'hr':
              parts.push('<div class="scene-break">* * *</div>');
              isFirstPara = true;
              break;
          }
        }

        zip.addFile(`OEBPS/${chFile}`, xhtmlWrap(ch.title, parts.join('\n')));
        manifestItems.push(`<item id="${chId}" href="${chFile}" media-type="application/xhtml+xml"/>`);
        spineIds.push(chId);
        tocEntries.push({ id: chId, href: chFile, title: book.chapters.length > 1 ? `${toRoman(ch.index)}. ${ch.title}` : ch.title });
      }

      // 4. Notes & References
      if (book.references.length > 0) {
        const refItems = book.references.map((r) => `
          <div class="ref-item" id="ref-${r.number}">
            <strong>[${r.number}]</strong> ${escXml(r.title)}
            ${r.domain ? ` <em>(${escXml(r.domain)})</em>` : ''}
            ${r.citedInChapters?.length ? ` — Ch. ${r.citedInChapters.map(toRoman).join(', ')}` : ''}
            ${r.url ? `<br/><a href="${escXml(r.url)}">${escXml(r.url)}</a>` : ''}
          </div>`).join('\n');
        zip.addFile('OEBPS/references.xhtml', xhtmlWrap('Notes & References', `<div class="kicker">Back Matter</div><h1 class="ch-title">Notes &amp; References</h1><div class="rule">——————</div>\n${refItems}`));
        manifestItems.push(`<item id="references" href="references.xhtml" media-type="application/xhtml+xml"/>`);
        spineIds.push('references');
        tocEntries.push({ id: 'references', href: 'references.xhtml', title: `Notes & References (${book.references.length})` });
      }

      // 5. nav.xhtml & toc.ncx & content.opf
      const navBody = `
        <nav epub:type="toc" id="toc">
          <h1>Contents</h1>
          <ol>${tocEntries.map((t) => `<li><a href="${t.href}">${escXml(t.title)}</a></li>`).join('\n')}</ol>
        </nav>`;
      zip.addFile('OEBPS/nav.xhtml', xhtmlWrap('Contents', navBody));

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

      const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">${bookUuid}</dc:identifier>
    <dc:title>${escXml(m.title)}</dc:title>
    <dc:creator>${escXml(m.author)}</dc:creator>
    <dc:publisher>${escXml(m.publisher || 'Digital Book Edition')}</dc:publisher>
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
     * 3. Organized Markdown Book
     */
    toBookMarkdown(book, options = {}) {
      const localImagePaths = options.localImagePaths || null;
      const resolveImg = (url) => (localImagePaths && localImagePaths.has(url) ? localImagePaths.get(url) : url);
      const m = book.meta;
      const lines = [];

      lines.push('---');
      lines.push(`title: "${escapeYaml(m.title)}"`);
      if (m.subtitle) lines.push(`subtitle: "${escapeYaml(m.subtitle)}"`);
      lines.push(`author: "${escapeYaml(m.author)}"`);
      if (m.authorHandle) lines.push(`handle: "${escapeYaml(m.authorHandle)}"`);
      lines.push(`edition: "${escapeYaml(m.edition)}"`);
      lines.push(`chapters: ${m.chapterCount}`);
      lines.push(`references: ${m.referenceCount}`);
      if (m.sourceUrl) lines.push(`source: "${escapeYaml(m.sourceUrl)}"`);
      lines.push('---', '');

      lines.push(`# ${m.title}`);
      if (m.subtitle) lines.push(`### *${m.subtitle}*`);
      lines.push('');
      lines.push(`**By ${m.author}**${m.authorHandle && !m.author.includes(m.authorHandle) ? ` (${m.authorHandle})` : ''}  `);
      if (m.sourceUrl) lines.push(`*Original Source: ${m.sourceUrl}*`);
      lines.push('');

      if (m.coverImageUrl) {
        lines.push(`![${m.title}](${resolveImg(m.coverImageUrl)})`, '');
      }

      if (book.chapters.length > 1) {
        lines.push('## Contents', '');
        for (const ch of book.chapters) {
          lines.push(`- **${toRoman(ch.index)}. ${ch.title}**`);
        }
        if (book.references.length > 0) lines.push(`- **Notes & References (${book.references.length})**`);
        lines.push('', '---', '');
      }

      for (const ch of book.chapters) {
        lines.push(`## ${book.chapters.length > 1 ? `Chapter ${toRoman(ch.index)}: ` : ''}${ch.title}`, '');
        lines.push(...renderChapterBlocksMarkdown(ch.blocks, resolveImg));
        lines.push('---', '');
      }

      if (book.references.length > 0) {
        lines.push('## Notes & References', '');
        for (const r of book.references) {
          lines.push(`${r.number}. **${r.title}** (${r.domain})${r.url ? ` — ${r.url}` : ''}`);
        }
        lines.push('');
      }

      return lines.join('\n');
    },

    /**
     * 4. Multi-File Markdown Book Bundle (.zip)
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
        const relPath = `images/img_${String(idx++).padStart(3, '0')}.${ext}`;
        localFromRoot.set(url, `./${relPath}`);
        localFromChapters.set(url, `../${relPath}`);
        zip.addFile(relPath, asset.bytes);
      }

      const tocLines = [];
      for (const ch of book.chapters) {
        const chFile = `chapters/${String(ch.index).padStart(2, '0')}_${slugify(ch.title)}.md`;
        const chLines = [
          `# Chapter ${toRoman(ch.index)}: ${ch.title}`,
          '',
          ...renderChapterBlocksMarkdown(ch.blocks, (u) => localFromChapters.get(u) || u),
          '',
          `---`,
          `[← Back to Contents](../BOOK_README.md) · [Notes & References →](../REFERENCES.md)`
        ];
        zip.addFile(chFile, chLines.join('\n'));
        tocLines.push(`- [Chapter ${toRoman(ch.index)}: ${ch.title}](./${chFile})`);
      }

      const refLines = [
        `# Notes & References`,
        '',
        ...book.references.map((r) => `${r.number}. **${r.title}** (${r.domain})${r.url ? `\n   ${r.url}` : ''}`)
      ];
      zip.addFile('REFERENCES.md', refLines.join('\n'));

      const figLines = [
        `# Illustrations (${book.figures.length})`,
        '',
        ...book.figures.map((f) => `### Chapter ${toRoman(f.chapterIndex)}\n![${cleanDisplayCaption(f.caption || f.alt).replace(/[\[\]]/g, '')}](${localFromRoot.get(f.url) || f.url})\n`)
      ];
      zip.addFile('FIGURES.md', figLines.join('\n'));

      const m = book.meta;
      const readmeLines = [
        `# ${m.title}`,
        m.subtitle ? `### *${m.subtitle}*` : '',
        '',
        `**By ${m.author}** · ${m.edition} · ${m.wordCount.toLocaleString()} words`,
        '',
        m.coverImageUrl ? `![Cover](${localFromRoot.get(m.coverImageUrl) || m.coverImageUrl})\n` : '',
        `## Contents`,
        ...tocLines,
        `- [Notes & References (${book.references.length})](./REFERENCES.md)`
      ];
      zip.addFile('BOOK_README.md', readmeLines.join('\n'));
      zip.addFile('COMPLETE_BOOK.md', this.toBookMarkdown(book, { localImagePaths: localFromRoot }));
      zip.addFile('book_data.json', JSON.stringify(book, null, 2));

      return zip.generateUint8Array();
    },

    /**
     * 5. Offline Interactive HTML Book (Times New Roman default, Founder Portrait, Literary Layout)
     */
    async toBookHTML(book, options = {}) {
      const embedImages = options.embedImages !== false;
      const imageMap = embedImages
        ? await this.fetchBookImages(book, { forDocx: false, onProgress: options.onProgress })
        : new Map();
      const resolveImg = (url) => (imageMap.get(url)?.dataUrl || url);
      const m = book.meta;
      const defaultFont = options.fontFamily || m.fontFamily || 'Times New Roman';
      const isTechnical = (options.bookStyle || m.bookStyle) === 'technical';

      const tocNavHtml = [
        ...book.chapters.map((ch) => `<li><a href="#ch-${ch.index}">${book.chapters.length > 1 ? `${toRoman(ch.index)}. ` : ''}${escXml(ch.title)}</a></li>`),
        ...(book.references.length ? [`<li><a href="#references">Notes &amp; References (${book.references.length})</a></li>`] : [])
      ].join('');

      const chaptersHtml = book.chapters.map((ch) => {
        let isFirstPara = true;
        const blocksHtml = ch.blocks.map((b) => {
          const citSup = b.citations?.length
            ? ' ' + b.citations.map((n) => `<a class="cite-link" href="#ref-${n}">[${n}]</a>`).join('')
            : '';
          switch (b.type) {
            case 'heading': {
              const lvl = Math.min(4, Math.max(2, b.level || 2));
              isFirstPara = true;
              return `<h${lvl}>${escXml(b.text)}</h${lvl}>`;
            }
            case 'paragraph': {
              const cls = isFirstPara ? '' : ' class="cont"';
              isFirstPara = false;
              return `<p${cls}>${escXml(b.text)}${citSup}</p>`;
            }
            case 'blockquote':
              isFirstPara = true;
              return `<blockquote>${escXml(b.text)}${citSup}</blockquote>`;
            case 'code':
              isFirstPara = true;
              return `<pre><code>${escXml(b.text)}</code></pre>`;
            case 'list': {
              isFirstPara = true;
              const tag = b.ordered ? 'ol' : 'ul';
              return `<${tag}>${(b.items || []).map((i) => `<li>${escXml(i)}</li>`).join('')}</${tag}>`;
            }
            case 'image': {
              isFirstPara = true;
              const cleanCap = cleanDisplayCaption(b.caption || b.alt);
              const cap = isTechnical
                ? (b.figureNumber ? `Figure ${b.figureNumber}${cleanCap ? ': ' + cleanCap : ''}` : cleanCap)
                : cleanCap;
              return `<figure class="book-fig"><img src="${escXml(resolveImg(b.url))}" alt="${escXml(cap || 'Illustration')}" onclick="openLb(this.src, this.alt)" loading="lazy">${cap ? `<figcaption>${escXml(cap)}</figcaption>` : ''}</figure>`;
            }
            case 'table':
              isFirstPara = true;
              if (!b.headers?.length || !b.rows?.length) return '';
              return `<table><thead><tr>${b.headers.map((h) => `<th>${escXml(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${escXml(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
            case 'hr':
              isFirstPara = true;
              return '<div class="scene-break">* &nbsp; * &nbsp; *</div>';
            default:
              return '';
          }
        }).join('\n');

        return `
          <section class="chapter" id="ch-${ch.index}">
            ${book.chapters.length > 1 ? `<div class="chapter-kicker">Chapter ${toRoman(ch.index)}</div>` : ''}
            <h2 class="chapter-title">${escXml(ch.title)}</h2>
            <div class="chapter-rule">——————</div>
            ${blocksHtml}
          </section>`;
      }).join('\n');

      const refsHtml = book.references.length ? `
        <section class="chapter" id="references">
          <div class="chapter-kicker">Back Matter</div>
          <h2 class="chapter-title">Notes &amp; References</h2>
          <div class="chapter-rule">——————</div>
          <ol class="ref-list">
            ${book.references.map((r) => `
              <li id="ref-${r.number}">
                <strong>${escXml(r.title)}</strong> <span class="ref-domain">(${escXml(r.domain)})</span>
                ${r.url ? `<div class="ref-url"><a href="${escXml(r.url)}" target="_blank" rel="noopener">${escXml(r.url)}</a></div>` : ''}
              </li>`).join('')}
          </ol>
        </section>` : '';

      return `<!DOCTYPE html>
<html lang="en" data-paper="light">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escXml(m.title)}</title>
<style>
  :root { --bg: #f2f2f0; --page: #ffffff; --text: #111111; --muted: #555555; --border: #dddddd; --accent: #111111; --code-bg: #f7f7f7; --book-font: ${buildCssFontStack(defaultFont)}; }
  [data-paper="sepia"] { --bg: #efe8da; --page: #fbf7ee; --text: #221c15; --muted: #665848; --border: #dfd5c2; --accent: #5c3317; --code-bg: #f3ecdd; }
  [data-paper="dark"] { --bg: #111317; --page: #181c22; --text: #e6e6e6; --muted: #9aa0a6; --border: #2a303a; --accent: #e6e6e6; --code-bg: #20252e; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: var(--book-font); line-height: 1.75; }
  .toolbar { position: sticky; top: 0; z-index: 40; background: var(--page); border-bottom: 1px solid var(--border); padding: 10px 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; font-family: system-ui, sans-serif; flex-wrap: wrap; }
  .toolbar-title { font-weight: 700; font-size: 13.5px; color: var(--text); }
  .toolbar-controls { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .tb-btn, .tb-sel { padding: 5px 10px; border: 1px solid var(--border); background: var(--bg); color: var(--text); border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .shell { max-width: 1040px; margin: 28px auto; padding: 0 20px 70px; display: grid; grid-template-columns: 220px 1fr; gap: 28px; align-items: start; }
  .toc-rail { position: sticky; top: 72px; background: var(--page); border: 1px solid var(--border); border-radius: 8px; padding: 16px; max-height: 80vh; overflow-y: auto; }
  .toc-rail h4 { font-family: system-ui, sans-serif; font-size: 10.5px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); margin-bottom: 10px; }
  .toc-rail ul { list-style: none; }
  .toc-rail li { margin-bottom: 8px; font-size: 13px; line-height: 1.35; }
  .toc-rail a { color: var(--text); text-decoration: none; }
  .toc-rail a:hover { text-decoration: underline; }
  .book-page { background: var(--page); border: 1px solid var(--border); padding: 64px 72px; box-shadow: 0 8px 30px rgba(0,0,0,0.06); }
  .cover { text-align: center; padding: 36px 0 48px; border-bottom: 1px solid var(--border); margin-bottom: 40px; }
  .cover h1 { font-size: 34px; line-height: 1.22; font-weight: 700; margin-bottom: 12px; }
  .cover-sub { font-size: 17px; font-style: italic; color: var(--muted); margin-bottom: 20px; }
  .chapter-rule { text-align: center; color: var(--muted); margin: 12px 0 24px; }
  .founder-portrait { width: 104px; height: 104px; border-radius: 50%; object-fit: cover; margin: 16px auto 10px; display: block; border: 1px solid var(--border); }
  .cover-author { font-size: 18px; font-weight: 700; margin-top: 8px; }
  .cover-handle { font-size: 14px; font-style: italic; color: var(--muted); }
  .cover-img { max-width: 100%; max-height: 360px; margin: 24px auto 0; display: block; cursor: zoom-in; }
  .cover-imprint { font-size: 12px; letter-spacing: 0.8px; text-transform: uppercase; color: var(--muted); margin-top: 26px; }
  .chapter { padding-top: 38px; border-top: 1px solid var(--border); margin-top: 40px; }
  .chapter-kicker { text-align: center; font-size: 12px; letter-spacing: 2px; text-transform: uppercase; color: var(--muted); margin-bottom: 8px; }
  .chapter-title { text-align: center; font-size: 26px; line-height: 1.25; font-weight: 700; }
  .chapter h2, .chapter h3, .chapter h4 { margin: 26px 0 12px; line-height: 1.3; }
  .chapter p { margin-bottom: 12px; font-size: var(--fs, 18px); text-align: justify; }
  .chapter p.cont { text-indent: 1.6em; }
  .chapter blockquote { border-left: 2px solid var(--muted); padding: 8px 20px; margin: 18px 24px; font-style: italic; }
  .chapter pre { background: var(--code-bg); padding: 14px 16px; border: 1px solid var(--border); overflow-x: auto; font-size: 13.5px; margin: 16px 0; }
  .chapter ul, .chapter ol { padding-left: 26px; margin-bottom: 16px; }
  .chapter li { margin-bottom: 6px; font-size: var(--fs, 18px); }
  .book-fig { margin: 24px 0; text-align: center; }
  .book-fig img { max-width: 100%; max-height: 500px; cursor: zoom-in; }
  .book-fig figcaption { font-size: 13.5px; color: var(--muted); font-style: italic; margin-top: 6px; }
  .scene-break { text-align: center; margin: 28px 0; color: var(--muted); }
  table { width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px; }
  th, td { border: 1px solid var(--border); padding: 8px 10px; text-align: left; }
  th { background: var(--code-bg); }
  .cite-link { font-size: 0.72em; vertical-align: super; color: var(--text); text-decoration: none; font-weight: 700; }
  .ref-list { padding-left: 22px; font-size: 14.5px; }
  .ref-list li { margin-bottom: 12px; }
  .ref-domain { color: var(--muted); font-size: 13px; }
  .ref-url a { color: var(--muted); word-break: break-all; font-size: 12.5px; }
  .lb { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.88); z-index: 100; align-items: center; justify-content: center; flex-direction: column; padding: 24px; }
  .lb.open { display: flex; }
  .lb img { max-width: 92vw; max-height: 84vh; }
  .lb-cap { color: #f1f5f9; margin-top: 10px; font-size: 13px; }
  @media (max-width: 820px) { .shell { grid-template-columns: 1fr; } .toc-rail { position: static; } .book-page { padding: 28px 22px; } }
  @media print {
    @page { margin: 0.9in; }
    .toolbar, .toc-rail, .lb { display: none !important; }
    body { background: #fff; color: #000; }
    .shell { display: block; margin: 0; padding: 0; }
    .book-page { border: none; box-shadow: none; padding: 0; }
    .cover { break-after: page; border-bottom: none; }
    .chapter { break-before: page; border-top: none; margin-top: 0; padding-top: 0; }
  }
</style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-title">${escXml(m.title)}</div>
    <div class="toolbar-controls">
      <select class="tb-sel" onchange="setFont(this.value)">
        <option value="Times New Roman"${defaultFont === 'Times New Roman' ? ' selected' : ''}>Times New Roman</option>
        <option value="Georgia"${defaultFont === 'Georgia' ? ' selected' : ''}>Georgia</option>
        <option value="Garamond"${defaultFont === 'Garamond' ? ' selected' : ''}>Garamond</option>
        <option value="Sans"${defaultFont === 'Sans' ? ' selected' : ''}>Modern Sans</option>
      </select>
      <button class="tb-btn" onclick="setPaper('light')">White</button>
      <button class="tb-btn" onclick="setPaper('sepia')">Sepia</button>
      <button class="tb-btn" onclick="setPaper('dark')">Dark</button>
      <button class="tb-btn" onclick="changeSize(-1)">A-</button>
      <button class="tb-btn" onclick="changeSize(1)">A+</button>
      <button class="tb-btn" onclick="window.print()">Print Book PDF</button>
    </div>
  </div>
  <div class="shell">
    <aside class="toc-rail">
      <h4>Contents</h4>
      <ul>${tocNavHtml}</ul>
    </aside>
    <article class="book-page">
      <header class="cover">
        <h1>${escXml(m.title)}</h1>
        ${m.subtitle ? `<p class="cover-sub">${escXml(m.subtitle)}</p>` : ''}
        <div class="chapter-rule">——————</div>
        ${m.authorAvatarUrl ? `<img class="founder-portrait" src="${escXml(resolveImg(m.authorAvatarUrl))}" alt="${escXml(m.author)}">` : ''}
        <div class="cover-author">${escXml(m.author)}</div>
        ${m.authorHandle && !m.author.includes(m.authorHandle) ? `<div class="cover-handle">${escXml(m.authorHandle)}</div>` : ''}
        ${m.coverImageUrl && m.coverImageUrl !== m.authorAvatarUrl ? `<img class="cover-img" src="${escXml(resolveImg(m.coverImageUrl))}" alt="${escXml(m.title)}" onclick="openLb(this.src, this.alt)">` : ''}
        <div class="cover-imprint">${escXml(m.edition || 'First Digital Edition')}${m.publishedAt ? ' · ' + escXml(formatDate(m.publishedAt)) : ''}</div>
      </header>
      ${chaptersHtml}
      ${refsHtml}
    </article>
  </div>
  <div class="lb" id="lb" onclick="this.classList.remove('open')">
    <img id="lbImg" src="" alt="">
    <div class="lb-cap" id="lbCap"></div>
  </div>
<script>
  let fs = 18;
  function setPaper(p) { document.documentElement.setAttribute('data-paper', p); }
  function setFont(f) {
    const map = {
      'Times New Roman': '"Times New Roman", Times, Georgia, serif',
      'Georgia': 'Georgia, "Times New Roman", serif',
      'Garamond': 'Garamond, "EB Garamond", Georgia, serif',
      'Sans': '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    };
    document.documentElement.style.setProperty('--book-font', map[f] || map['Times New Roman']);
  }
  function changeSize(d) { fs = Math.min(24, Math.max(14, fs + d)); document.documentElement.style.setProperty('--fs', fs + 'px'); }
  function openLb(src, cap) { document.getElementById('lbImg').src = src; document.getElementById('lbCap').textContent = cap || ''; document.getElementById('lb').classList.add('open'); }
</script>
</body>
</html>`;
    },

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
  function toRoman(num) {
    const pairs = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let n = Math.max(1, parseInt(num, 10) || 1);
    let out = '';
    for (const [val, sym] of pairs) {
      while (n >= val) { out += sym; n -= val; }
    }
    return out;
  }

  function buildCssFontStack(fontFamily) {
    const f = String(fontFamily || 'Times New Roman');
    if (/georgia/i.test(f)) return 'Georgia, "Times New Roman", serif';
    if (/garamond/i.test(f)) return 'Garamond, "EB Garamond", Georgia, serif';
    if (/sans|segoe|inter/i.test(f)) return '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    return '"Times New Roman", Times, Georgia, serif';
  }

  function cleanDisplayCaption(str) {
    const s = String(str || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    if (/^(image|photo|picture|img|graphic|article cover image|cover image|banner|thumbnail|illustration in chapter \d+)$/i.test(s)) return '';
    if (/^@[A-Za-z0-9_]+$/i.test(s)) return '';
    return s;
  }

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
          const cap = cleanDisplayCaption(b.caption || b.alt);
          out.push(`![${cap.replace(/[\[\]]/g, '')}](${resolveImg(b.url)})`);
          if (cap) out.push(`*${cap}*`);
          out.push('');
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
          out.push('* * *', '');
          break;
      }
    }
    return out;
  }

  function collectBookImageUrls(book) {
    const set = new Set();
    if (book.meta?.authorAvatarUrl) set.add(book.meta.authorAvatarUrl);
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
