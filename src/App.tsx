import { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/components/AuthProvider";
import { AppLayout } from "@/components/AppLayout";
import Dashboard from "@/pages/Dashboard";
import Motors from "@/pages/Motors";
import HistoryPage from "@/pages/HistoryPage";
import CalendarPage from "@/pages/CalendarPage";
import SettingsPage from "@/pages/SettingsPage";
import LoginPage from "@/pages/LoginPage";
import NotFound from "@/pages/NotFound";
import ProvasMarRegistrar from "@/pages/ProvasMarRegistrar";
import ProvasMarHistorico from "@/pages/ProvasMarHistorico";
import ProvasMarEstatisticas from "@/pages/ProvasMarEstatisticas";
import OperacoesPage from "@/pages/OperacoesPage";
import CustosPage from "@/pages/CustosPage";
import CustosDetalhesPage from "@/pages/CustosDetalhesPage";
import ManutencaoPage from "@/pages/ManutencaoPage";
import AisPage from "@/pages/AisPage";
import DocagensPage from "@/pages/DocagensPage";
import DocagemPage from "@/pages/DocagemPage";
import DocagemRelatorioPage from "@/pages/DocagemRelatorioPage";

const queryClient = new QueryClient();

function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            {/* O relatório da docagem é página de impressão: fica fora do AppLayout. */}
            <Route
              path="/docagens/:id/relatorio"
              element={
                <ProtectedRoute>
                  <DocagemRelatorioPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="*"
              element={
                <ProtectedRoute>
                  <AppLayout>
                    <Routes>
                      <Route path="/" element={<Dashboard />} />
                      <Route path="/motores" element={<Motors />} />
                      <Route path="/historico" element={<HistoryPage />} />
                      <Route path="/calendario" element={<CalendarPage />} />
                      <Route path="/configuracoes" element={<SettingsPage />} />
                      <Route path="/operacoes" element={<OperacoesPage />} />
                      <Route path="/manutencao" element={<ManutencaoPage />} />
                      <Route path="/ais" element={<AisPage />} />
                      <Route path="/docagens" element={<DocagensPage />} />
                      <Route path="/docagens/:id" element={<DocagemPage />} />
                      <Route path="/custos" element={<CustosPage />} />
                      <Route path="/custos/detalhes" element={<CustosDetalhesPage />} />
                      <Route path="/provas-mar/registrar" element={<ProvasMarRegistrar />} />
                      <Route path="/provas-mar/historico" element={<ProvasMarHistorico />} />
                      <Route path="/provas-mar/estatisticas" element={<ProvasMarEstatisticas />} />
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </AppLayout>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
