<p align="center">
  <img src="icons/icon128.png" alt="TwReplyExport Pro" width="80" />
</p>

<h1 align="center">TwReplyExport Pro v3.0</h1>
<p align="center">
  <strong>Universal Article-to-Book Studio &amp; Intelligent X/Twitter Thread Saver — extract complete articles &amp; threads with embedded images, figures, and full references into EPUB, DOCX, Offline HTML Book, Markdown ZIP, Excel, or JSON.</strong>
</p>

---

## ✨ Features

### 📖 Article-to-Book Studio (Web Articles, X Articles & Multi-Chapter Books)
| Feature | Description |
|---|---|
| **Universal Article Extraction** | Extract clean articles from **any website** (Substack, Medium, Wikipedia, blogs, docs, news) as well as **X/Twitter Long-Form Articles**. |
| **Complete Content & Media** | Preserves cover image, headings, paragraphs, blockquotes, code blocks, lists, tables, and high-res inline figures with captions. |
| **Automatic Figures & References** | Numbers figures (`Figure 1.1`, `1.2`...), tags inline citations (`[1]`, `[2]`), and compiles a deduplicated **References & Bibliography** appendix. |
| **Multi-Chapter Book Shelf** | Click **+ Add Chapter** across multiple articles to compile a unified multi-chapter book with custom Title, Subtitle, Author & Preface. |
| **Book-Grade Export Formats** | **EPUB (`.epub`)** for Kindle/Apple Books/Calibre, **Book Word (`.docx`)** with cover page, page breaks & embedded images, **Offline Interactive HTML Book (`.html`)** with Sepia/Light/Dark paper & Print-to-PDF, and **Markdown Book Bundle (`.zip`)**. |

### 🧵 Intelligent X Thread & Reply Saver
| Feature | Description |
|---|---|
| **Complete Thread Capture** | Captures ancestor context, full Author Thread chain, and community replies — stopping cleanly before `"Discover more"` spam. |
| **Smart Organization** | Reconstructs Author Threads, pairs **Author Q&A**, ranks **Top Insights**, builds a **Media Gallery** & **Shared Links Index**, and filters low-value noise. |
| **1-Click Thread → Book** | Convert any captured X thread directly into a formatted Book in **Book Studio**. |
| **Optional Gemini AI Editor** | 100% local offline by default; optionally add your Gemini API key to generate AI prefaces, chapter abstracts, and executive summaries. |

## 🚀 Installation (Chrome Developer Mode)

1. Open **Chrome** → `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select this folder (`XReplyExporter`)

## 📁 Project Structure

```
XReplyExporter/
├── manifest.json          # MV3 manifest (v3.0)
├── background.js          # Service worker: tab orchestration, article extraction, image proxy
├── content.js             # X/Twitter thread & reply DOM scraper
├── article-extractor.js   # Universal web article & X long-form article extractor
├── intelligence.js        # Local X thread intelligence + Gemini AI enhancer
├── book-engine.js         # Article-to-Book compiler, figure/reference indexer & AI book editor
├── zip-docx.js            # Zero-dependency PKZIP & OOXML (.docx) builder
├── export.js              # Thread exporters (DOCX, MD+Images ZIP, HTML, XLSX, JSON, CSV)
├── book-export.js         # Book exporters (EPUB, Book DOCX, Book HTML, MD Book ZIP)
├── popup.html / .css / .js    # Dual-workspace extension popup + Book Shelf
├── reader.html / .css / .js   # Full-page Interactive Reader & Book Studio
└── lib/xlsx.mini.min.js   # SheetJS for Excel export
```

## 📄 License

MIT License — see [LICENSE](LICENSE).
