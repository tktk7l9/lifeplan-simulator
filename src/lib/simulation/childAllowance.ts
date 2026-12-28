// Child allowance (児童手当), in 10k yen per year. Tax-free, no income limit.
//
// Rules since October 2024, checked on 2026-12-29 (no rise is decided for 2027):
//   https://www.city.ota.tokyo.jp/seikatsu/kodomo/teate/jidouteate/jitekaisei.html
//   https://www.marugame2.jp/topics/136991
// The ages here are whole years, while the allowance follows birthdays and school years, so the year in
// which a child turns 18 counts as half (it is paid until the following 31 March).

const UNDER_3 = 1.5 * 12;
const FROM_3 = 1 * 12;
const THIRD_CHILD = 3 * 12;
/** Last age at which an older child still counts when finding the third child (until the March after turning 22) */
const COUNTED_UNTIL = 21;

/** Yearly allowance for the children of these ages, in any order. Negative ages are children not born yet */
export function calcChildAllowance(childAges: number[]): number {
  const counted = childAges.filter((age) => age >= 0 && age <= COUNTED_UNTIL).sort((a, b) => b - a);
  return counted.reduce((sum, age, olderSiblings) => {
    if (age > 18) return sum;
    const fullYear = olderSiblings >= 2 ? THIRD_CHILD : age < 3 ? UNDER_3 : FROM_3;
    return sum + (age === 18 ? fullYear / 2 : fullYear);
  }, 0);
}
