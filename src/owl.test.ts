import { describe, expect, it } from "vitest";
import type { Assignment } from "./assignments";
import type { OwlAssignment } from "./owl";
import { cleanOwlAssignments, OWL_TITLE, owlSubmittedIds, owlToAssignments } from "./owl";

const CHEM = "chem_202_120268_265938";
const LINK = "https://canvas.illinois.edu/courses/1/modules/items/9";
const owl = (id: string, day: string, submitted: boolean, time = "21:00"): OwlAssignment => ({ id, course: CHEM, title: "Due Monday, November 3", day, time, submitted, link: LINK });
const added = (id: string, title: string, course: string, day: number): Assignment => ({ id: `manual:${id}`, title, course, due: new Date(2026, 10, day, 21, 0), allDay: false });

describe("listing OWL assignments", () => {
  it("lists each one as OWL homework in its class, on OWL's real due date and time, opening OWL from Canvas", () => {
    expect(owlToAssignments([owl("2148284638", "2026-11-05", false)])).toEqual([
      { id: "owl:2148284638", title: OWL_TITLE, course: "CHEM 202", due: new Date(2026, 10, 5, 21, 0), allDay: false, url: LINK },
    ]);
    // Without a time, it's due by the end of the day.
    const [allDay] = owlToAssignments([owl("1", "2026-11-05", false, "")]);
    expect(allDay.allDay).toBe(true);
    expect(allDay.due).toEqual(new Date(2026, 10, 5, 23, 59));
  });

  it("keeps only well-formed assignments from the extension", () => {
    const good = owl("1", "2026-11-05", true);
    expect(cleanOwlAssignments([good, { ...good, id: "" }, { ...good, day: "Nov 5" }, null, "x"])).toEqual([good]);
    // A bad time or a link that isn't Canvas is dropped, not the assignment.
    expect(cleanOwlAssignments([{ ...good, time: "9pm", link: "https://evil.example/" }])).toEqual([{ ...good, time: "", link: "" }]);
    expect(cleanOwlAssignments(undefined)).toEqual([]);
  });
});

describe("checking off OWL work", () => {
  const submitted = owl("2148284637", "2026-11-04", true);

  it("checks off submitted OWL assignments, not unsubmitted ones", () => {
    expect(owlSubmittedIds([], [submitted, owl("2148284638", "2026-11-05", false)])).toEqual(["owl:2148284637"]);
  });

  it("also checks off an added assignment in the same class, or mentioning OWL, due on OWL's real due date", () => {
    expect(owlSubmittedIds([added("a", "Homework", "CHEM 202", 4)], [submitted])).toEqual(["owl:2148284637", "manual:a"]);
    expect(owlSubmittedIds([added("b", "Owl Chem Homework", "", 4)], [submitted])).toEqual(["owl:2148284637", "manual:b"]);
  });

  it("doesn't match the date in OWL's name, another class, or Canvas assignments", () => {
    // OWL calls one "November 3", but it's really due November 5.
    expect(owlSubmittedIds([added("a", "OWL homework", "CHEM 202", 3)], [owl("1", "2026-11-05", true)])).toEqual(["owl:1"]);
    expect(owlSubmittedIds([added("a", "Problem set", "MATH 231", 4)], [submitted])).toEqual(["owl:2148284637"]);
    const canvas: Assignment = { id: "event-assignment-1", title: "OWL", course: "CHEM 202", due: new Date(2026, 10, 4), allDay: true };
    expect(owlSubmittedIds([canvas], [submitted])).toEqual(["owl:2148284637"]);
  });

  it("matches one week of a repeating added assignment", () => {
    const weeks = [added("r@2026-11-04", "OWL", "CHEM 202", 4), added("r@2026-11-11", "OWL", "CHEM 202", 11)];
    expect(owlSubmittedIds(weeks, [submitted])).toEqual(["owl:2148284637", "manual:r@2026-11-04"]);
  });
});
