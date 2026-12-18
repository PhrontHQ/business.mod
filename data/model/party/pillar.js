const { Montage } = require("mod/core/core");
const { Organization } = require("./organization");

/**
 * Shared empty result, so getters don't allocate a new [] when there's
 * nothing to return. Frozen: callers must copy before modifying it.
 */
const EMPTY_ARRAY = Object.freeze([]);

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
 * governed organizations.
 *
 * No overlap: no issue type is handled by two pillars of one control center,
 * nor by pillars of two governing structures governing a shared organization
 * (peerPillars, overlappingIssueTypes). Trim DCC and Final MCC both govern
 * Trim, so they can't both handle Machine fault: the MCC owns machine faults,
 * and the DCC sees their production impact through its KPIs (downtime,
 * pacing loss). This is what keeps Issue.originatingGoverningStructure a
 * single structure.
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
        // A Set keeps insertion order, so it is both the result and the duplicate check.
        const issueTypes = new Set();
        const seenPillars = new Set();
        for (let aPillar = this; aPillar && !seenPillars.has(aPillar); aPillar = aPillar.type) {
            seenPillars.add(aPillar);
            const ownIssueTypes = aPillar.ownIssueTypes;
            if (!ownIssueTypes) continue;
            for (const anIssueType of ownIssueTypes) {
                if (anIssueType) issueTypes.add(anIssueType);
            }
        }
        return issueTypes.size ? Array.from(issueTypes) : EMPTY_ARRAY;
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
        return (parent && parent.governedOrganizations) || EMPTY_ARRAY;
    }

    /**
     * True when anIssue belongs on this pillar's board: its type is handled
     * here, and it happened in, or below, one of the control center's governed
     * organizations. Escalated issues assigned to the control center are
     * handled separately (Issue.governingStructure).
     * @param {Issue} anIssue an issue (not an issue type)
     * @returns {boolean}
     */
    handlesIssue(anIssue) {
        if (!anIssue || anIssue.isType || !this.handlesIssueType(anIssue)) return false;
        const governedOrganizations = this.governedOrganizations;
        if (!governedOrganizations.length) return false;
        // Walk up from where it happened; the visited Set also guards against cycles.
        const visitedOrganizations = new Set();
        for (let anOrganization = anIssue.originatingOrganization; anOrganization && !visitedOrganizations.has(anOrganization); anOrganization = anOrganization.parent) {
            visitedOrganizations.add(anOrganization);
        }
        for (const aGovernedOrganization of governedOrganizations) {
            if (visitedOrganizations.has(aGovernedOrganization)) return true;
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
        const suborganizations = parent && parent.suborganizations;
        if (!suborganizations) return EMPTY_ARRAY;
        return suborganizations.filter((aSuborganization) => aSuborganization !== this && aSuborganization instanceof Pillar);
    }

    /**
     * The pillars this one must not overlap with: its siblingPillars, plus
     * the pillars of every other governing structure governing one of the same
     * organizations (Trim DCC's pillars and Final MCC's, both governing Trim).
     * Prototypes govern nothing, so for a pillar prototype this is its siblings.
     * @type {Pillar[]}
     */
    get peerPillars() {
        // A Set keeps insertion order, so it is both the result and the
        // duplicate check: no parallel array, converted once at the end.
        const peerPillars = new Set();
        const governingStructures = new Set();
        const parent = this.parent;
        if (parent) {
            governingStructures.add(parent);
            addPillarsOf(parent, this, peerPillars);
        }
        for (const anOrganization of this.governedOrganizations) {
            const organizationGoverningStructures = anOrganization && anOrganization.governingStructures;
            if (!organizationGoverningStructures) continue;
            for (const aGoverningStructure of organizationGoverningStructures) {
                if (!aGoverningStructure || governingStructures.has(aGoverningStructure)) continue;
                governingStructures.add(aGoverningStructure);
                addPillarsOf(aGoverningStructure, this, peerPillars);
            }
        }
        return peerPillars.size ? Array.from(peerPillars) : EMPTY_ARRAY;
    }

    /**
     * Issue types in issueTypes also handled by a peer pillar (peerPillars),
     * directly or through an issue type one of them specializes: "Missing
     * parts" here and "Missing parts (Delivery)" there overlap. Should be empty.
     * @type {Issue[]}
     */
    get overlappingIssueTypes() {
        const issueTypes = this.issueTypes;
        if (!issueTypes.length) return EMPTY_ARRAY;
        const overlappingIssueTypes = new Set();
        for (const aPeerPillar of this.peerPillars) {
            for (const aPeerIssueType of aPeerPillar.issueTypes) {
                for (const anIssueType of issueTypes) {
                    if (overlappingIssueTypes.has(anIssueType)) continue;
                    if (isSameOrSpecializes(anIssueType, aPeerIssueType) || isSameOrSpecializes(aPeerIssueType, anIssueType)) {
                        overlappingIssueTypes.add(anIssueType);
                    }
                }
            }
        }
        return overlappingIssueTypes.size ? Array.from(overlappingIssueTypes) : EMPTY_ARRAY;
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

/** Adds aGoverningStructure's pillars, except aPillar, to pillars (a Set). */
function addPillarsOf(aGoverningStructure, aPillar, pillars) {
    const suborganizations = aGoverningStructure.suborganizations;
    if (!suborganizations) return;
    for (const aSuborganization of suborganizations) {
        if (aSuborganization !== aPillar && aSuborganization instanceof Pillar) pillars.add(aSuborganization);
    }
}

/** True when aType is anotherType, or has anotherType in its type chain. */
function isSameOrSpecializes(aType, anotherType) {
    if (!aType || !anotherType) return false;
    const seen = new Set();
    for (let aCandidate = aType; aCandidate && !seen.has(aCandidate); aCandidate = aCandidate.type) {
        if (aCandidate === anotherType) return true;
        seen.add(aCandidate);
    }
    return false;
}
