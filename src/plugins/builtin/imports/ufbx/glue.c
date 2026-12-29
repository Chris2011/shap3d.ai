// Flat calls into ufbx for the FBX import (built to ufbx.wasm by scripts/build-ufbx.mjs).
// One scene at a time: load, read nodes, meshes, materials and textures through these functions, free.
#include "ufbx.h"
#include <stdlib.h>
#include <string.h>

#define EXPORT __attribute__((visibility("default")))

static ufbx_scene *scene;
/** the scene at a moment of a take (glue_take_at) */
static ufbx_scene *moved;
static ufbx_error error;

EXPORT void *glue_alloc(size_t size) { return malloc(size); }
EXPORT void glue_free(void *pointer) { free(pointer); }

static void free_surfaces(void);
EXPORT void glue_close(void) {
  if (moved) {
    ufbx_free_scene(moved);
    moved = NULL;
  }
  if (scene) {
    free_surfaces();
    ufbx_free_scene(scene);
    scene = NULL;
  }
}

/** reads the file; 0 when it is no FBX ufbx can read (glue_error says why) */
EXPORT int glue_load(const void *data, size_t size) {
  glue_close();
  ufbx_load_opts opts = {0};
  // y up in metres, as three.js has it – the import turns it to z up
  opts.target_axes = ufbx_axes_right_handed_y_up;
  opts.target_unit_meters = 1.0f;
  opts.space_conversion = UFBX_SPACE_CONVERSION_MODIFY_GEOMETRY;
  opts.generate_missing_normals = true;
  opts.use_blender_pbr_material = true;
  // cameras look along −z with y up, as three.js' do (FBX's own look along +x)
  opts.target_camera_axes = ufbx_axes_right_handed_y_up;
  // and spots shine along −z (FBX's own along −y)
  opts.target_light_axes = ufbx_axes_right_handed_y_up;
  scene = ufbx_load_memory(data, size, &opts, &error);
  return scene != NULL;
}
EXPORT const char *glue_error(void) { return error.info_length ? error.info : error.description.data; }

// ---------- nodes: the ones with a mesh

EXPORT size_t glue_node_count(void) { return scene->nodes.count; }
EXPORT const char *glue_node_name(size_t node) { return scene->nodes.data[node]->name.data; }
/** whether a take shows and hides the node */
EXPORT int glue_node_blinks(size_t node) {
  for (size_t i = 0; i < scene->anim_layers.count; i++) {
    ufbx_anim_prop_list props = ufbx_find_anim_props(scene->anim_layers.data[i], &scene->nodes.data[node]->element);
    for (size_t k = 0; k < props.count; k++) {
      if (!strcmp(props.data[k].prop_name.data, "Visibility")) {
        return 1;
      }
    }
  }
  return 0;
}
static int by_blender(void) {
  return scene->metadata.exporter == UFBX_EXPORTER_BLENDER_BINARY || scene->metadata.exporter == UFBX_EXPORTER_BLENDER_ASCII;
}
/** a coarser level of detail: the levels lie at one place, the finest first */
static int is_coarser(const ufbx_node *node) {
  const ufbx_node *parent = node->parent;
  return parent && parent->attrib_type == UFBX_ELEMENT_LOD_GROUP && parent->children.data[0] != node;
}
enum { SEEN, HIDDEN, COARSER, UNREAD };
/** whether the node is seen at some time, or why not: hidden, by itself or with a node it hangs in, or in a coarser level of detail */
static int seen_as(const ufbx_node *node) {
  int inherits = 1;
  for (; node; node = node->parent) {
    if (inherits && !node->visible && !glue_node_blinks(node->typed_id)) {
      return HIDDEN;
    }
    // Blender's objects stay when the one they hang on is hidden, though its files say otherwise
    inherits = inherits && !by_blender() && ufbx_find_int(&node->props, "Visibility Inheritance", 1);
    if (is_coarser(node)) {
      return COARSER;
    }
  }
  return SEEN;
}
static int is_seen(const ufbx_node *node) { return seen_as(node) == SEEN; }
/** what the import leaves out with this node: 0 nothing, 1 something hidden, 2 a coarser level of detail (counted once, whatever
 *  lies in it), 3 a trimmed NURBS surface, whose shape ufbx does not read */
EXPORT int glue_node_left(size_t node) {
  const ufbx_node *owner = scene->nodes.data[node];
  if (is_coarser(owner)) {
    return is_seen(owner->parent) ? COARSER : SEEN;
  }
  ufbx_element_type type = owner->attrib_type;
  int trimmed = type == UFBX_ELEMENT_NURBS_TRIM_SURFACE;
  if (!owner->mesh && !trimmed && type != UFBX_ELEMENT_NURBS_SURFACE && type != UFBX_ELEMENT_NURBS_CURVE && type != UFBX_ELEMENT_LINE_CURVE) {
    return SEEN;
  }
  int seen = seen_as(owner);
  return seen == HIDDEN ? HIDDEN : seen == SEEN && trimmed ? UNREAD : SEEN;
}
/** the meshes made of NURBS surfaces, by their node */
static ufbx_mesh **surfaces;
static size_t steps(uint32_t wanted) { return wanted < 1 ? 1 : wanted > 16 ? 16 : wanted; }
static void free_surfaces(void) {
  for (size_t i = 0; surfaces && i < scene->nodes.count; i++) {
    if (surfaces[i]) {
      ufbx_free_mesh(surfaces[i]);
    }
  }
  free(surfaces);
  surfaces = NULL;
}
/** the node's mesh, or its NURBS surface as one, as finely as the file wants it; NULL: it has none (a trimmed surface too) */
static const ufbx_mesh *mesh_of(size_t node) {
  const ufbx_node *owner = scene->nodes.data[node];
  if (owner->mesh || owner->attrib_type != UFBX_ELEMENT_NURBS_SURFACE) {
    return owner->mesh;
  }
  if (!surfaces) {
    surfaces = calloc(scene->nodes.count, sizeof(ufbx_mesh *));
  }
  if (!surfaces[node]) {
    const ufbx_nurbs_surface *surface = ufbx_as_nurbs_surface(owner->attrib);
    ufbx_tessellate_surface_opts opts = {0};
    opts.span_subdivision_u = steps(surface->span_subdivision_u);
    opts.span_subdivision_v = steps(surface->span_subdivision_v);
    surfaces[node] = ufbx_tessellate_nurbs_surface(surface, &opts, NULL);
  }
  return surfaces[node];
}
/** a mesh to be seen – at least at some time */
EXPORT int glue_node_has_mesh(size_t node) {
  return is_seen(scene->nodes.data[node]) && mesh_of(node) != NULL;
}
/** the node it hangs in, −1 for the scene's root */
EXPORT int32_t glue_node_parent(size_t node) {
  const ufbx_node *parent = scene->nodes.data[node]->parent;
  return parent && !parent->is_root ? (int32_t)parent->typed_id : -1;
}
EXPORT int glue_node_is_root(size_t node) { return scene->nodes.data[node]->is_root; }

// the node's own properties ("User Properties" in 3ds Max, custom properties in Blender)
static const ufbx_prop *user_prop(size_t node, size_t number) {
  const ufbx_prop_list *list = &scene->nodes.data[node]->props.props;
  for (size_t i = 0; i < list->count; i++) {
    if ((list->data[i].flags & UFBX_PROP_FLAG_USER_DEFINED) && number-- == 0) {
      return &list->data[i];
    }
  }
  return NULL;
}
EXPORT size_t glue_node_prop_count(size_t node) {
  size_t count = 0;
  while (user_prop(node, count)) {
    count++;
  }
  return count;
}
EXPORT const char *glue_node_prop_name(size_t node, size_t number) { return user_prop(node, number)->name.data; }
/** 0 text, 1 whole number or yes/no, 2 number, 3 something else (a colour, a vector – given as its first number) */
EXPORT int glue_node_prop_kind(size_t node, size_t number) {
  switch (user_prop(node, number)->type) {
    case UFBX_PROP_STRING: return 0;
    case UFBX_PROP_BOOLEAN:
    case UFBX_PROP_INTEGER: return 1;
    case UFBX_PROP_NUMBER: return 2;
    default: return 3;
  }
}
EXPORT const char *glue_node_prop_text(size_t node, size_t number) { return user_prop(node, number)->value_str.data; }
EXPORT double glue_node_prop_number(size_t node, size_t number) {
  const ufbx_prop *prop = user_prop(node, number);
  return prop->type == UFBX_PROP_INTEGER || prop->type == UFBX_PROP_BOOLEAN ? (double)prop->value_int : prop->value_real;
}

static double matrix[16];
/** where the node's mesh lies in the scene: a column-major 4 × 4 matrix */
EXPORT const double *glue_node_matrix(size_t node) {
  const ufbx_matrix *m = &scene->nodes.data[node]->geometry_to_world;
  for (int column = 0; column < 4; column++) {
    for (int row = 0; row < 3; row++) {
      matrix[column * 4 + row] = m->cols[column].v[row];
    }
    matrix[column * 4 + 3] = column == 3 ? 1.0 : 0.0;
  }
  return matrix;
}

/** where the node itself lies in the scene (a camera's place and turn): a column-major 4 × 4 matrix */
EXPORT const double *glue_node_world(size_t node) {
  const ufbx_matrix *m = &scene->nodes.data[node]->node_to_world;
  for (int column = 0; column < 4; column++) {
    for (int row = 0; row < 3; row++) {
      matrix[column * 4 + row] = m->cols[column].v[row];
    }
    matrix[column * 4 + 3] = column == 3 ? 1.0 : 0.0;
  }
  return matrix;
}
/** 0 no camera, 1 perspective, 2 orthographic */
EXPORT int glue_node_camera(size_t node) {
  const ufbx_camera *camera = scene->nodes.data[node]->camera;
  return !camera ? 0 : camera->projection_mode == UFBX_PROJECTION_MODE_ORTHOGRAPHIC ? 2 : 1;
}
/** the camera's field of view from top to bottom (degrees) */
EXPORT float glue_node_camera_fov(size_t node) { return (float)scene->nodes.data[node]->camera->field_of_view_deg.y; }
/** the same at the moment of glue_take_at */
EXPORT float glue_moved_camera_fov(size_t node) { return (float)moved->nodes.data[node]->camera->field_of_view_deg.y; }

/** 0 no lamp (an area and a volume are none), 1 point, 2 spot, 3 sun */
EXPORT int glue_node_light(size_t node) {
  const ufbx_light *light = scene->nodes.data[node]->light;
  if (!light || !light->cast_light) return 0;
  return light->type == UFBX_LIGHT_POINT ? 1 : light->type == UFBX_LIGHT_SPOT ? 2 : light->type == UFBX_LIGHT_DIRECTIONAL ? 3 : 0;
}
static float lamp[6];
/** its colour (r, g, b as the file has them), strength (1 = 100 in the file) and a spot's inner and outer cone (degrees across) */
static const float *lamp_of(const ufbx_light *light) {
  lamp[0] = (float)light->color.x, lamp[1] = (float)light->color.y, lamp[2] = (float)light->color.z;
  lamp[3] = (float)light->intensity;
  lamp[4] = (float)light->inner_angle, lamp[5] = (float)light->outer_angle;
  return lamp;
}
EXPORT const float *glue_node_light_values(size_t node) { return lamp_of(scene->nodes.data[node]->light); }
/** the same at the moment of glue_take_at */
EXPORT const float *glue_moved_light_values(size_t node) { return lamp_of(moved->nodes.data[node]->light); }

// ---------- the skin of a node's mesh: the bones it hangs on (a mesh has one skin; a second one is left out)

static const ufbx_skin_deformer *skin_of(const ufbx_mesh *mesh) {
  return mesh->skin_deformers.count ? mesh->skin_deformers.data[0] : NULL;
}
EXPORT int glue_node_is_bone(size_t node) { return scene->nodes.data[node]->bone != NULL; }
/** how many bones move the node's mesh, 0: none */
EXPORT size_t glue_skin_bone_count(size_t node) {
  const ufbx_skin_deformer *skin = skin_of(mesh_of(node));
  return skin ? skin->clusters.count : 0;
}
/** the node of one of them */
EXPORT int32_t glue_skin_bone(size_t node, size_t number) {
  return (int32_t)skin_of(mesh_of(node))->clusters.data[number]->bone_node->typed_id;
}
/** from the mesh's points to the bone's own coordinates: a column-major 4 × 4 matrix */
EXPORT const double *glue_skin_bone_matrix(size_t node, size_t number) {
  const ufbx_matrix *m = &skin_of(mesh_of(node))->clusters.data[number]->geometry_to_bone;
  for (int column = 0; column < 4; column++) {
    for (int row = 0; row < 3; row++) {
      matrix[column * 4 + row] = m->cols[column].v[row];
    }
    matrix[column * 4 + 3] = column == 3 ? 1.0 : 0.0;
  }
  return matrix;
}

// ---------- the shapes (blend shapes, morph targets) of a node's mesh: one per step of a channel, so a channel with
// in-between shapes has several

static const ufbx_blend_keyframe *shape_of(const ufbx_scene *from, size_t node, size_t number, const ufbx_blend_channel **channel) {
  const ufbx_mesh *mesh = from == scene ? mesh_of(node) : from->nodes.data[node]->mesh;
  for (size_t i = 0; i < mesh->blend_deformers.count; i++) {
    const ufbx_blend_channel_list *channels = &mesh->blend_deformers.data[i]->channels;
    for (size_t k = 0; k < channels->count; k++) {
      const ufbx_blend_channel *at = channels->data[k];
      if (number < at->keyframes.count) {
        if (channel) {
          *channel = at;
        }
        return &at->keyframes.data[number];
      }
      number -= at->keyframes.count;
    }
  }
  return NULL;
}
EXPORT size_t glue_shape_count(size_t node) {
  size_t count = 0;
  while (shape_of(scene, node, count, NULL)) {
    count++;
  }
  return count;
}
/** the channel's name, or the shape's own */
EXPORT const char *glue_shape_name(size_t node, size_t number) {
  const ufbx_blend_channel *channel;
  const ufbx_blend_keyframe *key = shape_of(scene, node, number, &channel);
  return channel->name.length ? channel->name.data : key->shape->name.data;
}
/** the strength of its channel at which it is there in full: 1, less for an in-between shape */
EXPORT double glue_shape_full(size_t node, size_t number) { return shape_of(scene, node, number, NULL)->target_weight; }
/** how strong it is in the file, or at the moment of glue_take_at */
EXPORT double glue_shape_strength(size_t node, size_t number) { return shape_of(scene, node, number, NULL)->effective_weight; }
EXPORT double glue_moved_strength(size_t node, size_t number) { return shape_of(moved, node, number, NULL)->effective_weight; }

// ---------- the takes: the motions in the file

EXPORT size_t glue_take_count(void) { return scene->anim_stacks.count; }
EXPORT const char *glue_take_name(size_t take) { return scene->anim_stacks.data[take]->name.data; }
/** seconds */
EXPORT double glue_take_start(size_t take) { return scene->anim_stacks.data[take]->time_begin; }
EXPORT double glue_take_end(size_t take) { return scene->anim_stacks.data[take]->time_end; }
/** whether it has any curves */
EXPORT int glue_take_has_curves(size_t take) {
  const ufbx_anim_stack *stack = scene->anim_stacks.data[take];
  for (size_t i = 0; i < stack->layers.count; i++) {
    if (stack->layers.data[i]->anim_props.count) {
      return 1;
    }
  }
  return 0;
}
EXPORT double glue_frame_rate(void) { return scene->settings.frames_per_second; }
/** puts the nodes where the take has them at a moment (seconds), for glue_moved_world; 0 when that fails (glue_error) */
EXPORT int glue_take_at(size_t take, double time) {
  if (moved) {
    ufbx_free_scene(moved);
  }
  moved = ufbx_evaluate_scene(scene, scene->anim_stacks.data[take]->anim, time, NULL, &error);
  return moved != NULL;
}
/** whether the node itself is shown at that moment; what hangs on a hidden one is hidden with it */
EXPORT int glue_moved_visible(size_t node) { return moved->nodes.data[node]->visible; }
/** where the node lies in the scene at that moment: a column-major 4 × 4 matrix */
EXPORT const double *glue_moved_world(size_t node) {
  const ufbx_matrix *m = &moved->nodes.data[node]->node_to_world;
  for (int column = 0; column < 4; column++) {
    for (int row = 0; row < 3; row++) {
      matrix[column * 4 + row] = m->cols[column].v[row];
    }
    matrix[column * 4 + 3] = column == 3 ? 1.0 : 0.0;
  }
  return matrix;
}

// ---------- the lines of a node: two ends each, x, y, z

static float *ends;
static size_t end_count, end_capacity;

static void add_end(ufbx_vec3 point) {
  if (end_count == end_capacity) {
    end_capacity = end_capacity ? end_capacity * 2 : 256;
    ends = realloc(ends, end_capacity * 3 * sizeof(float));
  }
  float *end = ends + end_count++ * 3;
  end[0] = (float)point.x, end[1] = (float)point.y, end[2] = (float)point.z;
}
static void add_curve(const ufbx_line_curve *curve) {
  for (size_t i = 0; i < curve->segments.count; i++) {
    const uint32_t *points = curve->point_indices.data + curve->segments.data[i].index_begin;
    for (uint32_t k = 1; k < curve->segments.data[i].num_indices; k++) {
      add_end(curve->control_points.data[points[k - 1]]);
      add_end(curve->control_points.data[points[k]]);
    }
  }
}
/** gathers the node's lines – its curve, or the faces of its mesh with only two corners, as Blender writes loose edges; returns
 *  how many there are, 0 for a hidden node */
EXPORT size_t glue_node_lines(size_t node) {
  const ufbx_node *owner = scene->nodes.data[node];
  end_count = 0;
  if (!is_seen(owner)) {
    return 0;
  }
  const ufbx_mesh *mesh = owner->mesh;
  for (size_t face = 0; mesh && mesh->num_line_faces && face < mesh->num_faces; face++) {
    if (mesh->faces.data[face].num_indices == 2) {
      add_end(ufbx_get_vertex_vec3(&mesh->vertex_position, mesh->faces.data[face].index_begin));
      add_end(ufbx_get_vertex_vec3(&mesh->vertex_position, mesh->faces.data[face].index_begin + 1));
    }
  }
  if (owner->attrib_type == UFBX_ELEMENT_LINE_CURVE) {
    add_curve(ufbx_as_line_curve(owner->attrib));
  } else if (owner->attrib_type == UFBX_ELEMENT_NURBS_CURVE) {
    ufbx_tessellate_curve_opts opts = {0};
    opts.span_subdivision = 8;
    // a broken curve gives none
    ufbx_line_curve *curve = ufbx_tessellate_nurbs_curve(ufbx_as_nurbs_curve(owner->attrib), &opts, NULL);
    if (curve) {
      add_curve(curve);
      ufbx_free_line_curve(curve);
    }
  }
  return end_count / 2;
}
EXPORT const float *glue_line_ends(void) { return ends; }

// ---------- the triangles of a node's mesh: 3 corners each, flat arrays

static float *positions, *normals, *uvs, *colors;
/** per corner up to four bones (numbers of the skin's) and their shares, which sum to 1 – all 0 where none moves it */
static float *joints, *weights;
static int32_t *materials;
/** the mesh's point of each corner */
static uint32_t *points;
/** and which of the mesh's corners it is */
static uint32_t *wedges;
static size_t capacity;

/** triangulates the node's mesh into the arrays below; returns the number of triangles */
EXPORT size_t glue_mesh_triangles(size_t node) {
  const ufbx_node *owner = scene->nodes.data[node];
  const ufbx_mesh *mesh = mesh_of(node);
  size_t count = mesh->num_triangles;
  if (count > capacity) {
    free(positions), free(normals), free(uvs), free(colors), free(materials), free(joints), free(weights), free(points), free(wedges);
    positions = malloc(count * 9 * sizeof(float));
    normals = malloc(count * 9 * sizeof(float));
    uvs = malloc(count * 6 * sizeof(float));
    colors = malloc(count * 9 * sizeof(float));
    materials = malloc(count * sizeof(int32_t));
    joints = malloc(count * 12 * sizeof(float));
    weights = malloc(count * 12 * sizeof(float));
    points = malloc(count * 3 * sizeof(uint32_t));
    wedges = malloc(count * 3 * sizeof(uint32_t));
    capacity = count;
  }
  const ufbx_skin_deformer *skin = skin_of(mesh);
  uint32_t *corners = malloc(mesh->max_face_triangles * 3 * sizeof(uint32_t));
  // ufbx turns only the normals of a surface that faces the other way, not its corners
  const ufbx_nurbs_surface *surface = owner->mesh ? NULL : ufbx_as_nurbs_surface(owner->attrib);
  int turned = surface && surface->flip_normals;
  size_t triangle = 0;
  for (size_t face = 0; face < mesh->num_faces; face++) {
    uint32_t made = ufbx_triangulate_face(corners, mesh->max_face_triangles * 3, mesh, mesh->faces.data[face]);
    // the material as the node has it (a material may differ per placement), as an index of the scene's materials
    int32_t material = -1;
    if (mesh->face_material.data) { // ufbx leaves its count 0 for surfaces
      uint32_t slot = mesh->face_material.data[face];
      const ufbx_material *used = slot < owner->materials.count   ? owner->materials.data[slot]
                                  : slot < mesh->materials.count ? mesh->materials.data[slot]
                                                                 : NULL;
      material = used ? (int32_t)used->typed_id : -1;
    }
    for (uint32_t k = 0; k < made * 3 && triangle < count; k++) {
      uint32_t index = corners[turned ? k - k % 3 + 2 - k % 3 : k];
      size_t at = triangle * 3 + k % 3;
      ufbx_vec3 position = ufbx_get_vertex_vec3(&mesh->vertex_position, index);
      positions[at * 3] = (float)position.x, positions[at * 3 + 1] = (float)position.y, positions[at * 3 + 2] = (float)position.z;
      ufbx_vec3 normal = mesh->vertex_normal.exists ? ufbx_get_vertex_vec3(&mesh->vertex_normal, index) : (ufbx_vec3){0};
      normals[at * 3] = (float)normal.x, normals[at * 3 + 1] = (float)normal.y, normals[at * 3 + 2] = (float)normal.z;
      ufbx_vec2 uv = mesh->vertex_uv.exists ? ufbx_get_vertex_vec2(&mesh->vertex_uv, index) : (ufbx_vec2){0};
      uvs[at * 2] = (float)uv.x, uvs[at * 2 + 1] = (float)uv.y;
      ufbx_vec4 color = mesh->vertex_color.exists ? ufbx_get_vertex_vec4(&mesh->vertex_color, index) : (ufbx_vec4){0};
      colors[at * 3] = (float)color.x, colors[at * 3 + 1] = (float)color.y, colors[at * 3 + 2] = (float)color.z;
      uint32_t vertex = mesh->vertex_indices.data[index];
      points[at] = vertex;
      wedges[at] = index;
      if (skin) {
        // ufbx has the strongest first
        ufbx_skin_vertex hangs = vertex < skin->vertices.count ? skin->vertices.data[vertex] : (ufbx_skin_vertex){0};
        uint32_t used = hangs.num_weights < 4 ? hangs.num_weights : 4;
        double total = 0;
        for (uint32_t n = 0; n < used; n++) {
          total += skin->weights.data[hangs.weight_begin + n].weight;
        }
        for (uint32_t n = 0; n < 4; n++) {
          int moves = n < used && total > 0;
          joints[at * 4 + n] = moves ? (float)skin->weights.data[hangs.weight_begin + n].cluster_index : 0;
          weights[at * 4 + n] = moves ? (float)(skin->weights.data[hangs.weight_begin + n].weight / total) : 0;
        }
      }
      if (k % 3 == 2) {
        materials[triangle++] = material;
      }
    }
  }
  free(corners);
  return triangle;
}
/** how far a shape moves each corner, in the normals' array: read the normals first. Right after glue_mesh_triangles of the
 *  node, with the number of triangles it gave */
EXPORT const float *glue_shape_offsets(size_t node, size_t number, size_t count) {
  size_t most = mesh_of(node)->num_vertices;
  ufbx_vec3 *offsets = calloc(most, sizeof(ufbx_vec3));
  ufbx_add_blend_shape_vertex_offsets(shape_of(scene, node, number, NULL)->shape, offsets, most, 1.0f);
  for (size_t at = 0; at < count * 3; at++) {
    ufbx_vec3 offset = offsets[points[at]];
    normals[at * 3] = (float)offset.x, normals[at * 3 + 1] = (float)offset.y, normals[at * 3 + 2] = (float)offset.z;
  }
  free(offsets);
  return normals;
}
EXPORT const float *glue_positions(void) { return positions; }
EXPORT const float *glue_normals(void) { return normals; }
EXPORT const float *glue_uvs(void) { return uvs; }
/** the set of texture coordinates a picture names, as far as the mesh has it, else its first */
static const ufbx_vertex_vec2 *uvs_for(const ufbx_mesh *mesh, const ufbx_texture *texture) {
  for (size_t i = 0; i < mesh->uv_sets.count; i++) {
    if (!strcmp(mesh->uv_sets.data[i].name.data, texture->uv_set.data)) {
      return &mesh->uv_sets.data[i].vertex_uv;
    }
  }
  return &mesh->vertex_uv;
}
/** glue_uvs for a picture that goes by another set. Right after glue_mesh_triangles of the node, with the number of triangles it gave */
EXPORT const float *glue_uvs_for(size_t node, size_t texture, size_t count) {
  const ufbx_vertex_vec2 *set = uvs_for(mesh_of(node), scene->textures.data[texture]);
  for (size_t at = 0; at < count * 3; at++) {
    ufbx_vec2 uv = ufbx_get_vertex_vec2(set, wedges[at]);
    uvs[at * 2] = (float)uv.x, uvs[at * 2 + 1] = (float)uv.y;
  }
  return uvs;
}
EXPORT const float *glue_colors(void) { return colors; }
EXPORT const int32_t *glue_materials(void) { return materials; }
EXPORT const float *glue_joints(void) { return joints; }
EXPORT const float *glue_weights(void) { return weights; }
EXPORT int glue_mesh_has_uvs(size_t node) { return mesh_of(node)->vertex_uv.exists; }
EXPORT int glue_mesh_has_colors(size_t node) { return mesh_of(node)->vertex_color.exists; }

// ---------- materials

EXPORT size_t glue_material_count(void) { return scene->materials.count; }
EXPORT const char *glue_material_name(size_t material) { return scene->materials.data[material]->name.data; }
static float values[4];
/** where a material has a picture for its opacity, if any */
static const ufbx_material_map *holes_of(const ufbx_material *m) {
  return m->pbr.opacity.texture ? &m->pbr.opacity : m->fbx.transparency_color.texture ? &m->fbx.transparency_color : &m->fbx.transparency_factor;
}
/** colour (r, g, b as the file has them) and opacity */
static const float *color_of(const ufbx_material *m) {
  ufbx_vec4 color = m->pbr.base_color.value_vec4;
  values[0] = (float)color.x, values[1] = (float)color.y, values[2] = (float)color.z;
  float opacity = m->pbr.opacity.has_value ? (float)m->pbr.opacity.value_real : 1.0f;
  // Phong materials (3ds Max, our own export) keep it as a transparency: factor times colour – 3ds Max writes
  // factor 1 with a black colour for opaque ones
  if (opacity >= 1.0f && m->fbx.transparency_factor.has_value) {
    ufbx_vec4 tint = m->fbx.transparency_color.value_vec4;
    float colour = m->fbx.transparency_color.has_value ? (float)(tint.x + tint.y + tint.z) / 3.0f : 1.0f;
    opacity = 1.0f - (float)m->fbx.transparency_factor.value_real * colour;
  }
  // a picture takes the value's place, which some programs leave at see-through
  if (opacity <= 0.0f && holes_of(m)->texture) {
    opacity = 1.0f;
  }
  values[3] = opacity < 0.0f ? 0.0f : opacity > 1.0f ? 1.0f : opacity;
  return values;
}
EXPORT const float *glue_material_color(size_t material) { return color_of(scene->materials.data[material]); }
/** the same at the moment of glue_take_at */
EXPORT const float *glue_moved_material_color(size_t material) { return color_of(moved->materials.data[material]); }
/** whether a take changes anything of it */
EXPORT int glue_material_changes(size_t material) {
  for (size_t i = 0; i < scene->anim_layers.count; i++) {
    if (ufbx_find_anim_props(scene->anim_layers.data[i], &scene->materials.data[material]->element).count) {
      return 1;
    }
  }
  return 0;
}
EXPORT float glue_material_roughness(size_t material) { return (float)scene->materials.data[material]->pbr.roughness.value_real; }
/** Blender keeps the metalness as a reflection, and so do we – ufbx reads it as such in Blender's files only */
static const ufbx_material_map *metal_of(const ufbx_material *m) {
  return strcmp(scene->metadata.creator.data, "Shap3D.ai") == 0 ? &m->fbx.reflection_factor : &m->pbr.metalness;
}
EXPORT float glue_material_metalness(size_t material) { return (float)metal_of(scene->materials.data[material])->value_real; }
/** what it shines by itself: colour (r, g, b as the file has them) and how strong – 1 where the file has a colour only */
EXPORT const float *glue_material_glow(size_t material) {
  const ufbx_material_pbr_maps *m = &scene->materials.data[material]->pbr;
  ufbx_vec4 color = m->emission_color.value_vec4;
  values[0] = (float)color.x, values[1] = (float)color.y, values[2] = (float)color.z;
  values[3] = m->emission_factor.has_value ? (float)m->emission_factor.value_real : 1.0f;
  return values;
}

static const ufbx_material_map *map_of(const ufbx_material *m, int slot) {
  switch (slot) {
    case 0: return &m->pbr.base_color;
    case 1: return m->pbr.normal_map.texture ? &m->pbr.normal_map : &m->fbx.normal_map;
    case 2: return &m->pbr.roughness;
    case 3: return metal_of(m);
    case 4: return &m->pbr.ambient_occlusion;
    case 5: return holes_of(m);
    case 6: return &m->pbr.emission_color;
    default: return NULL;
  }
}
/** the texture (index of the scene's textures) of a slot: 0 colour, 1 normal, 2 roughness, 3 metalness, 4 ao, 5 opacity, 6 glow – −1 none */
EXPORT int32_t glue_material_texture(size_t material, int slot) {
  const ufbx_material_map *map = map_of(scene->materials.data[material], slot);
  const ufbx_texture *texture = map ? map->texture : NULL;
  if (texture && texture->type != UFBX_TEXTURE_FILE && texture->file_textures.count) {
    texture = texture->file_textures.data[0];
  }
  return texture ? (int32_t)texture->typed_id : -1;
}

// ---------- textures: embedded pictures, or the name of the file beside the FBX

EXPORT const char *glue_texture_filename(size_t texture) {
  const ufbx_texture *t = scene->textures.data[texture];
  return t->relative_filename.length ? t->relative_filename.data : t->filename.data;
}
EXPORT const char *glue_texture_uv_set(size_t texture) { return scene->textures.data[texture]->uv_set.data; }
/** whether it goes by other texture coordinates than the first ones in any mesh */
EXPORT int glue_texture_apart(size_t texture) {
  for (size_t i = 0; i < scene->meshes.count; i++) {
    const ufbx_mesh *mesh = scene->meshes.data[i];
    const ufbx_vertex_vec2 *set = uvs_for(mesh, scene->textures.data[texture]);
    if (set != &mesh->vertex_uv && set != &mesh->uv_sets.data[0].vertex_uv) {
      return 1;
    }
  }
  return 0;
}
/** from the mesh's texture coordinates to the picture's: a column-major 4 × 4 matrix, NULL when they are the same */
EXPORT const double *glue_texture_matrix(size_t texture) {
  const ufbx_texture *t = scene->textures.data[texture];
  if (!t->has_uv_transform) {
    return NULL;
  }
  // Autodesk's programs mean the number of repeats by "Scaling", Blender writes the size of one
  const ufbx_matrix *m = by_blender() ? &t->uv_to_texture : &t->texture_to_uv;
  for (int column = 0; column < 4; column++) {
    for (int row = 0; row < 3; row++) {
      matrix[column * 4 + row] = m->cols[column].v[row];
    }
    matrix[column * 4 + 3] = column == 3 ? 1.0 : 0.0;
  }
  return matrix;
}
EXPORT const void *glue_texture_content(size_t texture) { return scene->textures.data[texture]->content.data; }
EXPORT size_t glue_texture_content_size(size_t texture) { return scene->textures.data[texture]->content.size; }
