import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { copyFileSync } from "node:fs";
import path from "node:path";
import { type Plugin, defineConfig } from "vite";

/** GitHub Pages has no SPA fallback: a copy of index.html as `404.html` loads the app for any other path (it redirects home). */
const githubPagesFallback = (): Plugin => ({
    name: "github-pages-fallback",
    apply: "build",
    closeBundle() {
        const outDir = path.resolve(import.meta.dirname, "dist");
        const index = path.join(outDir, "index.html");
        copyFileSync(index, path.join(outDir, "404.html"));
    },
});

export default defineConfig({
    // GitHub Pages serves the app from /epidemic-simulator/ (set by the deploy workflow); locally and in tests, from /.
    base: process.env.BASE_PATH ?? "/",
    plugins: [
        react(),
        // React Compiler: memoizes components and hooks automatically, so unchanged parts of the tree skip re-rendering.
        babel({ presets: [reactCompilerPreset()] }),
        tailwindcss(),
        githubPagesFallback(),
    ],
    build: {
        rolldownOptions: {
            output: {
                // Big, rarely-changing libraries get their own chunks so they stay cached across deploys.
                codeSplitting: {
                    groups: [
                        { name: "react", test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
                        {
                            name: "react-aria",
                            test: /node_modules[\\/](react-aria|react-aria-components|react-stately|@react-aria|@react-stately|@react-types|@internationalized)[\\/]/,
                        },
                        { name: "intl", test: /node_modules[\\/](use-intl|intl-messageformat|@formatjs)[\\/]/ },
                    ],
                },
            },
        },
    },
    resolve: {
        alias: [{ find: "@", replacement: path.resolve(import.meta.dirname, "./src") }],
    },
});
