import { expect, test } from "vitest";
import { readLinearMcp } from "./mcp-linear.ts";

const slack = "Slack: https://mcp.slack.com/mcp (HTTP) - ! Needs authentication";

test("Linear connected stays connected when another connector needs authentication", () => {
  const output = ["linear: https://mcp.linear.app/mcp (HTTP) - ✔ Connected", slack].join("\n");
  expect(readLinearMcp(output)).toEqual({ connected: true, detail: "Linear MCP is connected" });
});

test("claude.ai Linear is recognized on its own entry", () => {
  const output = ["claude.ai Linear: https://mcp.linear.app/mcp (HTTP) - ✔ Connected", slack].join(
    "\n",
  );
  expect(readLinearMcp(output)).toEqual({ connected: true, detail: "Linear MCP is connected" });
});

test("Linear missing, disabled, failed, or needing authentication are distinct", () => {
  expect(readLinearMcp(slack).detail).toBe("Linear MCP is not connected");
  expect(readLinearMcp("linear: https://mcp.linear.app/mcp (HTTP) - ✗ Disabled").detail).toBe(
    "Linear MCP is disabled",
  );
  expect(
    readLinearMcp("linear: https://mcp.linear.app/mcp (HTTP) - ✗ Failed to connect").detail,
  ).toBe("Linear MCP failed");
  expect(
    readLinearMcp("claude.ai Linear: https://mcp.linear.app/mcp (HTTP) - ! Needs authentication")
      .detail,
  ).toBe("Linear MCP needs authentication");
});
