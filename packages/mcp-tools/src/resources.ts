import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ApiGet, ApiWrite } from "./client";
import { ok, fail } from "./result";

const day = z.string().date();
const hours = z.number().finite().nonnegative().max(100000);
const key = z
  .string()
  .min(1)
  .max(300)
  .refine((s) => !["__proto__", "prototype", "constructor"].includes(s));
const dated = z.record(day, hours);
export const resourceBooking = z
  .object({
    id: key,
    name: z.string().min(1).max(500),
    kind: z.enum(["work", "leave"]),
    start: day,
    end: day,
    hours,
    client: z.string().max(250).optional(),
    job: z.string().max(500).optional(),
    fixed: z.boolean().optional(),
    schedule: dated.optional(),
    overlap: hours.optional(),
    parallelHours: dated.optional(),
    googleEventIds: z.array(key).max(1000).optional(),
  })
  .strict()
  .refine(
    (b) =>
      Date.parse(b.end) >= Date.parse(b.start) &&
      Date.parse(b.end) - Date.parse(b.start) < 366 * 86400000 &&
      Object.keys(b.schedule || {}).every((d) => d >= b.start && d <= b.end),
    "Booking dates must fit within one year and contain its scheduled days",
  );
export const resourcePlan = z
  .object({
    daily: z.number().positive().max(24),
    bookings: z.array(resourceBooking).max(2000),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    allocations: z.record(key, z.object({ hours, pins: dated })).optional(),
    clientProfiles: z
      .record(
        key,
        z.object({
          website: z.string().max(255).optional(),
          monthlyHours: hours.nullable().optional(),
        }),
      )
      .optional(),
  })
  .strict()
  .refine(
    (p) => new Set(p.bookings.map((b) => b.id)).size === p.bookings.length,
    "Booking IDs must be unique",
  );
export const revision = z.string().uuid().nullable();

export function registerResourceTools(
  server: McpServer,
  get: ApiGet,
  write?: ApiWrite,
) {
  for (const [name, path, description] of [
    [
      "get_resource_plan",
      "/api/resources/plan",
      "Read the shared Floaters resource plan, including daily hours, bookings and the revision for edits.",
    ],
    [
      "get_burnbar_capacity",
      "/api/resources/capacity",
      "Read live BurnBar client commitments, daily pacing, working days and holidays.",
    ],
    [
      "get_retirement_plan",
      "/api/retirement",
      "Read the saved Floaters retirement plan.",
    ],
  ] as const)
    server.registerTool(
      name,
      { description, inputSchema: {}, annotations: { readOnlyHint: true } },
      async () => {
        try {
          return ok(await get(path));
        } catch (e) {
          return fail(e);
        }
      },
    );
  server.registerTool(
    "get_ikea_calendar_blocks",
    {
      description:
        "Read matching events in the configured Flux Google Calendar.",
      inputSchema: { year: z.number().int() },
      annotations: { readOnlyHint: true },
    },
    async ({ year }) => {
      try {
        return ok(await get("/api/resources/calendar", { year }));
      } catch (e) {
        return fail(e);
      }
    },
  );
  if (write)
    server.registerTool(
      "save_resource_plan",
      {
        description:
          "Save the full resource plan, preserving other bookings. Read get_resource_plan first and supply its revision (null for the first save).",
        inputSchema: { revision, plan: resourcePlan },
        annotations: { destructiveHint: true },
      },
      async (body) => {
        try {
          return ok(await write("/api/resources/plan", "PUT", body));
        } catch (e) {
          return fail(e);
        }
      },
    );
}
