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

test("named weekly work replaces the BurnBar pace and dated work consumes the weekly allocation", () => {
  const key = "2027-01/2027-01-04";
  const snapshot = {
    ...{
      format: "burnbar-capacity-v1",
      asOf: "2027-01-04",
      capacity: 6,
      unpaced: 0,
    },
    days: ["04", "05", "06", "07", "08"].map((d) => ({
      date: "2027-01-" + d,
      working: true,
      booked: 3,
      targets: { p: 3 },
    })),
    clients: [
      {
        id: "p",
        name: "Propellernet",
        monthly: true,
        logged: 3,
        commitment: 18,
      },
    ],
  };
  const p: Plan = {
    daily: 6,
    bookings: [],
    snapshot,
    allocations: {
      ["burn:p|" + key]: { hours: 15, pins: { "2027-01-04": 6 } },
    },
  };
  const result = forecast(p, "2027-01-04", "2027-01-08", 0);
  expect(result.rows[0].weeks[key].unplaced).toBe(9);
  expect(result.days.map((d) => d.booked)).toEqual([6, 2.25, 2.25, 2.25, 2.25]);
  p.bookings = [
    {
      id: "off",
      kind: "leave",
      start: "2027-01-04",
      end: "2027-01-04",
      hours: 0,
      name: "Holiday",
    },
  ];
  expect(forecast(p, "2027-01-04", "2027-01-08", 0).days[0].excess).toBe(6);
});
