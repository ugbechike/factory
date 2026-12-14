export type DoctorCheck = { name: string; status: "pass" | "fail" | "warn"; detail: string };

export type DoctorProbes = {
  claudeVersion: () => Promise<string>;
  authStatus: () => Promise<string>;
  probe: () => Promise<{ ok: boolean; authExpired: boolean; modelMissing: boolean; sessionId: string }>;
  ghAuth: () => Promise<{ ok: boolean; detail: string }>;
  linearConfigured: () => Promise<boolean>;
  skillsInstalled: () => Promise<boolean>;
};

export async function runDoctor(probes: DoctorProbes): Promise<{ ok: boolean; checks: DoctorCheck[] }> {
  const version = await probes.claudeVersion();
  const probe = await probes.probe();
  await probes.authStatus();
  const github = await probes.ghAuth();
  const linear = await probes.linearConfigured();
  const skills = await probes.skillsInstalled();
  const checks: DoctorCheck[] = [
    { name: "claude-version", status: "pass", detail: version },
    {
      name: "claude-auth",
      status: probe.ok ? "pass" : "fail",
      detail: probe.authExpired ? "OAuth token expired. Run claude auth login." : probe.ok ? "authenticated" : "Claude probe failed",
    },
    { name: "github", status: github.ok ? "pass" : "warn", detail: github.detail },
    { name: "linear", status: linear ? "pass" : "warn", detail: linear ? "Linear MCP is connected" : "Linear MCP is not connected" },
    { name: "skills", status: skills ? "pass" : "warn", detail: skills ? "factory skills installed" : "factory skills are not installed" },
  ];
  return { ok: checks.every((check) => check.status !== "fail"), checks };
}
