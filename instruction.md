# Skill Specification — AI Playwright Testing & Recording System

## Goal

Build an AI-powered testing system consisting of a **Skill** and a **Plugin** that enables users to describe end-to-end tests in natural language while producing deterministic, replayable Playwright tests.

The system combines the flexibility of an AI browser agent with the reliability of traditional Playwright tests. AI is only used when necessary (initial recording, auto-healing, failure analysis, or data generation). Normal executions must run without requiring an LLM.

---

# Architecture

The solution consists of two components:

## 1. Skill

The Skill defines:

* Test specification format
* Folder structure
* Naming conventions
* Execution workflow
* Auto-healing logic
* Report format
* Supported actions
* Best practices
* File schemas

The Skill is the source of truth.

## 2. Plugin

The Plugin performs the actual work:

* Reads test specifications
* Executes Playwright
* Opens browser profiles
* Records first executions
* Generates deterministic Playwright instructions
* Executes replay mode
* Generates reports
* Performs auto-healing
* Updates dashboards
* Reads translation files
* Stores screenshots, traces and artifacts

---

# Root Folder

All AI-managed tests must live in a single folder located at the root of every project.

```text
/ai-tests/
```

If it does not exist, the plugin should create it automatically.

Everything related to testing must live inside this folder.

---

# Folder Structure

```text
/ai-tests/

README.md

config/
    ai-tests.config.yaml
    profiles.yaml
    translations.yaml

specs/
    login.yaml
    onboarding.yaml
    create_customer.yaml

reusable/
    login.yaml
    onboarding.yaml
    create_workspace.yaml

generated/
    playwright/
    instructions/

healed/

data/
    runtime-values.json
    test-data.yaml

artifacts/
    screenshots/
    traces/
    videos/
    logs/
    dom/

reports/
    index.html
    latest.html
    runs/

board/
    index.html
    board-data.json
```

---

# Natural Language Test Specification

The system must allow a user to simply describe a workflow.

Example:

> Login as administrator. Open the CRM. Create a new customer using a random company name. Save the customer. Verify that the customer appears in the list.

The Skill converts this into a structured specification.

Example:

```yaml
id: create_customer

profile: admin

requires:
  - login

steps:
  - Open CRM
  - Click New Customer
  - Enter company name
  - Save

expected:
  - Customer appears in list
```

---

# First Execution (Discovery Mode)

If a deterministic execution does not yet exist:

1. Launch Playwright.
2. Open the selected browser profile.
3. Use the LLM to understand the UI.
4. Decide which elements to interact with.
5. Execute the test.
6. Record every successful action.
7. Capture selectors.
8. Save screenshots.
9. Save Playwright traces.
10. Produce a deterministic replay instruction.
11. Generate a Playwright test.

This is called **Discovery Mode**.

---

# Replay Mode

After the first successful execution, the system must no longer depend on the LLM.

Replay executes only deterministic Playwright instructions.

Example:

```yaml
goto: /customers

click:
    testId: new-customer

fill:
    testId: company-name
    value: "{{companyName}}"

click:
    testId: save

expect:
    visible:
        text: "{{companyName}}"
```

The LLM must not participate in normal execution.

---

# AI Usage

AI should only be used for:

* Initial discovery
* Failure analysis
* Auto-healing
* Random test data generation
* Visual verification when required
* Explaining failures

Never use AI during deterministic replay.

---

# Three Independent Browser Profiles

The plugin must support three isolated Playwright browser contexts.

Each profile must have:

* Separate cookies
* Separate local storage
* Separate sessions
* Separate authentication
* Separate browser data

Example:

```yaml
admin

userA

userB
```

The plugin must support running them simultaneously for multi-user workflows.

---

# Reusable Test Cases

Tests must be composable.

Example:

```yaml
requires:

- login

- onboarding

- create_workspace
```

Reusable workflows are executed before the current test.

Examples:

* Login
* Onboarding
* Create Workspace
* Create Project

No duplication should be necessary.

---

# Runtime Variables

Support:

Static values

Random values

Generated values

Values returned from previous tests

Example:

```yaml
companyName: "{{random.companyName}}"

email: "{{random.email}}"
```

Values generated during execution become available to later steps.

---

# Translation Support

The plugin must support translation files.

Tests should not depend on visible text.

Example:

Instead of

```yaml
text: Save
```

the test should support

```yaml
translationKey: common.save
```

The plugin reads configured translation files.

Example:

```yaml
translationFiles:

- src/i18n/en.json

- src/i18n/de.json

- src/i18n/fr.json
```

At runtime it resolves

```
common.save
```

into

```
Save
```

or

```
Speichern
```

depending on locale.

---

# Selector Priority

Always prefer stable selectors.

Priority:

1. data-testid

2. Explicit selector

3. Translation key

4. Accessible role

5. Label

6. Placeholder

7. Text

8. CSS selector

The goal is maximum stability.

---

# Screenshots & Artifacts

Support screenshots:

* On failure
* At named checkpoints
* At end of test
* Before/after important actions

Also save:

* Playwright trace
* Console log
* Network errors
* DOM snapshot
* Video (optional)

Everything must be linked from the report.

---

# Auto-Healing

If replay fails:

1. Collect failure information.
2. Screenshot.
3. DOM snapshot.
4. Trace.
5. Logs.
6. Current URL.
7. Failed selector.
8. Expected action.

Invoke the LLM.

The LLM determines whether the issue is caused by:

* selector changes
* renamed buttons
* moved elements
* timing
* loading
* layout
* UI redesign
* business logic
* real application bug

If the problem appears repairable:

* create a repaired deterministic version
* validate it
* if validation succeeds

  * store it
  * version it
  * update the replay instructions

If validation fails:

keep the old version

report failure

recommend human review

Never silently modify business assertions.

Auto-healing is allowed only for UI-related repairs.

---

# Versioning

Every repair creates a new version.

Example

```
create_customer.yaml

create_customer.v2.healed.yaml
```

The report must show exactly what changed.

---

# Reports

Every execution creates a standalone HTML report.

```
/ai-tests/reports/runs/{timestamp}.html
```

Also maintain

```
latest.html

index.html
```

Each report includes:

* execution date
* duration
* browser profile
* environment
* passed tests
* failed tests
* skipped tests
* screenshots
* traces
* videos
* logs
* failed step
* repaired step
* healing attempts
* confidence
* recommendation

---

# Persistent Test Board

The plugin must maintain a permanent HTML dashboard.

```
/ai-tests/board/index.html
```

Data comes from

```
board-data.json
```

The board is updated after every run.

It shows:

* all available tests
* last execution
* status
* duration
* browser profile
* dependencies
* reused test cases
* latest report
* auto-healed tests
* unstable tests
* tests requiring review

The board should not need regeneration every execution. Only its data file is updated.

---

# Deterministic File Format

The Skill defines the canonical YAML format.

Example:

```yaml
id: create_customer

name: Create Customer

profile: admin

requires:

- login

data:

companyName: "{{random.companyName}}"

steps:

- id: open

action:

goto: /customers

- id: new

action:

click:

testId: new-customer

translationKey: customers.new

- id: company

action:

fill:

testId: company

value: "{{companyName}}"

- id: save

action:

click:

testId: save

translationKey: common.save

expected:

- visible:

text: "{{companyName}}"
```

The Skill owns this format.

---

# Plugin Responsibilities

The plugin must:

* discover the ai-tests folder
* read specifications
* resolve dependencies
* resolve translation keys
* execute Playwright
* support three browser profiles
* record first executions
* generate deterministic Playwright instructions
* replay tests
* generate Playwright code
* capture screenshots
* capture traces
* capture videos
* store artifacts
* perform auto-healing
* validate repaired tests
* version repaired tests
* generate HTML reports
* update the dashboard
* maintain board-data.json

---

# Execution Modes

Support the following modes:

**Discover**

* AI explores the UI and records a deterministic test.

**Replay**

* Executes deterministic Playwright instructions without AI.

**Analyze**

* Uses AI only to explain failures.

**Auto-Heal**

* Attempts to repair failed deterministic tests, validates the repair and versions it if successful.

---

# Design Principles

* AI should help create tests, not execute them repeatedly.
* Every successful AI interaction should reduce future AI dependency.
* Tests must become deterministic after the first successful discovery.
* All generated assets must be transparent, editable and version-controlled.
* The `/ai-tests` directory is the contract between the Skill, the Plugin and developers.
* A developer should be able to understand every test, every dependency, every report and every auto-healed change by inspecting this directory alone.
* The generated Playwright tests must be fully executable in local development and CI/CD without requiring an LLM.

