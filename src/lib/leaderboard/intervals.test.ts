import { describe, expect, it } from "vitest";
import { intervalTo } from "./intervals";
import type { PublicDriver } from "./public";

const points = { approval: 1, open: 1, referral: 1 };

function driver(partial: Partial<PublicDriver> & Pick<PublicDriver, "progress">): PublicDriver {
  return {
    id: "x",
    position: 1,
    name: "X",
    code: "XXX",
    department: "OGTa",
    group: "OGTa",
    isOC: false,
    eligible: false,
    rank: null,
    score: 0,
    points: 0,
    ...partial,
  };
}

describe("intervalTo – not qualified yet", () => {
  // signups /25 and approvals /4: the % is approvals alone, so signups never close a gap.
  const ahead = driver({ score: 3 / 4, progress: [{ metric: "signups", value: 19, goal: 25 }, { metric: "approvals", value: 3, goal: 4 }] });

  it("finds the cheapest single push", () => {
    // self: 2/4 approvals = 50%, target 75%: 1 more only draws level, 2 pass.
    const self = driver({ score: 2 / 4, progress: [{ metric: "signups", value: 25, goal: 25 }, { metric: "approvals", value: 2, goal: 4 }] });
    expect(intervalTo(self, ahead, points)).toEqual({ kind: "units", metric: "approvals", units: 2 });
  });

  it("never suggests signups, since they don't move the percentage", () => {
    const self = driver({ score: 1 / 4, progress: [{ metric: "signups", value: 0, goal: 25 }, { metric: "approvals", value: 1, goal: 4 }] });
    expect(intervalTo(self, ahead, points)).toMatchObject({ kind: "units", metric: "approvals" });
  });

  it("keeps counting past the goal, as the % does", () => {
    // self 4/4 = 100%, target 6/4 = 150%: 3 more approvals pass (2 only draw level)
    const self = driver({ score: 1, progress: [{ metric: "signups", value: 3, goal: 25 }, { metric: "approvals", value: 4, goal: 4 }] });
    expect(intervalTo(self, driver({ score: 1.5, progress: [] }), points)).toEqual({ kind: "units", metric: "approvals", units: 3 });
  });

  it("reports a tie as level", () => {
    expect(intervalTo(driver({ score: ahead.score, progress: ahead.progress }), ahead, points)).toEqual({ kind: "level" });
  });

  it("returns null across the cut-off", () => {
    expect(intervalTo(driver({ progress: [] }), driver({ eligible: true, progress: [] }), points)).toBeNull();
  });
});

describe("intervalTo – grid (score)", () => {
  it("counts approvals", () => {
    const p1 = driver({ eligible: true, score: 6 / 4, progress: [] });
    const self = driver({ eligible: true, score: 5 / 4, progress: [{ metric: "signups", value: 30, goal: 25 }, { metric: "approvals", value: 5, goal: 4 }] });
    expect(intervalTo(self, p1, points)).toEqual({ kind: "units", metric: "approvals", units: 2 });
  });

  it("counts DT for OC revenue", () => {
    const p1 = driver({ eligible: true, score: 3000 / 2000, progress: [] });
    const self = driver({ eligible: true, score: 2500 / 2000, progress: [{ metric: "signups", value: 25, goal: 25 }, { metric: "revenue", value: 2500, goal: 2000 }] });
    expect(intervalTo(self, p1, points)).toEqual({ kind: "units", metric: "revenue", units: 501 });
  });
});
