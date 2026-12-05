const { Organization } = require("business.mod/data/model/party/organization");

/**
 * A governed focus area of a control center. Structure only: owner, delegates
 * and KPIs (Party.keyPerformanceIndicators, PartyPerformanceIndicator) all come
 * from Organization and Party, and from the Pillar prototypes' seeds. Starts in manufacturing.mod; hoisting to
 * business.mod is a rename if non-manufacturing governance adopts it.
 *
 * @class Pillar
 * @extends Organization
 */
exports.Pillar = class Pillar extends Organization {};
