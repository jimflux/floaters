import { expect, test } from "vitest";
import { forecast, parseSnapshot, type Plan } from "./resources";
const plan: Plan = {
  daily: 6,
  snapshot: null,
  bookings: [
    {
      id: "work",
      name: "Client",
      kind: "work",
      start: "2027-01-04",
      end: "2027-01-06",
      hours: 8,
    },
    {
      id: "off",
      name: "Holiday",
      kind: "leave",
      start: "2027-01-05",
      end: "2027-01-05",
      hours: 0,
    },
  ],
};
test("holiday redistributes estimates and parallel work needs a booked hour to overlap", () => {
  const { days } = forecast(plan, "2027-01-04", "2027-01-07", 5);
  expect(days.map((d) => [d.free, d.parallel])).toEqual([
    [2, 4],
    [0, 0],
    [2, 4],
    [6, 0],
  ]);
});
test("work with no eligible days remains an outstanding commitment", () => {
  expect(
    forecast({ ...plan, weekdays: [] }, "2027-01-04", "2027-01-07", 0)
      .unscheduled,
  ).toBe(8);
});
test("refuses incomplete daily coverage", () => {
  expect(() =>
    parseSnapshot({
      format: "burnbar-capacity-v1",
      asOf: "2027-01-04",
      capacity: 6,
      unpaced: 0,
      days: [{ date: "2027-01-05", working: true, booked: 3 }],
    }),
  ).toThrow();
});
