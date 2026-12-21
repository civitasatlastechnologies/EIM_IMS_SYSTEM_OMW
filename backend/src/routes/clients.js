// src/routes/clients.js
"use strict";

const express = require("express");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

/** Format any date value as YYYY-MM-DD HH:MM:SS (local time) */
function fmtTs(d) {
  if (!d) return "—";
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return "—";
  const pad = n => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())} ` +
         `${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}

async function logActivity(prisma, username, module, label, action) {
  await prisma.activityLog.create({
    data: { module, label, action, username },
  });
}

// GET /api/clients?search=&status=
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const where = {};
    if (search) where.OR = [
      { clientName:  { contains: search, mode: "insensitive" } },
      { companyName: { contains: search, mode: "insensitive" } },
      { email:       { contains: search, mode: "insensitive" } },
      { phone:       { contains: search, mode: "insensitive" } },
      { address:     { contains: search, mode: "insensitive" } },
    ];
    if (status) where.status = status.toUpperCase();

    const clients = await req.prisma.client.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });
    res.json({ clients });
  } catch (err) { next(err); }
});

// GET /api/clients/:id  — must be before /export/pdf to avoid conflict
router.get("/:id(\\d+)", requireAuth, async (req, res, next) => {
  try {
    const client = await req.prisma.client.findUniqueOrThrow({
      where: { id: Number(req.params.id) },
    });
    res.json(client);
  } catch (err) { next(err); }
});

// POST /api/clients
router.post("/", requireAuth, async (req, res, next) => {
  try {
    const { clientName, companyName, phone, email, address, gstNo, status } = req.body;
    const client = await req.prisma.client.create({
      data: {
        clientName, companyName, phone, email, address, gstNo,
        status: (status || "ACTIVE").toUpperCase(),
      },
    });
    await logActivity(req.prisma, req.user.username, "client", client.clientName, "created");
    res.status(201).json(client);
  } catch (err) { next(err); }
});

// PUT /api/clients/:id
router.put("/:id", requireAuth, async (req, res, next) => {
  try {
    const id   = Number(req.params.id);
    const data = {};
    const fields = ["clientName","companyName","phone","email","address","gstNo","status"];
    for (const f of fields) {
      if (req.body[f] !== undefined) {
        data[f] = f === "status" ? req.body[f].toUpperCase() : req.body[f];
      }
    }
    // ADMIN can override createdAt
    if (req.body.createdAt && req.user.role === "ADMIN") {
      const d = new Date(req.body.createdAt);
      if (!isNaN(d.getTime())) data.createdAt = d;
    }
    const client = await req.prisma.client.update({ where: { id }, data });
    await logActivity(req.prisma, req.user.username, "client", client.clientName, "updated");
    res.json(client);
  } catch (err) { next(err); }
});

// DELETE /api/clients/:id
router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    const id     = Number(req.params.id);
    const client = await req.prisma.client.delete({ where: { id } });
    await logActivity(req.prisma, req.user.username, "client", client.clientName, "deleted");
    res.json({ message: "Deleted", id });
  } catch (err) { next(err); }
});

// POST /api/clients/import — bulk import from Excel/CSV (ADMIN + EDITOR)
router.post("/import", requireAuth, async (req, res, next) => {
  try {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0)
      return res.status(400).json({ error: "rows array is required" });

    const results = { created: 0, skipped: 0, errors: [] };

    for (const row of rows) {
      const clientName = String(row["Client Name"] || row["clientName"] || row["client_name"] || "").trim();
      if (!clientName) { results.skipped++; continue; }

      try {
        await req.prisma.client.create({
          data: {
            clientName,
            companyName: String(row["Company"]      || row["companyName"]  || "").trim() || null,
            phone:       String(row["Phone"]         || row["phone"]        || "").trim() || null,
            email:       String(row["Email"]         || row["email"]        || "").trim() || null,
            address:     String(row["Address"]       || row["address"]      || "").trim() || null,
            gstNo:       String(row["GST No"]        || row["gstNo"]        || "").trim() || null,
            status:      "ACTIVE",
          },
        });
        await req.prisma.activityLog.create({
          data: { module: "client", label: clientName, action: "created", username: req.user.username },
        });
        results.created++;
      } catch (e) {
        // Skip duplicate emails or other constraint errors
        results.skipped++;
        results.errors.push(`${clientName}: ${e.message}`);
      }
    }

    res.json(results);
  } catch (err) { next(err); }
});
router.get("/export/pdf", requireAuth, async (req, res, next) => {
  try {
    let PDFDocument;
    try { PDFDocument = require("pdfkit"); }
    catch {
      return res.status(501).json({
        error: "PDF unavailable — run `npm install pdfkit` in the backend folder.",
      });
    }

    const { C, fmtTs: fmt, drawCoverBanner, drawTable, stampFooters } =
      require("../utils/pdfStyles");

    const clients  = await req.prisma.client.findMany({ orderBy: { clientName: "asc" } });
    const dateStr  = new Date().toISOString().slice(0, 10);

    res.setHeader("Content-Type",        "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="EIM-Clients-${dateStr}.pdf"`);

    // A3 landscape — wide enough for all 9 client columns without overflow
    const doc = new PDFDocument({
      size: "A3", layout: "landscape", bufferPages: true,
      margins: { top: 50, bottom: 60, left: 50, right: 50 },
    });
    doc.pipe(res);

    // ── Cover banner ──────────────────────────────────────────
    drawCoverBanner(
      doc,
      "EIM — Client Register",
      `Generated: ${fmt(new Date())}   ·   By: ${req.user.username}   ·   Total Records: ${clients.length}`,
    );

    // ── Column definitions ──────────────────────────────────
    // A3 landscape usable width ≈ 1090pt — columns total 1088pt
    const cols = [
      { label: "#",           key: "id",          w: 38,  align: "center" },
      { label: "Name",        key: "clientName",  w: 190 },
      { label: "Company",     key: "companyName", w: 170 },
      { label: "Phone",       key: "phone",       w: 110 },
      { label: "Email",       key: "email",       w: 210 },
      { label: "GST No",      key: "gstNo",       w: 130 },
      { label: "Status",      key: "status",      w: 65,  align: "center" },
      { label: "Created At",  key: "createdAt",   w: 132 },
      { label: "Updated At",  key: "updatedAt",   w: 133 },
    ];

    drawTable(doc, cols, clients, {
      headerFill: C.BRAND_DARK,
      cellValue(row, col) {
        if (col.key === "createdAt" || col.key === "updatedAt") return fmt(row[col.key]);
        return String(row[col.key] ?? "—");
      },
      cellColor(row, col) {
        if (col.key === "status") {
          return row.status === "ACTIVE" ? C.GREEN : C.AMBER;
        }
        return null;
      },
    });

    // ── Footers ───────────────────────────────────────────────
    doc.flushPages();
    stampFooters(doc);
    doc.end();
  } catch (err) { next(err); }
});

module.exports = router;
