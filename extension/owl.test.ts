import { describe, expect, it, vi } from "vitest";
// @ts-expect-error The extension is plain JavaScript with no type declarations.
import { allAssignmentsPath, fetchOwlAssignments, owlDay, owlTime, parseOwlAssignments } from "./owl.js";

// One row as OWL writes it, with the Actions cell's script and pop-up text that must be ignored.
// OWL's number for the assignment is in the Take/Practice form.
const row = (id: string, name: string, due: string, submissions: number) => `<tr class="odd"><td class="text" headers="assignmentName">${name}</td>
  <td class="date" headers="takableDate"><strong>${due}</strong><br/>9:00 PM</td>
  <td class="text" headers="actions"><script>function x() { var s = "</td>"; }</script><div style="display:none">Register an Access Code</div><form method="POST"><input value="${id}" type="hidden" name="id"/><input type="submit" value="Take"></form></td>
  <td class="smallNumeric" headers="submissions">${submissions}</td><td class="text" headers="submissionsAllowed">
    1
  </td></tr>`;
const table = (rows: string) =>
  `<table id="overviewTable"><thead><tr><th id="assignmentName">Assignment</th><th id="takableDate">Date Due</th></tr></thead><tbody>${rows}</tbody></table>`;
const twoRows = () => table(row("2148284638", "Due Monday, November 3", "11/5/26", 1) + row("2148284639", "Due Friday, November 7", "11/9/26", 0));

describe("reading OWL's assignment table", () => {
  it("gives each assignment's id, real due day and time, and whether it's submitted, once even if the table is listed twice", () => {
    const html = twoRows();
    expect(parseOwlAssignments(html + html)).toEqual([
      { id: "2148284638", title: "Due Monday, November 3", day: "2026-11-05", time: "21:00", submitted: true },
      { id: "2148284639", title: "Due Friday, November 7", day: "2026-11-09", time: "21:00", submitted: false },
    ]);
    expect(parseOwlAssignments("<html>Signed out</html>")).toEqual([]);
  });

  it("reads OWL's dates and times and finds the all-assignments page", () => {
    expect(owlDay("8/31/26 11:55 PM")).toBe("2026-08-31");
    expect(owlDay("12/3/2026")).toBe("2026-12-03");
    expect(owlDay("soon")).toBeNull();
    expect(owlTime("8/31/26 11:55 PM")).toBe("23:55");
    expect(owlTime("9/1/26 12:30 AM")).toBe("00:30");
    expect(owlTime("9/1/26 12:00 PM")).toBe("12:00");
    expect(owlTime("9/1/26")).toBe("");
    expect(allAssignmentsPath('<a href="/ilrn/takeAssignment/assignmentOverview.do?filterMode=all&amp;studentCourseSelector=42">All</a>')).toBe(
      "/ilrn/takeAssignment/assignmentOverview.do?filterMode=all&studentCourseSelector=42",
    );
    expect(allAssignmentsPath("<p>nothing</p>")).toBeNull();
  });
});

describe("fetchOwlAssignments", () => {
  const canvasJson = (body: unknown) => new Response(`while(1);${JSON.stringify(body)}`, { headers: { "Content-Type": "application/json" } });
  const OWL = "https://prod04-cnow-owl.cengagenow.com";

  it("opens OWL from the Canvas module and lists every assignment with its class and a Canvas link back to OWL", async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes("/users/self/courses")) return canvasJson([{ id: 1, course_code: "chem_202_120268_265938" }, { id: 2, course_code: "math_231_120268_260836" }]);
      if (url.includes("/courses/1/modules")) return canvasJson([{ name: "Zumdahl Chemical Principles 8e Owl", items: [{ id: 9, title: "Cengage OWL", type: "ExternalTool", external_url: "https://gateway.cengage.com/rest/launchBasicLTI/1" }] }]);
      // Math 231 opens WebAssign and an eBook through the same Cengage address; those aren't OWL.
      if (url.includes("/courses/2/modules"))
        return canvasJson([
          { name: "Stewart Calculus Webassign", items: [{ id: 5, title: "Cengage WebAssign", type: "ExternalTool", external_url: "https://gateway.cengage.com/rest/launchBasicLTI/2" }, { id: 6, title: "eBook", type: "ExternalTool", external_url: "https://gateway.cengage.com/rest/launchBasicLTI/3" }] },
        ]);
      if (url.includes("sessionless_launch") && url.includes("module_item_id=9")) return canvasJson({ url: "https://canvas.illinois.edu/courses/1/external_tools/sessionless_launch?token" });
      if (url === `${OWL}/ilrn/takeAssignment/assignmentOverview.do`) return new Response('<a href="?filterMode=all&amp;studentCourseSelector=7">All</a>');
      if (url.endsWith("filterMode=all&studentCourseSelector=7")) return new Response(twoRows());
      throw new Error(`unexpected ${url}`);
    });
    const open = vi.fn(async () => OWL);
    const owl = { course: "chem_202_120268_265938", link: "https://canvas.illinois.edu/courses/1/modules/items/9" };
    expect(await fetchOwlAssignments(fetchFn, open)).toEqual([
      { id: "2148284638", title: "Due Monday, November 3", day: "2026-11-05", time: "21:00", submitted: true, ...owl },
      { id: "2148284639", title: "Due Friday, November 7", day: "2026-11-09", time: "21:00", submitted: false, ...owl },
    ]);
    // Only the OWL link gets opened, not WebAssign.
    expect(open).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls.every(([, init]) => (init as RequestInit).credentials === "include")).toBe(true);
  });

  it("does nothing when no course links to OWL", async () => {
    const fetchFn = vi.fn(async (url: string) => (url.includes("/users/self/courses") ? canvasJson([{ id: 1 }]) : canvasJson([])));
    const open = vi.fn();
    expect(await fetchOwlAssignments(fetchFn, open)).toEqual([]);
    expect(open).not.toHaveBeenCalled();
  });
});
