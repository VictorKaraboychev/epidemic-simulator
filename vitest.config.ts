import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        alias: [{ find: "@", replacement: path.resolve(import.meta.dirname, "./src") }],
    },
    test: {
        include: ["src/**/*.test.ts"],
        environment: "node",
        coverage: {
            provider: "v8",
            include: [
                "src/lib/**",
                "src/components/patterns/epidemic-simulator/*.ts",
                "src/hooks/use-url-state.ts",
                "src/hooks/use-simulation-url.ts",
                "src/content/**",
                "src/utils/format/**",
            ],
            reporter: ["text-summary", "text"],
        },
    },
});
