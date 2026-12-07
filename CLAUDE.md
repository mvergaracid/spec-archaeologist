@AGENTS.md

## Claude Code specifics
- To try the plugin without npm: `claude --plugin-dir ./plugin` from a test repository.
- To try the package like a user: `npm pack`, then in the test repository
  `npx --package=<path>/spec-archaeologist-<version>.tgz spec-archaeologist init --tool claude`.
- Measure each case-study phase with
  `scripts/measure.sh ../atomic-crm-migration <phase> <development|measurement> "<prompt>"` and
  summarize with `npx spec-archaeologist costs` inside the workspace.
- Models per subagent: cartographer Haiku, archaeologist Sonnet, verifier Opus, diagrammer Sonnet,
  rule-tester Sonnet, migration-planner Opus, migration-implementer Haiku.
