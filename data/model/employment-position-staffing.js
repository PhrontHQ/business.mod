var PartyPartyRelationship = require("./party-party-relationship").PartyPartyRelationship;
/**
 * @class EmploymentPositionStaffing
 * @extends PartyPartyRelationship
 */


exports.EmploymentPositionStaffing = PartyPartyRelationship.specialize(/** @lends EmploymentPositionStaffing.prototype */ {
    title: {
        value: undefined
    },
    employmentType: {
        value: undefined
    },
    employmentPosition: {
        value: undefined
    },
    employee: {
        value: undefined
    },
    role: {
        value: undefined
    },    
    b2cCustomerRelationships: {
        value: undefined
    },
    achievementsDetails: {
        value: undefined
    },
    respondentQuestionnaires: {
        value: undefined
    },

});
