// Faces to a STEP file (AP214): one part per group, its flat faces as polygons (FACE_SURFACE with POLY_LOOPs on their
// plane) – a closed group a faceted solid, an open one a surface model – in millimetres, with the faces' colours.
// Plain numbers, so the tests run in node and read the file back with OpenCascade.

export type Point = [number, number, number];

export interface StepFace {
  /** in metres, counter-clockwise seen from the front */
  outer: Point[];
  holes: Point[][];
  /** #rrggbb or null */
  color: string | null;
}
export interface StepPart {
  name: string;
  faces: StepFace[];
}

/** a STEP string: quotes doubled, only printable ASCII (others as \X2\…\X0\) */
const text = (value: string) =>
  `'${[...value.replace(/'/g, "''")]
    .map((char) =>
      char.charCodeAt(0) >= 32 && char.charCodeAt(0) < 127
        ? char
        : `\\X2\\${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`,
    )
    .join('')}'`;
/** a REAL: always with a decimal point, no more digits than a millimetre needs */
const real = (value: number) => {
  const rounded = Math.abs(value) < 1e-9 ? 0 : Number(value.toFixed(6));
  return Number.isInteger(rounded) ? `${rounded}.` : String(rounded);
};
const keyOf = (point: Point) => point.map((value) => Math.round(value * 1e6)).join(',');

/** a polygon's normal by Newell's method, normalised – null for a polygon without area */
const normalOf = (points: Point[]): Point | null => {
  const normal: Point = [0, 0, 0];
  points.forEach(([x, y, z], index) => {
    const [nx, ny, nz] = points[(index + 1) % points.length];
    normal[0] += (y - ny) * (z + nz);
    normal[1] += (z - nz) * (x + nx);
    normal[2] += (x - nx) * (y + ny);
  });
  const length = Math.hypot(...normal);
  return length > 1e-12 ? (normal.map((value) => value / length) as Point) : null;
};

/** whether every edge of the faces meets exactly one other face, the other way round – a closed solid */
export const isClosed = (faces: StepFace[]) => {
  const edges = new Map<string, number>();
  for (const face of faces) {
    for (const loop of [face.outer, ...face.holes]) {
      loop.forEach((point, index) => {
        const key = `${keyOf(point)}>${keyOf(loop[(index + 1) % loop.length])}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      });
    }
  }
  return [...edges].every(([key, count]) => {
    const [from, to] = key.split('>');
    return count === 1 && edges.get(`${to}>${from}`) === 1;
  });
};

export const writeStep = (parts: StepPart[], header: { name: string; application: string; date: string }) => {
  const lines: string[] = [];
  const add = (entity: string) => {
    lines.push(`#${lines.length + 1}=${entity};`);
    return `#${lines.length}`;
  };
  const direction = (value: number[]) => add(`DIRECTION('',(${value.map(real).join(',')}))`);

  const context = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${context})`);
  const length = add('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const angle = add('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const solidAngle = add('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const uncertainty = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),${length},'distance_accuracy_value','confusion accuracy')`);
  const geometry = add(
    `( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${length},${angle},${solidAngle})) REPRESENTATION_CONTEXT('Context','3D') )`,
  );
  const productContext = add(`PRODUCT_CONTEXT('',${context},'mechanical')`);
  const definitionContext = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${context},'design')`);
  const origin = add(`AXIS2_PLACEMENT_3D('',${add("CARTESIAN_POINT('',(0.,0.,0.))")},${direction([0, 0, 1])},${direction([1, 0, 0])})`);
  // one style per colour, used by every face of that colour
  const styles = new Map<string, string>();
  const styleOf = (hex: string) => {
    let style = styles.get(hex);
    if (!style) {
      const rgb = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
      const colour = add(`COLOUR_RGB('',${rgb.map(real).join(',')})`);
      const fill = add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${colour})`)}))`);
      const side = add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${fill})`)}))`);
      style = add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${side})`)}))`);
      styles.set(hex, style);
    }
    return style;
  };
  const styled: string[] = [];
  let written = 0;

  for (const part of parts) {
    const points = new Map<string, string>();
    const pointOf = (point: Point) => {
      const key = keyOf(point);
      let id = points.get(key);
      if (!id) {
        id = add(`CARTESIAN_POINT('',(${point.map((value) => real(value * 1000)).join(',')}))`);
        points.set(key, id);
      }
      return id;
    };
    const faces: { id: string; color: string | null }[] = [];
    for (const face of part.faces) {
      const normal = normalOf(face.outer);
      if (!normal || face.outer.length < 3) {
        continue;
      }
      const along = face.outer[1].map((value, axis) => value - face.outer[0][axis]);
      const size = Math.hypot(...along);
      const plane = add(
        `PLANE('',${add(`AXIS2_PLACEMENT_3D('',${pointOf(face.outer[0])},${direction(normal)},${direction(along.map((value) => value / size))})`)})`,
      );
      const bounds = [
        add(`FACE_OUTER_BOUND('',${add(`POLY_LOOP('',(${face.outer.map(pointOf).join(',')}))`)},.T.)`),
        ...face.holes.map((hole) => add(`FACE_BOUND('',${add(`POLY_LOOP('',(${hole.map(pointOf).join(',')}))`)},.T.)`)),
      ];
      faces.push({ id: add(`FACE_SURFACE('',(${bounds.join(',')}),${plane},.T.)`), color: face.color });
    }
    if (!faces.length) {
      continue;
    }
    written++;
    const closed = isClosed(part.faces);
    const ids = faces.map((face) => face.id).join(',');
    const item = closed
      ? add(`FACETED_BREP(${text(part.name)},${add(`CLOSED_SHELL('',(${ids}))`)})`)
      : add(`SHELL_BASED_SURFACE_MODEL(${text(part.name)},(${add(`OPEN_SHELL('',(${ids}))`)}))`);
    const representation = add(
      `${closed ? 'FACETED_BREP_SHAPE_REPRESENTATION' : 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION'}('',(${origin},${item}),${geometry})`,
    );
    const product = add(`PRODUCT(${text(part.name)},${text(part.name)},'',(${productContext}))`);
    const formation = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
    const definition = add(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`)},${representation})`);
    // one colour for the whole part when all its faces share it, else each face its own
    const colors = new Set(faces.map((face) => face.color));
    if (colors.size === 1 && faces[0].color) {
      styled.push(add(`STYLED_ITEM('color',(${styleOf(faces[0].color)}),${item})`));
    } else {
      for (const face of faces) {
        if (face.color) {
          styled.push(add(`STYLED_ITEM('color',(${styleOf(face.color)}),${face.id})`));
        }
      }
    }
  }
  if (styled.length) {
    add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${geometry})`);
  }
  return {
    parts: written,
    text: [
      'ISO-10303-21;',
      'HEADER;',
      `FILE_DESCRIPTION((${text(header.name)}),'2;1');`,
      `FILE_NAME(${text(header.name)},${text(header.date)},(''),(''),${text(header.application)},${text(header.application)},'');`,
      "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
      'ENDSEC;',
      'DATA;',
      ...lines,
      'ENDSEC;',
      'END-ISO-10303-21;',
      '',
    ].join('\n'),
  };
};
