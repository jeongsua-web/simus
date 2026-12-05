export const cityStatLabels = {
  happiness: "행복도",
  safety: "치안",
  cleanliness: "청결도",
  pollution: "오염도",
} as const;

export type CityStat = keyof typeof cityStatLabels;
export const cityStatKeys = Object.keys(cityStatLabels) as CityStat[];
export type CityStats = Record<Exclude<CityStat, "pollution">, number> & { pollution: number | null };
