"""Loads the film's own Blender modules unchanged, on Blender 5.1 and on 5.3+ (which moved geometry-node inputs).
Every scatter call is also recorded, so that the game can export the same layout the film uses."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT + '/src')
import bpy, numpy as np
import bl

SCATTERS = {}


def scatter(name, meshes, pos, eul, scl, idx):
    """bl.scatter with the modifier input set through whichever API this Blender has."""
    pos = np.asarray(pos, np.float32)
    n = len(pos)
    scl = np.asarray(scl, np.float32)
    s3 = np.repeat(scl[:, None], 3, 1) if scl.ndim == 1 else scl
    SCATTERS[name] = dict(meshes=[m.name for m in meshes], pos=pos.copy(), eul=np.asarray(eul, np.float32).copy(),
                          scl=s3.copy(), idx=np.asarray(idx, np.int32).copy())
    co = bpy.data.collections.new(name + '_set')
    for i, me in enumerate(meshes):
        co.objects.link(bpy.data.objects.new(f'{name}_{i:03d}', me))
    me = bpy.data.meshes.new(name + '_pts')
    me.vertices.add(n)
    me.vertices.foreach_set('co', pos.ravel())
    for key, kind, field, val in (('rot', 'FLOAT_VECTOR', 'vector', np.asarray(eul, np.float32)),
                                  ('scl', 'FLOAT_VECTOR', 'vector', s3), ('idx', 'INT', 'value', np.asarray(idx, np.int32))):
        me.attributes.new(key, kind, 'POINT').data.foreach_set(field, val.ravel())
    me.update()
    o = bl.obj(me, name)
    m = o.modifiers.new('s', 'NODES')
    m.node_group = bl._inst_tree()
    sock = [s for s in m.node_group.interface.items_tree if s.name == 'Set'][0].identifier
    if hasattr(m, 'properties') and hasattr(m.properties, 'inputs'):
        getattr(m.properties.inputs, sock).value = co
    else:
        m[sock] = co
    return o


bl.scatter = scatter
