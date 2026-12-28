import { Link } from "react-router-dom";

export function LearningPage() {
  return (
    <div className="learning-page">
      <div className="learning-wrap">
        <Link to="/workspaces" className="learning-back">
          ← Back to workspaces
        </Link>
        <h1>FDE Learning Path</h1>
        <p className="learning-sub">
          Six free courses on{" "}
          <a href="https://academy.claude.com" target="_blank" rel="noopener noreferrer">
            academy.claude.com
          </a>{" "}
          (sign in with Gmail), taken in order, each followed by a small build so the material
          sticks. The delivery and enterprise-adoption material isn't public — that part is taught
          directly, lesson by lesson.
        </p>

        <figure className="learning-figure">
          <svg
            viewBox="0 0 760 860"
            role="img"
            aria-label="Flowchart: AI Fluency, then Building with the Claude API with a chatbot practice branch, then Introduction to MCP with a data-source practice branch, then Introduction to Agent Skills, then Claude Code 101, then Claude Code in Action with an own-project practice branch, joined by a separately-taught Delivery and Enterprise Adoption track, ending at FDE ready."
          >
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
              </marker>
            </defs>

            <rect x="80" y="10" width="300" height="46" rx="23" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <text x="230" y="38" textAnchor="middle" fontSize="13.5" fontWeight="600">
              Start: create a free account
            </text>

            <line x1="230" y1="56" x2="230" y2="88" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="88" width="300" height="56" rx="10" fill="var(--selected-bg)" stroke="var(--primary)" strokeWidth="1.5" />
            <text x="230" y="112" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              1 · AI Fluency
            </text>
            <text x="230" y="130" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              watch the videos, skip the quizzes
            </text>

            <line x1="230" y1="144" x2="230" y2="176" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="176" width="300" height="56" rx="10" fill="var(--selected-bg)" stroke="var(--primary)" strokeWidth="1.5" />
            <text x="230" y="200" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              2 · Building with the Claude API
            </text>
            <text x="230" y="218" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              watch the videos, skip the quizzes
            </text>

            <path d="M380,204 C 470,204 470,204 500,204" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#arrow)" />
            <rect x="500" y="176" width="200" height="56" rx="10" fill="var(--note-yellow)" stroke="var(--facilitator)" strokeWidth="1.5" />
            <text x="600" y="198" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="var(--ink)">
              Build
            </text>
            <text x="600" y="216" textAnchor="middle" fontSize="11" fill="var(--text-2)">
              simple chatbot that uses a tool
            </text>

            <line x1="230" y1="232" x2="230" y2="264" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="264" width="300" height="56" rx="10" fill="var(--selected-bg)" stroke="var(--primary)" strokeWidth="1.5" />
            <text x="230" y="288" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              3 · Introduction to Model Context Protocol
            </text>
            <text x="230" y="306" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              watch the videos, skip the quizzes
            </text>

            <path d="M380,292 C 470,292 470,292 500,292" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#arrow)" />
            <rect x="500" y="264" width="200" height="56" rx="10" fill="var(--note-yellow)" stroke="var(--facilitator)" strokeWidth="1.5" />
            <text x="600" y="286" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="var(--ink)">
              Build
            </text>
            <text x="600" y="304" textAnchor="middle" fontSize="11" fill="var(--text-2)">
              connect Claude to a small data source
            </text>

            <line x1="230" y1="320" x2="230" y2="352" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="352" width="300" height="56" rx="10" fill="var(--selected-bg)" stroke="var(--primary)" strokeWidth="1.5" />
            <text x="230" y="376" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              4 · Introduction to Agent Skills
            </text>
            <text x="230" y="394" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              watch the videos, skip the quizzes
            </text>

            <line x1="230" y1="408" x2="230" y2="440" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="440" width="300" height="56" rx="10" fill="var(--selected-bg)" stroke="var(--primary)" strokeWidth="1.5" />
            <text x="230" y="464" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              5 · Claude Code 101
            </text>
            <text x="230" y="482" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              watch the videos, skip the quizzes
            </text>

            <line x1="230" y1="496" x2="230" y2="528" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="528" width="300" height="56" rx="10" fill="var(--selected-bg)" stroke="var(--primary)" strokeWidth="1.5" />
            <text x="230" y="552" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              6 · Claude Code in Action
            </text>
            <text x="230" y="570" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              watch the videos, skip the quizzes
            </text>

            <path d="M380,556 C 470,556 470,556 500,556" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#arrow)" />
            <rect x="500" y="528" width="200" height="56" rx="10" fill="var(--note-yellow)" stroke="var(--facilitator)" strokeWidth="1.5" />
            <text x="600" y="550" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="var(--ink)">
              Build
            </text>
            <text x="600" y="568" textAnchor="middle" fontSize="11" fill="var(--text-2)">
              use it on one of your own projects
            </text>

            <line x1="230" y1="584" x2="230" y2="616" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="660" width="300" height="70" rx="10" fill="var(--note-blue)" stroke="var(--primary)" strokeWidth="1.5" />
            <text x="230" y="684" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              Delivery &amp; enterprise adoption
            </text>
            <text x="230" y="702" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              not public — taught directly, lesson by lesson
            </text>
            <text x="230" y="718" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              (start alongside course 1, in parallel)
            </text>

            <path d="M230,616 L230,762" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <line x1="230" y1="762" x2="230" y2="794" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#arrow)" />

            <rect x="80" y="794" width="300" height="56" rx="10" fill="var(--note-green)" stroke="#2f8f5b" strokeWidth="1.5" />
            <text x="230" y="818" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--ink)">
              FDE-ready
            </text>
            <text x="230" y="836" textAnchor="middle" fontSize="11.5" fill="var(--text-muted)">
              six courses done, three things built, delivery covered
            </text>
          </svg>
          <figcaption>
            Six Claude Academy courses in order (navy), a hands-on build after each course that has
            one (amber), and the partner-only delivery/enterprise track (blue) running alongside,
            all meeting at FDE-ready.
          </figcaption>
        </figure>

        <div className="learning-cards">
          <div className="learning-card">
            <h2>
              <span className="learning-tag course">Step 1</span>AI Fluency
            </h2>
            <p>
              Foundation course — how to think about working with Claude well. No build after this
              one; it sets up the vocabulary the rest of the path uses.
            </p>
          </div>

          <div className="learning-card">
            <h2>
              <span className="learning-tag course">Step 2</span>Building with the Claude API
            </h2>
            <p>Covers the Messages API, system prompts, and tool use.</p>
            <h2 className="learning-subheading">
              <span className="learning-tag practice">Practice</span>Build a simple chatbot that
              uses a tool
            </h2>
            <p>
              One tool is enough — a calculator, a lookup, anything with a schema and a real return
              value. The point is calling the API and handling a tool-use turn yourself, not the
              tool's usefulness.
            </p>
          </div>

          <div className="learning-card">
            <h2>
              <span className="learning-tag course">Step 3</span>Introduction to Model Context
              Protocol
            </h2>
            <p>What MCP is, how a server exposes tools and resources, how a client connects to one.</p>
            <h2 className="learning-subheading">
              <span className="learning-tag practice">Practice</span>Connect Claude to a small data
              source
            </h2>
            <p>
              A local file, a tiny SQLite database, or a single REST endpoint behind an MCP server —
              small enough to finish in an afternoon, real enough that the connection is doing
              actual work.
            </p>
          </div>

          <div className="learning-card">
            <h2>
              <span className="learning-tag course">Step 4</span>Introduction to Agent Skills
            </h2>
            <p>
              How a skill packages instructions for a recurring task so Claude follows them
              consistently. No build prescribed here — carry the idea into step 6.
            </p>
          </div>

          <div className="learning-card">
            <h2>
              <span className="learning-tag course">Step 5</span>Claude Code 101
            </h2>
            <p>The basics of the CLI: how it reads a repo, runs tools, and makes edits.</p>
          </div>

          <div className="learning-card">
            <h2>
              <span className="learning-tag course">Step 6</span>Claude Code in Action
            </h2>
            <p>Applied workflows — bigger tasks, multi-file changes, review loops.</p>
            <h2 className="learning-subheading">
              <span className="learning-tag practice">Practice</span>Use it on one of your own
              projects
            </h2>
            <p>
              Pick something real already on disk, not a toy repo made for the exercise — the
              workflow only teaches you something when the stakes (a real bug, a real deadline) are
              real too.
            </p>
          </div>

          <div className="learning-card">
            <h2>
              <span className="learning-tag partner">Partner-only</span>Delivery &amp; enterprise
              adoption
            </h2>
            <p>
              These topics aren't on the public academy, so they're covered directly instead —
              lesson by lesson, starting now with Lesson 1. This track runs in parallel with the
              academy courses above, not after them.
            </p>
          </div>
        </div>

        <p className="learning-footer">
          Order matters more than pace: finish a course's videos, skip its quiz, do the build if
          there is one, then move on. Academy access only needs a Gmail sign-in at
          academy.claude.com — search each title by name to find it.
        </p>
      </div>
    </div>
  );
}
