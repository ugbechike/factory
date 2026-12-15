export type ParsedClaude = {
  ok: boolean;
  authExpired: boolean;
  modelMissing: boolean;
  sessionId: string;
  text: string;
  structured?: unknown;
};

type ClaudeJson = {
  is_error?: boolean;
  api_error_status?: number;
  result?: string;
  session_id?: string;
  structured_output?: unknown;
};

export function parseClaudeOutput(stdout: string): ParsedClaude {
  const parsed = JSON.parse(stdout) as ClaudeJson;
  const text = typeof parsed.result === "string" ? parsed.result : "";
  const authExpired = parsed.api_error_status === 401 || /oauth|failed to authenticate/i.test(text);
  const modelMissing = /unknown model|invalid model|model_not_found|not available on your/i.test(
    text,
  );
  return {
    ok: parsed.is_error !== true && !authExpired && !modelMissing,
    authExpired,
    modelMissing,
    sessionId: parsed.session_id ?? "",
    text,
    ...(parsed.structured_output !== undefined ? { structured: parsed.structured_output } : {}),
  };
}
