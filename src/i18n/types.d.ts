import type { Locale } from "@/i18n/config";
import type en from "@/i18n/messages/en.json";

declare module "use-intl" {
    interface AppConfig {
        Locale: Locale;
        Messages: typeof en;
    }
}
