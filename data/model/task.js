var DataObject = require("mod/data/model/data-object").DataObject,
    roleAssignment = require("mod/data/model/role-assignment"),
    assignableRolesAlongTypeChain = roleAssignment.assignableRolesAlongTypeChain,
    currentAssignmentsByRole = roleAssignment.currentAssignmentsByRole;

/**
 * @class Task
 * @extends DataObject
 *
 * Templates: a Task with isType is a template (e.g. the PDCA method: Plan,
 * Do, Check, Act as subtasks); a plan created from it has it as its type.
 *
 * Issues: issues are raised while a task is executed (issues, inverse
 * Issue.originatingTask); a resolution plan's top-level tasks resolve an issue
 * (targetIssue, inverse Issue.resolutionTasks).
 *
 * Roles: same shape as Party's and Issue's (ownAssignableRoles,
 * assignableRoles, roleHolders, roleHoldersByRole, assigneesByRole,
 * assignee), through the helpers in mod/data/model/role-assignment.
 */

exports.Task = DataObject.specialize(/** @lends Task.prototype */ {

    /**
     * Title of the task (human readable?)
     *
     * @property {String} value
     * @default null
     */
    title: {
        value: undefined
    },

    /**
     * The order a task would be executed relative to others in a sequence
     * E.g., this is task 4 in a 8 step task list ... 
     * 
     * @property {Number} value
     * @default undefined
     */
    executionSequencePosition: {
        value: undefined
    },
    
    /**
     * Wether the execution of a Task is tracked or not
     *
     * @property {boolean} value
     * @default false
     */
    isTracked: {
        value: false
    },

    /**
     * Wether a Task is considered critical or not
     *
     * @property {boolean} value
     * @default false
     */
    isCritical: {
        value: false
    },


    /**
     *
     * @property {Task[]} value
     * @default undefined
     */
    upstreamTasks: {
        value: undefined
    },

    /**
     * Part(s) utilized by this task
     *
     * @property {Task[]} value
     * @default null
     */
    downstreamTasks: {
        value: undefined
    },

    /**
     * Part(s) utilized by this task
     *
     * @property {Task[]} value
     * @default null
     */
    prerequisiteTasks: {
        value: undefined
    },

    /**
     * Wether a Task is started or not
     *
     * @property {boolean} value
     * @default false
     */
    isStarted: {
        value: false
    },
    
    /**
     * Wether a Task has been completed
     *
     * @property {boolean} value
     * @default false
     */
    isCompleted: {
        value: false
    },

    /**
     * 
     * @property {Number} value
     * @default undefined
     */
    resetCount: {
        value: undefined
    },

    /**
     * Wether a Task has been reset, once or more
     *
     * @property {boolean} value
     * @default false
     */
    isReset: {
        value: false
    },
    
    /**
     * 
     * @property {Number} value
     * @default undefined
     */
    plannedExecutionDuration: {
        value: undefined
    },
    
    /**
     * Issue kinds expected on this task, e.g. the fault codes of a station's
     * task. No inverse for now.
     * @property {Issue[]} value
     * @default undefined
     */
    issueTypes: {
        value: undefined
    },

    /**
     * Issues raised while this task was being executed (inverse of
     * Issue.originatingTask).
     * @property {Issue[]} value
     * @default undefined
     */
    issues: {
        value: undefined
    },

    /**
     * The issue this task resolves, on the top-level tasks of a resolution
     * plan (inverse of Issue.resolutionTasks).
     * @property {Issue} value
     * @default undefined
     */
    targetIssue: {
        value: undefined
    },

    /**
     * Roles defined on this task itself, usually on a template.
     * @property {TaskAssignableRole[]} value
     * @default undefined
     */
    ownAssignableRoles: {
        value: undefined
    },

    /**
     * Who held which role on this task, and when: full history.
     * @property {TaskRoleAssignment[]} value
     * @default undefined
     */
    roleHolders: {
        value: undefined
    },

    /**
     * ownAssignableRoles merged along the type chain, keyed by Role: a role
     * defined closer to the task wins. ownAssignableRoles must be fetched
     * along the type chain first.
     * @property {TaskAssignableRole[]} value
     */
    assignableRoles: {
        get: function () {
            return assignableRolesAlongTypeChain(this, "ownAssignableRoles");
        }
    },

    /**
     * Current assignments by Role, sorted by ranking. roleHolders must be
     * fetched first.
     * @property {Map<Role, TaskRoleAssignment[]>} value
     */
    roleHoldersByRole: {
        get: function () {
            return currentAssignmentsByRole(this.roleHolders, this.date || new Date());
        }
    },

    /**
     * @property {Map<Role, Party[]>} value
     */
    assigneesByRole: {
        get: function () {
            var map = new Map();
            this.roleHoldersByRole.forEach(function (assignments, role) {
                map.set(role, assignments.map(function (assignment) {
                    return assignment.assignee;
                }));
            });
            return map;
        }
    },

    /**
     * The current holder of the Assignee role (identifier "assignee").
     * @property {Party|undefined} value
     */
    assignee: {
        get: function () {
            var found;
            this.assigneesByRole.forEach(function (assignees, role) {
                if (!found && role && role.identifier === "assignee") found = assignees[0];
            });
            return found;
        }
    }

});
