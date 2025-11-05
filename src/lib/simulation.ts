
import {
  Asset,
  Portfolio,
  SimulationResult,
  OptimizationParameters,
  OptimizedPortfolioResult,
  SimulationMetrics,
} from './types';
import { addDays, addMonths, addWeeks, differenceInDays, differenceInMonths, differenceInQuarters, differenceInYears, isSameDay, isSameMonth, isSameWeek, parseISO } from 'date-fns';

type SimulationArgs = {
  assets: Asset[];
  portfolios: Portfolio[];
  globalSettings: { startDate: string | null };
};

// --- METRICS CALCULATION ---
export function calculateMetrics(
  history: { date: string, value: number }[],
  totalInvested: number,
  riskFreeRate = 0.02
): Omit<SimulationMetrics, 'liquidationEvents' | 'totalInvested' | 'netProfit' | 'totalReturnPercentage' | 'recurringInvestments'> {
  if (history.length < 2) {
    const finalValue = history[0]?.value || 0;
    return {
      finalValue, cagr: 0, sharpeRatio: 0, sortinoRatio: 0, calmarRatio: 0, sterlingRatio: 0, maxDrawdown: 0
    };
  }

  const finalValue = history[history.length - 1].value;
  
  const years = differenceInDays(parseISO(history[history.length - 1].date), parseISO(history[0].date)) / 365.25;
  const initialValue = history[0].value > 0 ? history[0].value : 1;
  const cagr = years > 0 ? Math.pow(finalValue / initialValue, 1 / years) - 1 : 0;

  let peak = 0;
  let maxDrawdown = 0;
  const returns: number[] = [];
  const negReturns: number[] = [];

  for (let i = 1; i < history.length; i++) {
    const prevValue = history[i-1].value;
    peak = Math.max(peak, prevValue);
    const drawdown = peak > 0 ? (peak - history[i].value) / peak : 0;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    
    if (prevValue > 0) {
      const dailyReturn = (history[i].value / prevValue) - 1;
      returns.push(dailyReturn);
      if(dailyReturn < 0) negReturns.push(dailyReturn);
    }
  }

  const avgReturn = returns.reduce((a, b) => a + b, 0) / (returns.length || 1);
  const stdDev = Math.sqrt(returns.map(x => Math.pow(x - avgReturn, 2)).reduce((a, b) => a + b, 0) / (returns.length || 1));
  const annualizedStdDev = stdDev * Math.sqrt(252);
  
  const negStdDev = Math.sqrt(negReturns.map(x => Math.pow(x, 2)).reduce((a, b) => a + b, 0) / (negReturns.length || 1));
  const annualizedNegStdDev = negStdDev * Math.sqrt(252);

  const annualizedAvgReturn = Math.pow(1 + avgReturn, 252) -1;

  const sharpeRatio = annualizedStdDev > 0 ? (annualizedAvgReturn - riskFreeRate) / annualizedStdDev : 0;
  const sortinoRatio = annualizedNegStdDev > 0 ? (annualizedAvgReturn - riskFreeRate) / annualizedNegStdDev : 0;
  
  const calmarRatio = maxDrawdown > 0 ? cagr / maxDrawdown : 0;
  const sterlingRatio = maxDrawdown > 0 ? cagr / maxDrawdown : 0; // Simplified Sterling Ratio

  return {
    finalValue, cagr, sharpeRatio, sortinoRatio, calmarRatio, sterlingRatio, maxDrawdown
  };
}


// --- SIMULATION ENGINE ---
export function runSimulation({ assets, portfolios, globalSettings }: SimulationArgs): SimulationResult[] {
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
        initialInvestment: portfolio.settings.investment.initialInvestment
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
export function* generateAllocations(numAssets: number, step: number): Generator<number[]> {
  if (numAssets === 1) {
    yield [100];
    return;
  }
  
  const points = [];
  for(let i = 0; i<= 100; i+= step) points.push(i);
  if(points[points.length-1] !== 100) points.push(100);

  function* recursiveGenerator(k: number, currentSum: number): Generator<number[]> {
    if (k === 1) {
        if (points.includes(100 - currentSum)) {
            yield [100 - currentSum];
        }
        return;
    }
    for (const p of points) {
        if (currentSum + p <= 100) {
            for (const rest of recursiveGenerator(k - 1, currentSum + p)) {
                yield [p, ...rest];
            }
        }
    }
  }
  yield* recursiveGenerator(numAssets, 0);
}

export function runOptimizer(
    { assets, portfolios, globalSettings }: SimulationArgs,
    params: OptimizationParameters,
    onProgress: (progress: number) => void
): OptimizedPortfolioResult[] {
    const baselinePortfolio = portfolios.find(p => p.id === params.baselinePortfolioId);
    if (!baselinePortfolio || !globalSettings.startDate) throw new Error("Baseline portfolio not found or start date not set.");

    const availableAssets = assets.filter(a => baselinePortfolio.allocations.some(alloc => alloc.assetId === a.id));
    if (availableAssets.length === 0) throw new Error("Baseline portfolio has no assets allocated from the uploaded data.");
    
    const assetIds = availableAssets.map(a => a.id);
    
    const allocationCombinations = Array.from(generateAllocations(assetIds.length, params.allocationStep));
    const leverageRange = [];
    if(params.leverage.step > 0){
        for(let l = params.leverage.min; l <= params.leverage.max; l += params.leverage.step) {
            leverageRange.push(l);
        }
    }
    if(leverageRange.length === 0) leverageRange.push(1);

    const totalCombinations = allocationCombinations.length * leverageRange.length;
    const results: OptimizedPortfolioResult[] = [];
    let completed = 0;

    for (const allocations of allocationCombinations) {
        for (const leverage of leverageRange) {
            const newPortfolio: Portfolio = {
                ...baselinePortfolio,
                id: `optimized_${completed}`,
                settings: {
                    ...baselinePortfolio.settings,
                    investment: {
                        ...baselinePortfolio.settings.investment,
                        leverage: leverage
                    }
                },
                allocations: allocations.map((p, i) => ({ assetId: assetIds[i], percentage: p }))
            };
            
            const [simResult] = runSimulation({ assets: availableAssets, portfolios: [newPortfolio], globalSettings });
            if (simResult) {
                results.push({
                    allocations: newPortfolio.allocations,
                    leverage: newPortfolio.settings.investment.leverage,
                    metrics: simResult.metrics
                });
            }

            completed++;
            onProgress(completed / totalCombinations);
        }
    }
    
    return results;
}
