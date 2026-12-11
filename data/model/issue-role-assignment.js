const { Montage } = require("mod/core/core");
const { RoleAssignment } = require("mod/data/model/role-assignment");
const { OrganizationGoverningStructure } = require("mod/data/model/party/organization-governing-structure");

/**
 * A party (the assignee) holding a role on an issue, for a period.
 *
 * - assignee, ranking, isSingleHolder, role, isCurrent and the class checks
 *   come from RoleAssignment; this class adds the issue and the role, typed.
 * - Assigning to a governing structure is escalating: it must be an
 *   IssueEscalation (governingStructureAssignmentIsEscalation).
 * - Handing over: end the current assignment at the handover date and create
 *   the next one starting at that same date (ends are exclusive).
 * - How many may hold a role at once: the role's participantCardinalityRange,
 *   checked by Issue's roleHoldersWithinMaximum rule.
 *   TODO: for single-holder roles, also a PostgreSQL exclusion constraint on
 *   (issue, issueAssignableRole, existenceTimeRange) where isSingleHolder,
 *   like PartyRoleAssignment's "single_holder".
 *
 * @class IssueRoleAssignment
 * @extends RoleAssignment
 */
class IssueRoleAssignment extends RoleAssignment {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {Issue} an occurrence */
            issue: { value: undefined },
            /** @type {IssueAssignableRole} */
            issueAssignableRole: { value: undefined },
        });
    }

    /** @type {IssueAssignableRole} */
    get assignableRole() {
        return this.issueAssignableRole;
    }

    /** @type {Issue} */
    get heldWith() {
        return this.issue;
    }

    /** @type {boolean} overridden by IssueEscalation */
    get isEscalation() {
        return false;
    }

    /** @type {boolean} an assignment to a governing structure is an IssueEscalation */
    get isEscalationIfAssignedToGoverningStructure() {
        return !(this.assignee instanceof OrganizationGoverningStructure) || this.isEscalation;
    }
}

exports.IssueRoleAssignment = IssueRoleAssignment;
