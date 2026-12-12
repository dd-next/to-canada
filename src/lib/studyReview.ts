// The static snapshot can outlive a human review. Match the pipeline's inclusive due date.
export function studyReviewCurrent(source: { reviewDue: string; needsReview: boolean; status?: 'ok' | 'partial' }) {
  return !source.needsReview && source.status !== 'partial' && source.reviewDue > new Date().toISOString().slice(0, 10);
}
