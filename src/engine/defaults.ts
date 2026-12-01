import * as THREE from 'three';
import { useLocalStorage } from '@vueuse/core';
import type { Editor } from './editor';
import { Entities, type Definition } from '../core/model';
import { PEOPLE, DEFAULT_PERSON, buildPerson } from '../core/people';

/** Face-me component definition for one of the reference people (reused if already in the model). */
export const personDefinition = (editor: Editor, key = DEFAULT_PERSON): Definition => {
  const person = PEOPLE[key] ?? PEOPLE[DEFAULT_PERSON];
  const name = person.label;
  const existing = [...editor.model.definitions.values()].find(
    (definition) => definition.isComponent && definition.faceMe && definition.name === name,
  );
  if (existing) {
    return existing;
  }
  const ents = new Entities();
  buildPerson(ents, person.svg);
  const def = editor.model.newDefinition(name, true, ents);
  def.faceMe = true;
  return def;
};

/** SketchUp's default template contains a reference person next to the origin. */
export const addScaleFigure = (editor: Editor, key = DEFAULT_PERSON) => {
  editor.model.root.addInstance(personDefinition(editor, key), new THREE.Matrix4().makeTranslation(1.1, 0.6, 0), '');
  editor.invalidate();
};

export const installDefaults = (editor: Editor) => {
  editor.onNewModel.push(() => addScaleFigure(editor));
};

/** the switch in the File menu, remembered in the browser: off, nothing is kept for a reload (see session.ts) */
export const autosaveOn = useLocalStorage('s3d.autosave', true);
