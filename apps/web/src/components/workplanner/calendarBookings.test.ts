import { expect, it } from "vitest";
import { calendarSchedule } from "./calendarBookings";
import { forecast, type Plan } from "../../lib/resources";

it("places a fixed booking against the same client's flexible monthly hours", () => {
  const plan: Plan = {
    daily: 6,
    bookings: [
      {
        id: "dates",
        name: "IKEA · workshop",
        kind: "work",
        client: "IKEA",
        fixed: true,
        start: "2027-04-15",
        end: "2027-04-15",
        hours: 6,
        schedule: { "2027-04-15": 6 },
      },
    ],
    snapshot: {
      format: "burnbar-capacity-v1",
      asOf: "2027-04-01",
      capacity: 6,
      unpaced: 0,
      clients: [
        { id: "i", name: "IKEA", monthly: true, logged: 0, commitment: 6 },
      ],
      days: [
        { date: "2027-04-12", working: true, booked: 6, targets: { i: 6 } },
      ],
    },
  };
  const { days } = forecast(plan, "2027-04-12", "2027-04-16", 0);
  expect(days.map((d) => d.booked)).toEqual([0, 0, 0, 6, 0]);
});
it("counts overlapping events once and respects London's spring DST change", () => {
  const timed = (start: string, end: string) => ({
    id: start,
    title: "IKEA",
    start: { dateTime: start },
    end: { dateTime: end },
  });
  const events = [
    timed("2027-03-27T23:00:00Z", "2027-03-28T03:00:00+01:00"),
    timed("2027-03-28T00:00:00Z", "2027-03-28T03:00:00+01:00"),
  ];
  expect(calendarSchedule(events, 6, "2027-03-27", "2027-03-28")).toEqual({
    "2027-03-27": 1,
    "2027-03-28": 2,
  });
});
