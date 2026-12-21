import { csvCell } from "./csvCell";

test("attendance exports quote strings and neutralize formula-like cells", () => {
  expect(csvCell('A "quoted" name')).toBe('"A ""quoted"" name"');
  expect(csvCell("  =1+1")).toBe('"\'  =1+1"');
  expect(csvCell("@example")).toBe('"\'@example"');
  expect(csvCell(92.5)).toBe('"92.5"');
});
