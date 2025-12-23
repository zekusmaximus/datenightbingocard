import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import IdeaDetail from "./pages/IdeaDetail";
import Settings from "./pages/Settings";
import MemoryBook from "./pages/MemoryBook";
import NotFound from "./pages/NotFound";
import { PWAPrompt } from "./components/PWAPrompt";
import { AppInitializer } from "./components/AppInitializer";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner position="top-center" />
      <BrowserRouter>
        <AppInitializer>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/idea/:id" element={<IdeaDetail />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/memory-book" element={<MemoryBook />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AppInitializer>
        <PWAPrompt />
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
