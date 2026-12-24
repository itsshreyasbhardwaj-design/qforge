/**
 * Slack for deciding that an angle is an exact multiple, relative to the angle:
 * 4 to 8 units in its last place. That covers the rounding in `12 * pi / 3` or a
 * merged run. Below 1 rad it is an absolute floor, so that the 2.8e-17 left by
 * `rx(0.1) rx(0.2) rx(-0.3)` still counts as zero.
 */
export const ANGLE_EPSILON = 4 * Number.EPSILON;

/**
 * Angles from this size up are too coarse for a pass to reason about.
 *
 * The gap between neighbouring doubles grows with the angle: 5.7e-14 rad just
 * below 512, but 1.2e-4 rad at 1e12, where a few units in the last place say
 * nothing about where a multiple of `4*pi` lies. Below this limit an angle that
 * `isMultipleOf` accepts is within 4.5e-13 rad of the true multiple, and adding
 * two angles rounds by at most 2.9e-14 rad. Both stay inside the 1e-12 that the
 * property tests allow a single pass.
 */
export const COARSE_ANGLE = 512;

const TWO_PI = 2 * Math.PI;
const FOUR_PI = 4 * Math.PI;

/** True from `COARSE_ANGLE` up, and for infinities and NaN. */
export function isTooCoarse(angle: number): boolean {
  return !(Math.abs(angle) < COARSE_ANGLE);
}

/** Distance from `value` to the nearest integer multiple of `period`. */
export function distanceToMultiple(value: number, period: number): number {
  const k = Math.round(value / period);
  return Math.abs(value - k * period);
}

/**
 * True when `value` is an integer multiple of `period` to within tolerance.
 *
 * Also false when `value` is too coarse to tell. Callers delete a gate on a yes,
 * so a yes needs proof, while keeping a gate is always correct.
 */
export function isMultipleOf(value: number, period: number, epsilon = ANGLE_EPSILON): boolean {
  if (isTooCoarse(value)) return false;
  const scale = Math.max(1, Math.abs(value));
  return distanceToMultiple(value, period) <= epsilon * scale;
}

/**
 * True when a rotation by `theta` about any Pauli axis is exactly the identity.
 *
 * `R(theta) = cos(theta/2) I - i sin(theta/2) sigma`, so `R(theta) = I`
 * requires `cos(theta/2) = 1`, i.e. `theta` a multiple of `4*pi` — not `2*pi`.
 * At `theta = 2*pi` the rotation equals `-I`, which differs from the identity
 * by a global phase. Global phase is unobservable, so dropping such a gate
 * would preserve all measurement statistics; QForge still refuses to, because
 * its passes promise to preserve the operator exactly and the step debugger
 * displays raw amplitudes that would otherwise flip sign.
 */
export function isIdentityRotation(theta: number): boolean {
  return isMultipleOf(theta, FOUR_PI);
}

/**
 * True when `p(theta) = diag(1, exp(i*theta))` is exactly the identity, which
 * needs only a multiple of `2*pi` because `p` has no global-phase ambiguity.
 */
export function isIdentityPhase(theta: number): boolean {
  return isMultipleOf(theta, TWO_PI);
}

/**
 * Add two angles and keep the rounding error instead of dropping it.
 *
 * `owed` is what `angle` falls short of the exact sum. Passing it to the next
 * addition makes a run of any length cost one rounding rather than one per gate.
 * (Knuth's two-sum, which recovers the error exactly, then a renormalisation.)
 */
export function addAngles(a: number, b: number, owed = 0): { angle: number; owed: number } {
  const rounded = a + b;
  const bPart = rounded - a;
  const error = a - (rounded - bPart) + (b - bPart) + owed;
  const angle = rounded + error;
  return { angle, owed: error - (angle - rounded) };
}
