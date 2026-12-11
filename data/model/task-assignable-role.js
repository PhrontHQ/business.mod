const { Montage } = require("mod/core/core");
const { AssignableRole } = require("mod/data/model/assignable-role");

/**
 * A role parties can hold on a task: Assignee...
 *
 * Usually defined on a template (e.g. a PDCA phase) for all tasks created
 * from it; Task.assignableRoles merges them along the type chain, the closest
 * definition of a Role winning. Everything about holding the role comes from
 * AssignableRole.
 *
 * @class TaskAssignableRole
 * @extends AssignableRole
 */
class TaskAssignableRole extends AssignableRole {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {Task} usually a template */
            task: { value: undefined },
            /** @type {TaskAssignableRole} */
            type: { value: undefined },
            /** @type {TaskRoleAssignment[]} */
            assignments: { value: undefined },
        });
    }

    /** @type {Task} */
    get definedOn() {
        return this.task;
    }
}

exports.TaskAssignableRole = TaskAssignableRole;
