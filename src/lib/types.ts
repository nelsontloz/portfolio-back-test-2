export type HistoricalDataPoint = {
  date: string;
  price: number;
};

export type Asset = {
  id: string;
  name: string;
  data: HistoricalDataPoint[];
};

export type PortfolioAllocation = {
  assetId: string;
  percentage: number;
};

export type InvestmentSettings = {
  initialInvestment: number;
  recurringInvestment: number;
  recurringFrequency: 'daily' | 'weekly' | 'monthly' | 'none';
  leverage: number;
};

export type RebalancingSettings = {
  type: 'time' | 'threshold' | 'none';
  period: 'monthly' | 'quarterly' | 'semiannually' | 'annually';
  threshold: number;
};

export type Portfolio = {
  id: string;
  name: string;
  color: string;
  settings: {
    investment: InvestmentSettings;
    rebalancing: RebalancingSettings;
  };
  allocations: PortfolioAllocation[];
};

export type DailyPortfolioValue = {
  date: string;
  value: number;
};

export type SimulationMetrics = {
  initialInvestment: number;
  recurringInvestments: { date: string, amount: number }[];
  finalValue: number;
  totalInvested: number;
  netProfit: number;
  totalReturnPercentage: number;
  cagr: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  sterlingRatio: number;
  maxDrawdown: number;
  liquidationEvents: number;
};

export type SimulationResult = {
  portfolioId: string;
  portfolioName: string;
  portfolioColor: string;
  history: DailyPortfolioValue[];
  metrics: SimulationMetrics;
  drawdownHistory: { date: string, drawdown: number }[];
  assetValueHistory: Record<string, DailyPortfolioValue[]>;
};

export type OptimizationParameters = {
  baselinePortfolioId: string;
  allocationStep: number;
  leverage: {
    min: number;
    max: number;
    step: number;
  };
};

export type OptimizedPortfolioResult = {
  allocations: PortfolioAllocation[];
  leverage: number;
  metrics: Omit<SimulationMetrics, 'initialInvestment' | 'recurringInvestments'>;
  isBaseline?: boolean;
};

export type PortfolioStoreState = {
  isInitialized: boolean;
  assets: Asset[];
  portfolios: Portfolio[];
  globalSettings: {
    startDate: string | null;
  };
  actions: {
    setInitialized: (isInitialized: boolean) => void;
    addAsset: (asset: Asset) => void;
    removeAsset: (assetId: string) => void;
    addPortfolio: (portfolio?: Partial<Portfolio>) => string;
    updatePortfolio: (portfolio: Portfolio) => void;
    removePortfolio: (portfolioId: string) => void;
    setGlobalStartDate: (date: string | null) => void;
    importSession: (state: { assets: Asset[], portfolios: Portfolio[], globalSettings: { startDate: string | null }}) => void;
    resetState: () => void;
  };
};
