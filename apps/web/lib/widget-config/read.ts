import "server-only";

import { widgetConfigSchema, type WidgetConfig } from "@askwell/shared";
import { createServiceClient } from "../supabase/service";

// Match the defaults installed by create_project, including after a downgrade.
const freeConfig: WidgetConfig = {
  buttonColor: "#000000",
  position: "bottom-right",
  label: "Chat",
  animation: "fade",
  headerText: "How can we help?",
  showBadge: true,
};

export async function readWidgetConfig(key: string): Promise<WidgetConfig | null> {
  const { data, error } = await createServiceClient()
    .from("projects")
    .select("accounts(plan), widget_configs(button_color, position, label, animation, header_text, show_badge)")
    .eq("public_key", key)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  if (data.accounts?.plan === "free") return freeConfig;
  if (data.accounts?.plan !== "pro" || !data.widget_configs) {
    throw new Error("Project plan or widget configuration is missing or invalid.");
  }

  const config = data.widget_configs;
  return widgetConfigSchema.parse({
    buttonColor: config.button_color,
    position: config.position,
    label: config.label,
    animation: config.animation,
    headerText: config.header_text,
    showBadge: config.show_badge,
  });
}
