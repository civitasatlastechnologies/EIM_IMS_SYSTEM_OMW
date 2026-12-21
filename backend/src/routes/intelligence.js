// src/routes/intelligence.js
// ─────────────────────────────────────────────────────────────
// Civi AI — Decision Support Intelligence Engine
// Powered by Civitas Atlas Technologies Pvt. Ltd.
//
// GET  /api/intelligence          — full intelligence data + Groq AI narrative
// GET  /api/intelligence/export/pdf — streams a detailed PDF report
// ─────────────────────────────────────────────────────────────
"use strict";

const express         = require("express");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// ── Groq AI client (lazy-init so startup never fails if key missing) ──
let _groq = null;
function getGroq() {
  if (_groq) return _groq;
  try {
    const { Groq } = require("groq-sdk");
    _groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    return _groq;
  } catch {
    return null;
  }
}

// ── Shared intelligence computation ──────────────────────────
async function computeIntelligence(prisma) {
  const now        = new Date();
  const thirty_ago = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [rawMaterials, finishedProducts, bomEntries, txLast30] = await Promise.all([
    prisma.rawMaterial.findMany(),
    prisma.finishedProduct.findMany(),
    prisma.billOfMaterials.findMany({ include: { rawMaterial: true } }),
    prisma.inventoryTransaction.findMany({
      where: {
        createdAt: { gte: thirty_ago },
        transactionType: { in: ["OUTWARD", "MANUFACTURE"] },
      },
    }),
  ]);

  // ── 1. Reorder alerts ────────────────────────────────────────
  const reorder_alerts = rawMaterials
    .map(item => {
      const ratio   = item.minStock > 0 ? item.quantity / item.minStock : 99;
      let urgency   = "OK";
      if (item.quantity === 0)  urgency = "CRITICAL";
      else if (ratio <= 1)      urgency = "HIGH";
      else if (ratio <= 1.5)    urgency = "MEDIUM";
      return {
        id: item.id, customId: item.customId ?? null,
        name: item.name, category: item.category,
        current_qty: item.quantity, min_stock: item.minStock,
        unit: item.unit, unit_price: item.price,
        urgency, ratio: Math.round(ratio * 100) / 100,
        supplier: item.supplier || null,
      };
    })
    .filter(a => a.urgency !== "OK")
    .sort((a, b) => ({ CRITICAL: 0, HIGH: 1, MEDIUM: 2 }[a.urgency] ?? 3) - ({ CRITICAL: 0, HIGH: 1, MEDIUM: 2 }[b.urgency] ?? 3));

  // ── 2. Manufacture readiness ─────────────────────────────────
  const bomByProduct = {};
  for (const e of bomEntries) {
    if (!bomByProduct[e.finishedProductId]) bomByProduct[e.finishedProductId] = [];
    bomByProduct[e.finishedProductId].push(e);
  }

  const manufacture_readiness = finishedProducts
    .filter(p => bomByProduct[p.id]?.length > 0)
    .map(product => {
      const bom = bomByProduct[product.id];
      let maxProducible = Infinity;
      const materials = bom.map(entry => {
        const rm      = entry.rawMaterial;
        const canMake = entry.quantityRequired > 0 ? Math.floor(rm.quantity / entry.quantityRequired) : Infinity;
        if (canMake < maxProducible) maxProducible = canMake;
        return {
          raw_material_id: rm.id, name: rm.name,
          required_per_unit: entry.quantityRequired,
          available: rm.quantity, unit: rm.unit,
          can_produce: canMake, sufficient: rm.quantity >= entry.quantityRequired,
        };
      });
      if (maxProducible === Infinity) maxProducible = 0;
      const feasible = materials.every(m => m.sufficient);
      return {
        product_id: product.id, product_customId: product.customId ?? null,
        product_name: product.name,
        current_stock: product.qty, min_stock: product.minStock, unit: product.unit,
        feasible, max_producible: maxProducible, material_count: bom.length, materials,
        action_suggested:
          product.qty === 0 && maxProducible > 0 ? "MANUFACTURE_NOW"
          : product.qty <= product.minStock && maxProducible > 0 ? "MANUFACTURE_SOON"
          : !feasible ? "RESTOCK_MATERIALS"
          : "SUFFICIENT",
      };
    })
    .sort((a, b) => (
      ({ MANUFACTURE_NOW: 0, MANUFACTURE_SOON: 1, RESTOCK_MATERIALS: 2, SUFFICIENT: 3 }[a.action_suggested] ?? 4) -
      ({ MANUFACTURE_NOW: 0, MANUFACTURE_SOON: 1, RESTOCK_MATERIALS: 2, SUFFICIENT: 3 }[b.action_suggested] ?? 4)
    ));

  // ── 3. Replenishment plan ────────────────────────────────────
  const replenishment_plan = reorder_alerts.map(a => {
    const suggested_qty = Math.max(Math.round(a.min_stock * 2 - a.current_qty), a.min_stock);
    return {
      id: a.id, customId: a.customId ?? null,
      name: a.name, category: a.category, urgency: a.urgency,
      current_qty: a.current_qty, min_stock: a.min_stock,
      suggested_qty, unit: a.unit, unit_price: a.unit_price,
      estimated_cost: suggested_qty * a.unit_price, supplier: a.supplier,
    };
  });
  const replenishment_total_cost = replenishment_plan.reduce((s, r) => s + r.estimated_cost, 0);

  // ── 4. Velocity ──────────────────────────────────────────────
  const velocityMap = {};
  for (const tx of txLast30) {
    if (tx.itemType === "RAW_MATERIAL") {
      if (!velocityMap[tx.itemId]) velocityMap[tx.itemId] = { consumed: 0 };
      velocityMap[tx.itemId].consumed += Math.abs(tx.quantity);
    }
  }
  const velocity = rawMaterials
    .map(item => {
      const consumed       = velocityMap[item.id]?.consumed ?? 0;
      const daily_avg      = Math.round((consumed / 30) * 100) / 100;
      const days_remaining = daily_avg > 0 ? Math.round(item.quantity / daily_avg) : null;
      return {
        id: item.id, customId: item.customId ?? null,
        name: item.name, unit: item.unit,
        current_qty: item.quantity, consumed_30d: consumed, daily_avg, days_remaining,
        risk: days_remaining !== null && days_remaining <= 7  ? "HIGH"
            : days_remaining !== null && days_remaining <= 14 ? "MEDIUM"
            : days_remaining !== null && days_remaining <= 30 ? "LOW"
            : "STABLE",
      };
    })
    .filter(v => v.consumed_30d > 0 || v.current_qty <= v.daily_avg * 14)
    .sort((a, b) => (a.days_remaining ?? 999) - (b.days_remaining ?? 999));

  // ── 5. Summary ───────────────────────────────────────────────
  const summary = {
    critical_reorder: reorder_alerts.filter(a => a.urgency === "CRITICAL").length,
    high_reorder:     reorder_alerts.filter(a => a.urgency === "HIGH").length,
    medium_reorder:   reorder_alerts.filter(a => a.urgency === "MEDIUM").length,
    products_ready_to_manufacture: manufacture_readiness.filter(r => r.feasible).length,
    products_need_restock:         manufacture_readiness.filter(r => !r.feasible).length,
    replenishment_items:    replenishment_plan.length,
    replenishment_est_cost: replenishment_total_cost,
    total_alerts:           reorder_alerts.length,
  };

  return { now, rawMaterials, finishedProducts, reorder_alerts, manufacture_readiness, replenishment_plan, velocity, summary, replenishment_total_cost };
}

// ── Groq AI narrative generation ─────────────────────────────
async function generateAINarrative(intel) {
  const groq = getGroq();
  if (!groq || !process.env.GROQ_API_KEY) {
    return { available: false, narrative: null };
  }

  const prompt = `You are Civi AI, the AI-powered inventory intelligence engine for Energy in Motion Limited (EIM).

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ABOUT EIM — Energy in Motion Limited
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
EIM is India's leading integrated heavy electric mobility ecosystem company. Its "Maitryi" business model integrates electric heavy commercial vehicles, automated battery swapping, fast-charging infrastructure, and green energy into one platform that maximises fleet uptime for logistics operators.

CORPORATE:
- Associate of Ravindra Energy Limited (REL, NSE/BSE listed; REL holds 49.54% stake)
- Merger with REL underway to form a combined e-mobility + renewable energy listed platform
- Manufacturing complex: Village Ambi, Talegaon, Pune — inaugurated 14 Oct 2026 by Maharashtra CM Devendra Fadnavis
- Initial capacity: 5,000 vehicles per shift per year (₹500 Cr invested in Phase 1; ₹1,000 Cr total Maharashtra plan)
- Offices: Mumbai (Dadar), Pune (Baner), Noida, JNPA (Nhava Sheva)

PRODUCTS MANUFACTURED AT EIM:
• Electric Vehicles: Ashwa 55T electric tractor-trailer (Aug 2025), 40T electric HCV truck, dumpers, tractor-trailers
• Battery Systems: 400 kWh Li-ion pack (HCV), 200 kWh (tractor), 48V module assemblies — LFP chemistry via CATL
• Power Electronics: 150 kW PMSM motors, IGBT motor controllers, DC-DC converters, 22 kW OBCs, VCUs
• BMS: 48V 400A (active balancing), 72V 600A (heavy-duty)
• Infrastructure: Automated battery swap stations, 150 kW DC fast-charging stations, CCS2 connectors

OPERATIONAL MILESTONES & PARTNERSHIPS:
• 150+ EIM trucks at JNPA (Jawaharlal Nehru Port) — largest e-HCV port fleet in India
• 8 heavy-duty battery swap stations operational; 32 under construction; 160 planned across India by 2029
• Target: 40 HCV swap-and-charge stations by March 2027
• CATL LOA (Jul 2026): 0.5 GWh LFP cells + battery pack kits for India's heavy truck platform
• HPCL agreement (Jul 2026): swap-and-charge hubs at HPCL retail outlets along major freight corridors
• Rewari station on NH-48 Delhi–Mumbai corridor inaugurated Sep 2026
• MoU: 500 e-HCVs with Sorigin Green Mobility Pvt. Ltd. (Nov 2026, 2-year rollout)
• MoU: 500 e-HCVs with OWS + Radiance Green Mobility — 50 trucks on Mumbai-Pune corridor from Oct 2026
• Ashwa 55T at Foton Global Partners Conference — won "Pioneer in New Energy Promotion Award" (2026)
• MODINOMICS 3.0 'Jury Choice for Climate Action' Award, SAEINDIA recognition

ACTIVE FLEET CLIENTS (EIM's deployed truck customers):
JNPA, BEST Mumbai, NTPC, Mahindra Logistics, JSW Logistics, Tata Motors Fleet, Delhivery, TCI Supply Chain, MSRTC, CONCOR, Adani Logistics, Ravindra Energy Ltd, Sorigin Green Mobility, OWS India, Radiance Green Mobility

INVENTORY BUSINESS CONTEXT:
Every raw material and finished product in this system directly supports vehicle manufacture and station deployment. Stock shortfalls cause delivery delays to fleet clients and slow station commissioning — both have direct revenue and contractual consequences. The March 2027 station target and ongoing 500-truck deployments create fixed demand timelines that inventory planning must track against.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LIVE INVENTORY SNAPSHOT — ${intel.now.toLocaleString("en-IN")}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Raw materials tracked : ${intel.rawMaterials.length}
Critical reorder alerts: ${intel.summary.critical_reorder}
High reorder alerts    : ${intel.summary.high_reorder}
Medium reorder alerts  : ${intel.summary.medium_reorder}
Products ready to build: ${intel.summary.products_ready_to_manufacture}
Products needing restock: ${intel.summary.products_need_restock}
Replenishment items    : ${intel.summary.replenishment_items}
Est. replenishment cost: ₹${intel.summary.replenishment_est_cost.toLocaleString("en-IN")}

TOP CRITICAL / HIGH STOCK ALERTS:
${intel.reorder_alerts.slice(0, 6).map(a => `  • [${a.customId ?? `RM-#${a.id}`}] ${a.name} (${a.urgency}): have ${a.current_qty} ${a.unit}, need min ${a.min_stock} ${a.unit} — Supplier: ${a.supplier || "unspecified"}`).join("\n")}

MANUFACTURE READINESS (top products):
${intel.manufacture_readiness.slice(0, 5).map(p => `  • [${p.product_customId ?? `FP-#${p.product_id}`}] ${p.product_name}: ${p.feasible ? "✓ READY" : "✗ NOT READY"} — max producible: ${p.max_producible} unit(s)`).join("\n")}

REPLENISHMENT PRIORITY:
${intel.replenishment_plan.slice(0, 6).map(r => `  • [${r.customId ?? `RM-#${r.id}`}] ${r.name}: order ${r.suggested_qty} ${r.unit} @ ₹${r.estimated_cost.toLocaleString("en-IN")} from ${r.supplier || "unspecified"}`).join("\n")}

VELOCITY RISK (30-day consumption rate):
${intel.velocity.slice(0, 5).map(v => `  • [${v.customId ?? `RM-#${v.id}`}] ${v.name}: ${v.days_remaining !== null ? v.days_remaining + " days remaining" : "stable"} (${v.risk} risk)`).join("\n")}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Generate a structured executive report with these exact sections:
1. **Executive Summary** (2–3 sentences — overall inventory health linked to EIM's fleet commitments and March 2027 station target)
2. **Immediate Actions Required** (bullet points — what must be done TODAY to avoid production or delivery stoppage)
3. **Manufacture Recommendations** (which vehicles / battery packs / stations to build now, how many, and why — reference fleet client timelines)
4. **Replenishment Priority** (ordered list: custom ID, item name, supplier, quantity, estimated cost ₹, business impact of delay)
5. **30-Day Risk Assessment** (velocity-based stock-out risks — flag items critical for swap-station commissioning or truck deliveries)
6. **Strategic Recommendation** (1 paragraph — inventory strategy aligned with CATL/HPCL partnerships, the 40-station March 2027 target, and 500-truck MoU deployments)

Tone: senior operations director level — precise, data-driven, action-oriented. Use ₹ and Indian formatting (lakhs/crores). Reference EIM's real clients, partnerships, and infrastructure targets where the inventory data supports it.`;

  try {
    const completion = await groq.chat.completions.create({
      model:       "openai/gpt-oss-120b",
      messages:    [{ role: "user", content: prompt }],
      max_tokens:  1200,
      temperature: 0.3,
    });
    return {
      available:  true,
      model:      completion.model,
      narrative:  completion.choices[0]?.message?.content || null,
      tokens_used: completion.usage?.total_tokens || 0,
    };
  } catch (err) {
    console.warn("[Groq AI] Failed to generate narrative:", err.message);
    return { available: false, narrative: null, error: err.message };
  }
}

// ── POST /api/intelligence/chat ──────────────────────────────
// Body: { message: string, history: { role, content }[] }
router.post("/chat", requireAuth, async (req, res, next) => {
  try {
    const { message, history = [] } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "message is required" });

    const groq = getGroq();
    if (!groq) return res.status(503).json({ error: "Civi AI is unavailable — GROQ_API_KEY not configured" });

    // ── Fetch ALL live data from EIM database ────────────────
    const intel = await computeIntelligence(req.prisma);

    // Additional data beyond what computeIntelligence returns
    const [clients, recentTransactions, recentActivity, users] = await Promise.all([
      req.prisma.client.findMany({ orderBy: { clientName: "asc" } }),
      req.prisma.inventoryTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      req.prisma.activityLog.findMany({
        orderBy: { eventTime: "desc" },
        take: 10,
      }),
      req.prisma.user.findMany({
        select: { id: true, username: true, role: true },
        orderBy: { username: "asc" },
      }),
    ]);

    // ── Build comprehensive system prompt ─────────────────────
    const allRawMaterials = intel.rawMaterials.map(r =>
      `  • [${r.customId ?? `RM-#${r.id}`}] ${r.name} | ${r.category} | Qty: ${r.quantity} ${r.unit} | Min: ${r.minStock} | Price: ₹${r.price}/unit | Supplier: ${r.supplier || "—"} | Location: ${r.location || "—"}`
    ).join("\n");

    const allProducts = intel.finishedProducts.map(p =>
      `  • [${p.customId ?? `FP-#${p.id}`}] ${p.name} | ${p.category} | Stock: ${p.qty} ${p.unit} | Min: ${p.minStock} | Price: ₹${p.price.toLocaleString("en-IN")} | Status: ${p.status}`
    ).join("\n");

    const allBOM = intel.manufacture_readiness.map(p =>
      `  • ${p.product_name} (${p.feasible ? "CAN MAKE" : "CANNOT MAKE"} — max ${p.max_producible} units):\n` +
      p.materials.map(m =>
        `      - ${m.name}: need ${m.required_per_unit} ${m.unit}/unit, have ${m.available} ${m.unit} ${m.sufficient ? "✓" : "✗ SHORTAGE"}`
      ).join("\n")
    ).join("\n");

    const allClients = clients.map(c =>
      `  • ${c.clientName} | ${c.companyName || "—"} | ${c.address || "—"} | ${c.phone || "—"} | Status: ${c.status}`
    ).join("\n");

    const recentTx = recentTransactions.map(t =>
      `  • ${t.createdAt.toISOString().slice(0,16)} | ${t.transactionType} | ${t.itemType} | ${t.itemName} | Qty: ${t.quantity} | By: ${t.performedBy}${t.note ? " | Note: " + t.note : ""}`
    ).join("\n");

    const systemPrompt = `You are Civi AI, the dedicated AI inventory assistant for Energy in Motion Limited (EIM), Talegaon, Pune, Maharashtra — India's leading integrated heavy electric mobility ecosystem company. You are built and powered by Civitas Atlas Technologies Pvt. Ltd., Pune.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ABOUT EIM — Energy in Motion Limited
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
EIM is India's leading integrated heavy electric mobility ecosystem company built on the "Maitryi" model — combining electric HCVs, automated battery swapping, fast charging, and green energy into a platform that maximises fleet uptime for logistics operators.

CORPORATE:
- Associate of Ravindra Energy Limited (REL, listed NSE/BSE; REL holds 49.54% stake). Merger with REL underway.
- Manufacturing complex: Village Ambi, Talegaon, Pune — inaugurated 14 Oct 2026 by Maharashtra CM Devendra Fadnavis
- Investment: Rs.500 Cr (Phase 1); Rs.1,000 Cr total Maharashtra plan. Capacity: 5,000 vehicles/shift/year.
- Offices: Dadar Mumbai, Baner Pune, Noida, JNPA Nhava Sheva. Website: energyinmotion.in

PRODUCTS MANUFACTURED:
- Vehicles: Ashwa 55T electric tractor-trailer (Aug 2025), 40T electric HCV truck, dumpers
- Battery Packs: 400 kWh (HCV), 200 kWh (tractor), 48V module assemblies — LFP chemistry via CATL
- Power Electronics: 150 kW PMSM motors, IGBT controllers, DC-DC converters, 22 kW OBCs, VCUs
- BMS: 48V 400A active balancing, 72V 600A heavy-duty
- Infrastructure: Automated battery swap stations, 150 kW DC fast-charging stations, CCS2 connectors

KEY PARTNERSHIPS & MILESTONES:
- CATL LOA (Jul 2026): 0.5 GWh LFP cells + battery pack kits for India heavy truck platform
- HPCL agreement (Jul 2026): swap-and-charge hubs at HPCL retail outlets along major freight corridors (18-24 months)
- 150+ EIM trucks at JNPA Navi Mumbai — largest e-HCV port fleet in India
- 8 heavy-duty swap stations operational; 32 under construction; target 40 by March 2027; 160 planned by 2029
- Rewari station on NH-48 Delhi-Mumbai corridor inaugurated Sep 2026
- MoU: 500 e-HCVs with Sorigin Green Mobility Pvt. Ltd. (Nov 2026, 2-year rollout)
- MoU: 500 e-HCVs with OWS + Radiance Green Mobility — 50 trucks on Mumbai-Pune from Oct 2026
- Awards: MODINOMICS 3.0 Climate Action (2026), Foton Pioneer in New Energy Promotion (2026), SAEINDIA

FLEET CLIENTS: JNPA, BEST Mumbai, NTPC, Mahindra Logistics, JSW Logistics, Tata Motors Fleet, Delhivery, TCI Supply Chain, MSRTC, CONCOR, Adani Logistics, Ravindra Energy Ltd, Sorigin Green Mobility, OWS India, Radiance Green Mobility

INVENTORY BUSINESS CONTEXT:
Every item in this inventory directly enables vehicle manufacture or station deployment. Shortfalls delay truck deliveries to fleet clients or slow station commissioning — both carry contractual and revenue consequences. The March 2027 station target and ongoing 500-truck MoU deployments create fixed demand timelines this inventory system must track against.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LIVE INVENTORY — ALL RAW MATERIALS (${intel.rawMaterials.length} items as of ${intel.now.toLocaleString("en-IN")})
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${allRawMaterials}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
LIVE INVENTORY — ALL FINISHED PRODUCTS (${intel.finishedProducts.length} items)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${allProducts}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BILL OF MATERIALS — MANUFACTURE READINESS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${allBOM || "No BOM data available."}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
REORDER ALERTS (${intel.reorder_alerts.length} items need attention)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Critical: ${intel.summary.critical_reorder} | High: ${intel.summary.high_reorder} | Medium: ${intel.summary.medium_reorder}
${intel.reorder_alerts.map(a => `  • ${a.urgency}: ${a.name} — Have: ${a.current_qty} ${a.unit}, Min: ${a.min_stock} ${a.unit}, Supplier: ${a.supplier || "unspecified"}`).join("\n") || "  None"}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
REPLENISHMENT PLAN (est. total ₹${intel.replenishment_total_cost.toLocaleString("en-IN")})
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${intel.replenishment_plan.map(r => `  • ${r.name}: Order ${r.suggested_qty} ${r.unit} @ ₹${r.estimated_cost.toLocaleString("en-IN")} from ${r.supplier || "unspecified"}`).join("\n") || "  None required"}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CLIENTS (${clients.length} total)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${allClients}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
RECENT TRANSACTIONS (last 20)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${recentTx || "  No recent transactions"}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SYSTEM USERS (${users.length} total)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
${users.map(u => `  • ${u.username} (${u.role})`).join("\n")}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
INSTRUCTIONS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- You are Civi AI — EIM's inventory assistant. You work for EIM (Energy in Motion Limited) — India's leading heavy electric mobility company.
- You have FULL ACCESS to all live EIM inventory data shown above. Use it to answer precisely.
- For specific stock queries: give exact quantity, unit, location and supplier from the data above.
- For manufacture questions: check BOM readiness and give exact shortfalls.
- For client questions: use the clients list above.
- For transaction history: use the recent transactions above.
- Always use ₹ for Indian Rupee. Format large numbers in Indian style (lakhs/crores).
- If data is not in the context above, say "Please check with the EIM store manager or plant team for this specific data."
- Keep answers concise and actionable. End with a clear recommendation.
- Current date/time: ${intel.now.toLocaleString("en-IN")}`;

    const messages = [
      { role: "system", content: systemPrompt },
      ...history.slice(-8).map(m => ({
        role:    m.role === "user" ? "user" : "assistant",
        content: m.content,
      })),
      { role: "user", content: message.trim() },
    ];

    const completion = await groq.chat.completions.create({
      model:       "openai/gpt-oss-120b",
      messages,
      max_tokens:  800,
      temperature: 0.3,
    });

    const reply = completion.choices[0]?.message?.content || "I couldn't generate a response. Please try again.";
    res.json({ reply, tokens_used: completion.usage?.total_tokens ?? 0 });
  } catch (err) {
    console.warn("[Civi AI Chat] Error:", err.message);
    res.status(500).json({ error: `Civi AI error: ${err.message}` });
  }
});

// ── GET /api/intelligence ─────────────────────────────────────
router.get("/", requireAuth, async (req, res, next) => {  try {
    const intel = await computeIntelligence(req.prisma);
    const ai    = await generateAINarrative(intel);

    res.json({
      generated_at: intel.now.toISOString(),
      powered_by:   "Civi AI — Civitas Atlas Technologies Pvt. Ltd.",
      summary:              intel.summary,
      reorder_alerts:       intel.reorder_alerts,
      manufacture_readiness: intel.manufacture_readiness,
      replenishment_plan:   intel.replenishment_plan,
      velocity:             intel.velocity,
      ai_narrative:         ai,
    });
  } catch (err) { next(err); }
});

// ── GET /api/intelligence/export/pdf ─────────────────────────
router.get("/export/pdf", requireAuth, async (req, res, next) => {
  try {
    let PDFDocument;
    try { PDFDocument = require("pdfkit"); }
    catch { return res.status(501).json({ error: "pdfkit not installed" }); }

    const { C, T, fmtTs: fmt, drawCoverBanner, sectionTitle, kvRow, drawTable, stampFooters } =
      require("../utils/pdfStyles");

    const intel = await computeIntelligence(req.prisma);
    const ai    = await generateAINarrative(intel);

    const dateStamp = intel.now.toISOString().slice(0, 10);
    const pdfName   = `EIM-Report-${dateStamp}-Civi-AI.pdf`;
    res.setHeader("Content-Type",        "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${pdfName}"`);

    const doc = new PDFDocument({
      size: "A4", bufferPages: true,
      margins: { top: 50, bottom: 60, left: 50, right: 50 },
    });
    doc.pipe(res);

    const L  = doc.page.margins.left;
    const PW = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    // ── Cover banner ──────────────────────────────────────────
    drawCoverBanner(
      doc,
      "Civi AI — Decision Intelligence Report",
      `Energy in Motion Limited (EIM)   ·   Generated: ${intel.now.toLocaleString("en-IN")}   ·   By: ${req.user.username}`,
      C.BRAND_DARK,
    );

    // ── 1. AI Executive Summary ───────────────────────────────
    sectionTitle(doc, "1. AI Executive Summary", C.BRAND_MID);
    if (ai.available && ai.narrative) {
      const lines = ai.narrative.split("\n");
      for (const line of lines) {
        if (doc.y > doc.page.height - doc.page.margins.bottom - 20) doc.addPage();
        const trimmed = line.trim();
        if (!trimmed) { doc.moveDown(0.4); continue; }
        if (trimmed.startsWith("**") && trimmed.endsWith("**")) {
          doc.fontSize(12).font("Helvetica-Bold").fillColor(C.BRAND_MID)
             .text(trimmed.replace(/\*\*/g, ""), L, doc.y, { width: PW });
        } else if (trimmed.startsWith("**")) {
          doc.fontSize(11).font("Helvetica-Bold").fillColor(C.GRAY_900)
             .text(trimmed.replace(/\*\*/g, ""), L, doc.y, { width: PW });
        } else {
          doc.fontSize(10).font("Helvetica").fillColor(C.GRAY_900)
             .text(trimmed, L, doc.y, { width: PW });
        }
        doc.moveDown(0.3);
      }
      if (ai.model) {
        doc.moveDown(0.4);
        doc.fontSize(T.CAPTION).font("Helvetica").fillColor(C.GRAY_400)
           .text(`AI Model: ${ai.model}   ·   Tokens used: ${ai.tokens_used}`, L);
      }
    } else {
      doc.fontSize(10).font("Helvetica").fillColor(C.GRAY_600)
         .text("AI narrative unavailable (Groq API key not configured or rate limited).", L);
    }

    // ── 2. Inventory Health KPIs ──────────────────────────────
    sectionTitle(doc, "2. Inventory Health KPIs", C.BRAND_MID);
    kvRow(doc, "Critical reorder alerts",        intel.summary.critical_reorder,        intel.summary.critical_reorder > 0 ? C.RED : C.GREEN);
    kvRow(doc, "High reorder alerts",            intel.summary.high_reorder,            intel.summary.high_reorder > 0 ? C.AMBER : C.GREEN);
    kvRow(doc, "Medium reorder alerts",          intel.summary.medium_reorder,          C.GRAY_900);
    kvRow(doc, "Products ready to manufacture",  intel.summary.products_ready_to_manufacture, C.GREEN);
    kvRow(doc, "Products needing restock",       intel.summary.products_need_restock,   intel.summary.products_need_restock > 0 ? C.RED : C.GREEN);
    kvRow(doc, "Replenishment items",            intel.summary.replenishment_items,     intel.summary.replenishment_items > 0 ? C.AMBER : C.GREEN);
    kvRow(doc, "Est. replenishment cost",        `₹${intel.summary.replenishment_est_cost.toLocaleString("en-IN")}`, C.BRAND_MID);

    // ── 3. Reorder Alerts ─────────────────────────────────────
    sectionTitle(doc, "3. Reorder Alerts", C.RED);
    if (intel.reorder_alerts.length === 0) {
      doc.fontSize(10).font("Helvetica").fillColor(C.GREEN)
         .text("✓ All raw materials are above minimum thresholds.", L);
      doc.moveDown(0.5);
    } else {
      const cols3 = [
        { label: "Material",  key: "name",        w: 155 },
        { label: "Category",  key: "category",    w: 85  },
        { label: "Current",   key: "current_qty", w: 65,  align: "right" },
        { label: "Min Stock", key: "min_stock",   w: 65,  align: "right" },
        { label: "Urgency",   key: "urgency",     w: 68,  align: "center" },
        { label: "Supplier",  key: "supplier",    w: 97  },
      ];
      drawTable(doc, cols3, intel.reorder_alerts, {
        headerFill: C.RED,
        cellValue(row, col) {
          if (col.key === "current_qty") return `${row.current_qty} ${row.unit}`;
          if (col.key === "min_stock")   return `${row.min_stock} ${row.unit}`;
          if (col.key === "supplier")    return row.supplier || "—";
          return String(row[col.key] ?? "—");
        },
        cellColor(row, col) {
          if (col.key === "urgency") {
            return row.urgency === "CRITICAL" ? C.RED
                 : row.urgency === "HIGH"     ? C.AMBER
                 : C.GRAY_900;
          }
          return null;
        },
      });
    }

    // ── 4. Manufacture Readiness ──────────────────────────────
    sectionTitle(doc, "4. Manufacture Readiness", C.BRAND_MID);
    if (intel.manufacture_readiness.length === 0) {
      doc.fontSize(10).font("Helvetica").fillColor(C.GRAY_600)
         .text("No BOM defined for any product.", L);
      doc.moveDown(0.5);
    } else {
      intel.manufacture_readiness.forEach(p => {
        if (doc.y > doc.page.height - doc.page.margins.bottom - 30) doc.addPage();
        const pColor = p.feasible ? C.GREEN : C.RED;
        doc.fontSize(12).font("Helvetica-Bold").fillColor(pColor)
           .text(`${p.feasible ? "✓" : "✗"}  ${p.product_name}`, L);
        doc.fontSize(10).font("Helvetica").fillColor(C.GRAY_600)
           .text(
             `Stock: ${p.current_stock} ${p.unit}   ·   Can produce: ${p.max_producible} unit(s)   ·   Action: ${p.action_suggested.replace(/_/g, " ")}`,
             L + 16,
           );
        doc.moveDown(0.3);
        p.materials.forEach(m => {
          if (doc.y > doc.page.height - doc.page.margins.bottom - 20) doc.addPage();
          doc.fontSize(9.5).font("Helvetica").fillColor(m.sufficient ? C.GREEN : C.RED)
             .text(
               `      ${m.sufficient ? "✓" : "✗"}  ${m.name} — Need: ${m.required_per_unit} ${m.unit}  |  Have: ${m.available} ${m.unit}`,
               L + 16,
             );
          doc.moveDown(0.2);
        });
        doc.moveDown(0.5);
      });
    }

    // ── 5. Replenishment Plan ─────────────────────────────────
    sectionTitle(doc, "5. Replenishment Plan", C.AMBER);
    if (intel.replenishment_plan.length === 0) {
      doc.fontSize(10).font("Helvetica").fillColor(C.GREEN)
         .text("✓ No replenishment required.", L);
      doc.moveDown(0.5);
    } else {
      const cols5 = [
        { label: "Material",        key: "name",           w: 155 },
        { label: "Urgency",         key: "urgency",        w: 68,  align: "center" },
        { label: "Order Qty",       key: "suggested_qty",  w: 75,  align: "right"  },
        { label: "Est. Cost (₹)",   key: "estimated_cost", w: 95,  align: "right"  },
        { label: "Supplier",        key: "supplier",       w: 102 },
      ];
      drawTable(doc, cols5, intel.replenishment_plan, {
        headerFill: "#92400e",
        cellValue(row, col) {
          if (col.key === "suggested_qty")  return `${row.suggested_qty} ${row.unit}`;
          if (col.key === "estimated_cost") return `₹${row.estimated_cost.toLocaleString("en-IN")}`;
          if (col.key === "supplier")       return row.supplier || "—";
          return String(row[col.key] ?? "—");
        },
        cellColor(row, col) {
          if (col.key === "urgency") {
            return row.urgency === "CRITICAL" ? C.RED
                 : row.urgency === "HIGH"     ? C.AMBER
                 : C.GRAY_900;
          }
          return null;
        },
      });
      doc.moveDown(0.3);
      doc.fontSize(11).font("Helvetica-Bold").fillColor(C.BRAND_MID)
         .text(
           `Total Estimated Replenishment Cost: ₹${intel.replenishment_total_cost.toLocaleString("en-IN")}`,
           L, doc.y, { align: "right", width: PW },
         );
      doc.moveDown(0.5);
    }

    // ── 6. Inventory Velocity ─────────────────────────────────
    sectionTitle(doc, "6. Inventory Velocity — 30-Day Consumption", C.PURPLE);
    if (intel.velocity.length === 0) {
      doc.fontSize(10).font("Helvetica").fillColor(C.GRAY_600)
         .text("No transaction data available yet.", L);
      doc.moveDown(0.5);
    } else {
      const cols6 = [
        { label: "Material",       key: "name",          w: 170 },
        { label: "Consumed (30d)", key: "consumed_30d",  w: 90,  align: "right" },
        { label: "Daily Avg",      key: "daily_avg",     w: 75,  align: "right" },
        { label: "Days Left",      key: "days_remaining",w: 65,  align: "right" },
        { label: "Risk",           key: "risk",          w: 65,  align: "center" },
      ];
      drawTable(doc, cols6, intel.velocity, {
        headerFill: C.PURPLE,
        cellValue(row, col) {
          if (col.key === "consumed_30d")   return `${row.consumed_30d} ${row.unit}`;
          if (col.key === "daily_avg")      return `${row.daily_avg}/day`;
          if (col.key === "days_remaining") return row.days_remaining !== null ? `${row.days_remaining}d` : "N/A";
          return String(row[col.key] ?? "—");
        },
        cellColor(row, col) {
          if (col.key === "risk") {
            return row.risk === "HIGH"   ? C.RED
                 : row.risk === "MEDIUM" ? C.AMBER
                 : row.risk === "LOW"    ? C.BRAND_MID
                 : C.GREEN;
          }
          return null;
        },
      });
    }

    // ── Footers ───────────────────────────────────────────────
    doc.flushPages();
    stampFooters(doc);
    doc.end();
  } catch (err) { next(err); }
});

module.exports = router;
