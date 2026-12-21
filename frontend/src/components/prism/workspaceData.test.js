import { attendancePoints, matchRecords, staffInsights, timetableRoomLabel } from "./workspaceData";

test("search ranks accessible records and matches terms across a name and record code", () => {
  const records = [{ label: "Assignments", detail: "Workspace module" },
    { id: "one", label: "Web Technologies", detail: "WEB201" },
    { id: "two", label: "Web Services", detail: "WEB202" }];
  expect(matchRecords(records, "  WEB201 technologies ").map(({ id }) => id)).toEqual(["one"]);
  expect(matchRecords(records, "absent")).toEqual([]);
  expect(matchRecords(records, "web", 1)).toEqual([records[1]]);
});

test("attendance chart weights recorded marks and excludes months without records", () => {
  expect(attendancePoints([
    { date: "2026-11", present: 4, total: 6 },
    { date: "2026-10", present: 0, total: 0 },
    { date: "2026-09", present: 3, total: 4 },
  ])).toEqual([
    { label: "2026-09", value: 75, detail: "3 of 4 marks present" },
    { label: "2026-11", value: 66.7, detail: "4 of 6 marks present" },
  ]);
});

test("service duration uses verified completions and month boundaries use campus time", () => {
  const data = staffInsights([
    { status: "Fixed", category: "Wi-Fi", createdAt: "2026-11-30T20:00:00Z", acceptedAt: "2026-12-01T08:00:00Z", fixedAt: "2026-12-01T14:00:00Z" },
    { status: "In Progress", category: "Wi-Fi", createdAt: "2026-11-30T17:00:00Z" },
    { status: "Fixed", category: "Projector", acceptedAt: "2026-12-02T14:00:00Z", fixedAt: "2026-12-02T10:00:00Z" },
  ]);
  expect(data.monthly).toEqual([{ label: "2026-11", value: 1 }, { label: "2026-12", value: 1 }]);
  expect(data.categories[0]).toEqual({ label: "Wi-Fi", value: 2 });
  expect(data.timedCount).toBe(1);
  expect(data.averageHours).toBe(6);
  expect(staffInsights([]).averageHours).toBeNull();
});

test("timetable previews render the populated room from the live API", () => {
  expect(timetableRoomLabel({ room: { roomCode: "LAB-A", roomName: "Computer Laboratory" } })).toBe("LAB-A");
  expect(timetableRoomLabel({ room: "Room 201" })).toBe("Room 201");
  expect(timetableRoomLabel({ room: null, classroom: { roomNumber: "201" } })).toBe("201");
  expect(timetableRoomLabel({})).toBe("");
});
