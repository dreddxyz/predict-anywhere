/** A binary contract published by the read-only market adapter. */
export interface Market {
  id: string;
  eventId: string;
  title: string;
  eventTitle: string;
  contract: string;
  yesCents: number;
  noCents: number;
  closeTime: string;
  rules: string;
  sourceUrl: string;
  /** Total volume in USD across the parent event. */
  volume: number | null;
  /** ISO timestamp when the adapter fetched these prices. */
  updatedAt: string;
}
