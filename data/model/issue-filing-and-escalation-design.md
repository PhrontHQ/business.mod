# Issue filing and escalation: design rationale

Status: agreed and implemented (business.mod `Issue`, `IssueEscalation`, `Pillar` on `main`).
Scope: business.mod `Issue`, `IssueEscalation`, `Pillar`; mod `Organization`, `OrganizationGoverningStructure`.

## Terms

| Term | Meaning in the model |
| --- | --- |
| Issue type | An `Issue` with `isType: true`, used as the `type` of other issues (e.g. "Slip and fall", "Machine fault") |
| Governing structure | An `OrganizationGoverningStructure`, e.g. a Control Center (TCC, ZCC, DCC, MCC, PCC, BCC) |
| Governed organizations | `OrganizationGoverningStructure.governedOrganizations`: the organization nodes a structure governs. Usually one; Final MCC governs Final Maintenance, Trim and Chassis |
| Pillar | An `Organization` whose `parent` is its governing structure (Safety, Quality, Throughput Management…) |

## 1. Where an issue happened: `originatingOrganization` (stored)

`Issue.originatingOrganization` is the organization node where the issue happened, as fine as the source knows it (a team, line, station or workstation). It is a fact and never changes.

Why it's stored rather than derived from something else:

- **Not the assignee:** an issue escalated to a ZCC, or assigned to someone from Final Maintenance, still happened on Team 1's line.
- **Not a pillar:** a pillar can't say where the issue happened.
  - Final MCC's pillars cover Trim and Chassis, so filing a fault on a pillar loses which department it came from, which the MCC board's department columns need.
  - The pillar handling an issue changes on escalation; where it happened doesn't.
  - Control centers stop at team level; the source gives lines and stations.
  - Some nodes have no governing structure, or the pillar isn't active.

It has no inverse on `Organization`: mod can't depend on Issue, and a busy node would hold every issue. Query issues by `originatingOrganization` (searchable, indexed).

## 2. Routing lives on pillars, not on issues

`Issue` is generic and has no pillar property. Instead, each pillar declares the issue types it handles:

- `Pillar.ownIssueTypes` (stored) and `Pillar.issueTypes` (derived, merged along the pillar's type chain), usually set on pillar prototypes.
- `Pillar.handlesIssueType(anIssueType)`: the issue type is, or specializes, one of `issueTypes`.
- `Pillar.handlesIssue(anIssue)`: also checks the issue happened in, or below, one of its structure's governed organizations.

This matches how other trackers work: the issue carries its classification (Jira issue type, ServiceNow category), and routing is configured on the receiving side (Jira components with a lead, ServiceNow assignment rules). The FPS+ API's `fpsPillarType` is mapped at import time to an issue type routed to that pillar.

**Reclassifying:** changing an issue's type moves it to the matching pillar. For an issue type that can belong to several pillars (e.g. "Missing parts"), define sibling sub-types ("Missing parts (Quality)", "Missing parts (Delivery)") under a parent that holds the roles, possible values and resolution method. Moving between siblings then only changes routing.

## 3. Where it's filed: `originatingGoverningStructure` (derived)

An organization node can have several governing structures (Trim: Trim DCC and Final MCC). The originating governing structure is still single, because it's derived from **where the issue happened and its issue type together**.

Algorithm, starting at `originatingOrganization` and walking up the organization tree; at each node:

1. Take the structures governing that node (`governingStructures`, possibly several).
2. Keep those that have a pillar handling the issue's type.
3. Exactly one left: that's the originating governing structure. None: move up to the parent node.

The closest node wins: an issue is filed at the lowest level that handles its type, and escalation moves it up from there.

Example: two issues at a station under Team 1, in Trim (governed by Trim DCC and Final MCC).

| Node walked | Governing structures | Slip and fall | Machine fault |
| --- | --- | --- | --- |
| Station | none | continue | continue |
| Team 1 | Team 1 TCC | TCC's Safety pillar handles it: **Team 1 TCC** | no TCC pillar handles it: continue |
| Zone | ZCC | | none: continue |
| Trim | Trim DCC, Final MCC | | only Final MCC's MTTR & MTBF pillar handles it: **Final MCC** |

## 4. What guarantees a single result

Step 3 relies on a Pillar validation rule, `issueTypesDontOverlap`:

> No issue type is handled by pillars of two governing structures that govern a shared organization (including an issue type and one of its sub-types).

So Trim DCC and Final MCC can't both handle "Machine fault". This follows the domain split given by the plant:

- **DCC:** tracks the daily production impact of maintenance (downtime, pacing loss, containment) through its Maintenance pillar's KPIs.
- **MCC:** governs technical maintenance performance and reliability, so it owns machine-fault issues.

The DCC sees a fault's impact on its board through its KPIs, not as an issue it owns (confirmed).

The rule compares each pillar with its `peerPillars`: its siblings, plus the pillars of every other structure governing one of the same organizations. Its derived `overlappingIssueTypes` lists what clashes. Those pillars must be fetched before the rule runs, or it passes without checking.

## 5. When nothing matches: unset, never guessed

If no structure up the tree handles the issue type, or if two do at the same node (data saved before the rule existed, or imported), `originatingGoverningStructure` is unset and a warning-severity rule (`originatingGoverningStructureFound`) reports it. Issues with no `originatingOrganization` aren't filed either, so imports must resolve the location. Returning "the structures governing the closest node" was rejected: at Trim it would return both the DCC and the MCC with no way to choose. An unset value flags a configuration gap instead of hiding it.

## 6. Why derived and not stored

Derived means it follows the configuration: reclassifying the issue, or changing which pillar handles which issue type, moves it. That's intended for corrections. Past measurements keep their stored values; a recalculation would count the issue under its new pillar.

Alternative recorded, not chosen: store it when the issue is created (using this derivation to fill it), so it stays fixed like `originatingOrganization`.

## 7. Where it is now: `governingStructure` (derived)

| Property | Value |
| --- | --- |
| `originatingGoverningStructure` | Where the issue is filed, from where it happened and its type. Doesn't change on escalation |
| `governingStructure` | The structure governing it now: the assignee if that's a governing structure (escalated), otherwise `originatingGoverningStructure` |

No "overseeing" plural list. **A board shows the issues whose `governingStructure` is itself or any structure below it** (confirmed), so a PCC board rolls up its DCCs', MCCs' and TCCs' issues. Optionally, a board can also include issues whose `originatingGoverningStructure` is itself, to keep escalated issues visible where they started.

## 8. Escalation path

- Assigning an issue to a governing structure is escalating, always through an `IssueEscalation` (a subclass of `IssueRoleAssignment` with reason, escalatedBy, outcome, failureReason).
- One Assignee at a time: a Person or a governing structure.
- Each structure in the path must be a valid next step from the previous one (`isValidEscalationStep`): an ancestor, a descendant, or a peer governing one of the same organizations (Trim DCC → Final MCC, both governing Trim). People assigned in between are skipped.
- Escalating to a person goes up the previous assignee's management chain (employment positions).
- After a structure arbitrates, assigning back to a person is a plain `IssueRoleAssignment`.

## 9. Implementation notes

- Derived properties are declared with `isDerived: true`; a `definition` (FRB expression) is used where FRB can express it.
- `originatingGoverningStructure` and `governingStructure` walk the organization tree and test the assignee's class, so they're implemented in code (`isDerived: true`, no `definition`).
- Type-chain merges (`typeChain`, `assignableRoles`, `issueTypes`) can become definitions once `traverse{}` is merged.
- Method arguments follow mod's naming style: `anIssueType`, `anIssue`, `anOrganization`.

## Decided

- DCCs see machine faults only through their KPIs; the MCC owns them as issues (section 4).
- Boards include the issues governed by the structures below them (section 7).

## Open

1. mod: setting `definition` on a PropertyDescriptor should set `isDerived` to true automatically.
