// Comments in the model: pins with a text, the view they were written in, replies and whether they are done – plain
// data only (saved with the model), tested in test/comments.test.ts. Every change returns a new list.

export interface CameraView {
  position: number[];
  target: number[];
  fov: number;
  ortho: boolean;
}

export interface Reply {
  text: string;
  /** ms since 1970 */
  created: number;
}

export interface ModelComment {
  /** its number on the pin – never given twice, also after one is deleted */
  number: number;
  /** where the pin sits, in model coordinates */
  point: [number, number, number];
  text: string;
  created: number;
  view: CameraView;
  resolved: boolean;
  replies: Reply[];
}

export const nextNumber = (comments: ModelComment[]) => comments.reduce((highest, comment) => Math.max(highest, comment.number), 0) + 1;

export const addComment = (comments: ModelComment[], point: ModelComment['point'], text: string, view: CameraView, now: number) => [
  ...comments,
  { number: nextNumber(comments), point, text, created: now, view, resolved: false, replies: [] },
];

const change = (comments: ModelComment[], number: number, update: (comment: ModelComment) => ModelComment) =>
  comments.map((comment) => (comment.number === number ? update(comment) : comment));

export const setResolved = (comments: ModelComment[], number: number, resolved: boolean) =>
  change(comments, number, (comment) => ({ ...comment, resolved }));

export const addReply = (comments: ModelComment[], number: number, text: string, now: number) =>
  change(comments, number, (comment) => ({ ...comment, replies: [...comment.replies, { text, created: now }] }));

export const editText = (comments: ModelComment[], number: number, text: string) =>
  change(comments, number, (comment) => ({ ...comment, text }));

export const removeComment = (comments: ModelComment[], number: number) => comments.filter((comment) => comment.number !== number);

/** the comments shown: open ones first (newest first), done ones after them – or only the open ones */
export const shownComments = (comments: ModelComment[], withResolved: boolean) =>
  comments
    .filter((comment) => withResolved || !comment.resolved)
    .sort((a, b) => Number(a.resolved) - Number(b.resolved) || b.created - a.created);

/** the comments as a Markdown list – to paste into a ticket or a mail */
export const commentsMarkdown = (comments: ModelComment[], title: string, doneLabel: string, date: (time: number) => string) =>
  [
    `# ${title}`,
    '',
    ...shownComments(comments, true).flatMap((comment) => [
      `${comment.number}. ${comment.resolved ? `~~${comment.text}~~ (${doneLabel})` : comment.text} – ${date(comment.created)}`,
      ...comment.replies.map((reply) => `   - ${reply.text} – ${date(reply.created)}`),
    ]),
    '',
  ].join('\n');
