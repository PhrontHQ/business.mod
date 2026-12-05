const { Montage } = require("mod/core/core");
const { RelationshipRoleAssignment } = require("mod/data/model/party/relationship-role-assignment");

/**
 * Assignment to a "Financially responsible" role, ranked (who pays first),
 * with reminder preferences. Replaces B2CCustomerSupplierResponsibleParty.
 *
 * @class ResponsiblePartyAssignment
 * @extends RelationshipRoleAssignment
 */
exports.ResponsiblePartyAssignment = class ResponsiblePartyAssignment extends RelationshipRoleAssignment {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {boolean} */
            customerWantsSMSReminders: { value: undefined },
            /** @type {boolean} */
            customerWantsEmailReminders: { value: undefined },
        });
    }
};
