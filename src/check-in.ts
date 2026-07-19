const DAILY_CHECK_IN_COINS = 30;
const CHECK_IN_BONUSES = [
  { day: 3, amount: 50 },
  { day: 5, amount: 80 },
  { day: 7, amount: 120 },
];

export function isDailyCheckInAvailable(
  state: { lastCheckInDate: string | null },
  today: string,
) {
  return state.lastCheckInDate !== today;
}

export function getDailyCheckInRewardAmount(streak: number) {
  return DAILY_CHECK_IN_COINS + getDailyCheckInBonusAmount(streak);
}

export function getDailyCheckInBonusAmount(streak: number) {
  if (streak > 0 && streak % 7 === 0) {
    return 120;
  }

  return CHECK_IN_BONUSES.find((bonus) => bonus.day === streak)?.amount ?? 0;
}

export function getNextCheckInBonusLabel(streak: number) {
  const nextBonus =
    CHECK_IN_BONUSES.find((bonus) => bonus.day > streak) ?? {
      day: Math.ceil((streak + 1) / 7) * 7,
      amount: 120,
    };

  return `${nextBonus.day}일째 ${nextBonus.amount}닢 보너스`;
}
