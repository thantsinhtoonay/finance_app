import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summarizeMonth } from "./store.ts";
import type { Transaction, TxType } from "./types.ts";

function tx(type: TxType, amount: number, date: string): Transaction {
  return { id: `t-${date}-${type}-${amount}`, type, amount, category: "food", date, note: "" };
}

describe("summarizeMonth carry-over", () => {
  it("first month has nothing to carry", () => {
    const txs = [tx("income", 1000, "2026-11-04"), tx("expense", 400, "2026-11-10")];
    const s = summarizeMonth(txs, "2026-11");
    assert.equal(s.income, 1000);
    assert.equal(s.expenses, 400);
    assert.equal(s.remaining, 600);
    assert.equal(s.carried, 0);
    assert.equal(s.available, 600);
    assert.equal(s.count, 2);
  });

  it("carries the net of ALL earlier months into the selected month", () => {
    const txs = [
      tx("income", 1000, "2026-11-04"),
      tx("expense", 400, "2026-11-10"),
      tx("expense", 250, "2026-12-01"),
    ];
    const s = summarizeMonth(txs, "2026-12");
    assert.equal(s.carried, 600); // Nov net
    assert.equal(s.remaining, -250); // Dec only
    assert.equal(s.available, 350); // carried + remaining
    assert.equal(s.count, 1);
  });

  it("same-month rows are never counted as carried", () => {
    const txs = [tx("income", 300, "2026-12-31")];
    const s = summarizeMonth(txs, "2026-12");
    assert.equal(s.carried, 0);
    assert.equal(s.available, 300);
  });

  it("future-dated rows are ignored by both branches", () => {
    const txs = [tx("income", 500, "2027-02-20"), tx("expense", 100, "2026-11-01")];
    const s = summarizeMonth(txs, "2027-01");
    assert.equal(s.carried, -100);
    assert.equal(s.remaining, 0);
    assert.equal(s.available, -100);
  });

  it("carries across a year boundary (Dec -> Jan)", () => {
    const txs = [tx("income", 5000, "2026-12-15"), tx("expense", 1500, "2027-01-02")];
    const s = summarizeMonth(txs, "2027-01");
    assert.equal(s.carried, 5000);
    assert.equal(s.remaining, -1500);
    assert.equal(s.available, 3500);
  });

  it("empty history summarizes to zeros", () => {
    const s = summarizeMonth([], "2026-12");
    assert.equal(s.remaining, 0);
    assert.equal(s.carried, 0);
    assert.equal(s.available, 0);
    assert.equal(s.count, 0);
    assert.deepEqual(s.byCategory, []);
  });
});
