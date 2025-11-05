'use server';

import { runOptimizer } from '@/lib/simulation';
import type { Asset, OptimizationParameters, Portfolio } from '@/lib/types';

type SimulationArgs = {
  assets: Asset[];
  portfolios: Portfolio[];
  globalSettings: { startDate: string | null };
};

export async function runOptimizationAction(
  args: SimulationArgs,
  params: OptimizationParameters
) {
  // This function now runs entirely on the server.
  // We can call runOptimizer directly. Since it's no longer a generator,
  // it will return the full array of results.
  const results = runOptimizer(args, params);
  return results;
}
