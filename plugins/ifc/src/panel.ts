import type { Component } from 'vue';
import type { PluginContext } from '../../../src/plugins/types';
import { CLASS_CHOICES } from './ifcClasses';
import { ensureClassTag, ifcHolder, ifcOf, setIfc, typeOf, type IfcData, type IfcValue } from './ifcData';
import { commonSet, PROPERTY_TYPES, typedNumber, unitOf, withProperty, type PropertyKind } from './ifcProperties';
import { formatNumber, t } from './runtime';

type Field = keyof Omit<IfcData, 'class' | 'type' | 'properties' | 'quantities'>;

const muted = 'font-size:.75rem;opacity:.75';

/**
 * The "IFC properties" panel: the IFC data of the selected group or component – class, attributes
 * property sets and (read-only) quantities and what its type says. A Vue component built with the app's Vue (context.vue),
 * so the package needs no build step for templates.
 */
export const createPanel = (context: PluginContext): Component => {
  const { h, computed, defineComponent, reactive } = context.vue;
  const editor = context.editor;

  return defineComponent({
    name: 'S3dIfcPanel',
    setup() {
      // the model is not reactive – the editor bumps ui.revision after every change and ui.selRev after every selection change
      const selected = computed(() => {
        void editor.ui.revision;
        void editor.ui.selRev;
        const selection = editor.selected();
        if (selection.length !== 1 || selection[0].kind !== 'instance') {
          return null;
        }
        const instance = editor.entities.instances.get(selection[0].id);
        if (!instance) {
          return null;
        }
        let copies = 0;
        const count = (entities: typeof editor.model.root) => {
          for (const other of entities.instances.values()) {
            copies += other.definition === instance.definition ? 1 : 0;
            count(other.definition.entities);
          }
        };
        count(editor.model.root);
        return {
          instance,
          name: instance.name || instance.definition.name,
          data: ifcOf(instance),
          copies,
          shared: ifcHolder(instance) !== instance,
        };
      });

      const formatValue = ({ value, type }: IfcValue) => {
        if (typeof value === 'boolean') {
          return value ? t('ifc.panel.yes') : t('ifc.panel.no');
        }
        if (typeof value === 'number') {
          if (/AREA/.test(type)) {
            return editor.fmtArea(value);
          }
          if (/VOLUME/.test(type)) {
            return `${formatNumber(value, { maximumFractionDigits: 3 })} m³`; // i18n-ignore – unit symbol
          }
          if (/LENGTH/.test(type)) {
            return editor.fmt(value);
          }
          return formatNumber(value, { maximumFractionDigits: 3 });
        }
        return value == null ? '–' : String(value);
      };

      /** classify (or with '' unclassify) the selected group – the class is also its tag, as in SketchUp */
      const setClass = (ifcClass: string) => {
        const current = selected.value;
        if (!current) {
          return;
        }
        const name = ifcClass.trim();
        editor.commit('ifc.undo.classify', () => {
          const holder = ifcHolder(current.instance);
          const previous = ifcOf(current.instance);
          if (!name) {
            setIfc(holder, undefined);
            if (previous && current.instance.tag === previous.class) {
              current.instance.tag = undefined;
            }
            return;
          }
          setIfc(holder, { ...previous, class: name });
          current.instance.tag = ensureClassTag(editor.model, name);
        });
      };

      const setField = (field: Field, value: string) => {
        const current = selected.value;
        if (!current?.data) {
          return;
        }
        editor.commit('ifc.undo.edit', () => {
          const data: IfcData = { ...current.data!, [field]: value.trim() || undefined };
          if (data[field] === undefined) {
            delete data[field];
          }
          setIfc(ifcHolder(current.instance), data);
        });
      };

      const setProperty = (setName: string, name: string, value: IfcValue | undefined) => {
        const current = selected.value;
        if (current?.data) {
          editor.commit('ifc.undo.property', () => setIfc(ifcHolder(current.instance), withProperty(current.data!, setName, name, value)));
        }
      };

      /** a yes/no value as a list, everything else as a text field */
      const yesNo = (value: boolean, label: string, onChange: (value: boolean) => void) =>
        h(
          'select',
          {
            class: 's3d-input',
            'aria-label': label,
            value: String(value),
            onChange: (event: Event) => onChange((event.target as HTMLSelectElement).value === 'true'),
          },
          [h('option', { value: 'true' }, t('ifc.panel.yes')), h('option', { value: 'false' }, t('ifc.panel.no'))],
        );
      const propertyInput = (setName: string, name: string, { value, type }: IfcValue) => {
        if (typeof value === 'boolean') {
          return yesNo(value, name, (changed) => setProperty(setName, name, { value: changed, type }));
        }
        const change = (event: Event) => {
          const field = event.target as HTMLInputElement;
          const changed = typeof value === 'number' ? typedNumber(field.value) : field.value;
          if (changed === null) {
            // not a number: back to what it was
            field.value = String(value);
            return;
          }
          setProperty(setName, name, { value: changed, type });
        };
        return h('input', { class: 's3d-input', 'aria-label': name, value: String(value ?? ''), onChange: change });
      };
      const propertyRow = (setName: string, name: string, value: IfcValue) =>
        h('div', { key: `${setName}|${name}`, class: 's3d-row', style: 'font-size:.75rem' }, [
          h('span', { class: 's3d-label', style: 'overflow:hidden;text-overflow:ellipsis', title: name }, name),
          propertyInput(setName, name, value),
          typeof value.value === 'number' && unitOf(value.type) ? h('span', { style: muted }, unitOf(value.type)) : null,
          h(
            'button',
            {
              class: 's3d-btn small',
              title: t('ifc.panel.removeProperty'),
              'aria-label': `${t('ifc.panel.removeProperty')}: ${name}`,
              onClick: () => setProperty(setName, name, undefined),
            },
            '×',
          ),
        ]);

      /** the property to add */
      const added = reactive({ set: '', name: '', kind: 'text' as PropertyKind, value: '', yes: true });
      const addedValue = () =>
        added.kind === 'yesNo' ? added.yes : added.kind === 'text' ? added.value.trim() || null : typedNumber(added.value);
      const addProperty = (data: IfcData) => {
        const value = addedValue();
        if (added.name.trim() && value !== null) {
          setProperty(added.set.trim() || commonSet(data.class), added.name.trim(), { value, type: PROPERTY_TYPES[added.kind] });
          added.name = '';
          added.value = '';
        }
      };
      const addedField = (key: 'set' | 'name' | 'value', label: string, extra: Record<string, unknown> = {}) =>
        h('input', {
          class: 's3d-input',
          'aria-label': label,
          value: added[key],
          onInput: (event: Event) => (added[key] = (event.target as HTMLInputElement).value),
          ...extra,
        });
      const addForm = (data: IfcData) => [
        h('div', { class: 's3d-section-title' }, t('ifc.panel.addProperty')),
        row(
          t('ifc.panel.propertySet'),
          addedField('set', t('ifc.panel.propertySet'), { list: 's3d-ifc-sets', placeholder: commonSet(data.class) }),
        ),
        h(
          'datalist',
          { id: 's3d-ifc-sets' },
          Object.keys(data.properties ?? {}).map((setName) => h('option', { value: setName })),
        ),
        row(t('ifc.panel.propertyName'), addedField('name', t('ifc.panel.propertyName'))),
        row(
          t('ifc.panel.propertyKind'),
          h(
            'select',
            {
              class: 's3d-input',
              'aria-label': t('ifc.panel.propertyKind'),
              value: added.kind,
              onChange: (event: Event) => (added.kind = (event.target as HTMLSelectElement).value as PropertyKind),
            },
            (Object.keys(PROPERTY_TYPES) as PropertyKind[]).map((kind) => {
              const unit = unitOf(PROPERTY_TYPES[kind]);
              return h('option', { value: kind }, t(`ifc.panel.kinds.${kind}`) + (unit ? ` (${unit})` : ''));
            }),
          ),
        ),
        row(
          t('ifc.panel.propertyValue'),
          added.kind === 'yesNo'
            ? yesNo(added.yes, t('ifc.panel.propertyValue'), (value) => (added.yes = value))
            : addedField('value', t('ifc.panel.propertyValue'), {
                onKeydown: (event: KeyboardEvent) => event.key === 'Enter' && addProperty(data),
              }),
        ),
        h(
          'button',
          { class: 's3d-btn small', disabled: !added.name.trim() || addedValue() === null, onClick: () => addProperty(data) },
          t('ifc.panel.add'),
        ),
      ];

      const row = (label: string, content: ReturnType<typeof h>) =>
        h('div', { class: 's3d-row' }, [h('span', { class: 's3d-label' }, label), content]);
      const input = (value: string, onChange: (value: string) => void, extra: Record<string, unknown> = {}) =>
        h('input', { class: 's3d-input', value, onChange: (event: Event) => onChange((event.target as HTMLInputElement).value), ...extra });
      const fieldRow = (field: Field, label: string, data: IfcData) =>
        row(
          label,
          input(data[field] ?? '', (value) => setField(field, value)),
        );

      return () => {
        const current = selected.value;
        if (!current) {
          return h('p', { style: `margin:.25rem 0;${muted}` }, t('ifc.panel.selectGroup'));
        }
        const data = current.data;
        const children = [
          h('div', { style: 'margin:.25rem 0 .625rem;font-weight:600' }, current.name),
          row(
            t('ifc.panel.class'),
            input(data?.class ?? '', setClass, { list: 's3d-ifc-classes', placeholder: t('ifc.panel.unclassified') }),
          ),
          h(
            'datalist',
            { id: 's3d-ifc-classes' },
            CLASS_CHOICES.map((choice) => h('option', { value: choice })),
          ),
        ];
        if (data) {
          children.push(
            fieldRow('predefinedType', t('ifc.panel.predefinedType'), data),
            fieldRow('objectType', t('ifc.panel.objectType'), data),
            fieldRow('material', t('ifc.panel.material'), data),
            row(
              'GlobalId',
              h(
                'span',
                { style: 'font-family:monospace;font-size:.75rem;overflow:hidden;text-overflow:ellipsis', title: t('ifc.panel.guidHint') },
                data.guid ?? t('ifc.panel.guidOnExport'),
              ),
            ),
          );
          if (current.shared && current.copies > 1) {
            children.push(h('p', { style: `margin:0 0 .5rem;${muted}` }, t('ifc.panel.sharedData', { count: current.copies })));
          }
          const type = typeOf(editor.model, data);
          if (type) {
            const typeName = type.name ?? type.class;
            children.push(row(t('ifc.panel.type'), h('span', { title: type.class }, typeName)));
          }
          for (const [setName, values] of Object.entries(data.properties ?? {})) {
            children.push(h('div', { class: 's3d-section-title' }, setName));
            children.push(...Object.entries(values).map(([name, value]) => propertyRow(setName, name, value)));
          }
          children.push(...addForm(data));
          for (const [sets, suffix] of [
            [data.quantities, ''],
            [type?.properties, ` (${t('ifc.panel.type')})`],
            [type?.quantities, ` (${t('ifc.panel.type')})`],
          ] as const) {
            for (const [setName, values] of Object.entries(sets ?? {})) {
              children.push(h('div', { class: 's3d-section-title' }, setName + suffix));
              for (const [property, value] of Object.entries(values)) {
                const shown = formatValue(value);
                children.push(
                  h('div', { class: 's3d-row', style: 'font-size:.75rem' }, [
                    h('span', { class: 's3d-label', style: 'overflow:hidden;text-overflow:ellipsis', title: property }, property),
                    h('span', { style: 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', title: shown }, shown),
                  ]),
                );
              }
            }
          }
          children.push(
            h(
              'button',
              { class: 's3d-btn small', style: 'display:block;margin-top:.75rem', onClick: () => setClass('') },
              t('ifc.panel.remove'),
            ),
          );
        }
        return h('div', children);
      };
    },
  });
};
