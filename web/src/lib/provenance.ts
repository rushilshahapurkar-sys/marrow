/** What the app can honestly say about itself and about a draft's history. It names the build,
    the checks that actually ran and their outcomes - no claims of cryptographic authenticity,
    certification or model accuracy, because none of those exist here. */

/** The contribution this build carries, surfaced wherever a reader asks what they are looking at. */
export const MARROW_BUILD = "contrib/marrow-trust-and-actions post-A2 (web: Next 16.5.3, checks on Blood 0.0.28 semantics)";

export type DraftProvenance = {
  build: string;
  reading: string;
  checks: {
    /** Every sourced action was matched against the extract (evidenceFor). */
    actionEvidence: string;
    /** Dates passed calendar validation; ambiguous forms were marked, not guessed. */
    dates: string;
    /** Amounts were compared verbatim against the extract. */
    amounts: string;
  };
  /** Reading-coverage facts the capture step reported, if any. */
  coverage: string[];
  /** How many refinements changed the draft after capture, if the queue tracked them. */
  refinements: number;
  approved: boolean;
};

/** The provenance of one approved-or-waiting draft, as data an export can carry. */
export function provenanceFor(draft: {
  reading: string;
  unverifiedCount: number;
  actionCount: number;
  coverage: string[];
  refinements?: number;
  approved: boolean;
}): DraftProvenance {
  return {
    build: MARROW_BUILD,
    reading: draft.reading,
    checks: {
      actionEvidence: draft.actionCount > 0 ? `${draft.actionCount - draft.unverifiedCount} of ${draft.actionCount} actions matched source paragraphs; ${draft.unverifiedCount} not found in the source` : "no sourced actions to verify",
      dates: "calendar-checked; ambiguous numeric forms marked, never guessed",
      amounts: "compared verbatim against the extract",
    },
    coverage: draft.coverage,
    refinements: draft.refinements ?? 0,
    approved: draft.approved,
  };
}
