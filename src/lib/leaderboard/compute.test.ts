import { describe, expect, it } from "vitest";
import { buildLeaderboard } from "./compute";
import { DEFAULT_CONFIG } from "./config";
import type { ActivityRecord, Member, Metric, Source } from "./types";

const config = { ...DEFAULT_CONFIG, startDate: "2026-09-01" };

let row = 1;
function rec(rawName: string, metric: Metric, n = 1, date = "2026-10-01", amount = 1): ActivityRecord[] {
  const source: Source = metric === "signups" ? "signups" : metric === "revenue" ? "ocRevenue" : metric === "referrals" ? "referrals" : metric === "opens" ? "igvOpens" : "ogxApprovals";
  return Array.from({ length: n }, () => ({ source, metric, rawName, date, amount, row: row++ }));
}

const members: Member[] = [
  { name: "Rami Trabelsi", department: "OGTa", isOC: false },
  { name: "Emna Riahi", department: "OGTa", isOC: true },
  { name: "Doua Mani", department: "TM", isOC: false },
  { name: "Helmy Chelly", department: "OGTa", isOC: false },
  { name: "Someone Else", department: "EWA", isOC: false },
];

describe("buildLeaderboard", () => {
  it("ranks eligible members by score and puts the rest after them", () => {
    const records = [
      ...rec("rami trabelsi", "signups", 30),
      ...rec("rami trabelsi", "approvals", 6), // 150%
      ...rec("Amna Riahi", "signups", 25), // auto-matched to Emna Riahi (OC)
      ...rec("Amna Riahi", "revenue", 1, "2026-10-01", 3000), // 150%
      ...rec("Doua Mani", "signups", 25),
      ...rec("Doua Mani", "referrals", 5), // 125%
      ...rec("Helmy Chelly", "signups", 10), // 10 of the 25 signups
      ...rec("Helmy Chelly", "approvals", 3), // one short of OGTa's 4
    ];
    const r = buildLeaderboard({ config, members, records, aliases: [] });
    const ranked = r.standings.filter((s) => s.eligible).map((s) => [s.name, s.rank, Math.round(s.score * 100)]);
    // Rami and Emna tie on 150%; signups break the tie (Rami 30, Emna 25).
    expect(ranked).toEqual([
      ["Rami Trabelsi", 1, 150],
      ["Emna Riahi", 2, 150],
      ["Doua Mani", 3, 125],
    ]);
    expect(r.standings.find((s) => s.name === "Helmy Chelly")).toMatchObject({ eligible: false, rank: null });
    expect(r.autoMatched).toEqual([expect.objectContaining({ rawName: "Amna Riahi", member: "Emna Riahi", occurrences: 26 })]);
    expect(r.warnings.join(" ")).toMatch(/EWA/);
  });

  it("only counts records on or after the start date", () => {
    const records = [...rec("Doua Mani", "signups", 15, "2026-08-31"), ...rec("Doua Mani", "referrals", 4)];
    const doua = buildLeaderboard({ config, members, records, aliases: [] }).standings.find((s) => s.name === "Doua Mani")!;
    expect(doua.counts.signups).toBe(0);
    expect(doua.counts.referrals).toBe(4);
  });

  it("holds back unmatched names for review and applies aliases once confirmed", () => {
    const records = [...rec("Chaima Khabouchi", "approvals", 3)];
    const withChaima = [...members, { name: "Chaima", department: "OGTa", isOC: false }];

    const before = buildLeaderboard({ config, members: withChaima, records, aliases: [] });
    expect(before.namesToReview).toEqual([expect.objectContaining({ rawName: "Chaima Khabouchi", occurrences: 3, sources: ["ogxApprovals"] })]);
    expect(before.namesToReview[0].candidates[0].member).toBe("Chaima");

    const after = buildLeaderboard({ config, members: withChaima, records, aliases: [{ rawName: "Chaima Khabouchi", member: "Chaima" }] });
    expect(after.namesToReview).toEqual([]);
    expect(after.standings.find((s) => s.name === "Chaima")!.counts.approvals).toBe(3);
  });

  it("orders members who haven't qualified by approvals, then by signups", () => {
    const team: Member[] = [
      { name: "Ali Zeros", department: "OGTa", isOC: false }, // 0 approvals, 0 signups
      { name: "Bea Signups", department: "OGTa", isOC: false }, // 0 approvals, 12 signups
      { name: "Cyrine Few", department: "OGTa", isOC: false }, // 0 approvals, 3 signups
      { name: "Dali Approval", department: "OGTa", isOC: false }, // 1 approval, 0 signups
      { name: "Emir Approval", department: "OGTa", isOC: false }, // 1 approval, 5 signups
      { name: "Fedi Surplus", department: "OGTa", isOC: false }, // 6/4 approvals but 2 signups: 100% shown, not qualified
      { name: "Ghada Met", department: "OGTa", isOC: false }, // 4/4 approvals, 20 signups: 100%, not qualified
    ];
    const records = [
      ...rec("Bea Signups", "signups", 12),
      ...rec("Cyrine Few", "signups", 3),
      ...rec("Dali Approval", "approvals", 1),
      ...rec("Emir Approval", "approvals", 1), ...rec("Emir Approval", "signups", 5),
      ...rec("Fedi Surplus", "approvals", 6), ...rec("Fedi Surplus", "signups", 2),
      ...rec("Ghada Met", "approvals", 4), ...rec("Ghada Met", "signups", 20),
    ];
    const order = buildLeaderboard({ config, members: team, records, aliases: [] }).standings.map((s) => s.name);
    expect(order).toEqual(["Fedi Surplus", "Ghada Met", "Emir Approval", "Dali Approval", "Bea Signups", "Cyrine Few", "Ali Zeros"]);
  });

  it("breaks a tie between qualified members on signups", () => {
    const records = [
      ...rec("Rami Trabelsi", "signups", 25), ...rec("Rami Trabelsi", "approvals", 4),
      ...rec("Helmy Chelly", "signups", 40), ...rec("Helmy Chelly", "approvals", 4),
    ];
    const r = buildLeaderboard({ config, members, records, aliases: [] });
    expect(r.standings.filter((s) => s.eligible).map((s) => [s.name, s.rank])).toEqual([
      ["Helmy Chelly", 1],
      ["Rami Trabelsi", 2],
    ]);
  });

  it("gives equal results the same rank", () => {
    const records = [
      ...rec("Rami Trabelsi", "signups", 30), ...rec("Rami Trabelsi", "approvals", 4),
      ...rec("Helmy Chelly", "signups", 30), ...rec("Helmy Chelly", "approvals", 4),
    ];
    const r = buildLeaderboard({ config, members, records, aliases: [] });
    expect(r.standings.filter((s) => s.eligible).map((s) => s.rank)).toEqual([1, 1]);
  });

  it("qualifies an OC member through their own department when the OC goals are missed", () => {
    // Emna is OC in OGTa: no revenue, so the OC route fails, but OGTa's 4 approvals are met.
    const records = [...rec("Emna Riahi", "signups", 25), ...rec("Emna Riahi", "approvals", 4)];
    const emna = buildLeaderboard({ config, members, records, aliases: [] }).standings.find((s) => s.name === "Emna Riahi")!;
    expect(emna).toMatchObject({ eligible: true, group: "OGTa" });
  });

  it("qualifies an OC member on the OC goals alone", () => {
    const records = [...rec("Emna Riahi", "signups", 25), ...rec("Emna Riahi", "revenue", 1, "2026-10-01", 2000)];
    const emna = buildLeaderboard({ config, members, records, aliases: [] }).standings.find((s) => s.name === "Emna Riahi")!;
    expect(emna).toMatchObject({ eligible: true, group: "OC" });
  });

  // Remove together with the entry in APPROVAL_CORRECTIONS.
  it("takes the two misattributed approvals off Rayen Mkhinini", () => {
    const withRayen = [...members, { name: "Rayen Mkhinini", department: "OGV", isOC: false }];
    const records = [...rec("rayen mkhinini", "approvals", 7), ...rec("Rami Trabelsi", "approvals", 7)];
    const r = buildLeaderboard({ config, members: withRayen, records, aliases: [] });
    const approvals = (name: string) => r.standings.find((s) => s.name === name)!.counts.approvals;
    expect(approvals("Rayen Mkhinini")).toBe(5);
    expect(approvals("Rami Trabelsi")).toBe(7);
    expect(r.warnings.join(" ")).not.toMatch(/correction/);
  });

  it("leaves hidden members out of the standings", () => {
    const withHidden = [...members, { name: "Sarra Souissi", department: "OGTa", isOC: false }];
    const r = buildLeaderboard({ config, members: withHidden, records: rec("Sarra Souissi", "signups", 30), aliases: [] });
    expect(r.standings.some((s) => s.name === "Sarra Souissi")).toBe(false);
    expect(r.namesToReview).toEqual([]);
  });
});
