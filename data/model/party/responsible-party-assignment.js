const { Montage } = require("mod/core/core");
const { PartyRoleAssignment } = require("mod/data/model/party/party-role-assignment");

/**
 * Assignment to a "Financially responsible" role, ranked (who pays first),
 * with reminder preferences. Replaces B2CCustomerSupplierResponsibleParty.
 *
 * @class ResponsiblePartyAssignment
 * @extends PartyRoleAssignment
 */
exports.ResponsiblePartyAssignment = class ResponsiblePartyAssignment extends PartyRoleAssignment {
    static {
        Montage.defineProperties(this.prototype, {
            /** @type {boolean} */
            customerWantsSMSReminders: { value: undefined },
            /** @type {boolean} */
            customerWantsEmailReminders: { value: undefined },
        });
    }
};
