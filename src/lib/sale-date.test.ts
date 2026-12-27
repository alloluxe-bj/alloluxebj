import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getSaleBusinessDate, isValidSaleDate } from "./sale-date";

describe("Antidatage de vente", () => {
  it("une vente saisie le 27 se classe au 26 si cette date est choisie", () => {
    const sale = { sale_date: "2026-12-26", created_at: "2026-12-27T09:27:00Z" };
    assert.equal(getSaleBusinessDate(sale), "2026-12-26");
    assert.equal(sale.created_at, "2026-12-27T09:27:00Z");
    assert.ok(isValidSaleDate(sale.sale_date));
  });
  it("les anciennes ventes sans date métier conservent leur date de création", () => {
    assert.equal(getSaleBusinessDate({ created_at: "2026-12-27T09:27:00Z" }), "2026-12-27");
  });
  it("refuse les dates impossibles et accepte une vraie date passée", () => {
    for (const date of ["2026-02-30", "2026-13-01", "26/12/2026", ""]) assert.equal(isValidSaleDate(date), false);
    assert.ok(isValidSaleDate("2026-12-26"));
    assert.ok(isValidSaleDate("2024-02-29"));
  });
});