// src/routes/rawMaterials.js
"use strict";

const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { nextRawMaterialId, validateCustomId } = require("../utils/generateCustomId");

const router = express.Router();

function deriveStatus(item) {
  if (item.quantity === 0)            return "out";
  if (item.quantity <= item.minStock) return "low";
  return "active";
}

async function logActivity(prisma, username, module, label, action) {
  await prisma.activityLog.create({ data: { module, label, action, username } });
}

// ── Helpers shared by both PDF routes ─────────────────────────

/** Format any date value as YYYY-MM-DD HH:MM:SS (local time) */
function fmtTs(d) {
  if (!d) return "—";
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return "—";
  const pad = n => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ` +
         `${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}

function buildPdf(PDFDocument, items, generatedBy, res) {
  const { C, fmtTs: fmt, drawCoverBanner, drawTable, stampFooters } =
    require("../utils/pdfStyles");

  const doc = new PDFDocument({
    size: "A3", layout: "landscape", bufferPages: true,
    margins: { top: 50, bottom: 60, left: 50, right: 50 },
  });
  doc.pipe(res);

  drawCoverBanner(
    doc,
    "EIM — Raw Materials Register",
    `Generated: ${fmt(new Date())}   ·   By: ${generatedBy}   ·   Total Records: ${items.length}`,
    C.BRAND_DARK,
  );

  // A3 landscape usable width ≈ 1090pt — columns total 1088pt
  const cols = [
    { label: "ID",           key: "id",          w: 38,  align: "center" },
    { label: "Name",         key: "name",         w: 160 },
    { label: "Category",     key: "category",     w: 100 },
    { label: "Qty",          key: "quantity",     w: 55,  align: "right"  },
    { label: "Unit",         key: "unit",         w: 48,  align: "center" },
    { label: "Supplier",     key: "supplier",     w: 120 },
    { label: "Location",     key: "location",     w: 100 },
    { label: "Min Stock",    key: "minStock",     w: 65,  align: "right"  },
    { label: "Price (₹)",    key: "price",        w: 80,  align: "right"  },
    { label: "Status",       key: "status",       w: 65,  align: "center" },
    { label: "Last Updated", key: "lastUpdated",  w: 123 },
    { label: "Created At",   key: "createdAt",    w: 124 },
  ];

  drawTable(doc, cols, items, {
    headerFill: C.BRAND_DARK,
    cellValue(row, col) {
      if (col.key === "id")           return row.customId ?? String(row.id);
      if (col.key === "price")        return `₹${Number(row.price ?? 0).toLocaleString("en-IN")}`;
      if (col.key === "status")       return String(row.status ?? "—").toUpperCase();
      if (col.key === "lastUpdated" || col.key === "createdAt") return fmt(row[col.key]);
      return String(row[col.key] ?? "—");
    },
    cellColor(row, col) {
      if (col.key === "status") {
        return row.status === "active" ? C.GREEN : row.status === "low" ? C.AMBER : C.RED;
      }
      if (col.key === "quantity") {
        return row.quantity <= row.minStock ? C.RED : C.GRAY_900;
      }
      return null;
    },
  });

  doc.flushPages();
  stampFooters(doc);
  doc.end();
}

// GET /api/raw-materials?search=&category=&status=
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const { search, category, status } = req.query;
    const where = {};
    if (search)   where.OR = [
      { name:        { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
      { supplier:    { contains: search, mode: "insensitive" } },
    ];
    if (category) where.category = category;
    let items = await req.prisma.rawMaterial.findMany({ where, orderBy: { updatedAt: "desc" } });
    if (status)   items = items.filter(i => deriveStatus(i) === status);
    res.json({ items: items.map(i => ({ ...i, status: deriveStatus(i) })) });
  } catch (err) { next(err); }
});

// POST /api/raw-materials/import — bulk import from Excel
router.post("/import", requireAuth, async (req, res, next) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0)
      return res.status(400).json({ error: "rows array is required" });

    const results = { created: 0, skipped: 0, errors: [] };

    for (const row of rows) {
      const name = String(row["Name"] || row["name"] || "").trim();
      if (!name) { results.skipped++; continue; }
      try {
        await req.prisma.rawMaterial.create({
          data: {
            name,
            category:    String(row["Category"]    || row["category"]    || "General").trim(),
            description: String(row["Description"] || row["description"] || "").trim() || null,
            quantity:    Number(row["Qty"]          || row["quantity"]    || 0),
            unit:        String(row["Unit"]         || row["unit"]        || "pcs").trim(),
            supplier:    String(row["Supplier"]     || row["supplier"]    || "").trim() || null,
            location:    String(row["Location"]     || row["location"]    || "").trim() || null,
            minStock:    Number(row["Min Stock"]    || row["minStock"]    || 0),
            price:       Number(row["Price (₹)"]   || row["price"]       || 0),
          },
        });
        await req.prisma.activityLog.create({
          data: { module: "raw_material", label: name, action: "created", username: req.user.username },
        });
        results.created++;
      } catch (e) {
        results.skipped++;
        results.errors.push(`${name}: ${e.message}`);
      }
    }
    res.json(results);
  } catch (err) { next(err); }
});

// GET /api/raw-materials/export/pdf
router.get("/export/pdf", requireAuth, async (req, res, next) => {
  try {
    let PDFDocument;
    try { PDFDocument = require("pdfkit"); }
    catch { return res.status(501).json({ error: "Run `npm install pdfkit` in the backend folder." }); }

    const items = await req.prisma.rawMaterial.findMany({ orderBy: { name: "asc" } });
    const withStatus = items.map(i => ({ ...i, status: deriveStatus(i) }));

    res.setHeader("Content-Type",        "application/pdf");
    const rmDate = new Date().toISOString().slice(0,10);
    res.setHeader("Content-Disposition", `attachment; filename="EIM-Raw-Materials-${rmDate}.pdf"`);
    // buildPdf handles pipe + footer + end internally
    buildPdf(PDFDocument, withStatus, req.user.username, res);
  } catch (err) { next(err); }
});

// GET /api/raw-materials/:id
router.get("/:id", requireAuth, async (req, res, next) => {
  try {
    const item = await req.prisma.rawMaterial.findUniqueOrThrow({ where: { id: Number(req.params.id) } });
    res.json({ ...item, status: deriveStatus(item) });
  } catch (err) { next(err); }
});

// POST /api/raw-materials
router.post("/", requireAuth, async (req, res, next) => {
  try {
    const { name, category, description, quantity, unit, supplier, location, minStock, price } = req.body;
    // Auto-generate customId based on category, unless caller (ADMIN) provides one
    let customId = req.body.customId ? String(req.body.customId).trim() : null;
    if (customId) {
      const err = validateCustomId(customId);
      if (err) return res.status(400).json({ error: err });
    } else {
      customId = await nextRawMaterialId(req.prisma, category || "General");
    }
    const item = await req.prisma.rawMaterial.create({
      data: { customId, name, category, description, quantity: Number(quantity), unit, supplier, location, minStock: Number(minStock), price: Number(price) },
    });
    await logActivity(req.prisma, req.user.username, "raw_material", item.name, "created");
    res.status(201).json({ ...item, status: deriveStatus(item) });
  } catch (err) { next(err); }
});

// PUT /api/raw-materials/:id
router.put("/:id", requireAuth, async (req, res, next) => {
  try {
    const id   = Number(req.params.id);
    const data = {};
    const fields = ["name","category","description","quantity","unit","supplier","location","minStock","price"];
    for (const f of fields) {
      if (req.body[f] !== undefined)
        data[f] = ["quantity","minStock","price"].includes(f) ? Number(req.body[f]) : req.body[f];
    }
    // ADMIN-only: customId edit
    if (req.body.customId !== undefined) {
      if (req.user.role !== "ADMIN") return res.status(403).json({ error: "Only admins can change the Custom ID." });
      const val = String(req.body.customId).trim();
      const err = validateCustomId(val);
      if (err) return res.status(400).json({ error: err });
      data.customId = val;
    }
    // ADMIN can override lastUpdated — otherwise default to now
    if (req.body.lastUpdated && req.user.role === "ADMIN") {
      const d = new Date(req.body.lastUpdated);
      data.lastUpdated = isNaN(d.getTime()) ? new Date() : d;
    } else {
      data.lastUpdated = new Date();
    }
    const item = await req.prisma.rawMaterial.update({ where: { id }, data });
    await logActivity(req.prisma, req.user.username, "raw_material", item.name, "updated");
    res.json({ ...item, status: deriveStatus(item) });
  } catch (err) { next(err); }
});

// DELETE /api/raw-materials/:id
router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    const id   = Number(req.params.id);
    const item = await req.prisma.rawMaterial.delete({ where: { id } });
    await logActivity(req.prisma, req.user.username, "raw_material", item.name, "deleted");
    res.json({ message: "Deleted", id });
  } catch (err) { next(err); }
});

// ── POST /api/raw-materials/:id/inward ────────────────────────
// Body: { quantity, note? }
// Adds stock — used when raw materials are received from suppliers.
router.post("/:id/inward", requireAuth, async (req, res, next) => {
  try {
    const id  = Number(req.params.id);
    const qty = Number(req.body.quantity);
    if (!qty || qty <= 0) return res.status(400).json({ error: "quantity must be a positive number" });

    const item = await req.prisma.rawMaterial.findUniqueOrThrow({ where: { id } });
    const updated = await req.prisma.rawMaterial.update({
      where: { id },
      data:  { quantity: { increment: qty }, lastUpdated: new Date() },
    });

    await req.prisma.inventoryTransaction.create({
      data: {
        transactionType: "INWARD",
        itemType:        "RAW_MATERIAL",
        itemId:          id,
        itemName:        item.name,
        quantity:        qty,
        note:            req.body.note || null,
        performedBy:     req.user.username,
      },
    });

    await logActivity(req.prisma, req.user.username, "raw_material", `${item.name} +${qty} (INWARD)`, "updated");
    res.json({ message: "Inward recorded", item: { ...updated, status: deriveStatus(updated) }, transactionType: "INWARD" });
  } catch (err) { next(err); }
});

// ── POST /api/raw-materials/:id/outward ───────────────────────
// Body: { quantity, note? }
// Reduces stock — used when raw materials are consumed or issued manually.
router.post("/:id/outward", requireAuth, async (req, res, next) => {
  try {
    const id  = Number(req.params.id);
    const qty = Number(req.body.quantity);
    if (!qty || qty <= 0) return res.status(400).json({ error: "quantity must be a positive number" });

    const item = await req.prisma.rawMaterial.findUniqueOrThrow({ where: { id } });
    if (item.quantity < qty) {
      return res.status(422).json({
        error:     `Insufficient stock. Available: ${item.quantity} ${item.unit}, Requested: ${qty}`,
        available: item.quantity,
        requested: qty,
      });
    }

    const updated = await req.prisma.rawMaterial.update({
      where: { id },
      data:  { quantity: { decrement: qty }, lastUpdated: new Date() },
    });

    await req.prisma.inventoryTransaction.create({
      data: {
        transactionType: "OUTWARD",
        itemType:        "RAW_MATERIAL",
        itemId:          id,
        itemName:        item.name,
        quantity:        -qty,
        note:            req.body.note || null,
        performedBy:     req.user.username,
      },
    });

    await logActivity(req.prisma, req.user.username, "raw_material", `${item.name} -${qty} (OUTWARD)`, "updated");

    // Check for low-stock alert after deduction
    const stockStatus = deriveStatus(updated);
    res.json({
      message:       "Outward recorded",
      item:          { ...updated, status: stockStatus },
      transactionType: "OUTWARD",
      lowStockAlert: stockStatus !== "active",
    });
  } catch (err) { next(err); }
});

module.exports = router;
