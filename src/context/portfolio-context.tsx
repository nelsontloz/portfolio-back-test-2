'use client';

import { createContext, useContext, useEffect, useRef } from 'react';
import { createStore, useStore } from 'zustand';
import type { PortfolioStoreState, Asset, Portfolio } from '@/lib/types';
import { produce } from 'immer';
import { subYears, format } from 'date-fns';

const getDefaultInitialState = (): Omit<PortfolioStoreState, 'actions' | 'isInitialized'> => {
    const tenYearsAgo = subYears(new Date(), 10);
    return {
      assets: [],
      portfolios: [],
      globalSettings: {
        startDate: format(tenYearsAgo, 'yyyy-MM-dd'),
      },
    }
};

export const PORTFOLIO_COLORS = [
  '#3b82f6', '#ef4444', '#22c55e', '#f97316', '#8b5cf6', '#eab308', '#14b8a6', '#ec4899'
];

type PortfolioStore = ReturnType<typeof createPortfolioStore>;

const PortfolioContext = createContext<PortfolioStore | null>(null);

const createPortfolioStore = (
  initState: Omit<PortfolioStoreState, 'actions' | 'isInitialized'> = getDefaultInitialState()
) => {
  return createStore<PortfolioStoreState>()((set, get) => ({
    ...initState,
    isInitialized: false,
    actions: {
      setInitialized: (isInitialized) => set({ isInitialized }),
      addAsset: (asset) =>
        set(
          produce((state: PortfolioStoreState) => {
            if (!state.assets.some((a) => a.name === asset.name)) {
              state.assets.push(asset);
            }
          })
        ),
      removeAsset: (assetId) =>
        set(
          produce((state: PortfolioStoreState) => {
            state.assets = state.assets.filter((a) => a.id !== assetId);
            state.portfolios.forEach((p) => {
              p.allocations = p.allocations.filter((alloc) => alloc.assetId !== assetId);
            });
          })
        ),
      addPortfolio: (portfolio) => {
        const id = `portfolio_${Date.now()}`;
        const newPortfolio: Portfolio = {
          id,
          name: `Portfolio ${get().portfolios.length + 1}`,
          color: PORTFOLIO_COLORS[get().portfolios.length % PORTFOLIO_COLORS.length],
          settings: {
            investment: {
              initialInvestment: 10000,
              recurringInvestment: 100,
              recurringFrequency: 'monthly',
              leverage: 1,
            },
            rebalancing: {
              type: 'none',
              period: 'quarterly',
              threshold: 5,
            },
          },
          allocations: [],
          ...portfolio
        };
        set(
          produce((state: PortfolioStoreState) => {
            state.portfolios.push(newPortfolio);
          })
        );
        return id;
      },
      updatePortfolio: (portfolio) =>
        set(
          produce((state: PortfolioStoreState) => {
            const index = state.portfolios.findIndex((p) => p.id === portfolio.id);
            if (index !== -1) {
              state.portfolios[index] = portfolio;
            }
          })
        ),
      removePortfolio: (portfolioId) =>
        set(
          produce((state: PortfolioStoreState) => {
            state.portfolios = state.portfolios.filter((p) => p.id !== portfolioId);
          })
        ),
      setGlobalStartDate: (date) =>
        set(
          produce((state: PortfolioStoreState) => {
            state.globalSettings.startDate = date;
          })
        ),
      importSession: (newState) => set(produce(state => {
        state.assets = newState.assets;
        state.portfolios = newState.portfolios;
        state.globalSettings = newState.globalSettings;
      })),
      resetState: () => set(getDefaultInitialState()),
    },
  }));
};

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const storeRef = useRef<PortfolioStore>();
  if (!storeRef.current) {
    storeRef.current = createPortfolioStore();
  }

  useEffect(() => {
    const savedState = localStorage.getItem('portfolio-pilot-session');
    if (savedState) {
      try {
        const parsedState = JSON.parse(savedState);
        // Don't load old start date if it's null, use new default
        if (parsedState.globalSettings && parsedState.globalSettings.startDate !== null) {
            storeRef.current?.setState(parsedState);
        } else {
             const { globalSettings, ...rest } = parsedState;
             storeRef.current?.setState(rest);
        }
      } catch (e) {
        console.error('Failed to parse saved session', e);
      }
    }
    storeRef.current?.getState().actions.setInitialized(true);

    const unsubscribe = storeRef.current.subscribe(state => {
      const { actions, ...persistState } = state;
      localStorage.setItem('portfolio-pilot-session', JSON.stringify(persistState));
    });

    return () => unsubscribe();
  }, []);

  return (
    <PortfolioContext.Provider value={storeRef.current}>
      {children}
    </PortfolioContext.Provider>
  );
}

export function usePortfolioStore<T>(
  selector: (state: PortfolioStoreState) => T,
): T {
  const store = useContext(PortfolioContext);
  if (!store) {
    throw new Error('usePortfolioStore must be used within a PortfolioProvider');
  }
  return useStore(store, selector);
}

export const usePortfolioActions = () => {
    const store = useContext(PortfolioContext);
    if (!store) {
      throw new Error('usePortfolioActions must be used within a PortfolioProvider');
    }
    return useStore(store, (state) => state.actions);
};
