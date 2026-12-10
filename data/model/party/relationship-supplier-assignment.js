const { Montage } = require("mod/core/core");
const { PartyRoleAssignment } = require("mod/data/model/party/party-role-assignment");

/**
 * Assignment to the Supplier role of a customer–supplier relationship.
 * Orders are tied to the supplier they were placed with, and its period.
 *
 * @class RelationshipSupplierAssignment
 * @extends PartyRoleAssignment
 */
exports.RelationshipSupplierAssignment = class RelationshipSupplierAssignment extends PartyRoleAssignment {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {Order[]} */
            orders: { value: undefined },
        });
    }
};
