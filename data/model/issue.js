const { Montage } = require("mod/core/core");
const { DataObject } = require("mod/data/model/data-object");
const {
    assignableRolesAlongTypeChain,
    currentAssignmentsByRole,
    maximumOverlap,
} = require("mod/data/model/role-assignment");
const { OrganizationGoverningStructure } = require("mod/data/model/party/organization-governing-structure");
const { isValidEscalationStep, beginOf } = require("./issue-escalation");
const { Pillar } = require("./party/pillar");

/**
 * Something wrong that needs attention: a quality concern, an equipment
 * fault, a safety incident.
 *
 * Issue types are Issues used as types (isType), like quantity types:
 * Quality concern > EOL concern > "Door seal gap, LH front". An issue's type
 * is its issue type. business.mod seeds the root issue types,
 * manufacturing.mod and ford.mod their own, each with the values they need.
 *
 * Naming, as in PerformanceIndicator: ownX is what this issue declares and x
 * is the closest declaration along the type chain (ownPossibleSeverityValues /
 * possibleSeverityValues). A single value (severity) returns the value stored
 * on this issue (_x), else its type's.
 *
 * Lifetime: existenceTimeRange (from DataObject), from detection to
 * resolution, open-ended while unresolved. For a machine fault its length is
 * the downtime.
 *
 * Place: originatingOrganization, where it happened (a team, line or
 * station), as fine as the source knows it. Unlike the assignee, it doesn't
 * change when the issue is reassigned or escalated.
 *
 * Roles: issue types define them (ownAssignableRoles: Assignee, Reviewer,
 * Tester, Responsible party), merged along the type chain (assignableRoles);
 * issues record who held them and when (roleHolders). assignee and
 * responsibleParty are the current holders of the roles with those
 * identifiers. Same shape as Party's roles, through the same helpers
 * (mod/data/model/role-assignment).
 *
 * Filing and escalation: originatingGoverningStructure is where the issue is
 * filed, derived from where it happened and its type (the closest governing
 * structure with a pillar handling it). Escalating assigns the issue to a
 * governing structure (a control center, a review board), always with an
 * IssueEscalation; governingStructure is that assignee while escalated, else
 * originatingGoverningStructure. Each structure in the escalation path must be
 * above or below the previous one, or govern one of the same organizations
 * (escalationPathCoherent). After arbitration, the structure assigns it up,
 * down, or back to a person.
 *
 * Resolution: resolutionTasks, a plan usually created from a method template
 * (resolutionMethod, e.g. PDCA or 4D); currentResolutionPhase is the first
 * phase not completed. Status is read from these rather than stored:
 * assignment and escalation history from roleHolders, phases from the tasks'
 * execution time ranges, closure from the end of existenceTimeRange.
 *
 * @class Issue
 * @extends DataObject
 */
class Issue extends DataObject {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {string} on issue types: what it is */
            title: { value: undefined },
            /** @type {string} the source system's code, e.g. a fault code */
            code: { value: undefined },
            /** @type {Issue} the issue type */
            type: { value: undefined },
            /** @type {DataObject[]} what it's about: vehicle, part, machine, person */
            subjects: { value: undefined },
            /** @type {Task} the task being executed when it was raised */
            originatingTask: { value: undefined },
            /** @type {Organization} where it happened, as fine as known; doesn't change */
            originatingOrganization: { value: undefined },
            /** @type {Party} who reported it */
            reportingParty: { value: undefined },
            /** @type {string} how it was reported, a stable key */
            reportingChannel: { value: undefined },
            /** @type {Application} what it was reported with */
            reportingApplication: { value: undefined },
            /** @type {IssueAssignableRole[]} roles defined on this issue, usually an issue type */
            ownAssignableRoles: { value: undefined },
            /** @type {IssueRoleAssignment[]} full history */
            roleHolders: { value: undefined },
            /** @type {string[]} stable keys, most severe first */
            ownPossibleSeverityValues: { value: undefined },
            /** @type {string[]} stable keys, highest first */
            ownPossiblePriorityValues: { value: undefined },
            /** @type {string[]} stable keys, in workflow order */
            ownPossibleResolutionStatusValues: { value: undefined },
            /** @type {Task[]} top-level tasks of the resolution plan */
            resolutionTasks: { value: undefined },
            /** @type {DigitalAsset[]} */
            attachments: { value: undefined },
            /** @type {Message[]} */
            comments: { value: undefined },
        });
    }

    /**
     * First value set along the type chain, starting with this issue.
     * @private
     */
    _closestAlongTypeChain(propertyName, isSet = Issue._isSet) {
        const visitedIssues = new Set();
        let anIssue = this;
        while (anIssue && !visitedIssues.has(anIssue)) {
            visitedIssues.add(anIssue);
            const value = anIssue[propertyName];
            if (isSet(value)) return value;
            anIssue = anIssue.type;
        }
        return undefined;
    }

    /**
     * The value stored on this issue (_name), else its type's.
     * @private
     */
    _ownOrType(propertyName) {
        const own = this[`_${propertyName}`];
        if (own !== undefined && own !== null) return own;
        return this.type ? this.type[propertyName] : undefined;
    }

    /**
     * Issue types from this issue's type up to the root issue type.
     * @type {Issue[]}
     */
    get typeChain() {
        const visitedIssueTypes = new Set();
        let anIssueType = this.type;
        while (anIssueType && !visitedIssueTypes.has(anIssueType)) {
            visitedIssueTypes.add(anIssueType);
            anIssueType = anIssueType.type;
        }
        return Array.from(visitedIssueTypes);
    }

    /* ------------------------------------------------------------------ */
    /* Roles                                                               */
    /* ------------------------------------------------------------------ */

    /*
     * WARNING, as in Party: these read ownAssignableRoles and roleHolders as
     * they are; they must be fetched first (along the type chain for roles).
     */

    /**
     * ownAssignableRoles merged along the type chain, keyed by Role: a role
     * defined closer to this issue wins.
     * @type {IssueAssignableRole[]}
     */
    get assignableRoles() {
        return assignableRolesAlongTypeChain(this, "ownAssignableRoles");
    }

    /**
     * Current assignments by Role, sorted by ranking. "Current": the
     * assignment's existenceTimeRange contains DataObject's date.
     * @type {Map<Role, IssueRoleAssignment[]>}
     */
    get roleHoldersByRole() {
        return currentAssignmentsByRole(this.roleHolders, this.date || new Date());
    }

    /** @type {Map<Role, Party[]>} */
    get assigneesByRole() {
        const assigneesByRole = new Map();
        for (const [aRole, assignments] of this.roleHoldersByRole) {
            assigneesByRole.set(aRole, assignments.map((anAssignment) => anAssignment.assignee));
        }
        return assigneesByRole;
    }

    /**
     * Current holders of the Role with this identifier, sorted by ranking.
     * @param {string} anIdentifier e.g. "reviewer"
     * @returns {Party[]}
     */
    currentHoldersOfRoleWithIdentifier(anIdentifier) {
        for (const [aRole, assignees] of this.assigneesByRole) {
            if (aRole && aRole.identifier === anIdentifier) return assignees;
        }
        return Issue._emptyArray;
    }

    /** @type {Party|undefined} the current Assignee */
    get assignee() {
        return this.currentHoldersOfRoleWithIdentifier(Issue.assigneeRoleIdentifier)[0];
    }

    /** @type {Party|undefined} the current Responsible party: charged to and counted for */
    get responsibleParty() {
        return this.currentHoldersOfRoleWithIdentifier(Issue.responsiblePartyRoleIdentifier)[0];
    }

    /** @type {IssueEscalation[]} the escalation history, in order */
    get escalations() {
        const roleHolders = this.roleHolders;
        if (!roleHolders) return Issue._emptyArray;
        // filter() returns a new array, so sorting it in place is safe.
        return roleHolders
            .filter((anAssignment) => anAssignment.isEscalation)
            .sort((anAssignment, anotherAssignment) => beginOf(anAssignment) - beginOf(anotherAssignment));
    }

    /** @type {IssueEscalation|undefined} */
    get currentEscalation() {
        return this.escalations.find((anEscalation) => anEscalation.isCurrent);
    }

    /**
     * Where the issue is filed. Walking up from originatingOrganization, the
     * governing structure at the closest node that has a pillar handling this
     * issue's type. Unset if no structure up the tree handles it, or if two
     * structures at that node both do (Pillar's issueTypesDontOverlap rule
     * prevents that). Derived from where it happened and its type, so
     * reclassifying the issue moves it.
     * @type {OrganizationGoverningStructure|undefined}
     */
    get originatingGoverningStructure() {
        const anIssueType = this.type;
        if (this.isType || !anIssueType) return undefined;
        const visitedOrganizations = new Set();
        let anOrganization = this.originatingOrganization;
        while (anOrganization && !visitedOrganizations.has(anOrganization)) {
            visitedOrganizations.add(anOrganization);
            let found;
            for (const aGoverningStructure of anOrganization.governingStructures || Issue._emptyArray) {
                if (aGoverningStructure.isType || !Issue._hasPillarHandling(aGoverningStructure, anIssueType)) continue;
                if (found) return undefined;
                found = aGoverningStructure;
            }
            if (found) return found;
            anOrganization = anOrganization.parent;
        }
        return undefined;
    }

    /**
     * The governing structure handling the issue now: the assignee if it's a
     * governing structure (escalated), else originatingGoverningStructure.
     * A board shows the issues whose governingStructure is itself or a
     * structure below it.
     * @type {OrganizationGoverningStructure|undefined}
     */
    get governingStructure() {
        const anAssignee = this.assignee;
        if (anAssignee instanceof OrganizationGoverningStructure) return anAssignee;
        return this.originatingGoverningStructure;
    }

    /* ------------------------------------------------------------------ */
    /* Resolution                                                          */
    /* ------------------------------------------------------------------ */

    /** @type {Task} method template; this issue's, else its type's */
    get resolutionMethod() {
        return this._ownOrType("resolutionMethod");
    }
    set resolutionMethod(value) {
        this._resolutionMethod = value;
    }

    /**
     * The first phase of the first resolution task, in execution order, that
     * isn't completed.
     * @type {Task|undefined}
     */
    get currentResolutionPhase() {
        const resolutionTasks = this.resolutionTasks;
        const aPlan = resolutionTasks && resolutionTasks[0];
        const phases = aPlan && aPlan.subtasks;
        if (!phases || phases.length === 0) return undefined;
        let currentPhase;
        let currentPosition = Infinity;
        for (const aPhase of phases) {
            if (aPhase.isCompleted) continue;
            const aPosition = Issue._executionPosition(aPhase);
            if (!currentPhase || aPosition < currentPosition) {
                currentPhase = aPhase;
                currentPosition = aPosition;
            }
        }
        return currentPhase;
    }

    /* ------------------------------------------------------------------ */
    /* Closest declaration along the type chain                            */
    /* ------------------------------------------------------------------ */

    /** @type {string[]} */
    get possibleSeverityValues() {
        return this._closestAlongTypeChain("ownPossibleSeverityValues", Issue._isNonEmptyArray) || Issue._emptyArray;
    }

    /** @type {string[]} */
    get possiblePriorityValues() {
        return this._closestAlongTypeChain("ownPossiblePriorityValues", Issue._isNonEmptyArray) || Issue._emptyArray;
    }

    /** @type {string[]} */
    get possibleResolutionStatusValues() {
        return this._closestAlongTypeChain("ownPossibleResolutionStatusValues", Issue._isNonEmptyArray) || Issue._emptyArray;
    }

    /* ------------------------------------------------------------------ */
    /* This issue's value, else its type's                                 */
    /* ------------------------------------------------------------------ */

    /*
     * WARNING: same caveat as PerformanceIndicator's accessors: mod's
     * DataTrigger compares and reports what the getter returns, not _x, so
     * clearing an override reports the type's value as the new one, and saving
     * could store a looked-up value as this issue's own (proposal 6, § 6.12).
     */

    /** @type {string} a stable key */
    get severity() {
        return this._ownOrType("severity");
    }
    set severity(value) {
        this._severity = value;
    }

    /** @type {string} a stable key */
    get priority() {
        return this._ownOrType("priority");
    }
    set priority(value) {
        this._priority = value;
    }

    /** @type {string} a stable key */
    get resolutionStatus() {
        return this._ownOrType("resolutionStatus");
    }
    set resolutionStatus(value) {
        this._resolutionStatus = value;
    }

    /* ------------------------------------------------------------------ */
    /* Read by the validation rules' criteria                              */
    /* ------------------------------------------------------------------ */

    /**
     * Roles held by more parties at the same time than their
     * participantCardinalityRange allows, over the whole history.
     * @type {Role[]}
     */
    get overfilledRoles() {
        const roleHolders = this.roleHolders;
        if (!roleHolders) return Issue._emptyArray;
        const assignmentsByAssignableRole = new Map();
        for (const anAssignment of roleHolders) {
            const anAssignableRole = anAssignment.assignableRole;
            if (!anAssignableRole) continue;
            let assignments = assignmentsByAssignableRole.get(anAssignableRole);
            if (!assignments) {
                assignments = [];
                assignmentsByAssignableRole.set(anAssignableRole, assignments);
            }
            assignments.push(anAssignment);
        }
        const overfilledRoles = [];
        for (const [anAssignableRole, assignments] of assignmentsByAssignableRole) {
            if (maximumOverlap(assignments) > anAssignableRole.maximumParticipants) overfilledRoles.push(anAssignableRole.role);
        }
        return overfilledRoles;
    }

    /**
     * Each governing structure holding the Assignee role is a valid next step
     * from the previous one: above it, below it, or a peer governing one of
     * the same organizations (Trim DCC -> Final MCC, both governing Trim).
     * Assignments to people in between are skipped.
     * @type {boolean}
     */
    get isEscalationPathCoherent() {
        const roleHolders = this.roleHolders;
        if (!roleHolders) return true;
        const structureAssignments = roleHolders.filter((anAssignment) =>
            anAssignment.role &&
            anAssignment.role.identifier === Issue.assigneeRoleIdentifier &&
            anAssignment.assignee instanceof OrganizationGoverningStructure
        );
        // filter() returns a new array, so sorting it in place is safe.
        structureAssignments.sort((anAssignment, anotherAssignment) => beginOf(anAssignment) - beginOf(anotherAssignment));
        for (let i = 1; i < structureAssignments.length; i++) {
            if (!isValidEscalationStep(structureAssignments[i - 1].assignee, structureAssignments[i].assignee)) return false;
        }
        return true;
    }

    /** @private */
    static _isSet(value) {
        return value !== undefined && value !== null;
    }

    /** @private */
    static _isNonEmptyArray(value) {
        return Array.isArray(value) && value.length > 0;
    }

    /** @private a task's position in execution order, Infinity if unknown */
    static _executionPosition(aTask) {
        return aTask.executionSequencePosition ?? aTask.plannedExecutionSequencePosition ?? Infinity;
    }

    /** @private true if one of aGoverningStructure's pillars handles anIssueType */
    static _hasPillarHandling(aGoverningStructure, anIssueType) {
        for (const anOrganization of aGoverningStructure.suborganizations || Issue._emptyArray) {
            if (anOrganization instanceof Pillar && !anOrganization.isType && anOrganization.handlesIssueType(anIssueType)) return true;
        }
        return false;
    }
}

/**
 * Identifiers of the seeded Roles behind assignee and responsibleParty
 * (mod/data/instance/party/role/assignee.mjson and responsible-party.mjson;
 * same values as mod's Role.Identifier).
 */
Issue.assigneeRoleIdentifier = "assignee";
Issue.responsiblePartyRoleIdentifier = "responsibleParty";

/** @private shared, so getters with nothing to return don't allocate */
Issue._emptyArray = Object.freeze([]);

exports.Issue = Issue;
