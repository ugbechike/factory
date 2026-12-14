import { useState } from "react";
import type { Ticket } from "./api.ts";

export function Detail({ ticket, onAct }: { ticket: Ticket | undefined; onAct: (action: string, body: Record<string, unknown>) => Promise<unknown> }) {
  const [tab, setTab] = useState<"overview" | "full">("overview");
  const [note, setNote] = useState("");
  if (!ticket) return <section><h2>Ticket</h2><p>Select a ticket.</p></section>;
  const plan = ticket.plans.at(-1);
  const reviewed = ticket.sessions.some((session) => session.role === "plan-reviewer");
  const duration = Object.values(ticket.metrics.stageDurationsMs).reduce((sum, value) => sum + value, 0);
  return (
    <section>
      <h2>{ticket.title}</h2>
      <p>{ticket.stage} · agent {ticket.agent.status} · repairs {ticket.repairLoops}</p>
      {ticket.attention ? <p className="attention">{ticket.attention.reason}: {ticket.attention.detail}</p> : null}
      {ticket.branchPlan ? <p>Parent {ticket.branchPlan.parentBranch}, child {ticket.branchPlan.childBranch}, PR base {ticket.branchPlan.prBase}</p> : null}
      <div className="tabs">
        <button className={tab === "overview" ? "on" : ""} onClick={() => setTab("overview")}>Overview</button>
        <button className={tab === "full" ? "on" : ""} onClick={() => setTab("full")}>Full plan</button>
      </div>
      {!reviewed || !plan ? <p>The plan stays hidden until independent review finishes.</p> : tab === "overview" ? <p>{plan.overview}</p> : <pre>{plan.full}</pre>}
      {plan?.overviewOverBudget ? <p>Overview is {plan.overviewWordCount} words.</p> : null}
      <h3>Findings</h3>
      {ticket.findings.map((finding) => <p key={finding.id}>{finding.severity}: {finding.summary} {finding.resolution ?? ""}</p>)}
      {ticket.verification ? <p>Verification {ticket.verification.passed ? "passed" : "failed"}: {ticket.verification.summary}</p> : null}
      {ticket.pr ? <p>PR #{ticket.pr.number} {ticket.pr.state} {ticket.pr.draft ? "draft" : ""} <a href={ticket.pr.url}>{ticket.pr.url}</a></p> : null}
      <p>Human interventions {ticket.metrics.humanInterventions}. Review cycles {ticket.metrics.reviewCycles}. Recorded stage time {Math.round(duration / 1000)}s.</p>
      <p>
        <button disabled={ticket.stage !== "awaiting_approval" || Boolean(ticket.attention)} onClick={() => onAct("approve", { revision: plan?.revision ?? 0 })}>Approve</button>
        <button onClick={() => onAct("revise", { note })}>Request revision</button>
        <button onClick={() => onAct(ticket.paused ? "resume" : "pause", {})}>{ticket.paused ? "Resume" : "Pause"}</button>
        <button disabled={ticket.stage !== "awaiting_verification"} onClick={() => onAct("verify", {})}>Verify</button>
      </p>
      <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Revision note" />
    </section>
  );
}
