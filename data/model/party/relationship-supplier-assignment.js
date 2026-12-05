const { Montage } = require("mod/core/core");
const { RelationshipRoleAssignment } = require("mod/data/model/party/relationship-role-assignment");

/**
 * Assignment to the Supplier role of a customer–supplier relationship.
 * Orders are tied to the supplier they were placed with, and its period.
 *
 * @class RelationshipSupplierAssignment
 * @extends RelationshipRoleAssignment
 */
exports.RelationshipSupplierAssignment = class RelationshipSupplierAssignment extends RelationshipRoleAssignment {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {Order[]} */
            orders: { value: undefined },
        });
    }
};
