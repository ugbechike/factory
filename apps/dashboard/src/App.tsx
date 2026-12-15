import { useEffect, useState } from "react";
import { act, approveBatch, listProjects, loadProject, type ProjectState } from "./api.ts";
import { Detail } from "./Detail.tsx";

const STAGES = [
  "selected",
  "planning",
  "plan_review",
  "awaiting_approval",
  "implementation",
  "verification",
  "code_review",
  "resolve_findings",
  "awaiting_verification",
  "draft_pr",
  "pr_monitoring",
  "merged",
];

export function App() {
  const [projects, setProjects] = useState<{ projectId: string; root: string }[]>([]);
  const [projectId, setProjectId] = useState("");
  const [state, setState] = useState<ProjectState | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");

  async function refresh(id = projectId) {
    const listed = await listProjects();
    setProjects(listed.projects);
    const nextId = id || listed.projects[0]?.projectId || "";
    setProjectId(nextId);
    if (!nextId) return;
    const loaded = await loadProject(nextId);
    setState(loaded);
    setSelected(
      (current) =>
        current ||
        loaded.tickets.find((ticket) => ticket.attention)?.id ||
        loaded.tickets[0]?.id ||
        "",
    );
  }

  useEffect(() => {
    refresh().catch((reason: unknown) => setError(String(reason)));
    const timer = setInterval(() => refresh().catch(() => undefined), 2000);
    return () => clearInterval(timer);
  }, [projectId]);

  const ticket = state?.tickets.find((item) => item.id === selected);
  return (
    <main>
      <section>
        <h1>Needs you</h1>
        {error ? <p>{error}</p> : null}
        <label>
          Project{" "}
          <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
            {projects.map((project) => (
              <option key={project.projectId} value={project.projectId}>
                {project.root}
              </option>
            ))}
          </select>
        </label>
        {state?.tickets
          .filter(
            (item) =>
              item.attention ||
              item.stage === "awaiting_approval" ||
              item.stage === "awaiting_verification",
          )
          .map((item) => (
            <button className="ticket attention" key={item.id} onClick={() => setSelected(item.id)}>
              {item.id}: {item.attention?.detail || item.stage}
            </button>
          ))}
        {state?.proposal && !state.proposal.approved ? (
          <button
            onClick={() =>
              approveBatch(state.projectId, state.proposal?.id ?? "").then(() => refresh())
            }
          >
            Approve batch
          </button>
        ) : null}
        <Graph state={state} />
      </section>
      <section>
        <h2>Board</h2>
        {STAGES.map((stage) => (
          <div className="stage" key={stage}>
            <strong>{stage}</strong>
            {state?.tickets
              .filter((item) => item.stage === stage)
              .map((item) => (
                <button
                  className={item.id === selected ? "ticket active" : "ticket"}
                  key={item.id}
                  onClick={() => setSelected(item.id)}
                >
                  {item.paused ? "paused " : ""}
                  {item.title}
                </button>
              ))}
          </div>
        ))}
      </section>
      <Detail
        ticket={ticket}
        onAct={(action, body) => act(projectId, selected, action, body).then(() => refresh())}
      />
    </main>
  );
}

function Graph({ state }: { state: ProjectState | null }) {
  const items = state?.proposal?.items ?? [];
  if (!items.length) return <p>No dependency proposal yet.</p>;
  return (
    <div>
      <h2>Dependencies</h2>
      {state?.proposal?.models ? (
        <p>
          Models:{" "}
          {Object.entries(state.proposal.models)
            .map(([stage, model]) => `${stage} ${model}`)
            .join(", ")}
        </p>
      ) : null}
      {items.map((item) => (
        <p key={item.id}>
          {item.id} {item.kind}: {item.parentBranch} → {item.childBranch}, PR base {item.prBase}
        </p>
      ))}
    </div>
  );
}
