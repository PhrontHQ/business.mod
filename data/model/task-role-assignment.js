const { Montage } = require("mod/core/core");
const { RoleAssignment } = require("mod/data/model/role-assignment");

/**
 * A party (the assignee) holding a role on a task, for a period.
 *
 * assignee, ranking, isSingleHolder, role, isCurrent and the class checks
 * come from RoleAssignment; this class adds the task and the role, typed.
 *
 * @class TaskRoleAssignment
 * @extends RoleAssignment
 */
class TaskRoleAssignment extends RoleAssignment {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {Task} not a template */
            task: { value: undefined },
            /** @type {TaskAssignableRole} */
            taskAssignableRole: { value: undefined },
        });
    }

    /** @type {TaskAssignableRole} */
    get assignableRole() {
        return this.taskAssignableRole;
    }

    /** @type {Task} */
    get heldWith() {
        return this.task;
    }
}

exports.TaskRoleAssignment = TaskRoleAssignment;
