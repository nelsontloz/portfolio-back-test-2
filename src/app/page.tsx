'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { PortfolioPilotIcon } from '@/components/icons';
import BacktesterTab from '@/components/backtester-tab';
import OptimizerTab from '@/components/optimizer-tab';
import { usePortfolioStore } from '@/context/portfolio-context';
import { Skeleton } from '@/components/ui/skeleton';

export default function Home() {
  const { isInitialized } = usePortfolioStore(s => ({ isInitialized: s.isInitialized }));

  return (
    <div className="flex min-h-screen w-full flex-col">
      <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b bg-background/80 backdrop-blur-sm px-4 md:px-6">
        <div className="flex items-center gap-2">
          <PortfolioPilotIcon className="h-8 w-8 text-primary" />
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            PortfolioPilot
          </h1>
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8">
        {isInitialized ? (
          <Tabs defaultValue="backtester" className="w-full">
            <TabsList className="grid w-full grid-cols-2 md:w-[400px]">
              <TabsTrigger value="backtester">Backtester</TabsTrigger>
              <TabsTrigger value="optimizer">Portfolio Optimizer</TabsTrigger>
            </TabsList>
            <TabsContent value="backtester">
              <Card>
                <CardContent className="pt-6">
                  <BacktesterTab />
                </CardContent>
              </Card>
            </TabsContent>
            <TabsContent value="optimizer">
              <Card>
                <CardContent className="pt-6">
                  <OptimizerTab />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        ) : (
          <div className="space-y-4">
             <Skeleton className="h-10 w-full md:w-[400px]" />
             <Skeleton className="h-[500px] w-full" />
          </div>
        )}
      </main>
    </div>
  );
}
