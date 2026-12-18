# AGENTS.md

This package is built on **mod**. Follow mod's conventions first:

**Read `node_modules/mod/AGENTS.md` before writing code, descriptors or seeds.**

They cover allocation and string building, naming (`anIssueType` arguments, "type" not "kind", `ownX` / `x`, `…TimeRange`, `…Type`), derived properties (`isDerived`, `definition`), structural links vs roles, validation rules, quantities, and seed conventions (readable `identifier`, UUIDv7 `uniqueId`).

## Package-specific notes

- Module paths to mod classes start with `mod/` (e.g. `mod/data/model/party/organization.mjson`); paths to this package's own files are package-relative.
- Don't declare inverses from mod classes into this package; extend the mod class here instead.
- <!-- Add conventions specific to this package below. -->

`CLAUDE.md` should contain a single line: `See AGENTS.md.`
