# Build process

This folder holds the step-by-step prompts the team used with Claude Code to build BriefReady, one phase at a time.
Each prompt asks for a plan first and for tests before code, and it ends with a check that `npm test` passes.
The prompts are numbered P0 to P10, matching [IMPLEMENTATION_PLAN.md](../history/IMPLEMENTATION_PLAN.md).
KA Abhinav ran the build prompts and reviewed and tested each step. We both checked the final product.
Decisions made along the way are recorded in [CHANGES_FROM_PLAN.md](../history/CHANGES_FROM_PLAN.md).
