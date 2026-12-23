import type { components } from '@/api/schema';

type Report = components['schemas']['CreateReportDto'];
export type ReportReason = Report['reason'];

/** What the "⋯" was tapped on: someone else's post, comment or profile. */
export type ModerationTarget = {
  kind: Report['kind'];
  /** The post, the comment or the person. */
  id: string;
  /** Who wrote it, or the person: the one to block. */
  person: { id: string; name: string };
};

/** The API's limit on the note with a report. */
export const MAX_REPORT_NOTE_LENGTH = 500;

export const REPORT_REASONS: readonly { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'other', label: 'Something else' },
];

/** "Report post", "Report comment", or "Report Maya Okafor" for a person. */
export function reportLabel({ kind, person }: ModerationTarget): string {
  return `Report ${kind === 'user' ? person.name : kind}`;
}

/** The menu's title: whose post or comment it is, or just who. */
export function targetTitle({ kind, person }: ModerationTarget): string {
  return kind === 'user' ? person.name : `${person.name}'s ${kind}`;
}

/** What to send. A note of only spaces is no note. */
export function reportBody(target: ModerationTarget, reason: ReportReason, note: string): Report {
  const text = note.trim();
  return { kind: target.kind, targetId: target.id, reason, ...(text ? { note: text } : {}) };
}

/** The question before blocking: what happens, that it's quiet, and the way back. */
export function blockQuestion(name: string): { title: string; body: string } {
  return {
    title: `Block ${name}?`,
    body:
      "You won't see each other's hikes, posts and comments, and you stop following each other. " +
      "They aren't told. You can undo this in Settings.",
  };
}

export function unblockQuestion(name: string): { title: string; body: string } {
  return {
    title: `Unblock ${name}?`,
    body:
      "You can see each other's hikes, posts and comments again. " +
      "You won't follow each other until you do so again.",
  };
}
