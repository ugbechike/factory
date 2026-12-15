export type CommandOutput = {
  stdout?: string;
  stderr?: string;
  failed?: boolean;
  code?: string | number | null;
  signal?: string | null;
  timedOut?: boolean;
};

type ProbeJson = {
  is_error?: boolean;
  api_error_status?: number;
  result?: unknown;
  subtype?: string;
  errors?: unknown;
};

export function readClaudeLogin(output: CommandOutput): { ok: boolean; detail: string } {
  const stdout = (output.stdout ?? "").trim();
  const stderr = output.stderr ?? "";
  if (stdout.startsWith("{")) return loginJson(stdout);
  if (/not logged in/i.test(`${stdout}\n${stderr}`))
    return { ok: false, detail: "Not logged in. Run claude auth login." };
  if (!stdout && output.failed) return { ok: false, detail: "Claude auth status failed." };
  if (!stdout) return { ok: false, detail: "Claude auth status returned no output." };
  return { ok: false, detail: "Claude auth status was not recognized." };
}

export function readReviewProbe(
  model: string,
  output: CommandOutput,
): { ok: boolean; detail: string } {
  const name = model.trim() || "review model";
  if (output.timedOut) return { ok: false, detail: `Review model ${name} probe timed out.` };
  const stdout = (output.stdout ?? "").trim();
  if (!stdout) return { ok: false, detail: `Review model ${name} probe failed.` };
  const parsed = parseProbe(stdout);
  if (!parsed)
    return { ok: false, detail: `Review model ${name} probe returned malformed output.` };
  const blob = probeText(parsed);
  if (parsed.subtype === "error_max_budget_usd" || /exceeded usd budget/i.test(blob)) {
    return { ok: false, detail: `Review model ${name} probe exhausted its budget.` };
  }
  if (modelDenied(parsed.api_error_status, blob)) {
    return { ok: false, detail: `Review model ${name} is unavailable or not authorized.` };
  }
  if (parsed.api_error_status === 401 || /failed to authenticate|oauth/i.test(blob)) {
    return { ok: false, detail: `Review model ${name} probe was not authenticated.` };
  }
  if (parsed.is_error === false && !output.failed)
    return { ok: true, detail: `Review model ${name} probe succeeded.` };
  return { ok: false, detail: unknownDetail(name, parsed, output) };
}

function loginJson(stdout: string): { ok: boolean; detail: string } {
  try {
    const parsed = JSON.parse(stdout) as { loggedIn?: unknown };
    if (parsed.loggedIn === true) return { ok: true, detail: "logged in" };
    if (parsed.loggedIn === false)
      return { ok: false, detail: "Not logged in. Run claude auth login." };
    return { ok: false, detail: "Claude auth status did not include loggedIn." };
  } catch {
    return { ok: false, detail: "Claude auth status was not valid JSON." };
  }
}

function parseProbe(stdout: string): ProbeJson | undefined {
  if (!stdout.startsWith("{")) return undefined;
  try {
    const parsed = JSON.parse(stdout) as ProbeJson;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function probeText(parsed: ProbeJson): string {
  const errors = Array.isArray(parsed.errors)
    ? parsed.errors.filter((item) => typeof item === "string")
    : [];
  return [typeof parsed.result === "string" ? parsed.result : "", ...errors].join("\n");
}

function modelDenied(status: number | undefined, blob: string): boolean {
  if (/unknown model|invalid model|model_not_found|not available on your|not permitted/i.test(blob))
    return true;
  return (status === 403 || status === 404) && /model/i.test(blob);
}

function unknownDetail(name: string, parsed: ProbeJson, output: CommandOutput): string {
  const parts = [`Review model ${name} probe failed`];
  if (
    typeof output.code === "number" ||
    (typeof output.code === "string" && /^[A-Za-z0-9_]+$/.test(output.code))
  )
    parts.push(`exit ${output.code}`);
  if (typeof parsed.api_error_status === "number")
    parts.push(`api status ${parsed.api_error_status}`);
  if (typeof parsed.subtype === "string" && /^error_[a-z0-9_]+$/.test(parsed.subtype))
    parts.push(parsed.subtype);
  return `${parts.join(", ")}.`;
}
