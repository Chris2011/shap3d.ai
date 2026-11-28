import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addComment, addReply, commentsMarkdown, editText, nextNumber, removeComment, setResolved, shownComments } from '../src/comments.ts';

const view = { position: [5, -5, 3], target: [0, 0, 1], fov: 35, ortho: false };

test('numbers are never given twice, also after a comment is deleted', () => {
  let comments = addComment([], [0, 0, 0], 'Fenster zu klein', view, 1);
  comments = addComment(comments, [1, 0, 0], 'Dach prüfen', view, 2);
  assert.deepEqual(
    comments.map((comment) => comment.number),
    [1, 2],
  );
  comments = removeComment(comments, 2);
  assert.equal(nextNumber(comments), 2);
  comments = removeComment(addComment(comments, [2, 0, 0], 'drei', view, 3), 1);
  assert.equal(nextNumber(comments), 3, 'the highest number left counts');
});

test('done, replies and edits change only the comment meant – and never the list given', () => {
  const comments = addComment(addComment([], [0, 0, 0], 'a', view, 1), [1, 0, 0], 'b', view, 2);
  const changed = addReply(setResolved(editText(comments, 1, 'a!'), 1, true), 1, 'erledigt', 5);
  assert.equal(changed[0].text, 'a!');
  assert.equal(changed[0].resolved, true);
  assert.deepEqual(changed[0].replies, [{ text: 'erledigt', created: 5 }]);
  assert.deepEqual(changed[1], comments[1]);
  assert.equal(comments[0].text, 'a', 'the old list stays as it was');
});

test('open comments first, newest first; done ones only when asked', () => {
  let comments = addComment([], [0, 0, 0], 'old', view, 1);
  comments = addComment(comments, [0, 0, 0], 'new', view, 9);
  comments = setResolved(addComment(comments, [0, 0, 0], 'done', view, 20), 3, true);
  assert.deepEqual(
    shownComments(comments, true).map((comment) => comment.text),
    ['new', 'old', 'done'],
  );
  assert.deepEqual(
    shownComments(comments, false).map((comment) => comment.text),
    ['new', 'old'],
  );
});

test('the Markdown list numbers the comments, strikes the done ones and indents replies', () => {
  let comments = addReply(addComment([], [0, 0, 0], 'Fenster', view, 1), 1, 'ok', 2);
  comments = setResolved(addComment(comments, [0, 0, 0], 'Dach', view, 3), 2, true);
  const text = commentsMarkdown(comments, 'Kommentare', 'erledigt', (time) => `T${time}`);
  assert.equal(text, '# Kommentare\n\n1. Fenster – T1\n   - ok – T2\n2. ~~Dach~~ (erledigt) – T3\n');
});
