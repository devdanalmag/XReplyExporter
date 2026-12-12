<p align="center">
  <img src="icons/icon128.png" alt="TwReplyExport Pro Logo" width="96" height="96" />
</p>

<h1 align="center">TwReplyExport Pro</h1>

<p align="center">
  <strong>Universal Article-to-Book Studio &amp; Intelligent X/Twitter Thread Saver</strong><br />
  Turn X Long-Form Articles, web essays, and complete X threads into authentic, print-ready books (<code>.docx</code>, <code>.epub</code>, offline <code>.html</code>, Markdown <code>.zip</code>) with embedded high-resolution images and numbered references.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-0EA5E9?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Version-3.1.0-111827?style=flat-square" alt="Version 3.1.0" />
  <img src="https://img.shields.io/badge/Typography-Times%20New%20Roman-334155?style=flat-square" alt="Times New Roman Default" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local-10B981?style=flat-square" alt="100% Local" />
  <img src="https://img.shields.io/badge/License-MIT-64748B?style=flat-square" alt="MIT License" />
</p>

---

## Overview

**TwReplyExport Pro** is a zero-backend Chrome Extension built for readers, researchers, writers, and archivists who want permanent, offline, book-grade editions of online writing.

It combines two workspaces in one lightweight extension:
1. **Article → Book Studio** — Extracts **X/Twitter Long-Form Articles** and **any web article** (Substack, Medium, Wikipedia, blogs, documentation, essays) and typesets them into an authentic book complete with a founder Title Page, Contents, Roman-numeral chapters, embedded illustrations, and a numbered **Notes & References** bibliography.
2. **X Thread & Reply Saver** — Scrolls and captures complete X threads, ancestor context, author Q&A pairs, media galleries, and top community insights while filtering out spam and `"Discover more"` noise.

---

## Key Features

### 1. Authentic Printed-Book Typesetting
- **Standard Book Fonts (`Times New Roman` Default)** — Typesets books in classic **Times New Roman** (`12pt`) by default, with one-click switching to **Georgia**, **Garamond**, or **Modern Sans** across the popup, Book Studio, DOCX, EPUB, and HTML Book exports.
- **Literary Layout & Proportions** — Monochrome deep-ink typography (`#000000` / `#111111`), generous book margins (`1.1"` top/bottom, `1.15"` left/right), justified body prose with first-line indents on continuation paragraphs, centered chapter openers, indented italic blockquotes, and `* * *` scene breaks.
- **Native Word Page Numbering** — Generates clean OOXML `.docx` files with centered footer page numbers starting on page 2 (`<w:titlePg/>` suppresses numbering on the Title Page).
- **Zero Empty Chapters** — Intelligently folds short introductory epigraphs into Chapter I and eliminates empty `0-word` sections.

### 2. Founder-Only Author Portrait & Strict Image Hygiene
- **Founder Title Page** — Automatically resolves the article founder's real display name, `@username`, and high-resolution `_400x400` portrait for the Book Title Page (even on `/i/article/`, `/articles/`, CSS `background-image` avatars, and `SocialMediaPosting` JSON-LD pages).
- **Zero Avatar or Badge Leakage** — Strictly excludes your logged-in account avatar, reply-box avatars, X Verified Organization / affiliate badges, emojis, and UI icons from book chapters and figures.
- **Offline High-Resolution Media** — Upgrades X media to high resolution, deduplicates cover art from Chapter 1, converts WebP/AVIF/SVG images to Word-compatible PNGs automatically, and embeds every image binary directly inside `.docx`, `.epub`, `.html`, and `.zip` archives.

### 3. Multi-Chapter Book Shelf & Interactive Book Studio
- **Compile Multi-Article Books** — Use **+ Add to Book Shelf** across multiple X Articles or web essays to assemble a unified multi-chapter anthology with a custom Book Title, Subtitle, Author, and Preface.
- **Full-Page Book Studio** — Preview and edit your book before exporting, switch between **White Book**, **Sepia Paper**, and **Night Dark** reading modes, search across chapters and citations, or print directly to a clean **Book PDF**.

### 4. Intelligent X/Twitter Thread & Reply Capture
- **Three Capture Scopes** — **Complete Thread** (author thread + ranked replies), **Author Only** (clean unrolled thread), or **Replies** (community discussion).
- **Smart Local Intelligence** — Reconstructs chronological author thread parts, pairs **Author Q&A** exchanges, scores **Top Community Insights**, builds a **Media Gallery** and **Shared Links Index**, and hides low-signal emoji/one-word noise.
- **1-Click Thread → Book** — Convert any captured X thread into a typeset book inside Book Studio.

### 5. Optional Gemini AI Enhancement (100% Bring-Your-Own-Key)
- Works **100% offline and locally** out of the box — no account or API key required.
- Optionally add your own Google Gemini API key (`gemini-2.5-flash` / `gemini-2.5-pro`) to synthesize book prefaces, chapter abstracts, executive summaries, and discussion themes.

---

## Supported Export Formats

### Book Studio Formats
| Format | Extension | Best For | Offline Embedded Images |
|---|---|---|---|
| **Typeset Word Book** | `.docx` | Microsoft Word, Google Docs, LibreOffice, Print | Yes (native OOXML media) |
| **Standard E-Book** | `.epub` | Apple Books, Kindle, Kobo, Calibre (EPUB 3 + NCX) | Yes (packaged OEBPS media) |
| **Interactive HTML Book** | `.html` | Any browser, font/paper switcher, lightbox & Print-to-PDF | Yes (self-contained Base64) |
| **Markdown Book Bundle** | `.zip` | Obsidian, Notion, GitHub, static site workflows | Yes (`images/` + `chapters/`) |
| **Single-File Markdown** | `.md` | Quick notes, LLM context, plain-text archives | Linked URLs + YAML frontmatter |
| **Structured Book JSON** | `.json` | Developers, custom pipelines, data archiving | Metadata, chapters, refs |

### X Thread & Reply Formats
| Format | Extension | Highlights |
|---|---|---|
| **Word Document** | `.docx` | Thread narrative, Author Q&A, top insights, and embedded post images |
| **Markdown + Images ZIP** | `.zip` | Clean Markdown document paired with a local `images/` folder |
| **Standalone Markdown** | `.md` | Structured thread + categorized replies + shared links table |
| **Offline Reader HTML** | `.html` | Single-file dark/light HTML archive with embedded Base64 images |
| **Excel Workbook** | `.xlsx` | Multi-sheet workbook (Overview, Author Thread, Ranked Replies, Links) |
| **JSON / CSV** | `.json` / `.csv` | Full structured dataset with engagement metrics and quality scores |

---

## Installation

1. Clone or download this repository to your computer:
   ```bash
   git clone https://github.com/yourusername/XReplyExporter.git
   ```
2. Open Google Chrome (or Brave / Edge) and navigate to:
   ```text
   chrome://extensions
   ```
3. Toggle **Developer mode** ON in the top-right corner.
4. Click **Load unpacked** and select the `XReplyExporter` folder.
5. Pin **TwReplyExport Pro** to your Chrome toolbar for 1-click access.

---

## Quick Start Guide

### Exporting an X Article or Web Article as a Book
1. Open any **X Long-Form Article** or **web article** in Chrome.
2. Click the **TwReplyExport Pro** icon in your toolbar (opens in the **Article → Book** tab).
3. Choose your **Book Format** (`DOCX`, `EPUB`, `HTML`, `MD ZIP`, `MD`, or `JSON`) and **Book Font** (**Times New Roman** by default).
4. Click **Extract Article → Book**.
5. Click **Download DOCX** (or open **Book Studio** to preview, edit metadata, or print to PDF).

### Building a Multi-Chapter Anthology
1. Open the first article and click **+ Add Chapter to Shelf**.
2. Repeat on additional articles or essays across X, Substack, blogs, or docs.
3. Enter an optional anthology title in the **Book Shelf** card and click **Compile Multi-Chapter Book**.

### Capturing a Complete X Thread & Replies
1. Open any X/Twitter post (`https://x.com/<user>/status/<id>`).
2. Switch to the **X Thread & Replies** tab in the popup.
3. Select **Complete Thread**, **Author Only**, or **Replies**, pick your export format, and click **Capture & Organize Thread**.
4. Download directly, open the **Interactive Reader**, or click **Convert to Book**.

---

## Architecture & Project Structure

```text
XReplyExporter/
├── manifest.json            # Chrome Extension Manifest V3 configuration (v3.1.0)
├── background.js            # Service worker: tab orchestration, script injection & CORS-safe image fetcher
├── article-extractor.js     # X Long-Form Article & universal web extractor with founder-only image hygiene
├── content.js               # Auto-scrolling X/Twitter thread & reply DOM scraper
├── intelligence.js          # Local thread reconstruction, Q&A pairing, noise filtering & Gemini AI synthesis
├── book-engine.js           # Article-to-Book compiler, smart chapter splitter, figure & citation indexer
├── zip-docx.js              # Zero-dependency PKZIP archiver & OOXML (.docx) typesetter with page numbers
├── book-export.js           # Literary Book exporters (DOCX, EPUB 3, Offline HTML Book, Markdown ZIP)
├── export.js                # Thread & Reply exporters (DOCX, MD+Images ZIP, HTML, XLSX, JSON, CSV)
├── popup.html / .css / .js  # Dual-workspace toolbar popup, Book Font selector & Multi-Chapter Book Shelf
├── reader.html / .css / .js # Full-page Interactive Thread Reader & Literary Book Studio
├── icons/                   # Minimalist open-book extension icon set (16, 32, 48, 128 PNG + logo.svg)
└── lib/xlsx.mini.min.js     # Bundled SheetJS library for multi-sheet Excel (.xlsx) exports
```

---

## Privacy & Security

- **100% Local Processing** — All DOM extraction, chapter compilation, image conversion, and `.docx` / `.epub` / `.zip` packaging run entirely inside your browser.
- **No External Backend or Tracking** — No analytics, no telemetry, and no third-party servers.
- **User-Controlled Storage** — Saved history, preferences, and your Book Shelf live strictly in `chrome.storage.local` on your device. If you enable Gemini AI features, requests go directly from your browser to Google's `generativelanguage.googleapis.com` endpoint using your own API key.

---

## License

Released under the [MIT License](LICENSE).
