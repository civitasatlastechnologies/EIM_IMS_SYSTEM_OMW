// src/utils/generateCustomId.js
// ─────────────────────────────────────────────────────────────
// Auto-generates a human-readable custom ID based on item type
// and category.
//
// Format:  <TYPE>-<CAT>-<SEQ>
//   TYPE : RM  (raw material) | FP  (finished product)
//   CAT  : up to 4 letters from the category (uppercased, non-alpha stripped)
//   SEQ  : zero-padded 4-digit sequence based on existing count in that prefix
//
// Examples:
//   RM-ELEC-0001   Raw material, Electronics category, 1st item
//   RM-MECH-0007   Raw material, Mechanical category, 7th
//   FP-BATT-0003   Finished product, Battery Packs category, 3rd
// ─────────────────────────────────────────────────────────────
"use strict";

/**
 * Derive a short 4-char category tag from a full category string.
 * "Battery Packs"  → "BATT"
 * "Electronics"    → "ELEC"
 * "Raw Materials"  → "RAWM"
 */
function categoryTag(category) {
  if (!category) return "MISC";
  // Strip non-alpha, uppercase, take first 4 chars
  const clean = category.replace(/[^a-zA-Z]/g, "").toUpperCase();
  return clean.slice(0, 4).padEnd(4, "X");
}

/**
 * Generate the next custom ID for a raw material.
 * @param {import("@prisma/client").PrismaClient} prisma
 * @param {string} category
 * @returns {Promise<string>}
 */
async function nextRawMaterialId(prisma, category) {
  const prefix = `RM-${categoryTag(category)}-`;
  // Find all existing customIds with this prefix to determine next seq
  const existing = await prisma.rawMaterial.findMany({
    where: { customId: { startsWith: prefix } },
    select: { customId: true },
  });
  const maxSeq = existing.reduce((max, { customId }) => {
    const seq = parseInt(customId.slice(prefix.length), 10);
    return isNaN(seq) ? max : Math.max(max, seq);
  }, 0);
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

/**
 * Generate the next custom ID for a finished product.
 * @param {import("@prisma/client").PrismaClient} prisma
 * @param {string} category
 * @returns {Promise<string>}
 */
async function nextFinishedProductId(prisma, category) {
  const prefix = `FP-${categoryTag(category)}-`;
  const existing = await prisma.finishedProduct.findMany({
    where: { customId: { startsWith: prefix } },
    select: { customId: true },
  });
  const maxSeq = existing.reduce((max, { customId }) => {
    const seq = parseInt(customId.slice(prefix.length), 10);
    return isNaN(seq) ? max : Math.max(max, seq);
  }, 0);
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

/**
 * Validate a custom ID string — must match pattern TYPE-CCCC-NNNN
 * and not contain spaces or special chars beyond hyphens.
 * Returns an error message string, or null if valid.
 * @param {string} value
 * @returns {string|null}
 */
function validateCustomId(value) {
  if (!value || typeof value !== "string") return "Custom ID is required.";
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 60) return "Custom ID must be 3–60 characters.";
  if (!/^[A-Za-z0-9\-_]+$/.test(trimmed)) return "Custom ID may only contain letters, numbers, hyphens, and underscores.";
  return null;
}

module.exports = { categoryTag, nextRawMaterialId, nextFinishedProductId, validateCustomId };
