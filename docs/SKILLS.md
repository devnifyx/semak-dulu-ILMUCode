# SKILLS.md: Agent skills for this project

Third-party skill packs the developer has chosen to use with AI coding assistants on SemakDulu. Each entry says what the pack does, how to install it, where it helps in [PLAN.md](PLAN.md), and where it conflicts with this project's rules.

> **Precedence: project rules win.** If a skill's instructions conflict with [AGENTS.md](AGENTS.md), [SECURITY.md](SECURITY.md) or [PLAN.md](PLAN.md), follow the project docs. Skills are general-purpose; these docs encode decisions specific to this project (commit window, no stored messages, rules-decide-AI-explains, ILMU budget).

Descriptions below are summarised from each repository's README, checked **28 Nov 2026**. All three are MIT-licensed.

## Install status

| Pack | Status | Where | Source version |
|---|---|---|---|
| **Ponytail** | ✅ Installed in this project (28 Nov 2026) | `.claude/skills/ponytail`, `ponytail-review`, `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help` | `DietrichGebert/ponytail` @ `ebd8654` (2026-11-22) |
| **UI UX Pro Max** | ✅ Installed in this project (28 Nov 2026) | `.claude/skills/ui-ux-pro-max` (without its `scripts/tests/`) | `nextlevelbuilder/ui-ux-pro-max-skill` @ `11ca2b3` (2026-11-27) |
| **Superpowers** | ⏳ Not installed. Use the plugin card in Claude Code (Anthropic Directory, publisher `obra`) | User-level plugin | — |

About the project installs:
- **Reviewed before installing:** Ponytail is prompt files only. UI UX Pro Max's Python scripts use only the standard library, make no network calls, run no shell commands, and write files only with `--persist` / `--preview` / `--output-dir`. A read-only search was tested and works.
- **Skills only, no plugin hooks.** Ponytail's band, board and automatic start-of-session activation come from its plugin hooks, which aren't installed. Its skills still trigger from their descriptions, or by asking for `ponytail-review` etc.
- **Vendored third-party code:** don't edit these folders. To update one, re-copy it from its repository at a newer commit after reviewing the change, and update this table.
- Each folder keeps its upstream `LICENSE` (MIT).
- New Claude Code sessions in this folder load them automatically. Whether ILMUcode reads `.claude/skills/`: Needs confirmation.

| Skill pack | Repository | What it's for | Best used in |
|---|---|---|---|
| **Superpowers** | [obra/superpowers](https://github.com/obra/superpowers) | A development process: brainstorm → plan → implement with TDD → review → finish branch | Build week, especially debugging, verifying and reviewing |
| **UI UX Pro Max** | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | UI/UX design intelligence: generates a design system (colours, typography, effects, anti-patterns, pre-delivery checklist) | Day 1 design tokens, Day 3 phone UI |
| **Ponytail** | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | Makes the agent write the minimum code needed, without cutting validation, security or accessibility; adds review and audit commands | All build days; `/ponytail-review` before commits, `/ponytail-audit` on Day 6 |

---

## 1. Superpowers (`obra/superpowers`)

**What it is:** a software development methodology built from composable skills that trigger automatically. The core workflow:
1. `brainstorming`: draw out intent and write a design
2. `using-git-worktrees`: isolated branch
3. `writing-plans`: 2–5 minute tasks
4. `subagent-driven-development` or `executing-plans`
5. `test-driven-development`: red/green/refactor
6. `requesting-code-review`
7. `finishing-a-development-branch`

It also includes `systematic-debugging`, `verification-before-completion` and `dispatching-parallel-agents`.

**Install (Claude Code):**

```text
/plugin install superpowers@claude-plugins-official
```

(Alternative per its README: `/plugin marketplace add obra/superpowers-marketplace`, then `/plugin install superpowers@superpowers-marketplace`.) Other agents (Codex, Cursor, Gemini CLI, OpenCode, …) have their own instructions in the repo README.

**How to use it here:**
- **Skip a fresh brainstorm.** The spec already exists: point it at [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md) and the day's tasks in [PLAN.md §5](PLAN.md#5-build-week-day-by-day).
- Prefer **`executing-plans`** (inline, one review at the end; the README calls it the cheapest) over `subagent-driven-development` for a one-week solo build.
- `systematic-debugging` and `verification-before-completion` fit our "evidence over claims" testing plan well.

**Conflicts and cautions:**
- **Commits:** its TDD loop commits after each task. That's fine only inside the **1–7 Dec** window, and AGENTS.md still says to commit only when the developer asks.
- **Test-first everywhere** goes further than [AGENTS.md §7](AGENTS.md#7-testing-requirements); our required test list is the minimum, and TDD is optional on top of it.
- **Cost:** long autonomous subagent runs use many tokens. In **ILMUcode** that spends the shared RM 20 credit ([PLAN.md §2](PLAN.md#ilmu-credit-budget-rm-2000-pay-as-you-go-from-the-organisers)).
- **Telemetry:** its optional visual companion loads a logo from the authors' website (version number only, per the README). Opt out with `SUPERPOWERS_DISABLE_TELEMETRY=1`.

---

## 2. UI UX Pro Max (`nextlevelbuilder/ui-ux-pro-max-skill`)

**What it is:** a design-intelligence skill with searchable UI styles, colour palettes, typography pairings, UX guidelines and industry reasoning rules (including Banking, Fintech and Cybersecurity categories). Its **Design System Generator** outputs a pattern, style, colours, typography, effects, anti-patterns and a pre-delivery checklist. It has stack-specific guidance for Next.js and React. It needs **Python 3** (standard library only; per the README it installs nothing and makes no network calls). Python 3.14 is already on this Mac.

**Install (Claude Code), either:**

```text
/plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
/plugin install ui-ux-pro-max@ui-ux-pro-max-skill
```

or the project-local CLI (`npm install -g ui-ux-pro-max-cli`, then `uipro init --ai claude` inside the project). The CLI adds files under `.claude/skills/`; decide whether to commit them (Needs confirmation).

**How to use it here:**
- Generate the design system **once** (Day 1 or the Phase 0 design prep, PLAN §4.4), e.g. a design-system search for "scam checker for elderly users, banking-trust, Malaysia", mentioning Next.js. Save the chosen tokens in the repo so later UI work stays consistent.
- Use its pre-delivery checklist on Day 3 before handing the app to the parents.

**Conflicts and cautions (our requirements win):**
- **Verdict colours are fixed:** red / amber / **grey** for `tiada_tanda`, never green ([docs/REQUIREMENTS.md §6.4](docs/REQUIREMENTS.md#64-verdict-mapping)). Always colour + icon + word.
- **Readability over style:** our users are older adults. Base font ≥ 18 px and large tap targets (FR-10, NFR-08) beat any style's defaults. Avoid heavy animation; respect reduced motion.
- **Emoji:** its checklist says "no emojis as icons". REQUIREMENTS FR-15 currently describes the feedback buttons as 👍/👎. Using SVG icons with BM labels satisfies both.
- **Styling stack:** it defaults to HTML + Tailwind, but this project uses **CSS Modules** (decided 28 Nov, PLAN §13 #23). Always pass `--stack nextjs` and translate any Tailwind classes it suggests into CSS Modules.

---

## 3. Ponytail (`DietrichGebert/ponytail`)

**What it is:** one always-on prompt that makes the agent climb a "ladder" before writing code:
1. Does this need to exist?
2. Is it already in the codebase?
3. Does the standard library do it?
4. Is there a native platform feature?
5. Is there an installed dependency?
6. Can it be one line?
7. Only then, write the minimum that works.

It never cuts trust-boundary validation, data-loss handling, security or accessibility, and leaves one small test for logic with branches, parsing, money or security. Commands:
- `/ponytail [lite|full|ultra|off]`
- `/ponytail-review`: review the diff, including the code it touches
- `/ponytail-audit`: whole repo, ranked
- `/ponytail-debt`: collects `shortcut:` comments
- `/ponytail-gain`

In Claude Code it also shows a **band** with task cost, tokens and test status.

**Install (Claude Code), as two separate prompts:**

```text
/plugin marketplace add DietrichGebert/ponytail
```
```text
/plugin install ponytail@ponytail
```

Other agents: copy its `AGENTS.md` or install `skills/ponytail/SKILL.md` (see the repo's `INSTALL.md`). Per its README, only install from `DietrichGebert/ponytail` on GitHub or `@dietrichgebert/ponytail` on npm.

**How to use it here:**
- Fits the plan's bias: platform APIs first (canvas resize, `fetch`, `crypto`, clipboard), few dependencies ([AGENTS.md §6](AGENTS.md#6-dependency-management)), and the cut list.
- Run **`/ponytail-review`** before each commit and **`/ponytail-audit`** in the Day 6 hardening review, alongside the [SECURITY.md §8](SECURITY.md#8-security-testing-requirements) checklist.
- `/ponytail-debt` on Day 7 turns deferred `shortcut:` comments into a list for the README "Limitations" section.

**Conflicts and cautions:**
- **Minimal tests vs. our list:** "one small test" isn't enough for the areas AGENTS.md §7 requires, such as the SSRF guard's blocked ranges and the redaction cases. Our list wins.
- **The board** stores session stats locally in `~/.config/ponytail/band/` (stays on this Mac).

---

## 4. Using them together

Superpowers (heavy process, test-first) and Ponytail (minimal code, minimal tests) pull in opposite directions. Recommended split for a one-week solo build:

| Situation | Use |
|---|---|
| Writing feature code | Ponytail's ladder; the tests AGENTS.md §7 requires |
| Debugging a failure | Superpowers `systematic-debugging` |
| Before saying something works | Superpowers `verification-before-completion` |
| Reviewing before a commit | `/ponytail-review` |
| Any UI work | UI UX Pro Max, within REQUIREMENTS FR-02/FR-10 |
| Day 6 hardening | `/ponytail-audit` + SECURITY.md §8 checklist |

If both packs are active and their advice clashes, follow AGENTS.md, then ask the developer.

## 5. Installation safety

- Skills and plugins run with your agent's permissions, and some register hooks. Read a pack's `SKILL.md` and hooks before installing, and install only from the repositories above.
- AI assistants must not install, update or remove skill packs unasked.
- Run the UI UX Pro Max scripts with `python3 -B` (no `__pycache__` in the repo) and never `--force` without the developer's OK.
- `.claude/skills/` is **git-ignored** (decided 28 Nov): the third-party skills stay on this machine and aren't part of the hackathon repo. To set them up on another machine, re-install from the sources in the [install status](#install-status) table.
