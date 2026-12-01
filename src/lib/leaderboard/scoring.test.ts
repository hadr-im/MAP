import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "./config";
import { emptyCounts, evaluate, resolveGroup, type Counts } from "./scoring";
import type { GroupGoals, Member } from "./types";

const goals = (id: string) => DEFAULT_CONFIG.groups.find((g) => g.id === id)!;
const counts = (c: Partial<Counts>): Counts => ({ ...emptyCounts(), ...c });
const points = DEFAULT_CONFIG.points;
/** A group as the goals used to be set, for the rules that are not about today's numbers. */
const custom = (g: Partial<GroupGoals>): GroupGoals => ({ id: "Test", signups: 0, approvals: 0, opens: 0, referrals: 0, revenue: 0, ...g });

describe("evaluate – each department's own approvals goal, plus 25 signups", () => {
  it("OGV: 9 approvals out of 6 = 150%", () => {
    const r = evaluate(counts({ signups: 25, approvals: 9 }), goals("OGV"), points);
    expect(r.eligible).toBe(true);
    expect(r.score).toBeCloseTo(1.5);
  });

  it("OGTa: 4 approvals out of 4 qualifies exactly", () => {
    const r = evaluate(counts({ signups: 25, approvals: 4 }), goals("OGTa"), points);
    expect(r.eligible).toBe(true);
    expect(r.score).toBeCloseTo(1);
  });

  it("IGT: 1 approval out of 2 is half way", () => {
    const r = evaluate(counts({ signups: 25, approvals: 1 }), goals("IGT"), points);
    expect(r.eligible).toBe(false);
    expect(r.score).toBeCloseTo(0.5);
  });

  it("Back office: 5 referrals out of 4 = 125%", () => {
    const r = evaluate(counts({ signups: 25, referrals: 5 }), goals("Back office"), points);
    expect(r.eligible).toBe(true);
    expect(r.score).toBeCloseTo(1.25);
  });

  it("OC: 3000 DT out of 2000 = 150%", () => {
    const r = evaluate(counts({ signups: 25, revenue: 3000 }), goals("OC"), points);
    expect(r.eligible).toBe(true);
    expect(r.score).toBeCloseTo(1.5);
    expect(r.progress.map((p) => p.metric)).toEqual(["signups", "revenue"]);
  });

  it("asks every group, OC and back office included, for 25 signups", () => {
    for (const g of DEFAULT_CONFIG.groups) expect([g.id, g.signups]).toEqual([g.id, 25]);
    // goal met on approvals but 24 signups: not on the grid
    expect(evaluate(counts({ signups: 24, approvals: 9 }), goals("OGV"), points).eligible).toBe(false);
  });

  it("leaves opens out while their goal is zero", () => {
    const r = evaluate(counts({ signups: 50, approvals: 6, opens: 9 }), goals("OGV"), points);
    expect(r.progress.map((p) => p.metric)).toEqual(["signups", "approvals"]);
  });
});

describe("evaluate – eligibility", () => {
  it("requires every goal a group sets, not just a high score", () => {
    const r = evaluate(counts({ approvals: 20, opens: 3 }), custom({ approvals: 7, opens: 4 }), points);
    expect(r.eligible).toBe(false);
    expect(r.progress.find((p) => p.metric === "opens")).toMatchObject({ value: 3, goal: 4, met: false });
  });

  it("requires the signup goal when there is one, even though signups give no points", () => {
    const r = evaluate(counts({ signups: 29, approvals: 10 }), custom({ signups: 30, approvals: 4 }), points);
    expect(r.eligible).toBe(false);
    expect(r.score).toBeCloseTo(2.5);
  });

  it("never qualifies anyone in a group with no goals at all", () => {
    const r = evaluate(counts({ approvals: 99 }), custom({}), points);
    expect(r.eligible).toBe(false);
    expect(r.progress).toEqual([]);
  });

  it("leaves signups out of the percentage: they only gate eligibility", () => {
    // IGT: 1 of 2 approvals = 50%, whether or not the 25 signups are in
    expect(evaluate(counts({ signups: 0, approvals: 1 }), goals("IGT"), points).readiness).toBeCloseTo(0.5);
    expect(evaluate(counts({ signups: 25, approvals: 1 }), goals("IGT"), points).readiness).toBeCloseTo(0.5);
    // approvals met but signups short: reads 100% and is still not on the grid
    const r = evaluate(counts({ signups: 10, approvals: 2 }), goals("IGT"), points);
    expect(r).toMatchObject({ readiness: 1, eligible: false });
  });

  it("caps each goal at 100% and averages the rest", () => {
    // approvals 8/4 capped at 100%, opens 1/4 = 25% → 62.5%; signups ignored
    expect(evaluate(counts({ signups: 3, approvals: 8, opens: 1 }), custom({ signups: 30, approvals: 4, opens: 4 }), points).readiness).toBeCloseTo(0.625);
  });

  it("measures a signups-only group on signups", () => {
    expect(evaluate(counts({ signups: 10 }), custom({ signups: 40 }), points).readiness).toBeCloseTo(0.25);
  });

  it("respects custom point values", () => {
    const r = evaluate(counts({ approvals: 7, opens: 4 }), custom({ approvals: 7, opens: 4 }), { approval: 2, open: 1, referral: 1 });
    expect(r.points).toBe(18);
    expect(r.score).toBeCloseTo(1);
  });
});

describe("resolveGroup", () => {
  const member = (department: string, isOC = false): Member => ({ name: "X", department, isOC });

  it("gives each department its own group, ignoring case", () => {
    expect(resolveGroup(member("OGTa"), DEFAULT_CONFIG)?.id).toBe("OGTa");
    expect(resolveGroup(member("ogte"), DEFAULT_CONFIG)?.id).toBe("OGTe");
    expect(resolveGroup(member("ogv"), DEFAULT_CONFIG)?.id).toBe("OGV");
    expect(resolveGroup(member("F&L"), DEFAULT_CONFIG)?.id).toBe("Back office");
  });

  it("BD and PM are back office unless they are OC", () => {
    expect(resolveGroup(member("PM"), DEFAULT_CONFIG)?.id).toBe("Back office");
    expect(resolveGroup(member("BD"), DEFAULT_CONFIG)?.id).toBe("Back office");
    expect(resolveGroup(member("PM", true), DEFAULT_CONFIG)?.id).toBe("OC");
  });

  it("OC comes first for an OC member", () => {
    expect(resolveGroup(member("IGT", true), DEFAULT_CONFIG)?.id).toBe("OC");
  });

  it("returns null for departments without a group", () => {
    expect(resolveGroup(member("EWA"), DEFAULT_CONFIG)).toBeNull();
  });
});
