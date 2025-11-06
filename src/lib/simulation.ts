
import {
  Asset,
  Portfolio,
  SimulationResult,
  OptimizationParameters,
  OptimizedPortfolioResult,
  SimulationMetrics,
} from './types';
import { addDays, addMonths, addWeeks, differenceInDays, differenceInMonths, differenceInQuarters, differenceInYears, isSameDay, isSameMonth, isSameWeek, parseISO } from 'date-fns';
import { calculateMetrics, generateAllocations } from './utils';


// --- SIMULATION ENGINE ---
export function runSimulation({ assets, portfolios, globalSettings }: { assets: Asset[], portfolios: Portfolio[], globalSettings: {startDate: string | null} }): SimulationResult[] {
  if (!globalSettings.startDate || assets.length === 0 || portfolios.length === 0) {
    throw new Error('Start date, assets, and portfolios must be provided.');
  }

  const priceMap: Record<string, Record<string, number>> = {};
  let lastDate = new Date(0);
  assets.forEach(asset => {
    priceMap[asset.id] = {};
    asset.data.forEach(dp => {
      priceMap[asset.id][dp.date] = dp.price;
      const currentDate = parseISO(dp.date);
      if(currentDate > lastDate) lastDate = currentDate;
    });
  });
  
  const startDate = parseISO(globalSettings.startDate);
  const endDate = lastDate;

  const results: SimulationResult[] = [];

  for (const portfolio of portfolios) {
    const leverage = portfolio.settings.investment.leverage;

    let equity = portfolio.settings.investment.initialInvestment;
    let debt = equity * (leverage - 1);
    let cash = equity + debt;
    
    let totalInvested = portfolio.settings.investment.initialInvestment;
    const recurringInvestments: {date: string, amount: number}[] = [];
    const assetShares: Record<string, number> = {};
    assets.forEach(a => assetShares[a.id] = 0);

    const history: { date: string, value: number }[] = [];
    const assetValueHistory: Record<string, { date: string; value: number; }[]> = {};
    assets.forEach(a => assetValueHistory[a.name] = []);
    let liquidationEvents = 0;
    let isLiquidated = false;

    let lastPrices: Record<string, number> = {};

    // Initial Investment
    let currentDate = startDate;
    assets.forEach(a => {
        let price = priceMap[a.id]?.[currentDate.toISOString().split('T')[0]];
        let tempDate = currentDate;
        while(!price && tempDate < endDate) {
            tempDate = addDays(tempDate, 1);
            price = priceMap[a.id]?.[tempDate.toISOString().split('T')[0]];
        }
        lastPrices[a.id] = price || 0;
    });
    
    portfolio.allocations.forEach(({ assetId, percentage }) => {
      const price = lastPrices[assetId];
      if (price > 0 && cash > 0) {
        const amountToInvest = cash * (percentage / 100);
        assetShares[assetId] += amountToInvest / price;
      }
    });
    cash = 0;

    let lastRecurringDate = currentDate;
    let lastRebalanceDate = currentDate;
    
    // Main simulation loop
    while (currentDate <= endDate) {
      const dateStr = currentDate.toISOString().split('T')[0];
      
      let pricesAvailable = false;
      const currentPrices: Record<string, number> = {};
      Object.keys(lastPrices).forEach(assetId => {
        if(priceMap[assetId]?.[dateStr]) {
            currentPrices[assetId] = priceMap[assetId][dateStr];
            pricesAvailable = true;
        } else {
            currentPrices[assetId] = lastPrices[assetId]; // Forward fill
        }
      });
      lastPrices = currentPrices;

      if (!pricesAvailable && !isSameDay(currentDate, startDate)) {
          currentDate = addDays(currentDate, 1);
          continue;
      }
      
      if (isLiquidated) {
          history.push({ date: dateStr, value: 0 });
          assets.forEach(a => assetValueHistory[a.name].push({date: dateStr, value: 0}));
          currentDate = addDays(currentDate, 1);
          continue;
      }
      
      const valueOfAssets = Object.entries(assetShares).reduce((sum, [assetId, shares]) => sum + shares * (currentPrices[assetId] || 0), 0);
      equity = valueOfAssets - debt;
      
      if (equity <= 0) {
          isLiquidated = true;
          liquidationEvents++;
          equity = 0;
          debt = 0;
          cash = 0;
          Object.keys(assetShares).forEach(k => assetShares[k] = 0);
          history.push({ date: dateStr, value: 0 });
          assets.forEach(a => assetValueHistory[a.name].push({date: dateStr, value: 0}));
          currentDate = addDays(currentDate, 1);
          continue;
      }

      // Handle recurring investments
      const { recurringInvestment, recurringFrequency } = portfolio.settings.investment;
      if (recurringInvestment > 0 && recurringFrequency !== 'none') {
        const shouldInvest = (freq: string) => {
          if (isSameDay(currentDate, startDate)) return false;
          if (freq === 'daily') return true;
          if (freq === 'weekly' && !isSameWeek(currentDate, lastRecurringDate, { weekStartsOn: 1 })) return true;
          if (freq === 'monthly' && !isSameMonth(currentDate, lastRecurringDate)) return true;
          return false;
        };
        if (shouldInvest(recurringFrequency)) {
            equity += recurringInvestment;
            const newDebt = equity * (leverage - 1);
            cash += recurringInvestment + (newDebt - debt);
            debt = newDebt;
            totalInvested += recurringInvestment;
            recurringInvestments.push({date: dateStr, amount: recurringInvestment});
            lastRecurringDate = currentDate;
        }
      }

      // Rebalancing Logic
      let rebalanceNeeded = false;
      const { type, period, threshold } = portfolio.settings.rebalancing;
      if (type === 'time') {
          const periods = { monthly: 1, quarterly: 3, semiannually: 6, annually: 12 };
          const monthDiff = differenceInMonths(currentDate, lastRebalanceDate);
          if (monthDiff >= periods[period]) rebalanceNeeded = true;
      } else if (type === 'threshold') {
          const currentTotalValue = valueOfAssets;
          if(currentTotalValue > 0) {
            for (const {assetId, percentage} of portfolio.allocations) {
                const currentWeight = (assetShares[assetId] * currentPrices[assetId]) / currentTotalValue;
                if (Math.abs(currentWeight - (percentage/100)) > (threshold/100)) {
                    rebalanceNeeded = true;
                    break;
                }
            }
          }
      }

      if (rebalanceNeeded && !isSameDay(currentDate, startDate)) {
          const totalPortfolioValue = equity * leverage;
          Object.keys(assetShares).forEach(id => {
              assetShares[id] = 0; // Sell all
          });
          cash = totalPortfolioValue;
          lastRebalanceDate = currentDate;
      }
      
      // Invest cash from rebalancing or recurring investments
      if (cash > 1) {
         portfolio.allocations.forEach(({ assetId, percentage }) => {
            const price = currentPrices[assetId];
            if (price > 0) {
              const amountToInvest = cash * (percentage / 100);
              assetShares[assetId] += amountToInvest / price;
            }
          });
          cash = 0;
      }

      history.push({ date: dateStr, value: equity });
      assets.forEach(a => assetValueHistory[a.name].push({date: dateStr, value: assetShares[a.id] * currentPrices[a.id]}));
      
      currentDate = addDays(currentDate, 1);
    }
    
    const finalMetrics = calculateMetrics(history, totalInvested);
    const netProfit = finalMetrics.finalValue - totalInvested;
    const totalReturnPercentage = totalInvested > 0 ? netProfit / totalInvested : 0;
    
    const metrics: SimulationMetrics = {
        ...finalMetrics,
        totalInvested,
        netProfit,
        totalReturnPercentage,
        liquidationEvents,
        recurringInvestments,
        initialInvestment: portfolio.settings.investment.initialInvestment,
    };
    
    let peak = 0;
    const drawdownHistory = history.map(h => {
        peak = Math.max(peak, h.value);
        const drawdown = peak > 0 ? (h.value - peak) / peak : 0;
        return { date: h.date, drawdown: -drawdown };
    });

    results.push({
      portfolioId: portfolio.id,
      portfolioName: portfolio.name,
      portfolioColor: portfolio.color,
      history,
      metrics,
      drawdownHistory,
      assetValueHistory
    });
  }

  return results;
}


// --- OPTIMIZER ENGINE ---
type SimulationArgs = {
  assets: Asset[];
  portfolios: Portfolio[];
  globalSettings: { startDate: string | null };
};

type OptimizerResultChunk = {
  progress: number;
  results: OptimizedPortfolioResult[];
};

export async function* runOptimizer(
    { assets, portfolios, globalSettings }: SimulationArgs,
    params: OptimizationParameters
): AsyncGenerator<OptimizerResultChunk, void, void> {
    const baselinePortfolio = portfolios.find(p => p.id === params.baselinePortfolioId);
    
    if (params.baselinePortfolioId && !baselinePortfolio) {
        throw new Error("Baseline portfolio not found.");
    }
    if (!globalSettings.startDate) {
        throw new Error("Start date not set.");
    }

    const availableAssets = params.baselinePortfolioId && baselinePortfolio
        ? assets.filter(a => baselinePortfolio.allocations.some(alloc => alloc.assetId === a.id))
        : assets;
    
    if (availableAssets.length === 0) {
        throw new Error("No assets available for optimization.");
    }
    
    const assetIds = availableAssets.map(a => a.id);
    
    const allocationCombinations = Array.from(generateAllocations(assetIds.length, params.allocationStep));
    
    const leverageRange: number[] = [];
    if(params.leverage.step > 0 && params.leverage.max >= params.leverage.min){
        for(let l = params.leverage.min; l <= params.leverage.max; l += params.leverage.step) {
            leverageRange.push(l);
        }
    }
    if(leverageRange.length === 0) leverageRange.push(1);

    const totalCombinations = allocationCombinations.length * leverageRange.length;
    let completedCombinations = 0;

    const CHUNK_SIZE = 50;
    let resultsChunk: OptimizedPortfolioResult[] = [];

    if (baselinePortfolio) {
      const baselineSim = runSimulation({ assets, portfolios: [baselinePortfolio], globalSettings });
      if (baselineSim[0]) {
        resultsChunk.push({
            isBaseline: true,
            allocations: baselinePortfolio.allocations,
            leverage: baselinePortfolio.settings.investment.leverage,
            metrics: baselineSim[0].metrics
        });
      }
    }
    
    for (const allocations of allocationCombinations) {
        for (const leverage of leverageRange) {
            const currentPortfolio = baselinePortfolio || portfolios[0];
            const newPortfolio: Portfolio = {
                ...currentPortfolio,
                id: `optimized_${Math.random()}`,
                settings: {
                    ...currentPortfolio.settings,
                    investment: {
                        ...currentPortfolio.settings.investment,
                        leverage: leverage
                    }
                },
                allocations: allocations.map((p, i) => ({ assetId: assetIds[i], percentage: p }))
            };
            
            const [simResult] = runSimulation({ assets: availableAssets, portfolios: [newPortfolio], globalSettings });
            if (simResult) {
                resultsChunk.push({
                    allocations: newPortfolio.allocations,
                    leverage: newPortfolio.settings.investment.leverage,
                    metrics: simResult.metrics
                });
            }
            completedCombinations++;

            if(resultsChunk.length >= CHUNK_SIZE || completedCombinations === totalCombinations){
                 yield {
                    progress: completedCombinations / totalCombinations,
                    results: resultsChunk,
                };
                resultsChunk = [];
            }
        }
    }
}

    