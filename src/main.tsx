import { StrictMode } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AppLayout } from "@/components/layout/app-layout";
import { AppIntlProvider } from "@/i18n/intl-provider";
import { SimulatorPage } from "@/pages/simulator";
import { RouteProvider } from "@/providers/router-provider";
import { ThemeProvider } from "@/providers/theme-provider";
import "@/styles/globals.css";

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <AppIntlProvider>
            <ThemeProvider>
                {/* Served from a subpath on GitHub Pages (`BASE_PATH` at build time). */}
                <BrowserRouter basename={import.meta.env.BASE_URL}>
                    <RouteProvider>
                        <Routes>
                            <Route element={<AppLayout />}>
                                <Route index element={<SimulatorPage />} />
                                <Route path="*" element={<Navigate to="/" replace />} />
                            </Route>
                        </Routes>
                    </RouteProvider>
                </BrowserRouter>
            </ThemeProvider>
        </AppIntlProvider>
    </StrictMode>,
);
