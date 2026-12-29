import {
  Opcode,
  sameCondition,
  withInstructions,
  type IrInstruction,
  type IrModule,
} from '../ir/ir.js';
import { scanAdjacentPairs } from './adjacency.js';
import { addAngles, isTooCoarse } from './numeric.js';
import type { Pass, PassResult } from './pass.js';

/** Gates that form a one-parameter group under addition of their angle. */
const MERGEABLE: ReadonlySet<Opcode> = new Set<Opcode>([
  Opcode.Rx,
  Opcode.Ry,
  Opcode.Rz,
  Opcode.P,
]);

/**
 * Fuse two adjacent same-axis rotations into one.
 *
 * `rx(a) rx(b) = rx(a+b)` holds *exactly*, not just up to phase: each of `rx`,
 * `ry`, `rz` and `p` is a one-parameter group, `R(a)R(b) = R(a+b)`. So the
 * rewrite preserves the operator, and any resulting zero angle is then removed
 * by `remove-identity` on the next round of the pass manager.
 *
 * Floating-point note: the identity is exact, but `a + b` rounds to the nearest
 * double. That costs up to half the gap between doubles at the size of the sum,
 * which is 2.9e-14 rad below 512 rad but 6.1e-5 rad at 1e12. A running sum also
 * pays it once per gate: 1000 of `rx(0.3)` ended 5.6e-12 rad out. So the pass
 *
 *   - keeps both gates when their sum is too coarse (`COARSE_ANGLE`), and
 *   - carries the rounding error along a run, so the whole run is rounded once.
 *
 * The property tests allow for that one rounding rather than demanding bitwise
 * equality.
 */
export const mergeRotations: Pass = {
  name: 'merge-rotations',
  description: 'Fuses two adjacent rotations about the same axis into a single rotation.',
  justification:
    'rx, ry, rz and p are one-parameter groups: R(a) R(b) = R(a+b) exactly. The adjacency test proves the two rotations are neighbouring factors on the same qubit, so the product may be replaced by the fused gate.',

  run(module: IrModule): PassResult {
    const instructions: IrInstruction[] = [...module.instructions];
    const remove = new Set<number>();
    const notes: string[] = [];
    /** What rounding still owes each accumulated angle, by instruction index. */
    const owed = new Map<number, number>();

    scanAdjacentPairs(module.instructions, module.qubitCount, ({ first, second }) => {
      const a = instructions[first]!;
      const b = instructions[second]!;
      if (a.opcode !== b.opcode || !MERGEABLE.has(a.opcode)) return 'none';
      if (a.qubits[0] !== b.qubits[0]) return 'none';
      // Only fuse rotations that fire under the same circumstances.
      if (!sameCondition(a.condition, b.condition)) return 'none';

      const sum = addAngles(a.params[0] ?? 0, b.params[0] ?? 0, owed.get(first));
      const merged = sum.angle;
      if (isTooCoarse(merged)) return 'none';
      owed.set(first, sum.owed);

      // Rewrite the earlier instruction in place and drop the later one. The
      // `kept-first` verdict keeps `first` as the live instruction on this
      // qubit, so a run of three or more same-axis rotations accumulates into
      // it within this single scan.
      instructions[first] = { ...a, params: [merged] };
      remove.add(second);
      notes.push(
        `merged ${a.opcode} at lines ${a.loc.line} and ${b.loc.line} into ${a.opcode}(${merged})`,
      );
      return 'kept-first';
    });

    if (remove.size === 0) return { module, changed: 0, notes: [] };
    const kept = instructions.filter((_, index) => !remove.has(index));
    return { module: withInstructions(module, kept), changed: remove.size, notes };
  },
};
