import { campusDate, nextCampusMidnight } from "./campusDate";

test("the workspace date changes at Kolkata midnight even while the UTC date stays the same", () => {
  const before = new Date("2026-12-08T18:29:59.500Z");
  const after = new Date("2026-12-08T18:30:00.001Z");
  expect(campusDate(before).key).toBe("2026-12-08");
  expect(campusDate(after).key).toBe("2026-12-09");
  expect(nextCampusMidnight(before.getTime())).toBe(500);
  expect(nextCampusMidnight(after.getTime())).toBe(86399999);
});
