// A small STEP file (AP214) for the tests and the demo: boxes as B-rep solids, each a part with a name and a colour, in
// millimetres. Written by hand from the standard's entities – OpenCascade reads it like a file from a CAD program.

export interface FixtureBox {
  name: string;
  /** corner with the smallest coordinates and the sizes, in mm */
  at: [number, number, number];
  size: [number, number, number];
  /** 0–1 */
  color: [number, number, number];
}

const real = (value: number) => (Number.isInteger(value) ? `${value}.` : String(value));

export const stepText = (boxes: FixtureBox[]) => {
  const lines: string[] = [];
  let next = 1;
  const add = (entity: string) => {
    const id = next++;
    lines.push(`#${id}=${entity};`);
    return `#${id}`;
  };
  const point = (p: number[]) => add(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`);
  const direction = (d: number[]) => add(`DIRECTION('',(${d.map(real).join(',')}))`);
  const placement = (origin: number[], z: number[], x: number[]) =>
    add(`AXIS2_PLACEMENT_3D('',${point(origin)},${direction(z)},${direction(x)})`);

  const context = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${context})`);
  const length = add('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const angle = add('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const solidAngle = add('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const uncertainty = add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${length},'distance_accuracy_value','confusion accuracy')`);
  const geometry = add(
    `( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${length},${angle},${solidAngle})) REPRESENTATION_CONTEXT('Context','3D') )`,
  );
  const productContext = add(`PRODUCT_CONTEXT('',${context},'mechanical')`);
  const definitionContext = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${context},'design')`);
  const styled: string[] = [];

  for (const box of boxes) {
    const [x0, y0, z0] = box.at;
    const [x1, y1, z1] = [x0 + box.size[0], y0 + box.size[1], z0 + box.size[2]];
    const corners = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ];
    const vertices = corners.map((corner) => add(`VERTEX_POINT('',${point(corner)})`));
    const edges = new Map<string, string>();
    /** the edge from corner a to b – made once, used the other way round by the face beside it */
    const orientedEdge = (a: number, b: number) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let edge = edges.get(key);
      if (!edge) {
        const [from, to] = a < b ? [a, b] : [b, a];
        const delta = corners[to].map((value, axis) => value - corners[from][axis]);
        const size = Math.hypot(...delta);
        const line = add(
          `LINE('',${point(corners[from])},${add(`VECTOR('',${direction(delta.map((value) => value / size))},${real(size)})`)})`,
        );
        edge = add(`EDGE_CURVE('',${vertices[from]},${vertices[to]},${line},.T.)`);
        edges.set(key, edge);
      }
      return add(`ORIENTED_EDGE('',*,*,${edge},${a < b ? '.T.' : '.F.'})`);
    };
    // counter-clockwise seen from outside, with the outward normal and a direction along the first side
    const faces: [number[], number[]][] = [
      [
        [0, 3, 2, 1],
        [0, 0, -1],
      ],
      [
        [4, 5, 6, 7],
        [0, 0, 1],
      ],
      [
        [0, 1, 5, 4],
        [0, -1, 0],
      ],
      [
        [1, 2, 6, 5],
        [1, 0, 0],
      ],
      [
        [2, 3, 7, 6],
        [0, 1, 0],
      ],
      [
        [3, 0, 4, 7],
        [-1, 0, 0],
      ],
    ];
    const faceIds = faces.map(([loop, normal]) => {
      const edgeLoop = add(`EDGE_LOOP('',(${loop.map((corner, index) => orientedEdge(corner, loop[(index + 1) % 4])).join(',')}))`);
      const along = corners[loop[1]].map((value, axis) => value - corners[loop[0]][axis]);
      const size = Math.hypot(...along);
      const plane = add(
        `PLANE('',${placement(
          corners[loop[0]],
          normal,
          along.map((value) => value / size),
        )})`,
      );
      return add(`ADVANCED_FACE('',(${add(`FACE_OUTER_BOUND('',${edgeLoop},.T.)`)}),${plane},.T.)`);
    });
    const solid = add(`MANIFOLD_SOLID_BREP('${box.name}',${add(`CLOSED_SHELL('',(${faceIds.join(',')}))`)})`);
    const representation = add(
      `ADVANCED_BREP_SHAPE_REPRESENTATION('',(${placement([0, 0, 0], [0, 0, 1], [1, 0, 0])},${solid}),${geometry})`,
    );
    const product = add(`PRODUCT('${box.name}','${box.name}','',(${productContext}))`);
    const formation = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
    const definition = add(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`)},${representation})`);
    const colour = add(`COLOUR_RGB('',${box.color.map(real).join(',')})`);
    const fill = add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${colour})`)}))`);
    const side = add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${fill})`)}))`);
    const usage = add(`SURFACE_STYLE_USAGE(.BOTH.,${side})`);
    styled.push(add(`STYLED_ITEM('color',(${add(`PRESENTATION_STYLE_ASSIGNMENT((${usage}))`)}),${solid})`));
  }
  add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${geometry})`);

  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('Shap3D.ai test boxes'),'2;1');",
    "FILE_NAME('boxes.step','2026-12-07T00:00:00',(''),(''),'','','');",
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
};
