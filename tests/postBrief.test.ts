import { describe, expect, it } from "vitest";
import { tidyPosts } from "@/lib/postBrief";

const THU = "2026-12-31T19:00:00Z";
const post = (text: string, teams = ["SAS"], at = THU) => ({ id: text, text, at, teams });
const show = (posts: ReturnType<typeof post>[], sides = ["SAS", "CHA"], max = 9) =>
  tidyPosts(posts, sides, max).map((p) => p.lines?.map((l) => `${l.team ?? "?"} ${l.status}: ${l.names.map((n) => n.name + (n.why ? ` (${n.why})` : "")).join(", ")}${l.when ? ` · ${l.when}` : ""}`) ?? p.text);
const one = (text: string, teams?: string[], at?: string) => show([post(text, teams, at)])[0];
const ROUNDUP = "Injuries 12/31 SAS: De'Aaron Fox - Out Jayden Quaintance - Out Keldon Johnson - Out CHA: Grant Williams - Out Coby White - Out Kon Knueppel - Out LAC: Darius Garland - Questionable Baba Miller - Questionable Keaton Wagler - Questionable Bradley Beal - Out Jordan Miller - Out";

// all worded as posted on 12/30 and 12/31
describe("short Underdog posts", () => {
  it("splits a roundup by team and leaves out other games", () => {
    expect(one(ROUNDUP, ["SAS", "CHA", "LAC"])).toEqual(["SAS Out: De'Aaron Fox, Jayden Quaintance, Keldon Johnson", "CHA Out: Grant Williams, Coby White, Kon Knueppel"]);
    expect(show([post("Pelicans injury report Thursday: Zion Williamson (back) - Out Herb Jones (ankle) - Questionable Michael Porter Jr. (illness) - Questionable", ["NOP"])], ["NOP", "LAL"])[0])
      .toEqual(["NOP Out: Zion Williamson (back)", "NOP Questionable: Herb Jones (ankle), Michael Porter Jr. (illness)"]);
  });
  it("shows each player once, with his latest status and what's wrong", () => {
    expect(show([
      post("Baba Miller (injury management) ruled out Thursday.", ["LAC"]), post("Status alert: Darius Garland, Keaton Wagler remain questionable Thursday, per coach Lue.", ["LAC"]),
      post(ROUNDUP, ["SAS", "CHA", "LAC"]),
    ], ["LAC", "CLE"])).toEqual([["LAC Out: Baba Miller (injury management)"], ["LAC Questionable: Darius Garland, Keaton Wagler"], ["LAC Out: Bradley Beal, Jordan Miller"]]);
    expect(show([post(ROUNDUP, ["SAS", "CHA", "LAC"]), post("Grant Williams (personal) listed out Thursday.", ["CHA"])])).toEqual([["SAS Out: De'Aaron Fox, Jayden Quaintance, Keldon Johnson", "CHA Out: Grant Williams (personal), Coby White, Kon Knueppel"]]);
  });
  it("fills the space a repeat leaves", () => {
    expect(show([post("A Bee ruled out Thursday."), post("A Bee (knee) questionable Thursday."), post("C Dee ruled out Thursday.")], ["SAS"], 2)).toHaveLength(2);
  });
  it("reads single posts, and says when it's another day", () => {
    expect(one("May: Kyrie Irving (injury management) ruled out for Friday.")).toEqual(["SAS Out: Kyrie Irving (injury management) · Fri"]);
    expect(one("Walker Kessler (illness) downgraded to questionable Thursday.")).toEqual(["SAS Questionable: Walker Kessler (illness)"]);
    expect(one("Immanuel Quickley (finger) questionable for Friday, per @michaelgrange.")).toEqual(["SAS Questionable: Immanuel Quickley (finger) · Fri"]);
    expect(one("TJ McConnell (injury management) listed available to play Thursday.")).toEqual(["SAS Available: TJ McConnell (injury management)"]);
    expect(one("Lineup alert: Clippers will start Garland, Sanders, Ingram, Gordon, Lopez on Thursday.")).toEqual(["SAS Starting: Garland, Sanders, Ingram, Gordon, Lopez"]);
    expect(one("Pat Freiermuth (knee, hamstring) limited in practice Thursday.")).toEqual(["SAS Limited: Pat Freiermuth (knee, hamstring)"]);
    expect(one("Xavier Worthy (shoulder) doesn't practice again Thursday.")).toEqual(["SAS No Practice: Xavier Worthy (shoulder)"]);
    expect(one("Audric Estime (illness) listed as DNP in practice Thursday.")).toEqual(["SAS No Practice: Audric Estime (illness)"]);
    expect(one("Drake London (concussion), Kyle Pitts (foot) limited in practice Thursday.")).toEqual(["SAS Limited: Drake London (concussion), Kyle Pitts (foot)"]);
    expect(one("Bijan Robinson (knee) fully practices Thursday.")).toEqual(["SAS Full Practice: Bijan Robinson (knee)"]);
    expect(one("James Pearce Jr. won't play Week 17, via @JoshTheAthletic.")).toEqual(["SAS Out: James Pearce Jr. · Week 17"]);
  });
  it("keeps Thursday's practice and Wednesday's apart", () => {
    expect(show([post("Xavier Worthy (shoulder) doesn't practice again Thursday."), post("Xavier Worthy (shoulder) limited in practice Wednesday.", ["SAS"], "2026-12-30T19:00:00Z")])).toHaveLength(2);
  });
  it("keeps the full words of anything else", () => {
    for (const t of [
      "Status alert: Steven Adams active Wednesday but will only play in case of emergency, per coach Udoka.", "Joel Embiid will play Thursday, per coach Nurse, but on a minutes restriction.",
      "Rap: James Pearce Jr. got into a fight during practice with Za'Darius Smith leading to his disciplinary action.", "Tyler Shough (shoulder) placed on season-ending IR.",
      "Jahmyr Gibbs (hip) not listed on injury report for Week 17.", "Status alert: Chase Brown (ankle) questionable to return Thursday.",
      "Zach Charbonnet (concussion) will practice Wednesday. Mike Macdonald said he's \"hopeful\" that Charbonnet can play Week 17.",
      "Kyle Shanahan on if Mike Evans (Achilles), Deebo Samuel (shoulder) will be able to practice later this week, via @mattbarrows: \"I'd be surprised if they could.\"",
      "Injuries 12/31 SAS: De'Aaron Fox - Out Someone Else - Out for season", "Not Tari Eason and friends of the team ruled out Thursday.",
    ]) expect(one(t), t).toBe(t);
  });
  it("never gets stuck on an odd post", () => {
    const start = performance.now();
    for (const t of ["Aa, ".repeat(69), "is listed officially ".repeat(13), "Bob Smith (knee), ".repeat(15), "(".repeat(280), `Injuries 12/31 ${"A b - ".repeat(3000)}`]) one(t);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
