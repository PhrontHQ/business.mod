const { Montage } = require("mod/core/core");
const { isCurrent } = require("mod/data/model/role-assignment");
const { OrganizationGoverningStructure } = require("mod/data/model/party/organization-governing-structure");
const { IssueRoleAssignment } = require("./issue-role-assignment");

/**
 * @param {RoleAssignment} assignment
 * @returns {number} when it started, -Infinity when unknown
 */
function beginOf(assignment) {
    const range = assignment && assignment.existenceTimeRange;
    return range && range.begin ? new Date(range.begin).getTime() : -Infinity;
}

/**
 * True when one structure is the other, or above or below it in the
 * governing structures' tree (Organization.parent).
 * @param {OrganizationGoverningStructure} a
 * @param {OrganizationGoverningStructure} b
 * @returns {boolean}
 */
function isInSameBranch(a, b) {
    const isAtOrAbove = (upper, lower) => {
        const seen = new Set();
        for (let current = lower; current && !seen.has(current); current = current.parent) {
            if (current === upper) return true;
            seen.add(current);
        }
        return false;
    };
    return isAtOrAbove(a, b) || isAtOrAbove(b, a);
}

/**
 * True when two structures govern at least one organization in common: peers
 * sharing a node, e.g. Trim's Department Control Center and Final
 * Maintenance Control Center, which both govern Trim.
 * @param {OrganizationGoverningStructure} a
 * @param {OrganizationGoverningStructure} b
 * @returns {boolean}
 */
function governsSameOrganization(a, b) {
    const governedByA = new Set((a && a.governedOrganizations) || []);
    return ((b && b.governedOrganizations) || []).some((organization) => governedByA.has(organization));
}

/**
 * True when an issue can go from structure `from` to structure `to`: up or
 * down the same branch, or to a peer governing one of the same organizations.
 * @param {OrganizationGoverningStructure} from
 * @param {OrganizationGoverningStructure} to
 * @returns {boolean}
 */
function isValidEscalationStep(from, to) {
    return isInSameBranch(from, to) || governsSameOrganization(from, to);
}

/**
 * A person's current employment position (business.mod), from their
 * employment history.
 * @param {Person} person
 * @param {Date} date
 * @returns {EmploymentPosition|undefined}
 */
function currentEmploymentPositionOf(person, date = new Date()) {
    const staffing = ((person && person.employmentHistory) || [])
        .find((entry) => isCurrent(entry.existenceTimeRange, date));
    return staffing ? staffing.employmentPosition : undefined;
}

/**
 * The governing structures overseeing an organization: those governing it,
 * or if none, those governing the closest organization above it. Prototypes
 * (isType) and structures not existing at `date` are left out.
 * @param {Organization} organization
 * @param {Date} date
 * @returns {OrganizationGoverningStructure[]}
 */
function governingStructuresOverseeingOrganization(organization, date = new Date()) {
    const seen = new Set();
    for (let current = organization; current && !seen.has(current); current = current.parent) {
        const structures = (current.governingStructures || []).filter((structure) =>
            !structure.isType && (!structure.existenceTimeRange || isCurrent(structure.existenceTimeRange, date)));
        if (structures.length) return structures;
        seen.add(current);
    }
    return [];
}

/**
 * The governing structures overseeing a person's work: those overseeing
 * their current position's organization.
 * @param {Person} person
 * @param {Date} date
 * @returns {OrganizationGoverningStructure[]}
 */
function governingStructuresOverseeingPerson(person, date = new Date()) {
    const position = currentEmploymentPositionOf(person, date);
    return governingStructuresOverseeingOrganization(position && position.organization, date);
}

/**
 * The governing structure overseeing a person's work: the first of
 * governingStructuresOverseeingPerson. Kept so existing callers (Issue's
 * overseeingGoverningStructure) keep working; with several structures per
 * node it picks one arbitrarily, so prefer the plural.
 * @deprecated use governingStructuresOverseeingPerson
 * @param {Person} person
 * @param {Date} date
 * @returns {OrganizationGoverningStructure|undefined}
 */
function governingStructureOverseeing(person, date = new Date()) {
    return governingStructuresOverseeingPerson(person, date)[0];
}

/**
 * True when `upper` is above `lower` in the employment position hierarchy (parentPosition).
 * @returns {boolean}
 */
function isAbovePosition(upper, lower) {
    const seen = new Set();
    for (let current = lower && lower.parentPosition; current && !seen.has(current); current = current.parentPosition) {
        if (current === upper) return true;
        seen.add(current);
    }
    return false;
}

/**
 * An escalation of an issue: an assignment of its Assignee role to a
 * governing structure, or to a person higher up the previous assignee's
 * management chain.
 *
 * - existenceTimeRange: begins when escalated (the source's escalatedTimestamp),
 *   ends when the next assignment starts or the issue is removed from the
 *   structure's board (removedTimestamp).
 * - After arbitration, a structure assigns the issue up, down or to a peer
 *   governing one of the same organizations (another IssueEscalation:
 *   Issue's escalationPathCoherent), or back to a person (a plain
 *   IssueRoleAssignment).
 *
 * @class IssueEscalation
 * @extends IssueRoleAssignment
 */
class IssueEscalation extends IssueRoleAssignment {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {string} */
            reason: { value: undefined },
            /** @type {Party} */
            escalatedBy: { value: undefined },
            /** @type {string} "pending" | "resolved" | "failed" */
            outcome: { value: undefined },
            /** @type {string} "maxEscalationReached" | "noManagerFound" | "systemError" */
            failureReason: { value: undefined },
        });
    }

    /** @type {boolean} */
    get isEscalation() {
        return true;
    }

    /**
     * The assignment of the same role on the same issue just before this one.
     * @type {IssueRoleAssignment|undefined}
     */
    get previousAssignment() {
        const begin = beginOf(this);
        return ((this.issue && this.issue.roleHolders) || [])
            .filter((assignment) => assignment !== this && assignment.assignableRole === this.assignableRole && beginOf(assignment) < begin)
            .sort((a, b) => beginOf(b) - beginOf(a))[0];
    }

    /**
     * When escalating to a person: the previous assignee is a person too, and
     * the new assignee's position is above theirs. True when there's nothing
     * to check (escalation to a structure, no previous assignee, unknown
     * positions).
     * @type {boolean}
     */
    get isUpManagementChainIfPerson() {
        const assignee = this.assignee;
        if (!assignee || assignee instanceof OrganizationGoverningStructure) return true;
        const previous = this.previousAssignment;
        if (!previous || !previous.assignee) return true;
        // From a structure back to a person is a plain assignment, not an escalation.
        if (previous.assignee instanceof OrganizationGoverningStructure) return false;
        const date = new Date(Math.max(beginOf(this), 0) || Date.now());
        const position = currentEmploymentPositionOf(assignee, date);
        const previousPosition = currentEmploymentPositionOf(previous.assignee, date);
        if (!position || !previousPosition) return true;
        return isAbovePosition(position, previousPosition);
    }
}

exports.IssueEscalation = IssueEscalation;
exports.beginOf = beginOf;
exports.isInSameBranch = isInSameBranch;
exports.governsSameOrganization = governsSameOrganization;
exports.isValidEscalationStep = isValidEscalationStep;
exports.currentEmploymentPositionOf = currentEmploymentPositionOf;
exports.governingStructuresOverseeingOrganization = governingStructuresOverseeingOrganization;
exports.governingStructuresOverseeingPerson = governingStructuresOverseeingPerson;
exports.governingStructureOverseeing = governingStructureOverseeing;
