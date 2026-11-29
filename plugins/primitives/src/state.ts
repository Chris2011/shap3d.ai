// What the catalog will place next: the chosen shape and the sizes of every shape (kept while the app runs).
import { reactive } from 'vue';
import { SHAPE_KINDS, defaultsOf, type ShapeKind } from './shapes';

interface CatalogState {
  kind: ShapeKind;
  values: Record<ShapeKind, Record<string, number>>;
}

let state: CatalogState | null = null;
/** made on first use – the package's `vue` is the app's only once the plugin runs */
export const useCatalog = () =>
  (state ??= reactive<CatalogState>({
    kind: 'cylinder',
    values: Object.fromEntries(SHAPE_KINDS.map((kind) => [kind, defaultsOf(kind)])) as CatalogState['values'],
  }));
