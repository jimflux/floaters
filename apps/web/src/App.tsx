import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CashflowPage from "./pages/CashflowPage";
import Resources from "./pages/Resources";
import RetirementPage from "./pages/RetirementPage";
import { useEffect, useState } from "react";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function currentView() {
  if (window.location.hash === '#retirement') return 'retirement';
  if (window.location.hash.startsWith('#resource-bookings=') || window.location.hash === '#resources' || (!window.location.hash && window.location.pathname === '/resources')) return 'resources';
  return 'cashflow';
}

const App = () => {
  const [tab, setTab] = useState(currentView);
  const [retirementMounted, setRetirementMounted] = useState(() => window.location.hash === '#retirement');
  useEffect(() => {
    const onHashChange = () => {
      const next = currentView();
      setTab(next);
      if (next === 'retirement') setRetirementMounted(true);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const selectTab = (next: string) => {
    setTab(next);
    if (next === 'retirement') setRetirementMounted(true);
    window.location.hash = next;
  };
  const navigation = (
    <nav aria-label="Floaters views" className="shrink-0">
        <div role="tablist" aria-label="Planning views" className="inline-flex gap-1 rounded-lg bg-white/10 p-1">
          {['cashflow', 'resources', 'retirement'].map(view => (
            <button key={view} id={`${view}-tab`} role="tab" type="button" aria-selected={tab === view} aria-controls={`${view}-panel`}
              className={`min-h-11 sm:min-h-0 rounded-md px-2.5 py-1.5 text-xs sm:text-sm font-semibold transition-colors ${tab === view ? 'bg-background text-aubergine' : 'text-cloud hover:bg-cloud/10'}`}
              onClick={() => selectTab(view)}>{view === 'cashflow' ? 'Cashflow' : view === 'resources' ? 'Resources' : 'Retirement'}</button>
          ))}
        </div>
      </nav>
  );
  return (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <div id="cashflow-panel" role="tabpanel" aria-labelledby="cashflow-tab" hidden={tab !== 'cashflow'}><CashflowPage navigation={tab === 'cashflow' ? navigation : undefined} /></div>
      {tab === 'resources' && <div id="resources-panel" role="tabpanel" aria-labelledby="resources-tab"><div className="bg-aubergine p-3">{navigation}</div><Resources /></div>}
      {retirementMounted && <div id="retirement-panel" role="tabpanel" aria-labelledby="retirement-tab" hidden={tab !== 'retirement'}><RetirementPage active={tab === 'retirement'} navigation={tab === 'retirement' ? navigation : undefined} /></div>}
    </TooltipProvider>
  </QueryClientProvider>
  );
};

export default App;
