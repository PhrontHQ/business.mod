const { Montage } = require("mod/core/core");
const { Organization } = require("./organization");

/**
 * A governed focus area of a control center (Safety, Quality, Throughput
 * Management...). Structure only: owner, delegates and KPIs
 * (Party.keyPerformanceIndicators, PartyPerformanceIndicator) come from
 * Organization and Party, and from the Pillar prototypes' seeds.
 *
 * Issue routing: a pillar declares the issue types it handles
 * (ownIssueTypes, usually on its prototypes), the way a Jira component or a
 * ServiceNow assignment group does. Issue doesn't know about pillars: a pillar
 * handles an issue when the issue's type is, or specializes, one of its
 * issueTypes, and the issue happened in (or below) one of its control center's
 * governed organizations. Within one control center, no issue type is handled
 * by two pillars (overlappingIssueTypes).
 *
 * @class Pillar
 * @extends Organization
 */
class Pillar extends Organization {

    /**
     * ownIssueTypes of this pillar and of its type chain (pillar prototypes),
     * merged without duplicates. Merged rather than "closest wins": a level
     * prototype (DCC Safety pillar) adds issue types to its type's (Safety).
     * @type {Issue[]}
     */
    get issueTypes() {
        const result = [];
        for (const pillar of [this, ...typeChainOf(this)]) {
            const ownIssueTypes = pillar.ownIssueTypes;
            if (!ownIssueTypes) continue;
            for (const anIssueType of ownIssueTypes) {
                if (anIssueType && !result.includes(anIssueType)) result.push(anIssueType);
            }
        }
        return result;
    }

    /**
     * True when anIssueType is, or specializes, one of this pillar's issueTypes.
     * @param {Issue} anIssueType an issue type (isType), or an issue whose type is used
     * @returns {boolean}
     */
    handlesIssueType(anIssueType) {
        if (anIssueType && !anIssueType.isType) anIssueType = anIssueType.type;
        if (!anIssueType) return false;
        return this.issueTypes.some((aHandledIssueType) => isSameOrSpecializes(anIssueType, aHandledIssueType));
    }

    /**
     * The organizations this pillar's control center governs: its parent's
     * governedOrganizations. Empty if the parent isn't a governing structure.
     * @type {Organization[]}
     */
    get governedOrganizations() {
        const parent = this.parent;
        return (parent && parent.governedOrganizations) || [];
    }

    /**
     * True when anIssue belongs on this pillar's board: its type is handled
     * here, and it happened in, or below, one of the control center's governed
     * organizations. Escalated issues assigned to the control center are
     * handled separately (Issue.overseeingGoverningStructures).
     * @param {Issue} anIssue an issue (not an issue type)
     * @returns {boolean}
     */
    handlesIssue(anIssue) {
        if (!anIssue || anIssue.isType || !this.handlesIssueType(anIssue)) return false;
        const governedOrganizations = this.governedOrganizations;
        const seen = new Set();
        for (let anOrganization = anIssue.originatingOrganization; anOrganization && !seen.has(anOrganization); anOrganization = anOrganization.parent) {
            if (governedOrganizations.includes(anOrganization)) return true;
            seen.add(anOrganization);
        }
        return false;
    }

    /**
     * The other pillars of the same control center (its parent's
     * suborganizations that are Pillars).
     * @type {Pillar[]}
     */
    get siblingPillars() {
        const parent = this.parent;
        const suborganizations = (parent && parent.suborganizations) || [];
        return suborganizations.filter((aSuborganization) => aSuborganization !== this && aSuborganization instanceof Pillar);
    }

    /**
     * Issue types in issueTypes also handled by a sibling pillar, directly or
     * through an issue type one of them specializes: "Missing parts" here and
     * "Missing parts (Delivery)" there overlap. Should be empty.
     * @type {Issue[]}
     */
    get overlappingIssueTypes() {
        const issueTypes = this.issueTypes;
        const result = [];
        for (const aSiblingPillar of this.siblingPillars) {
            for (const aSiblingIssueType of aSiblingPillar.issueTypes) {
                for (const anIssueType of issueTypes) {
                    if ((isSameOrSpecializes(anIssueType, aSiblingIssueType) || isSameOrSpecializes(aSiblingIssueType, anIssueType)) && !result.includes(anIssueType)) {
                        result.push(anIssueType);
                    }
                }
            }
        }
        return result;
    }
}

Montage.defineProperties(Pillar.prototype, {
    /**
     * The issue types this pillar handles, usually set on its prototypes
     * (Safety pillar: Safety incident). No inverse: Issue doesn't know about
     * pillars.
     * @type {Issue[]}
     */
    ownIssueTypes: { value: undefined }
});

exports.Pillar = Pillar;

/** anObject's type, its type, and so on, without anObject itself; stops on a cycle. */
function typeChainOf(anObject) {
    const typeChain = [];
    const seen = new Set([anObject]);
    for (let aType = anObject && anObject.type; aType && !seen.has(aType); aType = aType.type) {
        typeChain.push(aType);
        seen.add(aType);
    }
    return typeChain;
}

/** True when aType is anotherType, or has anotherType in its type chain. */
function isSameOrSpecializes(aType, anotherType) {
    return aType === anotherType || typeChainOf(aType).includes(anotherType);
}
