export type DoctorCheck = { name: string; status: "pass" | "fail" | "warn"; detail: string };

export type NamedCheck = { ok: boolean; detail: string };

export type ModelAccess = { verified: boolean; ok: boolean; detail: string };

export type DoctorProbes = {
  claudeVersion: () => Promise<string>;
  authStatus: () => Promise<NamedCheck>;
  modelAccess: () => Promise<ModelAccess>;
  ghAuth: () => Promise<NamedCheck>;
  linear: () => Promise<NamedCheck>;
  skillsInstalled: () => Promise<boolean>;
};

export async function runDoctor(
  probes: DoctorProbes,
): Promise<{ ok: boolean; checks: DoctorCheck[] }> {
  const version = await capture(probes.claudeVersion, "");
  const auth = await capture(probes.authStatus, {
    ok: false,
    detail: "Claude auth status failed.",
  });
  const access = await capture(probes.modelAccess, {
    verified: true,
    ok: false,
    detail: "Model access probe failed.",
  });
  const github = await capture(probes.ghAuth, {
    ok: false,
    detail: "GitHub CLI is not authenticated",
  });
  const linear = await capture(probes.linear, {
    ok: false,
    detail: "Linear MCP status could not be read.",
  });
  const skills = await capture(probes.skillsInstalled, false);
  const checks: DoctorCheck[] = [
    {
      name: "claude-version",
      status: version ? "pass" : "fail",
      detail: version || "Claude version check failed.",
    },
    { name: "claude-auth", status: auth.ok ? "pass" : "fail", detail: auth.detail },
    {
      name: "model-access",
      status: !access.verified ? "warn" : access.ok ? "pass" : "fail",
      detail: access.detail,
    },
    { name: "github", status: github.ok ? "pass" : "warn", detail: github.detail },
    { name: "linear", status: linear.ok ? "pass" : "warn", detail: linear.detail },
    {
      name: "skills",
      status: skills ? "pass" : "warn",
      detail: skills ? "factory skills installed" : "factory skills are not installed",
    },
  ];
  return { ok: checks.every((check) => check.status !== "fail"), checks };
}

async function capture<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}
