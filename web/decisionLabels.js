// The decisions a staff member can record, as the API names them, and what the page calls them.
export const DECISION_LABELS = {
  book_induction: 'Book an induction',
  ask_for_information: 'Ask for more information',
  decline: 'Decline',
};

export const DECISION_STATES = { undecided: 'Undecided', ...DECISION_LABELS };
