import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './lib/AuthContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { AiDetectorPage } from './pages/AiDetectorPage';
import { ParaphraserPage } from './pages/ParaphraserPage';
import { GrammarCheckerPage } from './pages/GrammarCheckerPage';
import { AiImageDetectorPage } from './pages/AiImageDetectorPage';
import { ApiAndWidgetsPage } from './pages/ApiAndWidgetsPage';
import { EmbedWidgetPage } from './pages/EmbedWidgetPage';
import { ToolsDirectoryPage } from './pages/ToolsDirectoryPage';
import { ToolWorkspacePage } from './pages/ToolWorkspacePage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { HistoryPage } from './pages/HistoryPage';
import { ShareViewPage } from './pages/ShareViewPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/embed/:widgetId" element={<EmbedWidgetPage />} />
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/ai-detector" element={<AiDetectorPage />} />
            <Route path="/paraphrase-tool" element={<ParaphraserPage />} />
            <Route path="/grammar-checker" element={<GrammarCheckerPage />} />
            <Route path="/ai-image-detector" element={<AiImageDetectorPage />} />
            <Route path="/api" element={<ApiAndWidgetsPage />} />
            <Route path="/tools" element={<ToolsDirectoryPage />} />
            <Route path="/tools/pdf-tools" element={<ToolsDirectoryPage />} />
            <Route path="/tools/student-tools" element={<ToolsDirectoryPage />} />
            <Route path="/tools/translate" element={<ToolWorkspacePage />} />
            <Route path="/tools/translate/:pair" element={<ToolWorkspacePage />} />
            <Route path="/tools/:slug" element={<ToolWorkspacePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/s/:id" element={<ShareViewPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;

