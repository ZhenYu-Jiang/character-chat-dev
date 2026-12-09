export interface StoryReview {
  status: "passed" | "corrected" | "failed";
  changes: string[];
}

export function validStoryReview(value: unknown): value is StoryReview {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const review = value as StoryReview;
  return ["passed", "corrected", "failed"].includes(review.status) && Array.isArray(review.changes) &&
    review.changes.length <= 12 && review.changes.every(change => typeof change === "string" && change.length <= 600);
}
