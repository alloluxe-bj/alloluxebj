import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { filterSupplierDeductions, getSupplierPointTotals } from "./supplier-point";

const sale = (amount: number, profit: number) => ({
  article: "pose_tv",
  dimension: "1m20",
  color: "Suze",
  date: "2026-12-20",
  client_phone: "+229 01 02 03 04 05",
  amount,
  profit,
});

describe("Point fournisseur — montants perçus et période", () => {
  const deductions = [
    { id: "before", title: "Crédit précédent", amount: 5000, date: "2026-11-30" },
    { id: "inside", title: "Complément livreur", amount: 3000, date: "2026-12-15" },
    { id: "after", title: "Crédit suivant", amount: 7000, date: "2027-01-01" },
  ];

  it("n'affiche et ne déduit que les montants datés dans la période", () => {
    const selected = filterSupplierDeductions(deductions, "2026-12-01", "2026-12-31");
    assert.deepEqual(selected.map((d) => d.id), ["inside"]);

    const totals = getSupplierPointTotals({
      start: "2026-12-01",
      end: "2026-12-31",
      delivered: [sale(19000, 5000)],
      pickedUp: [sale(25000, 6000)],
      deductions,
    });
    assert.equal(totals.totalGlobal, 11000);
    assert.equal(totals.deductionsTotal, 3000);
    assert.equal(totals.remaining, 8000);
    assert.deepEqual(totals.deductions.map((d) => d.id), ["inside"]);
  });

  it("conserve le reste à verser égal au total quand aucun montant n'est perçu", () => {
    const totals = getSupplierPointTotals({
      delivered: [sale(19000, 5000)],
      pickedUp: [],
      deductions: [],
    });
    assert.equal(totals.totalGlobal, 5000);
    assert.equal(totals.deductionsTotal, 0);
    assert.equal(totals.remaining, 5000);
  });
});
