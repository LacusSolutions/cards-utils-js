# Agent Documentation

This directory contains persistent architecture, domain, API, testing, preset, and development context for coding agents working on `cards-utils`. It is intentionally split into focused files so agents can load only what they need.

## How Agents Should Use This Documentation

1. Read the root `AGENTS.md` before making any change.
2. Consult the relevant topic files below before modifying code or tests:
   - Changing core behavior or relationships: [architecture.md](./architecture.md), [domain-model.md](./domain-model.md), [decisions.md](./decisions.md)
   - Adding or changing public APIs: [api-design.md](./api-design.md), [domain-model.md](./domain-model.md)
   - Adding tests or changing coverage: [testing.md](./testing.md)
   - Adding/editing presets: [presets.md](./presets.md)
   - Development workflow or conventions: [development.md](./development.md)
3. After implementation, update the affected documents and `AGENTS.md` when public behavior, architecture, conventions, or testing strategy changes.

## Document Index

- [architecture.md](./architecture.md) — module boundaries, composition, responsibilities, and dependency direction.
- [domain-model.md](./domain-model.md) — domain terminology, card/deck/collection lifecycle, identity, ownership, duplicate policies, invariants.
- [api-design.md](./api-design.md) — public API conventions, mutation conventions, generic design, configuration, error handling.
- [decisions.md](./decisions.md) — architectural decision records (context, decision, alternatives, rationale, consequences).
- [testing.md](./testing.md) — Bun Test usage, Better Specs structure, deterministic testing, coverage commands and expectations.
- [presets.md](./presets.md) — preset architecture, documented compositions, regional variants, and extension checklist.
- [development.md](./development.md) — workflow, source conventions, dependency policy, validation checklist, documentation maintenance.

## Maintenance Rules

- Documentation must describe the implemented code, not planned features.
- Keep examples and method names synchronized with `src/` and `tests/`.
- Record important new decisions in `decisions.md` with rationale and trade-offs.
- Test documentation must list the actual commands supported by the current tooling.
