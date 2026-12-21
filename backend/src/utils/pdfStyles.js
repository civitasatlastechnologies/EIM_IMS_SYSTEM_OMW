// src/utils/pdfStyles.js
// ─────────────────────────────────────────────────────────────
// Shared PDF styling helpers — industry-standard layout
// All sizes follow ISO 32000 / professional report conventions:
//   body text ≥ 10pt, table headers ≥ 10pt, titles ≥ 22pt
//
// Register tables (clients / raw-materials / finished-products)
// use A3 landscape so wide column sets never overflow.
// Intelligence report uses A4 portrait (fewer columns).
// ─────────────────────────────────────────────────────────────
"use strict";

// ── Palette ───────────────────────────────────────────────────
const C = {
  BRAND_DARK : "#1e3a5f",   // deep navy — primary brand
  BRAND_MID  : "#2563eb",   // blue — accent / links
  BRAND_LIGHT: "#dbeafe",   // pale blue — header fill
  RED        : "#b91c1c",
  AMBER      : "#b45309",
  GREEN      : "#065f46",
  GREEN_BG   : "#d1fae5",
  RED_BG     : "#fee2e2",
  AMBER_BG   : "#fef3c7",
  PURPLE     : "#5b21b6",
  GRAY_900   : "#111827",
  GRAY_600   : "#4b5563",
  GRAY_400   : "#9ca3af",
  GRAY_100   : "#f3f4f6",
  WHITE      : "#ffffff",
  ROW_ALT    : "#f8faff",   // very light blue alternating row
};

// ── Typography scale ──────────────────────────────────────────
const T = {
  COVER_TITLE   : 26,
  COVER_SUB     : 11,
  SECTION_TITLE : 14,
  TABLE_HEADER  : 10,
  TABLE_BODY    : 9.5,
  KV_LABEL      : 10,
  KV_VALUE      : 10,
  FOOTER        : 8,
  PAGE_NUM      : 9,
  CAPTION       : 8.5,
};

// ── Layout constants ──────────────────────────────────────────
const TABLE_ROW_H_MIN  = 24;   // minimum row height — text may expand it
const TABLE_HEADER_H   = 26;   // header row height (fixed)
const SECTION_BAR_H    = 2;    // thick rule under section title
const COVER_HEADER_H   = 100;  // cover banner height
const CELL_PAD         = 7;    // horizontal cell padding (each side)

/** Format any date as YYYY-MM-DD HH:MM:SS (local time) */
function fmtTs(d) {
  if (!d) return "—";
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return "—";
  const pad = n => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ` +
         `${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}

// ─────────────────────────────────────────────────────────────
// drawCoverBanner
// Full-bleed colored banner + title + subtitle
// ─────────────────────────────────────────────────────────────
function drawCoverBanner(doc, title, subtitle, color) {
  const fill = color || C.BRAND_DARK;
  const L    = doc.page.margins.left;
  const PW   = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  doc.rect(0, 0, doc.page.width, COVER_HEADER_H).fill(fill);

  doc.fontSize(T.COVER_TITLE).font("Helvetica-Bold").fillColor(C.WHITE)
     .text(title, L, 28, { width: PW, lineBreak: false });

  doc.fontSize(T.COVER_SUB).font("Helvetica").fillColor("#cbd5e1")
     .text(subtitle, L, 64, { width: PW, lineBreak: false });

  doc.y = COVER_HEADER_H + 18;
}

// ─────────────────────────────────────────────────────────────
// sectionTitle
// Left-accent bar + heading + full-width underline rule
// ─────────────────────────────────────────────────────────────
function sectionTitle(doc, text, color) {
  const fill = color || C.BRAND_MID;
  const L    = doc.page.margins.left;
  const PW   = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  if (doc.y > doc.page.height - doc.page.margins.bottom - 40) doc.addPage();

  doc.moveDown(1);
  doc.rect(L, doc.y, 4, T.SECTION_TITLE + 6).fill(fill);
  doc.fontSize(T.SECTION_TITLE).font("Helvetica-Bold").fillColor(fill)
     .text(text, L + 10, doc.y, { width: PW - 10 });
  doc.moveDown(0.3);
  doc.rect(L, doc.y, PW, SECTION_BAR_H).fill(fill);
  doc.moveDown(0.6);
  doc.font("Helvetica").fillColor(C.GRAY_900);
}

// ─────────────────────────────────────────────────────────────
// kvRow
// Key-value pair row (label left, bold value right)
// ─────────────────────────────────────────────────────────────
function kvRow(doc, label, value, valueColor) {
  const vc = valueColor || C.GRAY_900;
  const L  = doc.page.margins.left;
  const PW = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  if (doc.y > doc.page.height - doc.page.margins.bottom - 20) doc.addPage();

  const y = doc.y;
  doc.fontSize(T.KV_LABEL).font("Helvetica").fillColor(C.GRAY_600)
     .text(label, L, y, { width: 200, continued: false });
  doc.fontSize(T.KV_VALUE).font("Helvetica-Bold").fillColor(vc)
     .text(String(value), L + 210, y, { width: PW - 210 });
  doc.moveDown(0.45);
}

// ─────────────────────────────────────────────────────────────
// drawTable
// Renders a data table with:
//  • Fixed-width columns (caller specifies widths)
//  • Dynamic row heights — text wraps inside the cell, row grows
//  • Alternating row backgrounds
//  • Full column grid lines
//  • Header repeated on every new page
//
// @param {PDFDocument} doc
// @param {Array<{label, key, w, align?}>} cols
// @param {Array<object>} rows
// @param {object} opts
//   headerFill  — header background colour
//   cellValue(row, col) → string
//   cellColor(row, col) → string | null
// ─────────────────────────────────────────────────────────────
function drawTable(doc, cols, rows, opts) {
  opts = opts || {};
  const headerFill = opts.headerFill || C.BRAND_DARK;
  const cellValue  = opts.cellValue  || ((row, col) => String(row[col.key] ?? "—"));
  const cellColor  = opts.cellColor  || (() => null);

  const L      = doc.page.margins.left;
  const totalW = cols.reduce((s, c) => s + c.w, 0);
  const BOTTOM = doc.page.height - doc.page.margins.bottom;

  // ── Measure the height a text value needs inside a column ──
  function measureCellHeight(text, colW) {
    // pdfkit's heightOfString gives the rendered height for a given width
    return doc.fontSize(T.TABLE_BODY).font("Helvetica")
              .heightOfString(String(text || "—"), { width: colW - CELL_PAD * 2 });
  }

  // ── Paint one row (header or data) ─────────────────────────
  function paintRow(rowData, rowIdx, isHeader) {
    // For data rows: compute natural height from tallest cell content
    let rH = isHeader ? TABLE_HEADER_H : TABLE_ROW_H_MIN;

    if (!isHeader) {
      cols.forEach(col => {
        const val = cellValue(rowData, col);
        const h   = measureCellHeight(val, col.w) + CELL_PAD * 2;
        if (h > rH) rH = h;
      });
      // Page-break check: if this row won't fit, start a new page and repeat header
      if (doc.y + rH > BOTTOM - 4) {
        doc.addPage();
        paintRow(null, -1, true);  // repeat header
      }
    }

    const rY = doc.y;

    // ── Background fill ───────────────────────────────────────
    const bg = isHeader ? headerFill
             : (rowIdx % 2 === 0 ? C.ROW_ALT : C.WHITE);
    doc.rect(L, rY, totalW, rH).fill(bg);

    // ── Cell text ─────────────────────────────────────────────
    let tx = L;
    cols.forEach(col => {
      const align  = col.align || "left";
      const textW  = col.w - CELL_PAD * 2;
      const textX  = tx + CELL_PAD;

      if (isHeader) {
        // Vertically centre header text
        const textY = rY + (TABLE_HEADER_H - T.TABLE_HEADER) / 2;
        doc.fontSize(T.TABLE_HEADER).font("Helvetica-Bold").fillColor(C.WHITE)
           .text(col.label, textX, textY, { width: textW, lineBreak: false, align });
      } else {
        const val = cellValue(rowData, col);
        const clr = cellColor(rowData, col) || C.GRAY_900;
        // Vertically centre single-line text; top-align multi-line text
        const textH = measureCellHeight(val, col.w);
        const textY = textH <= T.TABLE_BODY + 2
          ? rY + (rH - T.TABLE_BODY) / 2   // single line — vertically centred
          : rY + CELL_PAD;                  // multi-line — top-padded
        doc.fontSize(T.TABLE_BODY).font("Helvetica").fillColor(clr)
           .text(String(val || "—"), textX, textY, {
             width:     textW,
             lineBreak: true,     // allow wrapping
             align,
           });
      }
      tx += col.w;
    });

    // ── Column grid lines ─────────────────────────────────────
    let gx = L;
    cols.forEach((col, ci) => {
      gx += col.w;
      if (ci < cols.length - 1) {
        const lineClr = isHeader ? "#4b6a8f" : C.GRAY_400;
        doc.rect(gx - 0.5, rY, 0.5, rH).fill(lineClr);
      }
    });

    // ── Bottom border ─────────────────────────────────────────
    doc.rect(L, rY + rH - 0.5, totalW, 0.5).fill(isHeader ? "#4b6a8f" : C.GRAY_400);

    doc.y = rY + rH;
  }

  // ── Outer border on header top/sides ─────────────────────
  doc.rect(L, doc.y, totalW, TABLE_HEADER_H).strokeColor(C.GRAY_400).stroke();

  // ── Render header then all data rows ─────────────────────
  paintRow(null, -1, true);
  rows.forEach((row, idx) => paintRow(row, idx, false));

  // Final bottom border
  doc.rect(L, doc.y, totalW, 0.5).fill(C.GRAY_400);
  doc.moveDown(0.5);
}

// ─────────────────────────────────────────────────────────────
// stampFooters
// Stamps brand + disclaimer + page-number on every buffered page.
// Call after doc.flushPages(), before doc.end().
// ─────────────────────────────────────────────────────────────
function stampFooters(doc) {
  const range = doc.bufferedPageRange();
  const total = range.count;
  const BRAND =
    "Generated by Civi AI  ·  Civitas Atlas Technologies Pvt. Ltd., Pune  ·  EIM Platform";
  const DISC  =
    "DISCLAIMER: Verify all data against source records before making operational decisions.";

  for (let pg = range.start; pg < range.start + total; pg++) {
    doc.switchToPage(pg);
    const PH = doc.page.height;
    const PW = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const L  = doc.page.margins.left;

    const sepY   = PH - 52;
    const brandY = sepY + 7;
    const discY  = brandY + 13;

    doc.rect(L, sepY, PW, 1).fill(C.GRAY_400);

    doc.fontSize(T.FOOTER).font("Helvetica-Bold").fillColor(C.GRAY_600)
       .text(BRAND, L, brandY, { width: PW * 0.72, lineBreak: false });

    doc.fontSize(T.PAGE_NUM).font("Helvetica-Bold").fillColor(C.BRAND_MID)
       .text(`Page ${pg - range.start + 1} / ${total}`,
             L, brandY, { width: PW, align: "right", lineBreak: false });

    doc.fontSize(T.FOOTER).font("Helvetica").fillColor(C.GRAY_400)
       .text(DISC, L, discY, { width: PW * 0.9, lineBreak: false });
  }
}

module.exports = {
  C, T,
  TABLE_ROW_H_MIN, TABLE_HEADER_H,
  fmtTs, drawCoverBanner, sectionTitle, kvRow, drawTable, stampFooters,
};
