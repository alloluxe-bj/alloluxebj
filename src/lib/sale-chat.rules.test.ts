import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canAccessSale, saleMessageMeta, type ChatMessage } from "./sale-chat.rules";
const sale = { assistant_id: "assistant", created_by: "other", assigned_to: "driver", status: "in_delivery" };
const messages: ChatMessage[] = [
  { conversation_id: "A", sender_id: "driver", kind: "text", created_at: "2026-12-07T10:00:00Z" },
  { conversation_id: "A", sender_id: "driver", kind: "voice", created_at: "2026-12-07T10:01:00Z" },
  { conversation_id: "B", sender_id: "driver", kind: "text", created_at: "2026-12-07T10:02:00Z" },
];
const drivers = new Set(["driver"]);
describe("Discussion par vente", () => {
  it("assistant bénéficiaire seulement", () => { assert.equal(canAccessSale(sale, ["assistant"], "assistant"), true); assert.equal(canAccessSale(sale, ["assistant"], "other"), false); });
  it("livreur assigné seulement", () => { assert.equal(canAccessSale(sale, ["delivery"], "driver"), true); assert.equal(canAccessSale(sale, ["delivery"], "other"), false); });
  it("admin et superviseur autorisés", () => { assert.equal(canAccessSale(sale, ["admin"], "admin"), true); assert.equal(canAccessSale(sale, ["supervisor"], "supervisor"), true); });
  it("fournisseur exclu", () => assert.equal(canAccessSale(sale, ["supplier"], "supplier"), false));
  it("2 messages non lus admin", () => assert.equal(saleMessageMeta(messages, "A", "admin", null, drivers, sale).unread, 2));
  it("2 messages non lus assistant", () => assert.equal(saleMessageMeta(messages, "A", "assistant", null, drivers, sale).unread, 2));
  it("0 message propre non lu livreur", () => assert.equal(saleMessageMeta(messages, "A", "driver", null, drivers, sale).unread, 0));
  it("lecture individuelle sans enlever alerte", () => assert.deepEqual(saleMessageMeta(messages, "A", "admin", "2026-12-07T10:02:00Z", drivers, sale), { unread: 0, alert: true }));
  it("conversations isolées", () => assert.equal(saleMessageMeta(messages, "B", "admin", null, drivers, sale).unread, 1));
  for (const kind of ["text", "voice"]) it(`message livreur ${kind} déclenche alerte`, () => assert.equal(saleMessageMeta(messages.filter((m) => m.kind === kind), "A", "admin", null, drivers, sale).alert, true));
  it("messages admin assistant et système sans alerte", () => { for (const sender of ["admin", "assistant"]) assert.equal(saleMessageMeta([{ ...messages[0], sender_id: sender } as ChatMessage], "A", "driver", null, drivers, sale).alert, false); assert.equal(saleMessageMeta([{ ...messages[0], kind: "system" } as ChatMessage], "A", "admin", null, drivers, sale).alert, false); });
  it("livraison efface alerte sans effacer messages", () => { assert.equal(saleMessageMeta(messages, "A", "admin", null, drivers, { ...sale, status: "livre" }).alert, false); assert.equal(messages.length, 3); });
  it("réactivation ne réveille pas anciens messages", () => assert.equal(saleMessageMeta(messages, "A", "admin", null, drivers, { ...sale, delivered_at: "2026-12-07T11:00:00Z" }).alert, false));
});
