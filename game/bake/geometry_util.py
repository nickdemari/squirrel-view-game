import numpy as np


def euler_mat(e):
    """Rotation matrices of Blender's XYZ eulers (n x 3)."""
    e = np.asarray(e, float)
    cx, cy, cz = np.cos(e).T
    sx, sy, sz = np.sin(e).T
    return np.stack([np.stack([cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz], -1),
                     np.stack([cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz], -1),
                     np.stack([-sy, sx * cy, cx * cy], -1)], 1)


def quat(M):
    """Unit quaternions x y z w of rotation matrices (n x 3 x 3)."""
    m = M
    q = np.empty((len(m), 4))
    t = m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2]
    q[:, 3] = np.sqrt(np.maximum(0, 1 + t)) / 2
    q[:, 0] = np.copysign(np.sqrt(np.maximum(0, 1 + m[:, 0, 0] - m[:, 1, 1] - m[:, 2, 2])) / 2, m[:, 2, 1] - m[:, 1, 2])
    q[:, 1] = np.copysign(np.sqrt(np.maximum(0, 1 - m[:, 0, 0] + m[:, 1, 1] - m[:, 2, 2])) / 2, m[:, 0, 2] - m[:, 2, 0])
    q[:, 2] = np.copysign(np.sqrt(np.maximum(0, 1 - m[:, 0, 0] - m[:, 1, 1] + m[:, 2, 2])) / 2, m[:, 1, 0] - m[:, 0, 1])
    return q / np.linalg.norm(q, axis=1, keepdims=True)
