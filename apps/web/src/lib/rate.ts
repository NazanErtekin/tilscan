// What savings earn, from the state of the Blend pool the vault lends in. Same formula as
// the pool contract: the borrow rate follows how much of the pool is lent out, and
// lenders share what borrowers pay, minus the cut for the pool's backstop.

/** The parts of Blend's get_reserve answer that set the interest rate. */
export type Reserve = {
  config: { r_base: number; r_one: number; r_two: number; r_three: number; util: number };
  data: { b_rate: bigint; b_supply: bigint; d_rate: bigint; d_supply: bigint; ir_mod: bigint };
};

const SCALAR = 1e7; // Blend's rates and shares have 7 decimals
const STEEP = 0.95; // above this share lent out, the rate climbs steeply

/** Yearly interest for lenders as a fraction (0.05 is 5%), without compounding. */
export function supplyRate({ config, data }: Reserve, backstopRate: number): number {
  const supplied = Number(data.b_supply) * Number(data.b_rate);
  if (supplied === 0) return 0;
  const lentOut = (Number(data.d_supply) * Number(data.d_rate)) / supplied;
  const [base, one, two, three, target] = [config.r_base, config.r_one, config.r_two, config.r_three, config.util].map((v) => v / SCALAR);
  const modifier = Number(data.ir_mod) / SCALAR;

  let borrowRate: number;
  if (lentOut <= target) borrowRate = modifier * (base + (one * lentOut) / target);
  else if (lentOut <= STEEP) borrowRate = modifier * (base + one + (two * (lentOut - target)) / (STEEP - target));
  else borrowRate = modifier * (base + one + two) + (three * (lentOut - STEEP)) / (1 - STEEP);

  return borrowRate * lentOut * (1 - backstopRate / SCALAR);
}
