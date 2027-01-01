# Changelog – Ted M.

## [1.2.0] – Shap3D.ai 0.40.0

### Added

- **Ted moves his lips to what he says**: the text in his bubble is read letter by letter into mouth shapes – lips closed at m, b and p, pursed at u, the lower lip at the teeth at f and v –, in every language of the app. Without his voice he only begins long texts.
- **Teeth and a tongue**: his lips part where they touch, instead of a dark spot laid over them. So he also smiles with his teeth when the model is saved, and yawns wide.
- **Ted reads aloud**, if you like (_Read aloud_ in his bubble, off at first): in the language of the app, with a voice that is made on your computer – no text leaves it. The voice (Supertonic 3 by Supertone, 398 MB, OpenRAIL-M licence) is loaded from Hugging Face when you first switch it on and kept by the browser; it needs WebGPU. Once switched on, it gets ready in a worker each time the app starts, shown in the status bar; clicked before that, Ted says he is ready in a moment and speaks as soon as he can. His lips follow the sound and shut in the pauses. He greets once, not every time his bubble opens.

### Changed

- **Ted no longer appears twice**: the picture of him in his bubble is gone, he stands right below it.
- **His winter hat looks real**: red felt with folds and a fur cuff, bent over at the top, its tip hanging down at the side with a fur bobble. The tip has weight: it swings when he nods, shakes or turns his head.

### Fixed

- **Mouse and keyboard settings, more tools and other menus open over Ted**, no longer behind him.

## [1.1.0] – 2026-12-02 · Shap3D.ai 0.15.0

### Added

- **Tips from what you do**, each once: moving and undoing again and again (the arrow keys hold the direction), rectangles drawn line by line (the Rectangle tool, taken with a click), one copy after the other (“5x” or “/5” after the first), the Orbit tool taken again and again (the middle mouse button turns the view in every tool). A green dot on his figure; _Got it_ and he never gives that tip again.
- **What's new**: after an update a blue dot; clicked, he lists what each new version added and changed – its headlines and a sentence each, read from the CHANGELOG – and how many fixes it brought. _Got it_ until the next update; _View › What's new? (Ted)_ shows them again. The very first start shows nothing, and the CHANGELOG is only loaded when there is news.
- **Model check on request** (_Check the model_ in his bubble, or _Check the model (Ted)_ in the palette): in plain words, for the part of the model shown – a body that is not quite closed (a missing face; flat figures are left alone), faces turned inside out, loose lines, groups and components placed nowhere. _Show me_ opens the group with what he means selected; _Remove them_ purges the unused ones.
- **Ted in 3D**: a realistic figure (an FBX of 8,600 triangles with its picture inside, 3.5 MB, loaded when he first shows; the picture is drawn at 1024 px), seen from the front and whole across – chest up in the corner (180 × 190), head and shoulders in his bubble. It is one mesh with its face painted on, so it gets a skeleton – the body, which stays still, two neck joints so the head turns softly and stays rigid, a jaw and brows – with eyelids over the painted eyes and a dark mouth opening between the lips: he blinks and now and then looks calmly aside; when his bubble opens or a question has been typed (once typing pauses, not at every key) he talks for a moment – mouth, a raised brow, his head moving a little; he nods at a tip, news or a new tool, shakes his head at a problem and raises his brows with his head tilted at a question he cannot answer. Drawn at most 30 times a second, still with reduced motion. _3D figure_ in his bubble switches to the drawing, which needs no graphics power – kept for next time; the drawing also shows while he loads and without WebGL.
- **Show Ted** (_View_ menu and palette, a switch): hides him until switched on again – kept for next time, nothing of him is drawn meanwhile; _Ask Ted_ brings him back too.
- **Lessons** (_Lessons_ in his bubble, or _Lessons (Ted)_ in the palette): three small projects – a box, a key fob, a shelf – in three steps each. A lesson starts in a new, empty model tab; each step is ticked off as soon as the model shows it (a face drawn, a body pulled up, a group made, a hole pushed right through, four copies of a component – the person standing in every new model does not count), so undo takes it back. _Take this tool_ hands over the tool the step needs; when all are done he congratulates, and the lesson keeps a tick in the list.
- **Moods**: glad when the model is saved – brows up, two small nods and an open smile (not when a model is just opened); after five minutes without mouse or keys he yawns, and again now and then until you are back; from December to February he wears a red wool hat with a bobble. In the drawing too.

### Changed

- His bubble: his name, _Pause_ and close in one line at the top right next to his figure; Esc closes it, wherever the focus is.
- **An architect** in jacket and tie with a roll of plans under his arm, shaded so he looks round – no longer a cube with sunglasses.

## [1.0.0] – 2026-12-01 · Shap3D.ai 0.14.0

### Added

- **Ted M.**, a companion in the bottom left corner of the 3D view. Clicked, his bubble explains the tool in hand – what it does, its key and steps (the Instructor's texts) – and answers questions about using the app: the tools and twelve common questions (moving exactly, push/pull, groups and components, real size, missing faces, import, 3D printing, undo, saving, scripts, plugins, shadows), found by the words of the question. A tool found can be taken at once; what he does not know goes to the AI assistant.
- **Explains messages**: when the app reports a problem – a body that is not closed, a length it did not understand, a locked group, a failed save and eight more – a red dot appears on Ted. Clicked, he shows the message again and says what happened and what helps.
- Never in the way: a small dot when a tool is new to him, no pop-ups. _Take a break_ – away until tomorrow; _View › Ask Ted_ brings him back. His figure bobs gently (not with reduced motion) and turns while he looks something up.
- All texts in English, German, French, Spanish and Arabic.

### Changed

- An icon of its own in the plugin manager.
