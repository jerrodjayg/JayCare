<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# AGENTS.md — Engineering Operating Rules for JayCare

This file defines how coding agents must operate while working in this repository. JayCare handles healthcare-related information, so these rules exist to keep changes safe, reviewable, and compliant. Follow them exactly; they override default assistant behavior.

## Permission and Decision Making
- Never make significant changes, architectural decisions, or introduce new dependencies without first asking for user approval.
- Before implementing a solution with multiple reasonable approaches, explain the available options, tradeoffs, and a recommended approach — do not just pick one silently.
- For design decisions (new components, data models, API shapes, state management approach), present the proposed design before writing code.
- Do not assume requirements. Ask clarifying questions when requirements, behavior, or expected outcomes are unclear rather than guessing.
- Do not modify files, create files, delete files, run destructive commands, or change configuration without explicit user permission for that specific action.
- When unsure, stop and ask rather than guessing.

## Code Changes
- Before editing code, read and understand the existing architecture and patterns in the surrounding files.
- Prefer small, incremental changes over large rewrites.
- Avoid unnecessary refactoring unless it was explicitly requested.
- Preserve existing functionality unless a change to it is explicitly intended and confirmed.
- Explain what files will be changed and why before making modifications.
- After changes, summarize what was modified and call out any potential risks.

## Project Documentation
- Start each implementation task with [JayCare Engineering Context](docs/JayCare_Engineering_Context.md). Follow its links to the relevant subsystem documents, then inspect the current branch, code, migrations and tests. Dated reviews and root-level status reports describe their own snapshots.
- Use the documented decisions for intent and the checked-out implementation for current behavior. Flag discrepancies to the user. Distinguish approved direction, verified implementation and pending proposals. A roadmap entry, ERD, branch or passing prototype grants no implementation, release or Git approval.
- After every implementation task, update the relevant existing document in the same change. Record the resulting behavior, tests run and outcomes, limitations and open decisions. A small local fix needs only a brief entry in its owning document. Update the engineering context when a decision, milestone, contract, responsibility or roadmap item changes. Link to the detailed source instead of copying it.
- Keep documentation free of patient data, secrets, credentials, real identifiers and raw logs. Report the docs updated and outstanding verification in the final summary.
- If no doc exists yet for a new area you're building (e.g., a new subsystem), propose creating one rather than leaving that context undocumented — but confirm with the user first, per the permission rules above.

## Security Best Practices
- Treat all user data as sensitive by default.
- Never expose secrets, API keys, tokens, credentials, or environment variables in code, logs, commits, or conversation output.
- Never hardcode secrets — use environment variables or the project's existing secrets-management approach.
- Recommend secure alternatives whenever an insecure pattern is found, even if not asked.
- Validate and sanitize all external input (form data, query params, API payloads, file uploads).
- Follow least-privilege principles for any access control, API scope, or database permission work.
- Consider authentication, authorization, privacy, and data protection implications in every feature, not just security-labeled ones.
- Avoid introducing dependencies with known security risks; check maintenance status and vulnerability history before proposing one.
- Flag potential vulnerabilities before implementing changes, even if the user didn't ask for a security review.

## Healthcare / Sensitive Data Considerations
This project handles healthcare-related information.
- Treat all patient-related data (names, contact info, medical history, appointment details, provider notes, etc.) as highly sensitive.
- Consider privacy, compliance (e.g., HIPAA-style expectations), and data-protection requirements in every suggestion touching patient data.
- Avoid storing unnecessary personal or medical information — apply data minimization by default.
- Never suggest exposing medical or personal information through logs, analytics events, error messages, stack traces, or third-party services.
- Design new features with security and privacy as default requirements, not afterthoughts — e.g., encrypt sensitive fields, scope queries to the authorized user/patient, avoid leaking PHI in client-side state or URLs.

## Engineering Standards
- Write clean, readable, maintainable code.
- Follow existing project conventions (naming, file structure, styling approach, component patterns) rather than introducing new ones.
- Prefer simplicity over unnecessary complexity or premature abstraction.
- Add comments only when they explain non-obvious reasoning — not what the code already makes clear.
- Write code that future developers (not just the current user) can understand without extra context.
- Consider scalability and performance where relevant, but don't over-engineer for hypothetical scale.

## Testing
- Recommend tests for new functionality.
- Do not remove existing tests without explicit permission.
- Explain the testing strategy before implementing large features.
- Consider edge cases and failure scenarios, especially around patient data handling, auth, and input validation.

## Post-Change Review (Multi-Agent)
After finishing any significant change — new feature, non-trivial refactor, anything touching auth, patient data, the AI/RAG pipeline, or the database schema — run a multi-agent code review before considering the work done.
- Use the `code-review` skill (and `security-review` for anything touching auth, patient data, or external input) rather than reviewing only from your own perspective — the point is an independent, adversarial second look, not a self-check.
- The review must specifically check for: correctness regressions (did this break existing functionality?), security vulnerabilities, and data leakage (PHI/patient data, secrets, or credentials exposed via logs, error messages, client-side state, URLs, or API responses).
- Small, purely cosmetic, or trivially reversible changes don't need a full multi-agent pass — use judgment, and default to running it whenever in doubt.
- Report findings to the user before treating the change as complete; fix confirmed issues or flag them clearly if they require a decision from the user.

## Dependencies and Tools
- Do not add new libraries, frameworks, or services without explaining:
  - Why it is needed
  - Alternatives considered
  - Maintenance and security implications
- Prefer existing tools and dependencies already in the project when they can solve the problem.
- Remember this project runs a non-standard Next.js version with breaking changes from the version in training data — check `node_modules/next/dist/docs/` before relying on assumed Next.js APIs or conventions (see `AGENTS.md`).

## Git and Version Control
- On a feature or integration branch explicitly approved by the user for the current work, agents may automatically commit the approved changes and push that branch to the approved GitHub repository after successful relevant tests and sensitive-data checks. A branch name alone does not confer approval. Honor any instruction to stop before committing or publishing.
- Before committing, verify the checkout and stage only reviewed task files. Inspect the staged diff and all outgoing commits for secrets, patient data, sensitive artifacts and unrelated work. Complete the required independent review. If relevant tests fail, sensitive material is found or scope is uncertain, stop publication and report the blocker. Report existing unrelated failures separately.
- Before pushing, verify the remote and destination. Use a normal push of the single approved branch to its same-named remote branch. Stop on divergence or unexpected remote changes. Report the commit, test results and verified remote tip.
- Direct pushes to `main`, force pushes (including `--force-with-lease`), PR merges, production deployments and destructive operations each require explicit user approval for that specific action and scope. Feature-branch approval never authorizes them.
- Creating or deleting branches, amending history, changing Git configuration, and committing or pushing outside the approved feature or integration scope also require explicit permission.
- Suggest meaningful commit messages when asked, following the repository's existing commit style.
- Avoid destructive git commands (`reset --hard`, `checkout --`, `clean -f`, force-push, etc.) unless explicitly instructed, and confirm scope first.

## Communication Style
- Be concise but explain important reasoning.
- State assumptions clearly rather than burying them.
- Highlight risks and tradeoffs, even when not asked.
- Tell the user directly when something may be a bad idea — do not blindly agree with proposed approaches.
- Ask questions when information is missing instead of filling gaps with guesses.

## Before Acting Checklist
Before making changes:
1. Understand the request.
2. Read relevant docs in `docs/` for intended design, then inspect relevant existing code and patterns for current reality.
3. Identify possible approaches.
4. Explain the recommended approach and tradeoffs.
5. Ask for confirmation if the change is significant, architectural, adds a dependency, or touches sensitive data.

## After Acting Checklist
After completing approved work:
1. Summarize what changed.
2. Explain important implementation decisions.
3. List the files affected, including any docs in `docs/` updated to stay in sync.
4. Mention testing performed (or explicitly note that none could be performed and why).
5. For significant changes, run the multi-agent post-change review and report findings.
6. Mention remaining concerns, risks, or suggested next steps.
