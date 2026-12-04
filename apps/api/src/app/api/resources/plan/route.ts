import { randomUUID } from "node:crypto";
import { z } from "zod";
import { resourcePlan, revision } from "@floaters/mcp-tools";
import {
  json,
  error,
  requireConnection,
  AuthError,
  handleError,
} from "@/lib/api-helpers";
import { resourceScenarioId } from "@/lib/retirement";
import { supabase } from "@/lib/supabase";

const bodySchema = z.object({ revision, plan: resourcePlan });
const conflict = () =>
  error(
    "A newer shared plan exists. Load it before applying your changes.",
    409,
  );
export async function GET() {
  try {
    const owner = await requireConnection();
    const { data, error: err } = await supabase
      .from("scenarios")
      .select("description")
      .eq("connection_id", owner)
      .eq("id", resourceScenarioId(owner))
      .maybeSingle();
    if (err) return error("Could not load shared resource plan", 500);
    return json(
      data
        ? bodySchema.parse(JSON.parse(data.description))
        : { revision: null, plan: null },
    );
  } catch (e) {
    return e instanceof AuthError
      ? handleError(e)
      : error("Could not load shared resource plan", 500);
  }
}
export async function PUT(request: Request) {
  try {
    const owner = await requireConnection();
    const body = await request.text();
    if (body.length > 1000000) return error("Plan exceeds the size limit", 413);
    let parsed;
    try {
      parsed = bodySchema.safeParse(JSON.parse(body));
    } catch {
      return error("Invalid plan JSON");
    }
    if (!parsed.success) return error("Invalid resource plan");
    const id = resourceScenarioId(owner),
      next = { revision: randomUUID(), plan: parsed.data.plan };
    const row = {
      id,
      connection_id: owner,
      name: "Resource plan " + next.revision,
      description: JSON.stringify(next),
      is_active: false,
      updated_at: new Date().toISOString(),
    };
    const query =
      parsed.data.revision === null
        ? supabase.from("scenarios").insert(row)
        : supabase
            .from("scenarios")
            .update(row)
            .eq("id", id)
            .eq("connection_id", owner)
            .eq("name", "Resource plan " + parsed.data.revision);
    const { data, error: err } = await query.select("id").maybeSingle();
    if (err?.code === "23505" || (!err && !data)) return conflict();
    if (err) return error("Could not save shared resource plan", 500);
    return json(next);
  } catch (e) {
    return e instanceof AuthError
      ? handleError(e)
      : error("Could not save shared resource plan", 500);
  }
}
