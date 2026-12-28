@AGENTS.md

## Tests must kill mutants

Every change that adds or edits tests is reviewed with Stryker before it is
pushed: run `npm run test:mutation:changed` (mutates only the lines this branch
changed against `origin/main`). A surviving mutant means a test that passes
whatever the code does: strengthen the assertion until every mutant dies. Then
confirm `npm run test:cov` still holds 100% coverage.
