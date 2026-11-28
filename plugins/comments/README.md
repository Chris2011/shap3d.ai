# Comments for Shap3D.ai

Comments in the model: numbered pins with a text and the view they were written in. Reply to them, mark them as done, fly back to the view of one – the comments are saved with the model, so they travel with the file, and every change is one undo step. The list goes out as Markdown, to paste into a ticket or a mail.

![Comments: a small house with two open comments pinned to the wall and the roof; the panel lists them, one with a reply](docs/comments.png)

## Use

1. _Comments_ (tile in the right-hand bar, or _Plugins › Comments…_): _Add comment_, then click on the model – a face, an edge, the ground. Type the comment; the pin sits where you clicked and remembers the view.
2. The pins show over the model, numbered – orange while open, grey when done, paler where the model hides them. Click a pin (with the comment tool) or a comment in the list to pick it.
3. A picked comment: type a reply and press Enter, _Look at it_ flies the camera back to where it was written, _Done_ / _Open again_, _Edit_ and _Delete_ (asks first).
4. _Show done ones_ lists and draws the done comments too. _Copy as Markdown_ or _File › Export as comments (Markdown)_ gives the list with numbers, dates and replies.

Numbers are never given twice – a deleted comment leaves a gap, so “comment 3” stays the same comment.

## Scripts

```js
s3d.comment('Is this window big enough?', { at: [2, 0, 1.5], replies: ['Yes, 1.26 m'] });
s3d.comment('Plinth in anthracite', { at: [7, 2.5, 0.25], resolved: true });
```

It returns the comment’s number. `view` (a camera position, target, fov and ortho) sets the view to come back to; without it, the view as it is now. See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # the comments’ data: numbers, replies, done, order, Markdown
```

## Plans

Comments live in the model file; there is no live sharing yet. Planned: an author name, comments on a picked group (moving with it), and live comments through the dev server like the remote API.
