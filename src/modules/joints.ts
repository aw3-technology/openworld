/** What a surface is, which decides whose colour it takes. Kept with each corner as part.x. */
export const [PLAIN, COAT, SKIN, LEGS] = [0, 1, 2, 3];
/**
 * How a corner moves, kept as part.z. For limbs it's the height of the joint they swing from, with part.y saying how far.
 * These others aren't heights: a head that turns, an eyelid that blinks, the body between them, and wheels.
 * Someone sitting down adds SEATED to theirs, so that nothing bobs up and down.
 */
export const [HEAD, LID, BODY, WHEEL] = [1.6, 1.7, 2, 3.6];
export const SEATED = 1.1;
export const RIDING = 2.6;
/** The middle of the eyes, which the head keeps wherever it's bigger or smaller. */
export const EYE = { x: 0.079, y: 1.652, z: 0.0315 };

/** A stride this low or lower means standing still with a foot in the air: one less is all the way up. */
export const LIFTED = -1000;
/** Metres for two steps. */
const PACE = (Math.PI * 2) / 4.2;
/** Stretches a walk slightly, so it's made of whole steps. */
export const evenly = (far: number): number => (Math.max(1, Math.round(far / PACE)) * PACE) / far;
