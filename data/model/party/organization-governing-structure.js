const { Montage } = require("mod/core/core");
const { OrganizationGoverningStructure } = require("mod/data/model/party/organization-governing-structure");
const { Pillar } = require("./pillar");

/**
 * Shared empty result, so getters don't allocate a new [] when there's
 * nothing to return. Frozen: callers must copy before modifying it.
 */
const EMPTY_ARRAY = Object.freeze([]);

/**
 * business.mod's additions to mod's OrganizationGoverningStructure, which
 * doesn't know about Pillar: which pillars a governing structure treats as
 * standard.
 *
 * "Standard" is a choice of the governing structure, not a property of the
 * pillar: Safety is just Safety, and a Plant Control Center treats it as
 * standard while a Maintenance Control Center doesn't.
 *
 * @class OrganizationGoverningStructure
 * @extends Organization
 */
exports.OrganizationGoverningStructure = OrganizationGoverningStructure;

Montage.defineProperties(OrganizationGoverningStructure.prototype, {

    /**
     * The pillar types this governing structure treats as standard, in the
     * order its board shows them. Usually set on a type (Department Control
     * Center: Safety, Quality, Delivery, Cost, People, Maintenance).
     *
     * Reading it returns this structure's own list if it has one, else its
     * type's. The closest list replaces the others, it isn't merged with them:
     * it's one complete, ordered choice. An empty list counts as unset.
     *
     * WARNING: while the list is inherited, it's the type's own array. To
     * change it here, assign a new array, don't push into it.
     * @type {Pillar[]}
     */
    standardPillarTypes: {
        get: function () {
            const ownStandardPillarTypes = this._standardPillarTypes;
            if (ownStandardPillarTypes && ownStandardPillarTypes.length) return ownStandardPillarTypes;
            const type = this.type;
            const inheritedStandardPillarTypes = type && type.standardPillarTypes;
            return inheritedStandardPillarTypes && inheritedStandardPillarTypes.length
                ? inheritedStandardPillarTypes
                : ownStandardPillarTypes;
        },
        set: function (value) {
            this._standardPillarTypes = value;
        }
    },

    /**
     * This structure's pillars that are, or whose type is or specializes, one
     * of standardPillarTypes, in the order of standardPillarTypes.
     * WARNING: suborganizations, and the pillars' types, must be fetched first.
     * @type {Pillar[]}
     */
    standardPillars: {
        get: function () {
            const standardPillarTypes = this.standardPillarTypes;
            const suborganizations = this.suborganizations;
            if (!standardPillarTypes || !standardPillarTypes.length || !suborganizations) return EMPTY_ARRAY;

            // A Map keeps insertion order, which is the board's order.
            const pillarsByStandardType = new Map();
            for (const aPillarType of standardPillarTypes) {
                pillarsByStandardType.set(aPillarType, undefined);
            }
            for (const aSuborganization of suborganizations) {
                if (!(aSuborganization instanceof Pillar)) continue;
                const aStandardPillarType = closestStandardPillarType(aSuborganization, pillarsByStandardType);
                if (!aStandardPillarType) continue;
                const pillars = pillarsByStandardType.get(aStandardPillarType);
                if (pillars) pillars.push(aSuborganization);
                else pillarsByStandardType.set(aStandardPillarType, [aSuborganization]);
            }

            const standardPillars = [];
            for (const pillars of pillarsByStandardType.values()) {
                if (pillars) standardPillars.push(...pillars);
            }
            return standardPillars.length ? standardPillars : EMPTY_ARRAY;
        }
    },

    /**
     * This structure's other pillars, e.g. Launch or Environment. All of them
     * when it has no standardPillarTypes.
     * WARNING: suborganizations, and the pillars' types, must be fetched first.
     * @type {Pillar[]}
     */
    additionalPillars: {
        get: function () {
            const suborganizations = this.suborganizations;
            if (!suborganizations) return EMPTY_ARRAY;
            const standardPillarTypes = new Set(this.standardPillarTypes);
            const additionalPillars = [];
            for (const aSuborganization of suborganizations) {
                if (aSuborganization instanceof Pillar && !closestStandardPillarType(aSuborganization, standardPillarTypes)) {
                    additionalPillars.push(aSuborganization);
                }
            }
            return additionalPillars.length ? additionalPillars : EMPTY_ARRAY;
        }
    }
});

/**
 * The first of aPillar and its type chain that is in standardPillarTypes.
 * @param {Pillar} aPillar
 * @param {Set<Pillar>|Map<Pillar, *>} standardPillarTypes
 * @returns {Pillar|undefined}
 */
function closestStandardPillarType(aPillar, standardPillarTypes) {
    const visitedPillars = new Set();
    for (let aCandidate = aPillar; aCandidate && !visitedPillars.has(aCandidate); aCandidate = aCandidate.type) {
        if (standardPillarTypes.has(aCandidate)) return aCandidate;
        visitedPillars.add(aCandidate);
    }
    return undefined;
}
