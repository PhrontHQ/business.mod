const { Montage } = require("mod/core/core");
const { AssignableRole } = require("mod/data/model/assignable-role");

/**
 * A role parties can hold on an issue: Assignee, Reviewer, Tester,
 * Responsible party...
 *
 * Usually defined on a kind (Quality concern) for all its occurrences and
 * subkinds; Issue.assignableRoles merges them along the type chain, the
 * closest definition of a Role winning. Everything about holding the role
 * comes from AssignableRole.
 *
 * @class IssueAssignableRole
 * @extends AssignableRole
 */
class IssueAssignableRole extends AssignableRole {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {Issue} usually a kind */
            issue: { value: undefined },
            /** @type {IssueAssignableRole} */
            type: { value: undefined },
            /** @type {IssueRoleAssignment[]} */
            assignments: { value: undefined },
        });
    }

    /** @type {Issue} */
    get definedOn() {
        return this.issue;
    }
}

exports.IssueAssignableRole = IssueAssignableRole;
