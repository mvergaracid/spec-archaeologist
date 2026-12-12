@AGENTS.md

## Claude Code specifics
- To try the plugin without npm: `claude --plugin-dir ./plugin` from a test repository.
- To try the package like a user: `npm pack`, then in the test repository
  `npx --package=<path>/spec-archaeologist-<version>.tgz spec-archaeologist init --tool claude`.
- Measure each case-study phase with
  `scripts/measure.sh ../atomic-crm-migration <phase> <development|measurement> "<prompt>"` and
  summarize with `npx spec-archaeologist costs` inside the workspace.
- Start or stop what a migration run needs (Supabase, edge functions, React :5173, Angular :4200)
  with `scripts/stack.sh ../atomic-crm-migration up|down|status|logs <piece>`.
- Models per subagent: cartographer Haiku, archaeologist Sonnet, verifier Opus, diagrammer Sonnet,
  rule-tester Sonnet, migration-planner Opus, migration-implementer Haiku.
