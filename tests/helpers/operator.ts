import { conditionHolds, type IrModule } from '@qforge/compiler';
import { Statevector, applyDense, complex, denseOperator } from '@qforge/simulator';

/** Column `i` is what the circuit does to basis state `i`, with the classical bits held fixed. */
function operatorColumns(module: IrModule, clbits: readonly number[]): Statevector[] {
  const size = 2 ** module.qubitCount;
  let columns = Array.from({ length: size }, (_, basis) =>
    Statevector.fromAmplitudes(
      Array.from({ length: size }, (_, row) => complex(row === basis ? 1 : 0)),
    ),
  );
  for (const instruction of module.instructions) {
    if (instruction.condition && !conditionHolds(instruction.condition, clbits)) continue;
    const gate = denseOperator(instruction, module.qubitCount);
    columns = columns.map((column) => applyDense(gate, column));
  }
  return columns;
}

/**
 * How far apart two circuits are as operators: the largest difference between
 * matching matrix entries, global phase included.
 *
 * Simulating from `|0...0>` sees only the operator's first column, so a rewrite
 * that damages another column goes unnoticed. This compares every column, under
 * every value the classical register can hold, and builds them from the dense
 * oracle rather than from the kernels or passes under test.
 *
 * Dense matrices grow as `4^n`; keep this to circuits of a few qubits.
 */
export function operatorDistance(a: IrModule, b: IrModule): number {
  let worst = 0;
  for (let register = 0; register < 2 ** a.clbitCount; register++) {
    const clbits = Array.from({ length: a.clbitCount }, (_, i) => (register >> i) & 1);
    const other = operatorColumns(b, clbits);
    operatorColumns(a, clbits).forEach((column, i) => {
      worst = Math.max(worst, column.maxAmplitudeDifference(other[i]!));
    });
  }
  return worst;
}
